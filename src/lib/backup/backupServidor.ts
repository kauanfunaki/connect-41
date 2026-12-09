// O backup da plataforma no servidor (09/12/2026, FUN-1296): a chave do
// serviço, o relatório, os pedidos e a leitura da tela. A regra pura está em
// `regras.ts`, `relatorio.ts` e `manual.ts` — componente do navegador importa
// de lá, nunca daqui (este arquivo usa o Prisma).
//
// O jeito é o dos robôs do Orquestrador e do agente do SPED (src/lib/robo/):
// quem está atrás busca o trabalho com uma chave própria, guardada só pelo
// SHA-256, e o Connect nunca alcança a máquina. Aqui a chave é uma só, da
// plataforma, e só sabe duas coisas: mandar relatório e pegar pedido.

import { createHash, randomBytes } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { logAudit } from "@/lib/audit";
import { notifyUser } from "@/lib/notifications";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { PREFIXO_DA_CHAVE, chaveDoCabecalho, pistaDaChave, type CopiaLida, type RelatorioLido } from "./relatorio";
import { PRAZO_DO_PEDIDO_MS, type TipoDePedido } from "./regras";

export class ErroDoBackup extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** A chave é uma linha só. */
export const ID_DA_CHAVE = "servico";

export const hashDaChave = (chave: string) => createHash("sha256").update(chave).digest("hex");

export function gerarChave(): string {
  return `${PREFIXO_DA_CHAVE}${randomBytes(32).toString("hex")}`;
}

export type ServicoAutenticado = { tenantDaAuditoria: string };

/**
 * Confere a chave do cabeçalho `Authorization: Bearer bkp_…` pelo resumo e
 * anota o contato (é o "último sinal" do serviço na tela). Chave errada,
 * revogada ou que nunca existiu: 401, sem dizer qual.
 */
export async function autenticarServico(request: Request): Promise<ServicoAutenticado> {
  const chave = chaveDoCabecalho(request.headers.get("authorization"));
  if (!chave) throw new ErroDoBackup("Chave do serviço de backup inválida.", 401);
  const db = getPrisma();
  const tokenHash = hashDaChave(chave);
  const linha = await db.backupChaveDoServico.findUnique({ where: { tokenHash }, select: { id: true, tenantDaAuditoria: true } });
  if (!linha) throw new ErroDoBackup("Chave do serviço de backup inválida.", 401);
  await db.backupChaveDoServico.updateMany({ where: { id: linha.id, tokenHash }, data: { ultimoContatoEm: new Date() } });
  return { tenantDaAuditoria: linha.tenantDaAuditoria };
}

const bigOuNull = (v: number | null) => (v === null ? null : BigInt(Math.round(v)));

/**
 * A lista de cópias é a do repositório agora: a que saiu pela retenção sai
 * daqui também, e a nova entra. Cópia não muda depois de tirada, então a que
 * já existe fica como está.
 */
async function atualizarCopias(copias: readonly CopiaLida[]): Promise<void> {
  const db = getPrisma();
  const ids = copias.map((c) => c.id);
  await db.$transaction([
    db.backupCopia.deleteMany({ where: ids.length ? { id: { notIn: ids } } : {} }),
    db.backupCopia.createMany({
      data: copias.map((c) => ({
        id: c.id,
        codigo: c.codigo,
        rodada: c.rodada,
        parte: c.parte,
        tiradaEm: c.tiradaEm,
        tamanho: bigOuNull(c.tamanho),
        novo: bigOuNull(c.novo),
        caminhos: c.caminhos.length ? c.caminhos : undefined,
      })),
      skipDuplicates: true,
    }),
  ]);
}

const QUANDO = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);

/**
 * O sino dos Super Admins (escolha 4.2): falha de backup ou de teste. Cada um
 * no próprio escritório. O silêncio (o serviço parou) quem avisa é o
 * Healthchecks, de fora: com o Connect fora do ar, o sino também estaria.
 */
async function avisarSuperAdmins(lido: RelatorioLido): Promise<void> {
  const db = getPrisma();
  const admins = await db.user.findMany({ where: { role: "SUPER_ADMIN", active: true, technical: false }, select: { id: true, tenantId: true } });
  const oque = lido.tipo === "backup" ? `A cópia de ${QUANDO(lido.terminadaEm)} falhou` : `O teste de restauração de ${QUANDO(lido.terminadaEm)} falhou`;
  const mensagem = `${oque}${lido.motivo ? `: ${lido.motivo}` : "."}`;
  for (const a of admins) {
    await notifyUser(a.id, { tenantId: a.tenantId, type: "BACKUP_FALHOU", message: mensagem }).catch((err) => {
      console.error("[backup] aviso de falha", err instanceof Error ? err.name : "erro");
    });
  }
}

export type ResultadoDoRelatorio = { ok: true; repetido: boolean };

/** Grava a rodada, atualiza as cópias e fecha o pedido que ela atendeu. Relatório repetido não faz nada. */
export async function receberRelatorio(servico: ServicoAutenticado, lido: RelatorioLido): Promise<ResultadoDoRelatorio> {
  const db = getPrisma();
  let rodadaId: string;
  try {
    const criada = await db.backupRodada.create({
      data: {
        tipo: lido.tipo,
        rodada: lido.rodada,
        iniciadaEm: lido.iniciadaEm,
        terminadaEm: lido.terminadaEm,
        ok: lido.ok,
        motivo: lido.motivo,
        pedidoId: lido.pedidoId,
        tamanhoNoDestino: bigOuNull(lido.tamanhoNoDestino),
        novoNoDestino: bigOuNull(lido.novoNoDestino),
        detalhes: lido.detalhes as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    rodadaId = criada.id;
  } catch (err) {
    if (isPrismaUniqueError(err)) return { ok: true, repetido: true };
    throw err;
  }
  if (lido.copias) await atualizarCopias(lido.copias);
  if (lido.pedidoId) {
    await db.backupPedido.updateMany({
      where: { id: lido.pedidoId, situacao: { in: ["PENDENTE", "EM_ANDAMENTO"] } },
      data: { situacao: lido.ok ? "FEITO" : "FALHOU", chaveAberta: null, terminadoEm: lido.terminadaEm, rodadaId },
    });
  }
  await logAudit({
    tenantId: servico.tenantDaAuditoria,
    rotina: "servicoDeBackup",
    action: "backup.relatorio_recebido",
    entityType: "BackupRodada",
    entityId: rodadaId,
    ok: lido.ok,
    metadata: { tipo: lido.tipo, rodada: lido.rodada, ok: lido.ok, pedido: lido.pedidoId },
  });
  if (!lido.ok) await avisarSuperAdmins(lido);
  return { ok: true, repetido: false };
}

export type PedidoEntregue = { pedido: { id: string; tipo: TipoDePedido } | null };

/**
 * O serviço pergunta se há pedido (a cada 5 minutos, quando está livre). Ele
 * só pergunta entre uma rodada e outra: pedido que ainda está "em andamento"
 * terminou sem relatório (o script saiu antes, a rede caiu) e vira "sem
 * resposta do serviço". O mais antigo da fila vai, um por vez.
 */
export async function pegarPedido(servico: ServicoAutenticado, agora = new Date()): Promise<PedidoEntregue> {
  const db = getPrisma();
  await db.backupPedido.updateMany({ where: { situacao: "EM_ANDAMENTO" }, data: { situacao: "PERDIDO", chaveAberta: null, terminadoEm: agora } });
  const proximo = await db.backupPedido.findFirst({ where: { situacao: "PENDENTE" }, orderBy: { pedidoEm: "asc" }, select: { id: true, tipo: true } });
  if (!proximo || (proximo.tipo !== "backup" && proximo.tipo !== "teste")) return { pedido: null };
  const pego = await db.backupPedido.updateMany({ where: { id: proximo.id, situacao: "PENDENTE" }, data: { situacao: "EM_ANDAMENTO", pegoEm: agora } });
  if (pego.count !== 1) return { pedido: null };
  await logAudit({
    tenantId: servico.tenantDaAuditoria,
    rotina: "servicoDeBackup",
    action: "backup.pedido_entregue",
    entityType: "BackupPedido",
    entityId: proximo.id,
    metadata: { tipo: proximo.tipo },
  });
  return { pedido: { id: proximo.id, tipo: proximo.tipo } };
}

// ─── Ações da tela (o Super Admin já conferido por quem chama) ──────────────

export type QuemAge = { userId: string; nome: string; tenantId: string };

/**
 * Deixa o pedido para o serviço. Um aberto por tipo (o índice único da
 * `chaveAberta`): o segundo igual é recusado. Pedido que ficou "em andamento"
 * além do prazo (o serviço morreu no meio) é dado como perdido antes.
 */
export async function criarPedido(quem: QuemAge, tipo: TipoDePedido, motivo: string | null, agora = new Date()): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  const db = getPrisma();
  await db.backupPedido.updateMany({
    where: { situacao: "EM_ANDAMENTO", pegoEm: { lt: new Date(agora.getTime() - PRAZO_DO_PEDIDO_MS) } },
    data: { situacao: "PERDIDO", chaveAberta: null, terminadoEm: agora },
  });
  try {
    const p = await db.backupPedido.create({
      data: { tipo, situacao: "PENDENTE", chaveAberta: tipo, motivo, pedidoPorId: quem.userId, pedidoPorNome: quem.nome.slice(0, 120) },
      select: { id: true },
    });
    return { ok: true, id: p.id };
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { ok: false, erro: tipo === "backup" ? "Já há uma cópia pedida esperando o serviço." : "Já há um teste de restauração pedido esperando o serviço." };
    }
    throw err;
  }
}

/** Tira da fila o pedido que o serviço ainda não pegou. */
export async function cancelarPedido(quem: QuemAge, id: string, agora = new Date()): Promise<{ ok: true; tipo: string } | { ok: false; erro: string }> {
  const db = getPrisma();
  const p = await db.backupPedido.findUnique({ where: { id }, select: { situacao: true, tipo: true } });
  if (!p) return { ok: false, erro: "Pedido não encontrado." };
  const r = await db.backupPedido.updateMany({
    where: { id, situacao: "PENDENTE" },
    data: { situacao: "CANCELADO", chaveAberta: null, terminadoEm: agora, canceladoPorId: quem.userId },
  });
  if (r.count !== 1) return { ok: false, erro: "O serviço já pegou este pedido: não dá mais para cancelar." };
  return { ok: true, tipo: p.tipo };
}

/**
 * Cria ou troca a chave do serviço. O valor volta uma vez só, para a pessoa
 * colar na variável CONNECT_TOKEN; daqui em diante só o resumo existe, e a
 * chave anterior para na hora. `version` evita que duas abas troquem juntas.
 */
export async function gerarChaveDoServico(quem: QuemAge, version: number): Promise<{ ok: true; chave: string; pista: string; version: number } | { ok: false; erro: string }> {
  const db = getPrisma();
  const chave = gerarChave();
  const pista = pistaDaChave(chave);
  const dados = { tokenHash: hashDaChave(chave), pista, tenantDaAuditoria: quem.tenantId, criadaPorId: quem.userId, criadaPorNome: quem.nome.slice(0, 120), criadaEm: new Date(), ultimoContatoEm: null };
  const atual = await db.backupChaveDoServico.findUnique({ where: { id: ID_DA_CHAVE }, select: { version: true } });
  if (!atual) {
    if (version !== 0) return { ok: false, erro: "A chave mudou em outra aba. Atualize a tela." };
    try {
      await db.backupChaveDoServico.create({ data: { id: ID_DA_CHAVE, ...dados, version: 1 } });
    } catch (err) {
      if (isPrismaUniqueError(err)) return { ok: false, erro: "A chave mudou em outra aba. Atualize a tela." };
      throw err;
    }
    return { ok: true, chave, pista, version: 1 };
  }
  const r = await db.backupChaveDoServico.updateMany({ where: { id: ID_DA_CHAVE, version }, data: { ...dados, version: { increment: 1 } } });
  if (r.count !== 1) return { ok: false, erro: "A chave mudou em outra aba. Atualize a tela." };
  return { ok: true, chave, pista, version: version + 1 };
}

/** Revoga: o serviço para de mandar relatório e de pegar pedido até receber uma chave nova. */
export async function revogarChaveDoServico(version: number): Promise<{ ok: true } | { ok: false; erro: string }> {
  const r = await getPrisma().backupChaveDoServico.updateMany({
    where: { id: ID_DA_CHAVE, version, tokenHash: { not: null } },
    data: { tokenHash: null, pista: null, ultimoContatoEm: null, version: { increment: 1 } },
  });
  if (r.count !== 1) return { ok: false, erro: "A chave mudou em outra aba. Atualize a tela." };
  return { ok: true };
}
