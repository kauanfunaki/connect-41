// As ferramentas da "Ajuda do Connect" — o agente geral do chat, para quem
// está num setor que ainda não tem IA própria, e para dúvida de "como faço".
//
// Ele responde **como usar o sistema**, não sobre os dados do setor: as
// ferramentas leem os artigos da central /ajuda (o passo a passo de cada tela,
// desde 15/12/2026), o catálogo de telas e os manuais que o próprio escritório
// escreveu. Nada de lançamento, empresa ou processo passa por aqui.
//
// O recorte vem do `escopo`, montado por quem abre o chat depois de conferir o
// acesso: `setores` é a lista de setores que a pessoa enxerga (os manuais) e
// `telas`, os módulos que ela abre, pela regra do menu (`lib/ajuda/acesso.ts`),
// a mesma da central /ajuda e do "?".

import { getPrisma } from "@/lib/prisma";
import type { ContextoDaFerramenta, FerramentaRegistrada } from "@/lib/ia/ferramentas";
import { getTenantModuleStates } from "@/lib/modules";
import { getModuleRoute } from "@/lib/module-catalog";
import { leitorDeArtigos, modulosDosSetores, modulosQueAPessoaAbre, telasGeraisDaPessoa } from "@/lib/ajuda/acesso";
import { linkDaTela } from "@/lib/ia/legivel";
import { buscarNaAjuda } from "@/lib/ajuda/busca";
import { ondeNosSetores } from "@/lib/apoio/compartilhamento";

const SEM_PARAMETROS = { type: "object", properties: {}, additionalProperties: false } as const;

/** O caminho da tela Quadro de tarefas, que é por setor — a central troca `{setor}` pelo setor da pessoa. */
export const CAMINHO_DOS_QUADROS = "/setor/{setor}";

/**
 * As telas que servem a todo setor — ficam fora do catálogo de módulos. É a
 * mesma lista da central /ajuda: o que o agente responde e o que a pessoa lê
 * não podem divergir. (30/09: Conversas saiu — é módulo da Controladoria — e
 * Tarefas virou Meu dia.)
 */
export type TelaGeral = {
  tela: string;
  caminho: string;
  descricao: string;
  /** O módulo que abre a tela: sem ele, ela não aparece. */
  modulo?: string;
  /** Só para quem abre Configurações (`abreConfiguracoes`). */
  soQuemConfigura?: boolean;
};

export const TELAS_GERAIS: readonly TelaGeral[] = [
  { tela: "Início", caminho: "/home", descricao: "Resumo do dia com os painéis dos seus setores; o botão Personalizar escolhe o que aparece." },
  { tela: "Meu dia", caminho: "/tarefas", descricao: "O que é seu para hoje: o que venceu, o que vence, o que parou e o que está andando, de todos os setores. Coordenador vê também o time." },
  // Cada tela de Cadastros é um item do grupo no menu desde 10/11/2026 (pedido
  // do Kauan), sem abas no alto: aqui também, uma por tela, cada uma com o seu artigo.
  { tela: "Empresas", caminho: "/empresas", descricao: "As empresas atendidas pelo escritório, no grupo Cadastros do menu." },
  { tela: "Contatos", caminho: "/contatos", descricao: "As pessoas de cada empresa cliente (administrativo, financeiro, sócio, quem recebe as guias), no grupo Cadastros do menu. Todo usuário vê." },
  { tela: "Transferências", caminho: "/transferencias", descricao: "Passar um assunto de uma empresa ou de um colaborador para outro setor, com prioridade, instrução e responsável por setor. As abas separam o que chegou para o seu setor, o que falta distribuir (para a coordenação), o que está com você, o que você enviou e as finalizadas." },
  {
    tela: "Solicitações",
    caminho: "/solicitacoes",
    modulo: "portal_solicitacoes",
    descricao:
      "O que os clientes pedem pelo portal, por assunto: cada setor vê e responde as suas, com prazo de resposta. Nas abas, os pedidos ao cliente, os comunicados e os envios (documentos ao cliente com prova de leitura e aceite, em /solicitacoes/envios).",
  },
  // As telas do menu Geral que são de todos os setores (16/12/2026, BUG-1401):
  // só apareciam para quem era do setor dono do módulo.
  { tela: "Atendimento", caminho: "/atendimento", modulo: "atendimento", descricao: "As conversas do WhatsApp do escritório que estão com o seu setor." },
  { tela: "Arquivos", caminho: "/arquivos", modulo: "arquivos", descricao: "As pastas de cada empresa e do escritório, e o que fica compartilhado com o cliente no portal." },
  { tela: "Chamados", caminho: "/chamados", modulo: "helpdesk", descricao: "Pedir ajuda ou uma melhoria ao Tech e acompanhar o andamento." },
  { tela: "Repositório de senhas", caminho: "/apoio/senhas", modulo: "bpo_senhas", descricao: "No Apoio: as senhas do seu setor e as que outro setor compartilhou." },
  { tela: "Repositório de manuais", caminho: "/apoio/manuais", modulo: "bpo_manual", descricao: "No Apoio: os procedimentos que o escritório escreveu, por setor." },
  { tela: "Repositório de fluxos", caminho: "/apoio/fluxos", modulo: "bpo_fluxos", descricao: "No Apoio: os fluxos de trabalho do escritório, desenhados passo a passo." },
  { tela: "Academia", caminho: "/academia", modulo: "academia", descricao: "O desafio do dia, os testes e o ranking da equipe, no chapéu de formatura do topo." },
  { tela: "Agenda", caminho: "/agenda", descricao: "Os prazos dos seus setores no calendário e, para coordenadores, as reuniões." },
  // O mesmo nome do menu, em `menuGeral.ts`: "Espaços" até 14/10/2026 e "Quadros" até 25/11/2026 (melhoria-842).
  { tela: "Quadro de tarefas", caminho: CAMINHO_DOS_QUADROS, descricao: "As tarefas do setor, com as atividades em lista ou em kanban, organizadas em espaços e pastas." },
  { tela: "Notificações", caminho: "/notificacoes", descricao: "Tudo o que o sino avisou, para ler, arquivar e escolher o que aparece." },
  { tela: "Sua conta", caminho: "/configuracoes", descricao: "O seu perfil, a senha, a aparência e os avisos no celular e no navegador." },
  { tela: "Configurações", caminho: "/admin", soQuemConfigura: true, descricao: "O que vale para o escritório: usuários, setores e módulos, portal do cliente, integrações e IA." },
  { tela: "Busca", caminho: "Ctrl+K", descricao: "Acha qualquer tela, empresa ou colaborador pelo nome." },
  { tela: "Ajuda", caminho: "/ajuda", descricao: "Esta central: o que cada tela faz e os primeiros passos no Connect." },
];

/** Os setores do recorte — nunca do modelo. */
export function setoresDoEscopo(ctx: ContextoDaFerramenta): Set<string> {
  return new Set((ctx.escopo.setores ?? "").split(",").map((s) => s.trim()).filter(Boolean));
}

/**
 * Os módulos que a pessoa abre. Vêm prontos no recorte (`escopo.telas`); sem
 * eles, só pelos setores, como um funcionário deles.
 */
function modulosDoEscopo(ctx: ContextoDaFerramenta, estados: Parameters<typeof modulosQueAPessoaAbre>[0]["estados"]): Set<string> {
  if (ctx.escopo.telas !== undefined) return new Set(ctx.escopo.telas.split(",").filter(Boolean));
  return modulosQueAPessoaAbre({ quem: { role: "SECTOR_USER", sectors: [...setoresDoEscopo(ctx)] }, estados, chamados: ctx.escopo.chamado === "1" });
}

/** Tira as tags do HTML do editor e junta os espaços. */
export function textoDoHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** As palavras da busca: até 5, com 3 letras ou mais. */
export function palavrasDaBusca(termo: string): string[] {
  return [...new Set(termo.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 3))].slice(0, 5);
}

/** Um trecho em volta da primeira palavra encontrada. */
export function trechoEmVolta(texto: string, palavras: string[], tamanho = 600): string {
  const minusculo = texto.toLowerCase();
  const pos = palavras.map((p) => minusculo.indexOf(p)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const inicio = Math.max(0, pos - Math.floor(tamanho / 3));
  const trecho = texto.slice(inicio, inicio + tamanho);
  return `${inicio > 0 ? "…" : ""}${trecho}${inicio + tamanho < texto.length ? "…" : ""}`;
}

export const FERRAMENTAS_DE_AJUDA: Record<string, FerramentaRegistrada> = {
  listar_minhas_telas: {
    def: {
      nome: "listar_minhas_telas",
      descricao:
        "As telas do Connect que esta pessoa pode abrir: as gerais e, agrupadas pelo código do setor, as dos setores, cada uma com o link (nome e caminho) e para que serve. Use para dizer onde fica uma função.",
      parametros: SEM_PARAMETROS as unknown as Record<string, unknown>,
      natureza: "leitura",
    },
    executar: async (_args, ctx) => {
      const estados = await getTenantModuleStates(ctx.tenantId);
      const abre = modulosDoEscopo(ctx, estados);
      const gerais = telasGeraisDaPessoa(TELAS_GERAIS, { abre, configura: ctx.escopo.configura === "1" });
      // Cada tela com o link pronto ("[Contas a pagar](/pagar)"): a Ceci cita
      // a tela pelo nome e o chat desenha o link (13/10/2026).
      return {
        gerais: gerais.map((t) => ({ ...(t.caminho.startsWith("/") && !t.caminho.includes("{") ? { link: linkDaTela(t.tela, t.caminho) } : { tela: t.tela, caminho: t.caminho }), descricao: t.descricao })),
        // Só o link, que já traz o nome e o endereço, e as telas agrupadas pelo
        // setor (o código uma vez, não em cada tela): com os campos repetidos, a
        // lista de quem vê tudo passava do teto do resultado (20 mil caracteres)
        // e as últimas telas sumiam.
        doSetor: modulosDosSetores(estados, abre).reduce<Record<string, { link: string; descricao: string | null | undefined }[]>>((porSetor, m) => {
          (porSetor[m.sectorCode] ??= []).push({
            link: linkDaTela(m.label, getModuleRoute(m.code) ?? `/setor/${m.sectorCode}/${m.code}`),
            descricao: m.description,
          });
          return porSetor;
        }, {}),
      };
    },
  },

  buscar_na_ajuda: {
    def: {
      nome: "buscar_na_ajuda",
      descricao:
        "Procura nos artigos da central de Ajuda do Connect — o passo a passo de cada tela, com abas e botões. Use PRIMEIRO para \"onde fica\", \"onde gero\" e \"como faço\". Devolve as seções que mais combinam, com os passos, o link da tela e o link do artigo. Use palavras-chave ou o código do evento (ex.: 'transferência', 'horas extras', 'S-2399').",
      parametros: {
        type: "object",
        properties: { termo: { type: "string", description: "Palavras-chave ou código, ex.: 'término de sócio', '2399', 'conciliação extrato'" } },
        required: ["termo"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      const termo = typeof args.termo === "string" ? args.termo.trim() : "";
      if (!termo) throw new Error("Informe o que procurar, ex.: 'transferência' ou 'S-2399'.");
      // O mesmo recorte de listar_minhas_telas, da central /ajuda e do "?".
      const secoes = buscarNaAjuda(termo, leitorDeArtigos(modulosDoEscopo(ctx, await getTenantModuleStates(ctx.tenantId))));
      if (secoes.length === 0) return { secoes: [], aviso: "Nada nos artigos da Ajuda; tente outras palavras, buscar_nos_manuais ou listar_minhas_telas." };
      return {
        secoes: secoes.map((s) => ({
          tela: s.tela,
          secao: s.secao,
          passos: s.passos,
          // O link como a Ceci deve copiar: o chat desenha "[eSocial](/dp/esocial?gerar=S-2399)".
          linkDaTela: s.caminho ? linkDaTela(s.tela, s.caminho) : null,
          linkDoArtigo: linkDaTela(`Ajuda: ${s.tela}`, `/ajuda/${encodeURIComponent(s.artigo)}`),
        })),
      };
    },
  },

  buscar_nos_manuais: {
    def: {
      nome: "buscar_nos_manuais",
      descricao:
        "Procura nos manuais que o escritório escreveu (procedimentos, passo a passo). Devolve as páginas mais parecidas com um trecho. Use palavras-chave curtas; se não achar, tente sinônimos. Com termo \"\" (vazio), lista os manuais e as páginas que existem nos setores da pessoa — use para \"o que tem nos manuais\".",
      parametros: {
        type: "object",
        properties: { termo: { type: "string", description: "Palavras-chave, ex.: 'conciliação extrato'; \"\" para listar os manuais" } },
        required: ["termo"],
        additionalProperties: false,
      },
      natureza: "leitura",
    },
    executar: async (args, ctx) => {
      const termo = typeof args.termo === "string" ? args.termo.trim() : "";
      const setores = [...setoresDoEscopo(ctx)];
      if (setores.length === 0) return { paginas: [], aviso: "Nenhum setor no seu acesso." };
      if (!termo) {
        const manuais = await getPrisma().manualDocument.findMany({
          // E os compartilhados com um deles (16/12/2026, FUN-1369).
          where: { tenantId: ctx.tenantId, ...ondeNosSetores(setores) },
          orderBy: { title: "asc" },
          take: 50,
          select: { title: true, sectorCode: true, pages: { select: { title: true }, orderBy: { order: "asc" }, take: 20 } },
        });
        return { manuais: manuais.map((m) => ({ manual: m.title, setor: m.sectorCode, paginas: m.pages.map((pg) => pg.title) })) };
      }
      const palavras = palavrasDaBusca(termo);
      if (palavras.length === 0) throw new Error("Informe ao menos uma palavra com 3 letras ou mais, ou \"\" para listar os manuais.");

      // A collation do banco já ignora maiúscula e acento no `contains`.
      const candidatas = await getPrisma().manualPage.findMany({
        where: {
          tenantId: ctx.tenantId,
          document: ondeNosSetores(setores),
          OR: palavras.flatMap((p) => [{ title: { contains: p } }, { content: { contains: p } }]),
        },
        select: {
          title: true,
          content: true,
          document: { select: { title: true, sectorCode: true } },
        },
        take: 40,
      });

      const pontuadas = candidatas
        .map((c) => {
          const texto = textoDoHtml(c.content ?? "");
          const alvo = `${c.title} ${c.document.title} ${texto}`.toLowerCase();
          const pontos = palavras.filter((p) => alvo.includes(p)).length;
          return { c, texto, pontos };
        })
        .filter((x) => x.pontos > 0)
        .sort((a, b) => b.pontos - a.pontos)
        .slice(0, 5);

      return {
        paginas: pontuadas.map(({ c, texto }) => ({
          manual: c.document.title,
          pagina: c.title,
          setor: c.document.sectorCode,
          trecho: trechoEmVolta(texto, palavras),
        })),
      };
    },
  },
};
