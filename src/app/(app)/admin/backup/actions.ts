"use server";

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { cancelarPedido, criarPedido, gerarChaveDoServico, revogarChaveDoServico, type QuemAge } from "@/lib/backup/backupServidor";
import { ehPassoAMao, ehTipoDePedido } from "@/lib/backup/regras";
import { ehResultadoInformavel, lerJsonDoBackupManual, lerOndeGuardou, TAMANHO_MAXIMO_DO_JSON } from "@/lib/backup/manual";

// As ações da tela /admin/backup (09/12/2026, FUN-1296). Só o Super Admin:
// cada uma confere o papel no servidor, mesmo que a tela já esconda o botão.
// O backup é da plataforma, não de escritório; a linha da Auditoria entra no
// escritório de origem de quem agiu (o da 41 Tech).

export type ResultadoDaAcao = { ok: true } | { ok: false; erro: string };

const SEM_PERMISSAO = { ok: false, erro: "Só o Super Admin mexe no backup." } as const;

async function superAdmin(): Promise<QuemAge | null> {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN" || !ctx.userId) return null;
  const eu = await getPrisma().user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
  return { userId: ctx.userId, nome: eu?.name ?? "Super Admin", tenantId: ctx.homeTenantId || ctx.tenantId };
}

function refazerATela() {
  revalidatePath("/admin/backup");
}

/** "Fazer cópia agora" e "Teste de restauração agora": deixa o pedido para o serviço buscar. */
export async function pedirAoServicoDeBackup(tipo: string, motivo: string): Promise<ResultadoDaAcao> {
  const quem = await superAdmin();
  if (!quem) return SEM_PERMISSAO;
  if (!ehTipoDePedido(tipo)) return { ok: false, erro: "Pedido desconhecido." };
  const texto = typeof motivo === "string" ? motivo.trim().slice(0, 300) : "";
  const r = await criarPedido(quem, tipo, texto || null);
  if (!r.ok) return r;
  await logAudit({
    tenantId: quem.tenantId,
    userId: quem.userId,
    action: "backup.pedido_criado",
    entityType: "BackupPedido",
    entityId: r.id,
    metadata: { tipo, motivo: texto || null },
  });
  refazerATela();
  return { ok: true };
}

/** Tira da fila o pedido que o serviço ainda não pegou. */
export async function cancelarPedidoDeBackup(id: string): Promise<ResultadoDaAcao> {
  const quem = await superAdmin();
  if (!quem) return SEM_PERMISSAO;
  if (typeof id !== "string" || id.length !== 36) return { ok: false, erro: "Pedido não encontrado." };
  const r = await cancelarPedido(quem, id);
  if (!r.ok) return r;
  await logAudit({ tenantId: quem.tenantId, userId: quem.userId, action: "backup.pedido_cancelado", entityType: "BackupPedido", entityId: id, metadata: { tipo: r.tipo } });
  refazerATela();
  return { ok: true };
}

/**
 * Registra o backup manual pelo texto do .json do script — lido de novo aqui:
 * o que o navegador mostrou não vale como prova. Só os metadados.
 */
export async function registrarBackupManual(texto: string, ondeGuardou: string, resultadoInformado: string | null): Promise<ResultadoDaAcao> {
  const quem = await superAdmin();
  if (!quem) return SEM_PERMISSAO;
  if (typeof texto !== "string" || texto.length > TAMANHO_MAXIMO_DO_JSON) return { ok: false, erro: "Escolha o .json que o backup-manual.ps1 grava." };
  const lido = lerJsonDoBackupManual(texto);
  if (!lido.ok) return { ok: false, erro: lido.erro };
  const onde = lerOndeGuardou(ondeGuardou);
  if (!onde) return { ok: false, erro: "Diga onde a cópia cifrada ficou (por exemplo, “drive da empresa, pasta de backups”)." };
  let resultado = lido.dados.resultado;
  if (resultado === "desconhecido") {
    if (!ehResultadoInformavel(resultadoInformado)) return { ok: false, erro: "Este .json é de antes do resultado gravado: escolha em que o script terminou." };
    resultado = resultadoInformado;
  }
  const d = lido.dados;
  let id: string;
  try {
    const criado = await getPrisma().backupManual.create({
      data: {
        arquivo: d.arquivo,
        sha256: d.sha256,
        tamanho: d.tamanho === null ? null : BigInt(d.tamanho),
        resultado,
        feitoEm: d.feitoEm,
        mysqlVersao: d.mysqlVersao,
        ultimaMigration: d.ultimaMigration,
        contagens: Object.keys(d.contagens).length ? d.contagens : undefined,
        ondeGuardou: onde,
        registradoPorId: quem.userId,
        registradoPorNome: quem.nome.slice(0, 120),
      },
      select: { id: true },
    });
    id = criado.id;
  } catch (err) {
    if (isPrismaUniqueError(err)) return { ok: false, erro: "Este backup já está registrado (o mesmo SHA-256)." };
    throw err;
  }
  await logAudit({
    tenantId: quem.tenantId,
    userId: quem.userId,
    action: "backup.manual_registrado",
    entityType: "BackupManual",
    entityId: id,
    metadata: { arquivo: d.arquivo, resultado, sha256: d.sha256 },
  });
  refazerATela();
  return { ok: true };
}

/** "Feito hoje" num passo à mão. */
export async function marcarPassoDoBackupFeito(passo: string): Promise<ResultadoDaAcao> {
  const quem = await superAdmin();
  if (!quem) return SEM_PERMISSAO;
  if (!ehPassoAMao(passo)) return { ok: false, erro: "Passo desconhecido." };
  const feito = await getPrisma().backupPassoFeito.create({
    data: { passo, feitoPorId: quem.userId, feitoPorNome: quem.nome.slice(0, 120) },
    select: { id: true },
  });
  await logAudit({ tenantId: quem.tenantId, userId: quem.userId, action: "backup.passo_feito", entityType: "BackupPassoFeito", entityId: feito.id, metadata: { passo } });
  refazerATela();
  return { ok: true };
}

/**
 * Cria ou troca a chave do serviço. O valor volta só agora, para colar em
 * CONNECT_TOKEN; a Auditoria guarda a pista, nunca a chave.
 */
export async function gerarChaveDoServicoDeBackup(version: number): Promise<{ ok: true; chave: string } | { ok: false; erro: string }> {
  const quem = await superAdmin();
  if (!quem) return SEM_PERMISSAO;
  if (!Number.isInteger(version) || version < 0) return { ok: false, erro: "Atualize a tela e tente de novo." };
  const r = await gerarChaveDoServico(quem, version);
  if (!r.ok) return r;
  await logAudit({
    tenantId: quem.tenantId,
    userId: quem.userId,
    action: version === 0 ? "backup.chave_criada" : "backup.chave_trocada",
    entityType: "BackupChaveDoServico",
    entityId: "servico",
    metadata: { pista: r.pista },
  });
  refazerATela();
  return { ok: true, chave: r.chave };
}

/** Revoga a chave: o serviço para de falar com o Connect até receber uma nova. */
export async function revogarChaveDoServicoDeBackup(version: number): Promise<ResultadoDaAcao> {
  const quem = await superAdmin();
  if (!quem) return SEM_PERMISSAO;
  if (!Number.isInteger(version) || version < 1) return { ok: false, erro: "Não há chave para revogar." };
  const r = await revogarChaveDoServico(version);
  if (!r.ok) return r;
  await logAudit({ tenantId: quem.tenantId, userId: quem.userId, action: "backup.chave_revogada", entityType: "BackupChaveDoServico", entityId: "servico" });
  refazerATela();
  return { ok: true };
}
