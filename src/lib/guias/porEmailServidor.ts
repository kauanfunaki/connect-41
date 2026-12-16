// A guia ao cliente por e-mail, com o PDF anexo (16/12/2026, FUN-1373): o envio
// (por uma pessoa ou sozinho), o registro de cada tentativa e a passada do
// agendador. As regras estão em ./porEmail.ts e a fila da tela em ./filaDeEnvio.ts.
//
// Um envio não pode sair duas vezes nem sumir:
// - quem manda grava a tentativa ANTES, com `chaveAberta` única: dois cliques,
//   ou o agendador e uma pessoa, disputam a chave e só um segue;
// - com a chave na mão, a guia é lida de novo: paga, reemitida ou já enviada
//   nesse meio-tempo cancela a tentativa;
// - cada contato vira "enviando" antes do e-mail dele. Se o servidor cair ali, a
//   tentativa vai para "conferir" e ninguém reenvia sozinho.
//
// Sem `server-only` nem `auth/context`: o agendador dos alertas importa daqui.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { logAudit } from "@/lib/audit";
import { nomeExibicao } from "@/lib/companyName";
import { armazenamentoDoDrive } from "@/lib/drive/servidor";
import { paginasDoPdf } from "@/lib/contabil/textoDoPdf";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { saoPauloParts } from "@/lib/agenda";
import { sendGuiaAoClienteEmail, temSmtpConfigurado } from "@/lib/email/sendMail";
import {
  chaveDaReemissao,
  destinatariosDaGuia,
  ENVIO_PRESO_MIN,
  ESPERA_DO_AUTOMATICO_MIN,
  impedimentoDoEnvio,
  JANELA_DO_AUTOMATICO_H,
  nomeDoAnexo,
  pdfDeOutraEmpresa,
  saidaAutomatica,
  situacaoDoEnvio,
  type Destinatario,
  type SituacaoDoDestinatario,
  type SituacaoDoEnvio,
} from "./porEmail";

const MINUTO = 60_000;
/** Quantas guias o agendador manda por passada e por escritório: o resto fica para a próxima. */
export const POR_PASSADA = 40;
/** O PDF da guia é pequeno; acima disto, o servidor de e-mail do outro lado costuma recusar. */
export const MAIOR_ANEXO = 15 * 1024 * 1024;

/** O envio publicado pelo portal já levou a guia: ela não entra na fila do e-mail. */
export const SEM_ENVIO_PELO_PORTAL = { OR: [{ clientDocumentId: null }, { clientDocument: { status: { not: "PUBLISHED" } } }] } as const satisfies Prisma.GuiaWhereInput;

export const CAMPOS_DA_GUIA = {
  id: true,
  companyId: true,
  tipo: true,
  descricao: true,
  competencia: true,
  vencimento: true,
  validoAte: true,
  valor: true,
  pagaEm: true,
  enviadaPorEmailEm: true,
  driveFileId: true,
  createdAt: true,
  company: { select: { id: true, tenantId: true, name: true, displayName: true, cnpj: true, guiasPorEmailDesde: true } },
  driveFile: { select: { tenantId: true, storageKey: true, mimeType: true, sizeBytes: true, deletedAt: true, folder: { select: { companyId: true } } } },
} as const satisfies Prisma.GuiaSelect;
export type LinhaDaGuia = Prisma.GuiaGetPayload<{ select: typeof CAMPOS_DA_GUIA }>;

/** O PDF é desta empresa e deste escritório, e não está na lixeira. */
export function pdfDaGuia(tenantId: string, g: LinhaDaGuia): { storageKey: string } | null {
  const f = g.driveFile;
  if (!f || f.deletedAt || f.tenantId !== tenantId || f.folder.companyId !== g.companyId) return null;
  return f.mimeType === "application/pdf" && f.sizeBytes <= MAIOR_ANEXO ? f : null;
}

/** Os contatos "Recebe guias" de cada empresa. */
export async function contatosQueRecebem(tenantId: string, empresas: readonly string[]): Promise<Map<string, Destinatario[]>> {
  if (empresas.length === 0) return new Map();
  const vinculos = await getPrisma().contactCompany.findMany({
    where: { tenantId, companyId: { in: [...empresas] }, roles: { contains: "recebe_guias" }, contact: { tenantId, active: true } },
    select: { companyId: true, roles: true, contact: { select: { id: true, name: true, email: true, active: true } } },
  });
  const porEmpresa = new Map<string, typeof vinculos>();
  for (const v of vinculos) porEmpresa.set(v.companyId, [...(porEmpresa.get(v.companyId) ?? []), v]);
  return new Map([...porEmpresa].map(([id, vs]) => [id, destinatariosDaGuia(vs)]));
}

/** As guias que têm outra mais nova no lugar. */
export async function guiasTrocadas(
  tenantId: string,
  guias: readonly Pick<LinhaDaGuia, "id" | "companyId" | "tipo" | "competencia" | "descricao" | "createdAt">[]
): Promise<Set<string>> {
  const comChave = guias.filter((g) => chaveDaReemissao(g));
  if (comChave.length === 0) return new Set();
  const irmas = await getPrisma().guia.findMany({
    where: {
      tenantId,
      companyId: { in: [...new Set(comChave.map((g) => g.companyId))] },
      competencia: { in: [...new Set(comChave.map((g) => g.competencia!))] },
      tipo: { in: [...new Set(comChave.map((g) => g.tipo))] },
    },
    select: { companyId: true, tipo: true, competencia: true, descricao: true, createdAt: true },
  });
  const maisNova = new Map<string, number>();
  for (const i of irmas) {
    const chave = `${i.companyId}|${chaveDaReemissao(i)}`;
    maisNova.set(chave, Math.max(maisNova.get(chave) ?? 0, i.createdAt.getTime()));
  }
  return new Set(comChave.filter((g) => (maisNova.get(`${g.companyId}|${chaveDaReemissao(g)}`) ?? 0) > g.createdAt.getTime()).map((g) => g.id));
}

/** A última tentativa de cada guia. */
export async function ultimosEnvios(guiaIds: readonly string[]): Promise<Map<string, { id: string; situacao: string }>> {
  if (guiaIds.length === 0) return new Map();
  // Em ordem crescente, o último do mapa é o mais novo. (`take: 1` aninhado leria tudo do mesmo jeito.)
  const envios = await getPrisma().guiaEnvio.findMany({
    where: { guiaId: { in: [...guiaIds] } },
    orderBy: [{ iniciadoEm: "asc" }, { id: "asc" }],
    select: { id: true, guiaId: true, situacao: true },
  });
  return new Map(envios.map((e) => [e.guiaId, e]));
}

// ─── O envio ─────────────────────────────────────────────────────────────────

export type ResultadoDoEnvio =
  | { ok: true; situacao: "ENVIADO" | "PARCIAL"; enviados: number; total: number; aviso: string | null }
  /** `confirmar`: só falta a pessoa dizer que conferiu o PDF. */
  | { ok: false; erro: string; confirmar?: boolean };

export type PedidoDeEnvio = {
  tenantId: string;
  guiaId: string;
  /** Nulo = o automático. */
  userId: string | null;
  escopo?: Prisma.CompanyWhereInput;
  /**
   * Mandar de novo: o id da última tentativa que a pessoa viu na tela. Sem ele,
   * guia já enviada (ou sem resposta) é recusada; com um id velho, também — foi
   * outra pessoa, ou o segundo clique.
   */
  reenvioDe?: string | null;
  /** No reenvio: só para quem ainda não recebeu. */
  soQuemFalta?: boolean;
  /** A pessoa abriu o PDF e confirmou, depois do aviso de CNPJ diferente. */
  pdfConferido?: boolean;
  agora?: Date;
};

/** O que os testes trocam: o e-mail e a leitura do PDF. */
export type DependenciasDoEnvio = {
  enviarEmail: typeof sendGuiaAoClienteEmail;
  temSmtp: typeof temSmtpConfigurado;
  lerPdf: (storageKey: string) => Promise<Buffer | null>;
  textoDoPdf: (bytes: Buffer) => Promise<string>;
};
const DEPENDENCIAS: DependenciasDoEnvio = {
  enviarEmail: sendGuiaAoClienteEmail,
  temSmtp: temSmtpConfigurado,
  lerPdf: async (chave) => {
    const b = await armazenamentoDoDrive.lerAnexo(chave);
    return b ? Buffer.from(b) : null;
  },
  // PDF sem texto ou que o leitor não abre: sem CNPJ para comparar.
  textoDoPdf: async (bytes) => (await paginasDoPdf(new Uint8Array(bytes)).catch(() => [])).join("\n"),
};

const JA_FOI = "Esta guia já foi enviada, ou outra pessoa está enviando agora. Atualize a tela.";
const PDF_SUSPEITO = "O PDF cita um CNPJ que não é desta empresa. Abra o PDF e confira antes de enviar.";

export async function enviarGuiaPorEmail(p: PedidoDeEnvio, deps: DependenciasDoEnvio = DEPENDENCIAS): Promise<ResultadoDoEnvio> {
  const prisma = getPrisma();
  const agora = p.agora ?? new Date();
  const automatico = p.userId === null;
  const ler = () => prisma.guia.findFirst({ where: { id: p.guiaId, tenantId: p.tenantId, company: p.escopo ?? {} }, select: CAMPOS_DA_GUIA });

  const guia = await ler();
  if (!guia || guia.company.tenantId !== p.tenantId) return { ok: false, erro: "Guia não encontrada." };
  const impedimentoDe = async (g: LinhaDaGuia) =>
    impedimentoDoEnvio({ ...g, temPdf: !!pdfDaGuia(p.tenantId, g), trocada: (await guiasTrocadas(p.tenantId, [g])).has(g.id) }, saoPauloParts(agora).dateKey);
  const impedimento = await impedimentoDe(guia);
  if (impedimento) return { ok: false, erro: impedimento };

  const ultimo = (await ultimosEnvios([guia.id])).get(guia.id);
  if (ultimo?.situacao === "ENVIANDO") return { ok: false, erro: JA_FOI };
  const pedeReenvio = !!guia.enviadaPorEmailEm || ultimo?.situacao === "CONFERIR";
  if ((pedeReenvio || p.reenvioDe) && (!ultimo || p.reenvioDe !== ultimo.id)) return { ok: false, erro: JA_FOI };

  let para = (await contatosQueRecebem(p.tenantId, [guia.companyId])).get(guia.companyId) ?? [];
  if (para.length === 0) return { ok: false, erro: "A empresa não tem contato com o papel “Recebe guias” e e-mail." };
  if (p.soQuemFalta) {
    const receberam = await prisma.guiaEnvioDestinatario.findMany({ where: { envio: { guiaId: guia.id }, situacao: "ENVIADO" }, select: { email: true } });
    const ja = new Set(receberam.map((r) => r.email.toLowerCase()));
    para = para.filter((d) => !ja.has(d.email.toLowerCase()));
    if (para.length === 0) return { ok: false, erro: "Todos os contatos de hoje já receberam esta guia." };
  }
  if (!(await deps.temSmtp(p.tenantId))) return { ok: false, erro: "O escritório não tem servidor de e-mail configurado." };

  const pdf = await deps.lerPdf(pdfDaGuia(p.tenantId, guia)!.storageKey);
  if (!pdf || pdf.subarray(0, 1024).indexOf("%PDF-") < 0) return { ok: false, erro: "O PDF da guia não abriu: confira o arquivo nos Arquivos da empresa." };
  const suspeito = !p.pdfConferido && pdfDeOutraEmpresa(await deps.textoDoPdf(pdf), guia.company.cnpj);
  if (suspeito && !automatico) return { ok: false, confirmar: true, erro: PDF_SUSPEITO };

  const substitui = await substituiOutra(p.tenantId, guia);
  let envioId: string;
  try {
    const e = await prisma.guiaEnvio.create({
      data: {
        tenantId: p.tenantId,
        guiaId: guia.id,
        situacao: "ENVIANDO",
        automatico,
        chaveAberta: guia.id,
        chaveAutomatica: automatico ? guia.id : null,
        substitui,
        feitoPorId: p.userId,
        iniciadoEm: new Date(),
        destinatarios: { create: para.map((d) => ({ contatoId: d.contatoId, nome: d.nome, email: d.email })) },
      },
      select: { id: true },
    });
    envioId = e.id;
  } catch (err) {
    if (isPrismaUniqueError(err)) return { ok: false, erro: JA_FOI };
    throw err;
  }
  const encerrar = (situacao: SituacaoDoEnvio, motivo: string | null) =>
    prisma.guiaEnvio.updateMany({ where: { id: envioId }, data: { situacao, motivo, chaveAberta: null, concluidoEm: new Date() } });

  // O automático não tem a quem perguntar: o PDF suspeito espera uma pessoa.
  if (suspeito) {
    await prisma.guiaEnvioDestinatario.updateMany({ where: { envioId }, data: { situacao: "FALHOU" } });
    await encerrar("FALHOU", PDF_SUSPEITO);
    return { ok: false, erro: PDF_SUSPEITO };
  }

  // Com a chave na mão, tudo de novo: o que mudou desde a primeira leitura cancela.
  const atual = await ler();
  const anterior = await prisma.guiaEnvio.findFirst({ where: { guiaId: guia.id, id: { not: envioId } }, orderBy: [{ iniciadoEm: "desc" }, { id: "desc" }], select: { id: true } });
  const mudou =
    !atual ||
    atual.driveFileId !== guia.driveFileId ||
    atual.enviadaPorEmailEm?.getTime() !== guia.enviadaPorEmailEm?.getTime() ||
    (anterior?.id ?? null) !== (ultimo?.id ?? null) ||
    (automatico && !atual.company.guiasPorEmailDesde) ||
    !!(await impedimentoDe(atual));
  if (mudou) {
    await prisma.guiaEnvioDestinatario.updateMany({ where: { envioId }, data: { situacao: "FALHOU" } });
    await encerrar("CANCELADO", "A guia mudou antes de o e-mail sair.");
    return { ok: false, erro: "A guia mudou enquanto o envio começava. Atualize a tela e confira." };
  }

  const anexo = { nome: nomeDoAnexo(guia.descricao, nomeExibicao(guia.company)), conteudo: pdf };
  const linhas = await prisma.guiaEnvioDestinatario.findMany({ where: { envioId }, orderBy: { nome: "asc" } });
  const situacoes: SituacaoDoDestinatario[] = [];
  let motivo: string | null = null;
  let parou = false;
  for (const d of linhas) {
    if (parou) {
      // O servidor caiu no contato anterior: este não chegou a sair.
      await prisma.guiaEnvioDestinatario.updateMany({ where: { id: d.id }, data: { situacao: "FALHOU", motivo: "Não chegou a sair." } });
      situacoes.push("FALHOU");
      continue;
    }
    await prisma.guiaEnvioDestinatario.updateMany({ where: { id: d.id }, data: { situacao: "ENVIANDO" } });
    const r = await deps.enviarEmail({
      tenantId: p.tenantId,
      para: { nome: d.nome, email: d.email },
      empresaNome: nomeExibicao(guia.company),
      descricao: guia.descricao,
      valorCentavos: guia.valor === null ? null : centavosDeDecimal(guia.valor),
      vencimento: guia.vencimento,
      validoAte: guia.validoAte,
      substitui,
      anexo,
    });
    await prisma.guiaEnvioDestinatario.updateMany({
      where: { id: d.id },
      data: { situacao: r.situacao, motivo: r.motivo?.slice(0, 255) ?? null, enviadoEm: r.situacao === "ENVIADO" ? new Date() : null },
    });
    situacoes.push(r.situacao);
    if (r.situacao !== "ENVIADO") motivo = (r.motivo ?? "O e-mail não saiu.").slice(0, 255);
    parou = r.situacao === "FALHOU" || r.situacao === "CONFERIR";
  }

  const situacao = situacaoDoEnvio(situacoes);
  const enviados = situacoes.filter((s) => s === "ENVIADO").length;
  if (enviados > 0) await prisma.guia.updateMany({ where: { id: guia.id, tenantId: p.tenantId }, data: { enviadaPorEmailEm: new Date() } });
  await encerrar(situacao, motivo);
  const trilha = {
    tenantId: p.tenantId,
    action: "autorizacoes.guia_por_email",
    entityType: "Guia",
    entityId: guia.id,
    metadata: { companyId: guia.companyId, guia: guia.descricao, situacao, enviados, destinatarios: linhas.map((d) => d.email), reenvio: !!p.reenvioDe },
    ok: enviados > 0,
  };
  await logAudit(p.userId ? { ...trilha, userId: p.userId } : { ...trilha, rotina: "guiasPorEmail" });

  if (situacao === "ENVIADO" || situacao === "PARCIAL") {
    return { ok: true, situacao, enviados, total: linhas.length, aviso: situacao === "PARCIAL" ? `Foi para ${enviados} de ${linhas.length} contatos. ${motivo}` : null };
  }
  return { ok: false, erro: situacao === "CONFERIR" ? `${motivo} A guia está em “A conferir”.` : (motivo ?? "O e-mail não saiu.") };
}

/** Esta guia entra no lugar de outra que o cliente já recebeu, por e-mail ou pelo portal. */
async function substituiOutra(tenantId: string, g: LinhaDaGuia): Promise<boolean> {
  const chave = chaveDaReemissao(g);
  if (!chave) return false;
  const anteriores = await getPrisma().guia.findMany({
    where: {
      tenantId,
      companyId: g.companyId,
      tipo: g.tipo,
      competencia: g.competencia,
      id: { not: g.id },
      createdAt: { lt: g.createdAt },
      OR: [{ enviadaPorEmailEm: { not: null } }, { clientDocument: { status: "PUBLISHED" } }],
    },
    select: { tipo: true, competencia: true, descricao: true },
  });
  return anteriores.some((a) => chaveDaReemissao(a) === chave);
}

// ─── Cancelar, conferir e ligar ──────────────────────────────────────────────

export type Feito = { ok: true } | { ok: false; erro: string };

/** "Cancelar envio": gasta a vez automática da guia. Ela continua na fila, para uma pessoa mandar quando quiser. */
export async function cancelarEnvioAutomatico(p: { tenantId: string; userId: string; guiaId: string; escopo?: Prisma.CompanyWhereInput }): Promise<Feito> {
  const prisma = getPrisma();
  const guia = await prisma.guia.findFirst({ where: { id: p.guiaId, tenantId: p.tenantId, company: p.escopo ?? {} }, select: { id: true, companyId: true, descricao: true } });
  if (!guia) return { ok: false, erro: "Guia não encontrada." };
  const agora = new Date();
  try {
    await prisma.guiaEnvio.create({
      data: {
        tenantId: p.tenantId,
        guiaId: guia.id,
        situacao: "CANCELADO",
        automatico: true,
        chaveAutomatica: guia.id,
        motivo: "Cancelado antes de sair.",
        feitoPorId: p.userId,
        iniciadoEm: agora,
        concluidoEm: agora,
      },
    });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { ok: false, erro: "O envio automático desta guia já saiu ou já foi cancelado. Atualize a tela." };
    throw err;
  }
  await logAudit({
    tenantId: p.tenantId,
    userId: p.userId,
    action: "autorizacoes.guia_por_email_cancelada",
    entityType: "Guia",
    entityId: guia.id,
    metadata: { companyId: guia.companyId, guia: guia.descricao },
  });
  return { ok: true };
}

/** "Já chegou": a tentativa sem resposta que a pessoa confirmou com o cliente. */
export async function confirmarQueChegou(p: { tenantId: string; userId: string; envioId: string; escopo?: Prisma.CompanyWhereInput }): Promise<Feito> {
  const prisma = getPrisma();
  const envio = await prisma.guiaEnvio.findFirst({
    where: { id: p.envioId, tenantId: p.tenantId, situacao: "CONFERIR", guia: { company: p.escopo ?? {} } },
    select: { id: true, guiaId: true, iniciadoEm: true, destinatarios: { select: { situacao: true } }, guia: { select: { companyId: true, descricao: true, enviadaPorEmailEm: true } } },
  });
  if (!envio) return { ok: false, erro: "Este envio já foi resolvido. Atualize a tela." };
  // Quem não chegou a sair continua sem receber: o envio fica em parte.
  const situacao = situacaoDoEnvio(envio.destinatarios.map((d) => (d.situacao === "CONFERIR" ? "ENVIADO" : (d.situacao as SituacaoDoDestinatario))));
  await prisma.$transaction([
    prisma.guiaEnvio.updateMany({ where: { id: envio.id, situacao: "CONFERIR" }, data: { situacao, motivo: "Confirmado com o cliente.", concluidoEm: new Date() } }),
    prisma.guiaEnvioDestinatario.updateMany({ where: { envioId: envio.id, situacao: "CONFERIR" }, data: { situacao: "ENVIADO", motivo: "Confirmado com o cliente.", enviadoEm: envio.iniciadoEm } }),
    prisma.guia.updateMany({ where: { id: envio.guiaId, tenantId: p.tenantId }, data: { enviadaPorEmailEm: envio.guia.enviadaPorEmailEm ?? envio.iniciadoEm } }),
  ]);
  await logAudit({
    tenantId: p.tenantId,
    userId: p.userId,
    action: "autorizacoes.guia_por_email_confirmada",
    entityType: "Guia",
    entityId: envio.guiaId,
    metadata: { companyId: envio.guia.companyId, guia: envio.guia.descricao },
  });
  return { ok: true };
}

export type EmpresaNoAutomatico = { id: string; nome: string; desde: Date; contatos: number };

/** As empresas que mandam as guias sozinhas, com quantos contatos recebem. */
export async function empresasNoAutomatico(tenantId: string, escopo: Prisma.CompanyWhereInput = {}): Promise<EmpresaNoAutomatico[]> {
  const es = await getPrisma().company.findMany({
    where: { AND: [escopo, { tenantId, guiasPorEmailDesde: { not: null } }] },
    select: { id: true, name: true, displayName: true, guiasPorEmailDesde: true },
  });
  const contatos = await contatosQueRecebem(tenantId, es.map((e) => e.id));
  return es
    .map((e) => ({ id: e.id, nome: nomeExibicao(e), desde: e.guiasPorEmailDesde!, contatos: (contatos.get(e.id) ?? []).length }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * Liga ou desliga o automático da empresa. Ligar grava a hora: só a guia criada
 * dali em diante sai sozinha. Exige um contato que receba, para o automático não
 * nascer mudo.
 */
export async function definirAutomatico(p: { tenantId: string; userId: string; companyId: string; ligar: boolean; escopo?: Prisma.CompanyWhereInput }): Promise<Feito> {
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { AND: [p.escopo ?? {}, { id: p.companyId, tenantId: p.tenantId }] }, select: { id: true, guiasPorEmailDesde: true } });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };
  if (p.ligar === !!empresa.guiasPorEmailDesde) return { ok: true };
  if (p.ligar && !(await contatosQueRecebem(p.tenantId, [empresa.id])).get(empresa.id)?.length) {
    return { ok: false, erro: "Marque antes, em Contatos, quem desta empresa “Recebe guias”, com o e-mail." };
  }
  await prisma.company.updateMany({ where: { id: empresa.id, tenantId: p.tenantId }, data: { guiasPorEmailDesde: p.ligar ? new Date() : null } });
  await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "autorizacoes.guias_automaticas", entityType: "Company", entityId: empresa.id, metadata: { ligado: p.ligar } });
  return { ok: true };
}

// ─── A passada do agendador ──────────────────────────────────────────────────

/**
 * Os envios que ficaram "enviando" (o servidor caiu no meio) vão para
 * conferência: o contato que estava na vez pode ter recebido, os seguintes não.
 */
export async function soltarEnviosPresos(tenantId: string, agora = new Date()): Promise<number> {
  const prisma = getPrisma();
  const presos = await prisma.guiaEnvio.findMany({
    where: { tenantId, situacao: "ENVIANDO", iniciadoEm: { lt: new Date(agora.getTime() - ENVIO_PRESO_MIN * MINUTO) } },
    select: { id: true, guiaId: true, iniciadoEm: true, destinatarios: { select: { situacao: true } } },
  });
  for (const e of presos) {
    await prisma.guiaEnvioDestinatario.updateMany({ where: { envioId: e.id, situacao: "PENDENTE" }, data: { situacao: "FALHOU", motivo: "Não chegou a sair." } });
    await prisma.guiaEnvioDestinatario.updateMany({ where: { envioId: e.id, situacao: "ENVIANDO" }, data: { situacao: "CONFERIR", motivo: "O Connect parou no meio do envio." } });
    const situacao = situacaoDoEnvio(e.destinatarios.map((d) => (d.situacao === "PENDENTE" ? "FALHOU" : (d.situacao as SituacaoDoDestinatario))));
    if (e.destinatarios.some((d) => d.situacao === "ENVIADO")) {
      await prisma.guia.updateMany({ where: { id: e.guiaId, tenantId, enviadaPorEmailEm: null }, data: { enviadaPorEmailEm: e.iniciadoEm } });
    }
    await prisma.guiaEnvio.updateMany({
      where: { id: e.id, situacao: "ENVIANDO" },
      data: { situacao, chaveAberta: null, concluidoEm: agora, motivo: situacao === "ENVIADO" ? null : "O Connect parou no meio do envio." },
    });
  }
  return presos.length;
}

/** As guias automáticas na vez: 15 minutos depois de criadas, sem tentativa nenhuma antes. */
export async function enviarGuiasAutomaticas(
  tenantId: string,
  agora = new Date(),
  deps: DependenciasDoEnvio = DEPENDENCIAS
): Promise<{ enviadas: number; aConferir: number }> {
  let aConferir = await soltarEnviosPresos(tenantId, agora);
  const candidatas = await getPrisma().guia.findMany({
    where: {
      tenantId,
      pagaEm: null,
      enviadaPorEmailEm: null,
      createdAt: { gte: new Date(agora.getTime() - JANELA_DO_AUTOMATICO_H * 60 * MINUTO), lte: new Date(agora.getTime() - ESPERA_DO_AUTOMATICO_MIN * MINUTO) },
      company: { guiasPorEmailDesde: { not: null } },
      enviosPorEmail: { none: {} },
      ...SEM_ENVIO_PELO_PORTAL,
    },
    select: CAMPOS_DA_GUIA,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  // Sem servidor de e-mail, a vez da guia não é gasta: ela espera na fila.
  if (candidatas.length === 0 || !(await deps.temSmtp(tenantId))) return { enviadas: 0, aConferir };

  let enviadas = 0;
  let tentadas = 0;
  for (const g of candidatas) {
    if (tentadas >= POR_PASSADA) break;
    if (!saidaAutomatica(g.createdAt, g.company.guiasPorEmailDesde, agora)) continue;
    const r = await enviarGuiaPorEmail({ tenantId, guiaId: g.id, userId: null, agora }, deps);
    if (r.ok) {
      tentadas++;
      enviadas++;
      if (r.situacao === "PARCIAL") aConferir++;
      continue;
    }
    // Sem tentativa gravada, foi uma trava (sem contato, vencida): não gasta a passada.
    const tentativa = (await ultimosEnvios([g.id])).get(g.id);
    if (!tentativa) continue;
    tentadas++;
    if (tentativa.situacao === "FALHOU" || tentativa.situacao === "CONFERIR") aConferir++;
  }
  return { enviadas, aConferir };
}
