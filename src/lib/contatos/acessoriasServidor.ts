/**
 * A importação dos contatos do Acessórias no servidor (16/12/2026, FUN-1372):
 * lê em segundo plano, para na prévia e grava depois de confirmada. O
 * Acessórias aceita 100 chamadas por minuto, e a fila do `acessoriasClient`
 * (uma a cada 700 ms) é comum a tudo o que o servidor pede a ele — não cabe na
 * resposta de uma tela.
 *
 * O estado mora em `ContactImport`, uma linha por importação, com reserva: a
 * passada que cai no meio é retomada pela seguinte, da página em que parou. A
 * gravação refaz o plano com o que está no banco, então repetir não duplica.
 *
 * Da prévia também se cadastram as empresas que só estão no Acessórias
 * (FUN-1388): a situação CADASTRANDO lê a ficha de cada uma, grava pela regra da
 * Nova empresa e volta para PREVIA, que refaz a conta.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { nomeExibicao } from "@/lib/companyName";
import { enderecoDe } from "@/lib/enderecoCurto";
import { cadastrarEmpresa } from "@/lib/empresas/cadastro";
import { consultarCnpjNaReceita } from "@/lib/empresas/consultaDoCnpj";
import { lerContabilistaPadrao } from "@/lib/empresas/contabilistaPadraoDb";
import { buscarEmpresa, conexaoDoEscritorio, ErroAcessorias, listarPaginaComContatos, type ConexaoAcessorias } from "@/lib/honorarios/servidor/acessoriasClient";
import { comOsDoBpo, empresaDaFicha, lerEmpresasLidas, planejarContatos, temOCampoDosContatos, type ContatoNoConnect, type EmpresaLida, type EmpresaNoConnect, type PlanoDosContatos } from "./acessorias";
import { cadastroDaFicha, ehFilial, empresasFora, inativaNoAcessorias, ordemDoCadastro, SITUACAO_PARADA, type EmpresasDaPrevia } from "./empresasDoAcessorias";

export type SituacaoDaImportacao = "LENDO" | "PREVIA" | "CADASTRANDO" | "GRAVANDO" | "CONCLUIDA" | "FALHOU" | "DESCARTADA";

/** As que ainda não terminaram: só uma por escritório. */
const ABERTAS: SituacaoDaImportacao[] = ["LENDO", "PREVIA", "CADASTRANDO", "GRAVANDO"];
const RODANDO: SituacaoDaImportacao[] = ["LENDO", "CADASTRANDO", "GRAVANDO"];
/** Uma reserva mais velha que isto é de uma passada que caiu. */
const RESERVA_MS = 5 * 60_000;
/** Até quanto tempo uma passada trabalha antes de devolver a vez. */
const ORCAMENTO_MS = 50_000;
const TENTATIVAS = 3;
/** Teto de segurança: 50 empresas por página dão 10 mil empresas. */
const PAGINAS_NO_MAXIMO = 200;
/** A prévia esquecida guarda nome e telefone de gente: sai depois deste prazo. */
const PREVIA_VALE_DIAS = 7;
const LOTE = 200;

export async function ultimaImportacao(tenantId: string) {
  return getPrisma().contactImport.findFirst({ where: { tenantId }, orderBy: { createdAt: "desc" } });
}

export async function iniciarImportacao(tenantId: string, userId: string): Promise<{ error: string } | { id: string }> {
  const conexao = await conexaoDoEscritorio(tenantId);
  if (!conexao.pronta) return { error: conexao.motivo };
  const prisma = getPrisma();
  // Duas pessoas clicando juntas: a trava na linha do escritório deixa uma só.
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
    const aberta = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contact_imports WHERE tenantId = ${tenantId} AND status IN ('LENDO', 'PREVIA', 'CADASTRANDO', 'GRAVANDO') LIMIT 1 FOR UPDATE`;
    if (aberta.length > 0) return { error: "Já existe uma importação aberta. Termine ou descarte essa antes de começar outra." };
    const nova = await tx.contactImport.create({ data: { tenantId, startedById: userId }, select: { id: true } });
    return { id: nova.id };
  });
}

type Ficha = { id: string; number: number; nome: string; situacao: string | null };

/**
 * O que o plano precisa do banco: as empresas pelo CNPJ e os contatos de hoje.
 * Só a ficha ativa (ou prospecto) recebe contato; a parada vai à parte, para a
 * tela dizer que ela já existe.
 */
async function retratoDoConnect(tenantId: string): Promise<{ empresas: Map<string, EmpresaNoConnect>; fichas: Map<string, Ficha>; contatos: ContatoNoConnect[] }> {
  const prisma = getPrisma();
  const [fichas, contatos] = await Promise.all([
    fichasPorCnpj(tenantId),
    prisma.contact.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, phone: true, companies: { select: { companyId: true } } } }),
  ]);
  return {
    empresas: new Map([...fichas].filter(([, f]) => f.situacao === null).map(([cnpj, f]) => [cnpj, { id: f.id, nome: f.nome }])),
    fichas,
    contatos: contatos.map((c) => ({ id: c.id, nome: c.name, email: c.email, telefone: c.phone, empresas: c.companies.map((v) => v.companyId) })),
  };
}

async function fichasPorCnpj(tenantId: string): Promise<Map<string, Ficha>> {
  const empresas = await getPrisma().company.findMany({
    where: { tenantId, cnpj: { not: null } },
    select: { id: true, number: true, cnpj: true, name: true, displayName: true, status: true },
  });
  return new Map(empresas.map((e) => [e.cnpj!.replace(/\D/g, ""), { id: e.id, number: e.number, nome: nomeExibicao(e), situacao: SITUACAO_PARADA[e.status] ?? null }]));
}

/** A prévia de uma importação parada em PREVIA, com o banco de agora e sem gravar: o plano dos contatos e as empresas que só estão lá. */
export async function previaDaImportacao(i: { tenantId: string; lidos: unknown }, opcoes: { comGenericos: boolean; comBpo?: boolean }): Promise<{ plano: PlanoDosContatos; empresas: EmpresasDaPrevia }> {
  const lidas = lerEmpresasLidas(i.lidos);
  const { empresas, fichas, contatos } = await retratoDoConnect(i.tenantId);
  const paradas = new Map([...fichas].flatMap(([cnpj, f]) => (f.situacao ? [[cnpj, { href: enderecoDe("empresa", f), situacao: f.situacao }] as const] : [])));
  return {
    plano: planejarContatos(lidas, empresas, contatos, opcoes),
    empresas: {
      fora: empresasFora(lidas, empresas, paradas),
      cadastradas: lidas.flatMap((e) => {
        const f = e.cadastro?.estado === "feito" ? fichas.get(e.cnpj) : undefined;
        return f ? [{ href: enderecoDe("empresa", f), nome: f.nome, nota: e.cadastro?.nota ?? null }] : [];
      }),
    },
  };
}

/**
 * Pede o cadastro das empresas marcadas. Só as que a leitura trouxe e que não
 * têm ficha nenhuma no Connect entram; o pedido e a troca de situação vão numa
 * gravação só, e o segundo clique não acha mais a prévia aberta.
 */
export async function pedirCadastroDasEmpresas(tenantId: string, userId: string, id: string, cnpjs: readonly string[]): Promise<{ error: string } | { pedidas: number }> {
  const prisma = getPrisma();
  const i = await prisma.contactImport.findFirst({ where: { id, tenantId, status: "PREVIA" }, select: { lidos: true, updatedAt: true } });
  const fechada = { error: "Esta prévia não está mais aberta. Recarregue a página." };
  if (!i) return fechada;
  const fichas = await fichasPorCnpj(tenantId);
  const marcadas = new Set(cnpjs);
  let pedidas = 0;
  const lidos = lerEmpresasLidas(i.lidos).map((e): EmpresaLida => {
    // O pedido que sobrou de uma tentativa que falhou não volta sozinho.
    if (!marcadas.has(e.cnpj) || fichas.has(e.cnpj)) return e.cadastro?.estado === "pedido" ? { ...e, cadastro: undefined } : e;
    pedidas++;
    return { ...e, cadastro: { estado: "pedido", por: userId } };
  });
  if (pedidas === 0) return { error: "Nenhuma das empresas marcadas pode ser cadastrada: elas já estão no Connect. Recarregue a página." };
  const r = await prisma.contactImport.updateMany({
    where: { id, tenantId, status: "PREVIA", updatedAt: i.updatedAt },
    data: { status: "CADASTRANDO", lidos: lidos as unknown as Prisma.InputJsonValue, tentativas: 0, erro: null, reservadaEm: null },
  });
  return r.count === 1 ? { pedidas } : fechada;
}

/** Quantas das pedidas ainda faltam, para a tela que acompanha. */
export function empresasNaFila(lidos: unknown): number {
  return lerEmpresasLidas(lidos).filter((e) => e.cadastro?.estado === "pedido").length;
}

/**
 * Confirma a prévia. A escolha de trazer os do BPO fica nos próprios contatos
 * lidos, que é o que a gravação lê.
 */
export async function confirmarImportacao(tenantId: string, id: string, opcoes: { comGenericos: boolean; comBpo: boolean }): Promise<boolean> {
  const prisma = getPrisma();
  const i = await prisma.contactImport.findFirst({ where: { id, tenantId, status: "PREVIA" }, select: { lidos: true, updatedAt: true } });
  if (!i) return false;
  const r = await prisma.contactImport.updateMany({
    where: { id, tenantId, status: "PREVIA", updatedAt: i.updatedAt },
    data: {
      status: "GRAVANDO",
      comGenericos: opcoes.comGenericos,
      tentativas: 0,
      reservadaEm: null,
      ...(opcoes.comBpo ? { lidos: comOsDoBpo(lerEmpresasLidas(i.lidos)) as unknown as Prisma.InputJsonValue } : {}),
    },
  });
  return r.count === 1;
}

/** Descarta a leitura ou a prévia. A que já está gravando vai até o fim. */
export async function descartarImportacao(tenantId: string, id: string): Promise<boolean> {
  const r = await getPrisma().contactImport.updateMany({
    where: { id, tenantId, status: { in: ["LENDO", "PREVIA"] } },
    data: { status: "DESCARTADA", lidos: Prisma.DbNull, finishedAt: new Date() },
  });
  return r.count === 1;
}

/** A frase que a tela mostra: a do Acessórias quando é dele, uma geral quando é nossa. */
function fraseDoErro(err: unknown): string {
  return (err instanceof ErroAcessorias ? err.message : "Não foi possível continuar a importação.").slice(0, 300);
}

/**
 * Uma passada: pega as importações que estão rodando e sem dono, e anda com
 * cada uma até o fim ou até o orçamento acabar. Devolve quantas pegou.
 */
export async function rodarImportacoesDeContatos(orcamentoMs: number = ORCAMENTO_MS): Promise<number> {
  const prisma = getPrisma();
  const fim = Date.now() + orcamentoMs;
  await prisma.contactImport.updateMany({
    where: { status: "PREVIA", updatedAt: { lt: new Date(Date.now() - PREVIA_VALE_DIAS * 86_400_000) } },
    data: { status: "DESCARTADA", lidos: Prisma.DbNull, finishedAt: new Date() },
  });

  const livres = () => ({ status: { in: RODANDO }, OR: [{ reservadaEm: null }, { reservadaEm: { lt: new Date(Date.now() - RESERVA_MS) } }] });
  const candidatas = await prisma.contactImport.findMany({ where: livres(), orderBy: { createdAt: "asc" }, take: 10, select: { id: true } });
  let pegas = 0;
  for (const { id } of candidatas) {
    if (Date.now() >= fim) break;
    const reserva = await prisma.contactImport.updateMany({ where: { id, ...livres() }, data: { reservadaEm: new Date() } });
    if (reserva.count === 0) continue;
    pegas++;
    const i = await prisma.contactImport.findUniqueOrThrow({ where: { id } });
    try {
      if (i.status === "LENDO") await ler(i, fim);
      else if (i.status === "CADASTRANDO") await cadastrar(i, fim);
      else await gravar(i);
    } catch (err) {
      console.error("[contatos/acessorias]", err instanceof Error ? err.name : "erro");
      const desistir = i.tentativas + 1 >= TENTATIVAS;
      await prisma.contactImport.updateMany({
        where: { id, status: i.status },
        data: {
          tentativas: { increment: 1 },
          reservadaEm: null,
          erro: fraseDoErro(err),
          // Cadastrar empresa que falha não joga fora a leitura: volta para a prévia.
          ...(desistir ? (i.status === "CADASTRANDO" ? { status: "PREVIA" } : { status: "FALHOU", lidos: Prisma.DbNull, finishedAt: new Date() }) : {}),
        },
      });
    }
  }
  return pegas;
}

type Importacao = NonNullable<Awaited<ReturnType<typeof ultimaImportacao>>>;

async function ler(i: Importacao, fim: number): Promise<void> {
  const prisma = getPrisma();
  const conexao = await conexaoDoEscritorio(i.tenantId);
  if (!conexao.pronta) throw new ErroAcessorias(conexao.motivo, null);

  const lidas = lerEmpresasLidas(i.lidos);
  const vistas = new Set(lidas.map((e) => e.cnpj));
  let pagina = i.pagina;
  let acabou = false;
  while (!acabou && Date.now() < fim) {
    const fichas = await listarPaginaComContatos(conexao.conexao, pagina);
    if (fichas.length > 0 && !fichas.some(temOCampoDosContatos)) {
      throw new ErroAcessorias("O Acessórias não devolveu os contatos na lista de empresas.", null);
    }
    const novas = fichas.map(empresaDaFicha).filter((e): e is EmpresaLida => e !== null && !vistas.has(e.cnpj));
    for (const e of novas) vistas.add(e.cnpj);
    lidas.push(...novas);
    // Página vazia é o fim. Página só de repetidas também: a API que ignora o
    // número da página devolveria a primeira para sempre.
    acabou = fichas.length === 0 || (novas.length === 0 && fichas.some((f) => empresaDaFicha(f) !== null)) || pagina >= PAGINAS_NO_MAXIMO;
    pagina++;
    const r = await prisma.contactImport.updateMany({
      where: { id: i.id, status: "LENDO" },
      data: {
        pagina,
        empresas: lidas.length,
        lidos: lidas as unknown as Prisma.InputJsonValue,
        tentativas: 0,
        erro: null,
        reservadaEm: acabou ? null : new Date(),
        ...(acabou ? { status: "PREVIA" } : {}),
      },
    });
    // Descartada no meio: para aqui, sem gravar nada por cima.
    if (r.count === 0) return;
  }
  if (!acabou) await prisma.contactImport.updateMany({ where: { id: i.id, status: "LENDO" }, data: { reservadaEm: null } });
}

/** Cadastra as empresas pedidas, uma a uma, e volta para a prévia. */
async function cadastrar(i: Importacao, fim: number): Promise<void> {
  const prisma = getPrisma();
  const conexao = await conexaoDoEscritorio(i.tenantId);
  if (!conexao.pronta) throw new ErroAcessorias(conexao.motivo, null);

  const lidas = lerEmpresasLidas(i.lidos);
  const pedidas = ordemDoCadastro(lidas.filter((e) => e.cadastro?.estado === "pedido"));
  const contabilista = pedidas.length > 0 ? await lerContabilistaPadrao(i.tenantId) : null;
  let restam = pedidas.length;
  for (const e of pedidas) {
    if (Date.now() >= fim) break;
    e.cadastro = await cadastrarUma(i, conexao.conexao, e, contabilista);
    restam--;
    const r = await prisma.contactImport.updateMany({
      where: { id: i.id, status: "CADASTRANDO" },
      data: { lidos: lidas as unknown as Prisma.InputJsonValue, tentativas: 0, erro: null, reservadaEm: new Date() },
    });
    if (r.count === 0) return;
  }
  await prisma.contactImport.updateMany({ where: { id: i.id, status: "CADASTRANDO" }, data: { reservadaEm: null, ...(restam === 0 ? { status: "PREVIA" } : {}) } });
}

/** Sem resposta, limite de chamadas ou erro do servidor deles: vale tentar de novo. O resto é desta empresa. */
const erroPassageiro = (err: unknown) => !(err instanceof ErroAcessorias) || err.status === null || err.status === 429 || err.status >= 500;

async function cadastrarUma(i: Importacao, conexao: ConexaoAcessorias, e: EmpresaLida, contabilista: Awaited<ReturnType<typeof lerContabilistaPadrao>> | null): Promise<NonNullable<EmpresaLida["cadastro"]>> {
  const erro = (nota: string) => ({ estado: "erro" as const, nota: nota.slice(0, 200) });
  // Lido a cada uma: a matriz pode ter acabado de entrar, e a passada que caiu
  // depois de gravar encontra aqui a empresa pronta.
  const fichas = await fichasPorCnpj(i.tenantId);
  if (fichas.has(e.cnpj)) return { estado: "feito" };

  const quem = e.cadastro?.por;
  if (!quem) return erro("Não ficou registrado quem pediu. Marque de novo.");

  let ficha: Record<string, unknown> | null;
  try {
    ficha = await buscarEmpresa(conexao, e.cnpj);
  } catch (err) {
    if (erroPassageiro(err)) throw err;
    return erro(fraseDoErro(err));
  }
  if (!ficha) return erro("O Acessórias não encontrou mais esta empresa.");
  if (inativaNoAcessorias(ficha)) return erro("Não está mais ativa no Acessórias.");

  const receita = await consultarCnpjNaReceita(e.cnpj);
  const matriz = ehFilial(e.cnpj) ? ([...fichas].find(([cnpj]) => cnpj.slice(0, 8) === e.cnpj.slice(0, 8) && !ehFilial(cnpj))?.[1] ?? null) : null;
  const data = cadastroDaFicha({ cnpj: e.cnpj, nome: e.nome, ficha, receita: receita?.campos ?? null, matrizId: matriz?.id ?? null });
  const r = await cadastrarEmpresa({ tenantId: i.tenantId, userId: quem, data: { ...data, ...contabilista }, origem: "Acessórias" });
  if ("error" in r) return erro(r.error);

  const notas = [
    ...(receita ? [] : ["a Receita não respondeu: complete o endereço"]),
    ...(receita?.situacao && receita.situacao !== "ATIVA" ? [`na Receita está ${receita.situacao.toLowerCase()}`] : []),
    ...(ehFilial(e.cnpj) && !matriz ? ["filial sem a matriz no Connect"] : []),
    ...(data.taxRegime ? [] : ["sem regime tributário"]),
  ];
  return { estado: "feito", ...(notas.length > 0 ? { nota: notas.join("; ") } : {}) };
}

async function gravar(i: Importacao): Promise<void> {
  const prisma = getPrisma();
  const { plano } = await previaDaImportacao(i, { comGenericos: i.comGenericos });
  const { tenantId } = i;

  for (let n = 0; n < plano.criar.length; n += LOTE) {
    const lote = plano.criar.slice(n, n + LOTE).map((c) => ({ ...c, id: randomUUID() }));
    await prisma.$transaction([
      prisma.contact.createMany({ data: lote.map((c) => ({ id: c.id, tenantId, name: c.nome, email: c.email, phone: c.telefone })) }),
      prisma.contactCompany.createMany({ data: lote.flatMap((c) => c.empresas.map((e) => ({ tenantId, contactId: c.id, companyId: e.id }))), skipDuplicates: true }),
      prisma.contactImport.update({ where: { id: i.id }, data: { criados: { increment: lote.length }, reservadaEm: new Date() } }),
    ]);
  }
  for (let n = 0; n < plano.ligar.length; n += LOTE) {
    const lote = plano.ligar.slice(n, n + LOTE);
    await prisma.$transaction([
      prisma.contactCompany.createMany({ data: lote.map((l) => ({ tenantId, contactId: l.contactId, companyId: l.empresa.id })), skipDuplicates: true }),
      prisma.contactImport.update({ where: { id: i.id }, data: { ligados: { increment: lote.length }, reservadaEm: new Date() } }),
    ]);
  }
  let completados = 0;
  for (const c of plano.completar) {
    // O filtro repete o "vazio": quem preencheu no meio tempo ganha.
    const email = c.email ? await prisma.contact.updateMany({ where: { id: c.contactId, tenantId, OR: [{ email: null }, { email: "" }] }, data: { email: c.email } }) : null;
    const telefone = c.telefone ? await prisma.contact.updateMany({ where: { id: c.contactId, tenantId, OR: [{ phone: null }, { phone: "" }] }, data: { phone: c.telefone } }) : null;
    if ((email?.count ?? 0) + (telefone?.count ?? 0) > 0) completados++;
  }

  const fim = await prisma.contactImport.update({
    where: { id: i.id },
    data: { status: "CONCLUIDA", lidos: Prisma.DbNull, completados: { increment: completados }, erro: null, reservadaEm: null, finishedAt: new Date() },
    select: { criados: true, ligados: true, completados: true },
  });
  // Quem começou está sempre na linha; a coluna é nula só por convenção das de autor.
  if (!i.startedById) return;
  await logAudit({
    tenantId,
    userId: i.startedById,
    action: "contact.importar",
    entityType: "ContactImport",
    entityId: i.id,
    metadata: { origem: "Acessórias", criados: fim.criados, ligados: fim.ligados, completados: fim.completados },
  });
}

export function importacaoRodando(status: string): boolean {
  return (RODANDO as string[]).includes(status);
}
export function importacaoAberta(status: string): boolean {
  return (ABERTAS as string[]).includes(status);
}
