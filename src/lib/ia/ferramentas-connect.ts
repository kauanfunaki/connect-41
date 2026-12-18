// O que toda Ceci da equipe consulta, em qualquer setor (17/12/2026, FUN-1441).
//
// Pedido do Kauan: perguntada onde estava uma nota nos Arquivos, a Ceci apontou
// Documentos fiscais e depois disse que não consegue ver as pastas. Cada Ceci
// só tinha as consultas do próprio setor, e a maior parte das telas não tinha
// consulta nenhuma. Agora todas têm estas quatro:
//
// - `buscar_nos_arquivos`: o arquivo pelo nome, com a pasta exata;
// - `ver_pasta_dos_arquivos`: o que há numa pasta;
// - `buscar_no_connect`: a busca do topo (empresas, pessoas, tarefas, processos…);
// - `ler_tela`: qualquer tela que a pessoa abre, como ela a vê.
//
// Quem vê o quê é a régua de cada tela, com o `pessoa` do contexto — a
// identidade de quem perguntou, posta pelo servidor. Nada aqui grava.

import type { AuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { buscarNoConnect } from "@/lib/busca/buscaGeral";
import { ROTULO_DA_ORIGEM, buscarNoDoConnect } from "@/lib/drive/doConnect";
import { empresasDaPalavra, enderecoDaProcura, palavrasDaBusca } from "@/lib/drive/busca";
import { buscarEmTodasAsEmpresas } from "@/lib/drive/buscaServidor";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { MODULO_ARQUIVOS, caminhoDaPasta, equipeAlcancaCaminho, mapaDePastas } from "@/lib/drive/regras";
import { pastasDoEscopo } from "@/lib/drive/servidor";
import { ROTULO_DAS_INTERNAS, enderecoDaPasta, enderecoDoAchado } from "@/lib/drive/tela";
import { ehUuid, enderecoDe } from "@/lib/enderecoCurto";
import type { ContextoDaFerramenta, FerramentaRegistrada } from "@/lib/ia/ferramentas";
import { linkDaTela } from "@/lib/ia/legivel";
import { lerTela } from "@/lib/ia/lerTela";
import { isModuleEnabled } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { getPrisma } from "@/lib/prisma";

const MODULO_DOCUMENTOS_FISCAIS = "fiscal_documentos";

function pessoaDe(ctx: ContextoDaFerramenta): AuthContext {
  const p = ctx.pessoa;
  if (!p || !p.userId || p.tenantId !== ctx.tenantId) throw new Error("Esta consulta só existe na conversa com uma pessoa da equipe.");
  return p;
}

const textoDe = (args: Record<string, unknown>, campo: string) => (typeof args[campo] === "string" ? (args[campo] as string).trim() : "");

/** As palavras que dizem o que é, e não como o arquivo se chama. Só saem quando há um número para procurar. */
const DE_NOTA = new Set(["nf", "nfe", "nf-e", "nfs", "nfse", "nfs-e", "nfce", "nfc-e", "cte", "ct-e", "nota", "notas", "fiscal", "danfe", "xml", "pdf", "número", "numero", "nº", "n°", "no"]);
/** "11/2026", "10/02/2026": nenhum arquivo tem a barra no nome, e a data só estreitaria a busca até não achar nada. */
const MES_OU_DIA = /^\d{1,2}\/(\d{1,2}\/)?\d{4}$/;
const LIGACAO = new Set(["a", "o", "as", "os", "da", "de", "do", "das", "dos", "e", "em", "na", "no", "para", "com", "um", "uma"]);

/**
 * O que procurar, do mais exato ao mais largo. "NF1234 da Padaria Modelo" vira
 * ["1234 Modelo", "1234"]: o arquivo se chama "1234.pdf", "NFS-e 1234…" ou
 * "NFSe_1234", e a empresa está na pasta. Sem número, o termo fica inteiro.
 */
export function termosParaOsArquivos(bruto: string): { termos: string[]; numeros: string[]; empresa: string[] } {
  const palavras = bruto
    .replace(/\b(nfs?-?c?e?|cte|ct-e)[\s.:#_-]*(\d{2,})/gi, " $2 ")
    .replace(/[?!,;:"“”]/g, " ")
    // "1234/1000" é o número e a série, como o Connect escreve a nota: o arquivo leva o número.
    .replace(/(^|\s)(\d{3,})\/\d{1,4}(?=\s|$)/g, "$1$2")
    .split(/\s+/)
    .filter((p) => p && (p === "DAS" || !LIGACAO.has(p.toLocaleLowerCase("pt-BR"))) && !MES_OU_DIA.test(p));
  const numeros = palavras.filter((p) => /^\d[\d./-]*$/.test(p) && p.replace(/\D/g, "").length >= 2);
  if (numeros.length === 0) return { termos: palavras.length ? [palavras.join(" ")] : [], numeros, empresa: palavras };
  const empresa = palavras.filter((p) => !numeros.includes(p) && !DE_NOTA.has(p.toLocaleLowerCase("pt-BR")));
  return { termos: [...new Set([[...numeros, ...empresa].join(" "), numeros.join(" ")])], numeros, empresa };
}

const dia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

async function empresasCitadas(tenantId: string, palavras: readonly string[]) {
  if (palavras.length === 0) return [];
  return getPrisma().company.findMany({
    where: { tenantId, AND: palavras.map((p) => empresasDaPalavra(tenantId, p)) },
    select: { id: true, name: true, displayName: true },
    orderBy: { name: "asc" },
    take: 60,
  });
}

/** A nota pedida em Documentos fiscais: diz que ela existe no Connect quando não há arquivo dela. */
async function notaNosDocumentosFiscais(pessoa: AuthContext, numeros: readonly string[], empresas: readonly string[]) {
  const numero = numeros.find((n) => /^\d{2,15}$/.test(n))?.replace(/^0+/, "");
  // Sem a empresa, procurar o número no acervo inteiro seria uma varredura.
  if (!numero || empresas.length === 0 || !(await podeNoModulo(pessoa, MODULO_DOCUMENTOS_FISCAIS, "ver"))) return [];
  const docs = await getPrisma().fiscalDocument.findMany({
    where: { tenantId: pessoa.tenantId, companyId: { in: [...empresas] }, number: numero, removedAtOrigin: false },
    orderBy: { issuedAt: "desc" },
    take: 5,
    select: { id: true, type: true, number: true, issuerName: true, issuedAt: true },
  });
  return docs.map((d) => ({ emitente: d.issuerName, emitidaEm: dia(d.issuedAt.toISOString()), link: linkDaTela(`Nota ${d.number} em Documentos fiscais`, `/documentos-fiscais/${d.id}`) }));
}

export const FERRAMENTAS_DO_CONNECT: Record<string, FerramentaRegistrada> = {
  buscar_nos_arquivos: {
    def: {
      nome: "buscar_nos_arquivos",
      descricao:
        `Acha arquivos guardados na tela ${NOME_DOS_ARQUIVOS} pelo nome: notas, contratos, guias, certidões, balancetes, qualquer documento. Devolve a pasta exata de cada um, com o link, e também os anexos das outras telas (transferências, solicitações, pendências, processos, contas, tarefas), dizendo onde cada um está. Use sempre que a pessoa perguntar onde está um documento ou arquivo, mesmo que ele seja de outro setor. Ponha no termo o que deve estar no nome do arquivo e, se souber, a empresa (ex.: '1234 modelo', 'contrato social padaria').`,
      parametros: {
        type: "object",
        properties: { termo: { type: "string", description: "O número ou as palavras do nome do arquivo e, se houver, o nome da empresa" } },
        required: ["termo"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      const pessoa = pessoaDe(ctx);
      if (!(await isModuleEnabled(pessoa.tenantId, MODULO_ARQUIVOS))) return { aviso: `A tela ${NOME_DOS_ARQUIVOS} está desligada neste escritório.` };
      const { termos, numeros, empresa } = termosParaOsArquivos(textoDe(args, "termo"));
      if (!termos.some((t) => palavrasDaBusca(t).length > 0)) throw new Error("Informe o número ou uma palavra do nome do arquivo.");

      const empresas = await empresasCitadas(pessoa.tenantId, numeros.length > 0 ? empresa : empresa.slice(-1));
      const doPedido = new Set(empresas.map((e) => e.id));
      let achados: Awaited<ReturnType<typeof buscarEmTodasAsEmpresas>> = { itens: [], temMais: false };
      let procurado = "";
      for (const termo of termos) {
        const r = await buscarEmTodasAsEmpresas(pessoa, { palavras: palavrasDaBusca(termo), tipo: null, limite: 15 });
        // Só o número, sem a empresa: com a empresa conhecida, o arquivo de outra não é a resposta.
        const itens = termo !== termos[0] && doPedido.size > 0 ? r.itens.filter((a) => !a.empresa || doPedido.has(a.empresa.id)) : r.itens;
        procurado = termo;
        if (itens.length > 0) {
          achados = { itens, temMais: r.temMais };
          break;
        }
      }

      // Os anexos dos módulos (transferências, solicitações, pendências, processos, contas, tarefas):
      // pelo nome, em qualquer empresa, e só os da empresa citada quando ela foi citada.
      const peloNome = palavrasDaBusca(numeros.length > 0 ? numeros.join(" ") : termos[0]!);
      let nosModulos = await buscarNoDoConnect(pessoa, peloNome, 40);
      // "contrato social padaria": a empresa raramente está no nome do anexo; sem ela, o resto.
      if (nosModulos.itens.length === 0 && numeros.length === 0 && empresa.length > 1) {
        nosModulos = await buscarNoDoConnect(pessoa, palavrasDaBusca(empresa.slice(0, -1).join(" ")), 40);
      }
      const anexos = nosModulos.itens.filter((i) => doPedido.size === 0 || (i.empresa && doPedido.has(i.empresa.id))).slice(0, 10);

      const nosDocumentos = achados.itens.length + anexos.length === 0 ? await notaNosDocumentosFiscais(pessoa, numeros, [...doPedido]) : [];
      return {
        procurado,
        arquivos: achados.itens.map((a) => ({
          nome: a.nome,
          empresa: a.empresa?.nome ?? ROTULO_DAS_INTERNAS,
          pasta: a.pastaRotulo,
          modificadoEm: dia(a.modificadoEm),
          link: linkDaTela(`Abrir a pasta ${a.pastaRotulo.split(" › ").at(-1)}`, enderecoDoAchado(a)),
        })),
        ...(achados.temMais ? { haMais: linkDaTela("Ver todos os arquivos achados", enderecoDaProcura(procurado)) } : {}),
        ...(anexos.length > 0
          ? {
              anexosNasTelas: anexos.map((i) => ({
                nome: i.nome,
                empresa: i.empresa?.nome ?? null,
                onde: `${ROTULO_DA_ORIGEM[i.origem]} › ${i.contexto}`,
                enviadoEm: dia(i.enviadoEm),
                ...(i.abrirNaOrigem ? { link: linkDaTela(`Abrir em ${ROTULO_DA_ORIGEM[i.origem]}`, i.abrirNaOrigem) } : {}),
                ...(i.empresa ? { pastaDoConnect: linkDaTela(`Do Connect, nos Arquivos de ${i.empresa.nome}`, `/arquivos/empresa/${i.empresa.id}?pasta=do-connect`) } : {}),
              })),
            }
          : {}),
        ...(achados.itens.length + anexos.length === 0
          ? {
              aviso: "Nenhum arquivo com esse nome nas pastas que a pessoa vê. Diga isso sem inventar pasta; pode estar com outro nome, não ter sido guardado ou ficar numa pasta de outro setor.",
              ...(nosDocumentos.length > 0 ? { existeEmDocumentosFiscais: nosDocumentos } : {}),
            }
          : {}),
      };
    },
  },

  ver_pasta_dos_arquivos: {
    def: {
      nome: "ver_pasta_dos_arquivos",
      descricao: `O que há numa pasta da tela ${NOME_DOS_ARQUIVOS}: as pastas de dentro e os arquivos. Use para "o que tem na pasta X da empresa Y" ou para descer pasta a pasta. empresaId vem de buscar_empresa ou de buscar_no_connect; pastaId, desta mesma ferramenta.`,
      parametros: {
        type: "object",
        properties: {
          empresaId: { type: "string", description: "O id da empresa, ou \"\" para as pastas do escritório" },
          pastaId: { type: "string", description: "O id da pasta, ou \"\" para o primeiro nível" },
        },
        required: ["empresaId", "pastaId"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      const pessoa = pessoaDe(ctx);
      const tenantId = pessoa.tenantId;
      if (!(await isModuleEnabled(tenantId, MODULO_ARQUIVOS))) return { aviso: `A tela ${NOME_DOS_ARQUIVOS} está desligada neste escritório.` };
      const companyId = textoDe(args, "empresaId") || null;
      const pastaId = textoDe(args, "pastaId") || null;
      const empresa = companyId ? await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { id: true, name: true, displayName: true } }) : null;
      if (companyId && !empresa) throw new Error("Empresa não encontrada. Use buscar_empresa ou buscar_no_connect para achar o id.");
      // Lê as pastas direto, e não pela tela: abri-la tiraria a marca de novidade do que o cliente mandou.
      const pastas = await pastasDoEscopo(tenantId, companyId);
      const mapa = mapaDePastas(pastas);
      const visivel = (id: string) => equipeAlcancaCaminho(pessoa, caminhoDaPasta(id, mapa));
      if (pastaId && !visivel(pastaId)) throw new Error("Pasta não encontrada, ou a pessoa não tem acesso a ela.");
      const base = empresa ? `/arquivos/empresa/${empresa.id}` : "/arquivos/internas";
      const arquivos = pastaId
        ? await getPrisma().driveFile.findMany({ where: { tenantId, folderId: pastaId, deletedAt: null }, orderBy: { name: "asc" }, take: 61, select: { name: true, createdAt: true, modifiedAt: true } })
        : [];
      return {
        de: empresa ? nomeExibicao(empresa) : ROTULO_DAS_INTERNAS,
        pasta: pastaId ? caminhoDaPasta(pastaId, mapa)!.map((p) => p.name).join(" › ") : "primeiro nível",
        pastas: pastas.filter((p) => p.parentId === pastaId && visivel(p.id)).map((p) => ({ pastaId: p.id, nome: p.name })),
        arquivos: arquivos.slice(0, 60).map((a) => ({ nome: a.name, modificadoEm: dia((a.modifiedAt ?? a.createdAt).toISOString()) })),
        ...(arquivos.length > 60 ? { aviso: "Há mais arquivos nesta pasta: para um específico, use buscar_nos_arquivos." } : {}),
        link: linkDaTela("Abrir a pasta", enderecoDaPasta(base, pastaId)),
      };
    },
  },

  buscar_no_connect: {
    def: {
      nome: "buscar_no_connect",
      descricao:
        "A busca do topo do Connect (Ctrl+K): acha empresas, colaboradores, candidatos, processos, tarefas, quadros, vagas e documentos pelo nome, com o link de cada um. Use quando não souber em que tela está o que a pessoa citou. Um nome por vez, curto.",
      parametros: {
        type: "object",
        properties: { termo: { type: "string", description: "Parte do nome, o CNPJ ou o código curto (ex.: 'tarefa-77')" } },
        required: ["termo"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      const pessoa = pessoaDe(ctx);
      const termo = textoDe(args, "termo");
      if (termo.length < 2) throw new Error("Informe ao menos 2 letras.");
      const r = await buscarNoConnect(pessoa, termo.slice(0, 100));
      const grupos = {
        empresas: r.companies.map((e) => ({ empresaId: e.id, link: linkDaTela(e.name, enderecoDe("empresa", e)) })),
        colaboradores: r.people.map((p) => ({ link: linkDaTela(p.name, enderecoDe("pessoa", p)) })),
        candidatos: r.candidatos.map((p) => ({ link: linkDaTela(p.name, `/candidatos/${p.id}`) })),
        processos: r.processos.map((p) => ({ link: linkDaTela(p.name, enderecoDe("processo", p)), ...(p.detalhe ? { situacao: p.detalhe } : {}) })),
        tarefas: r.tarefas.map((t) => ({ link: linkDaTela(t.name, t.href) })),
        quadros: r.pipelines.map((p) => ({ link: linkDaTela(p.name, `/kanban/${p.id}`) })),
        vagas: r.vagas.map((v) => ({ link: linkDaTela(v.name, `/vagas/${v.id}`) })),
        arquivos: r.arquivos.map((a) => ({ nome: a.name, de: a.detalhe, link: linkDaTela(`Abrir a pasta de ${a.name}`, a.href) })),
      };
      const achados = Object.fromEntries(Object.entries(grupos).filter(([, v]) => v.length > 0));
      return Object.keys(achados).length > 0 ? { ...achados, aviso: "Até 5 de cada tipo." } : { aviso: "Nada com esse nome no que a pessoa vê." };
    },
  },

  ler_tela: {
    def: {
      nome: "ler_tela",
      descricao:
        "Lê uma tela do Connect como a pessoa a vê, com a permissão dela: os dados, as listas, os botões e os links. Use quando nenhuma outra ferramenta cobre a pergunta (transferências, tarefas do setor, meu dia, agenda, contatos, solicitações, honorários, contábil, estoque, licenças, certidões, cobrança, fluxo de caixa…) e para explicar a tela que está aberta. O caminho vem de listar_minhas_telas, do link de outra ferramenta ou de um link da própria tela lida; nunca invente. Filtros vão no endereço, como nos links da tela (ex.: ?q=texto, ?empresa=ID, ?competencia=2026-11): confira no texto se valeram. Se a tela pedir para escolher uma empresa, leia de novo com o empresaId. Com partes > 1, peça a próxima se precisar.",
      parametros: {
        type: "object",
        properties: {
          caminho: { type: "string", description: "O endereço da tela, começando por /" },
          empresaId: { type: "string", description: "O id da empresa, nas telas que mostram uma empresa por vez (BPO, Fiscal, DP, Contábil), ou \"\" para como a pessoa está" },
          parte: { type: "integer", description: "1 para o começo; 2 em diante quando a tela é longa" },
        },
        required: ["caminho", "empresaId", "parte"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      const pessoa = pessoaDe(ctx);
      const empresaId = textoDe(args, "empresaId");
      // O id vem do modelo: só entra no cookie o que é um id; a tela confere o resto.
      if (empresaId && !ehUuid(empresaId)) throw new Error("O empresaId é o id que veio de buscar_empresa ou de buscar_no_connect.");
      return lerTela(ctx.sessao, args.caminho, typeof args.parte === "number" ? args.parte : 1, empresaId ? { tenantId: pessoa.tenantId, userId: pessoa.userId, companyId: empresaId } : null);
    },
  },
};
