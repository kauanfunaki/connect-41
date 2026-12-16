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
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { nomeExibicao } from "@/lib/companyName";
import { conexaoDoEscritorio, ErroAcessorias, listarPaginaComContatos } from "@/lib/honorarios/servidor/acessoriasClient";
import { empresaDaFicha, lerEmpresasLidas, planejarContatos, temOCampoDosContatos, type ContatoNoConnect, type EmpresaLida, type EmpresaNoConnect, type PlanoDosContatos } from "./acessorias";

export type SituacaoDaImportacao = "LENDO" | "PREVIA" | "GRAVANDO" | "CONCLUIDA" | "FALHOU" | "DESCARTADA";

/** As que ainda não terminaram: só uma por escritório. */
const ABERTAS: SituacaoDaImportacao[] = ["LENDO", "PREVIA", "GRAVANDO"];
const RODANDO: SituacaoDaImportacao[] = ["LENDO", "GRAVANDO"];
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
    const aberta = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contact_imports WHERE tenantId = ${tenantId} AND status IN ('LENDO', 'PREVIA', 'GRAVANDO') LIMIT 1 FOR UPDATE`;
    if (aberta.length > 0) return { error: "Já existe uma importação aberta. Termine ou descarte essa antes de começar outra." };
    const nova = await tx.contactImport.create({ data: { tenantId, startedById: userId }, select: { id: true } });
    return { id: nova.id };
  });
}

/** O que o plano precisa do banco: as empresas pelo CNPJ e os contatos de hoje. */
async function retratoDoConnect(tenantId: string): Promise<{ empresas: Map<string, EmpresaNoConnect>; contatos: ContatoNoConnect[] }> {
  const prisma = getPrisma();
  const [empresas, contatos] = await Promise.all([
    prisma.company.findMany({
      where: { tenantId, cnpj: { not: null }, status: { in: ["ACTIVE", "PROSPECT"] } },
      select: { id: true, cnpj: true, name: true, displayName: true },
    }),
    prisma.contact.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, phone: true, companies: { select: { companyId: true } } } }),
  ]);
  return {
    empresas: new Map(empresas.map((e) => [e.cnpj!.replace(/\D/g, ""), { id: e.id, nome: nomeExibicao(e) }])),
    contatos: contatos.map((c) => ({ id: c.id, nome: c.name, email: c.email, telefone: c.phone, empresas: c.companies.map((v) => v.companyId) })),
  };
}

async function planejar(tenantId: string, lidas: EmpresaLida[], comGenericos: boolean): Promise<PlanoDosContatos> {
  const { empresas, contatos } = await retratoDoConnect(tenantId);
  return planejarContatos(lidas, empresas, contatos, { comGenericos });
}

/** A prévia de uma importação parada em PREVIA: o plano com o banco de agora, sem gravar. */
export async function previaDaImportacao(i: { tenantId: string; lidos: unknown }, comGenericos: boolean): Promise<PlanoDosContatos> {
  return planejar(i.tenantId, lerEmpresasLidas(i.lidos), comGenericos);
}

export async function confirmarImportacao(tenantId: string, id: string, comGenericos: boolean): Promise<boolean> {
  const r = await getPrisma().contactImport.updateMany({ where: { id, tenantId, status: "PREVIA" }, data: { status: "GRAVANDO", comGenericos, tentativas: 0, reservadaEm: null } });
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
          ...(desistir ? { status: "FALHOU", lidos: Prisma.DbNull, finishedAt: new Date() } : {}),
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

async function gravar(i: Importacao): Promise<void> {
  const prisma = getPrisma();
  const plano = await planejar(i.tenantId, lerEmpresasLidas(i.lidos), i.comGenericos);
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
