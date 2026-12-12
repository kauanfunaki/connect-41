// A nota sigilosa do arquivo — o que toca o banco e a cifra (11/12/2026,
// MIG-1120 passo C). As regras puras estão em ./notaSigilosa.ts.
//
// É o ÚNICO lugar do código que lê ou grava as colunas `sigilosaCifrada` e
// `sigilosaEm` do DriveFile; o teste-guarda (notaSigilosaGuarda.test.ts)
// falha se elas aparecerem em outro arquivo, e todas as consultas ao DriveFile
// usam `select` — assim a nota não sai na listagem, na busca, no zip, no portal
// nem na API. A busca nunca procura nela.
//
// Cifra: AES-256-GCM com a SECRETS_ENCRYPTION_KEY (src/lib/crypto.ts), a mesma
// do cofre de senhas do Apoio. O texto aberto só existe na resposta a quem
// pediu; nunca vai para log, Auditoria ou mensagem de erro.

import { getPrisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { logAudit } from "@/lib/audit";
import type { AuthContext } from "@/lib/auth/context";
import { TAMANHO_MAXIMO_DA_NOTA, lerNotaSigilosa, podeEditarNotaSigilosa, podeVerNotaSigilosa } from "./notaSigilosa";

/** O arquivo, já conferido por quem chama: existe, é do escritório e quem pede o vê (`arquivoParaAEquipe`). */
type ArquivoConferido = { id: string; name: string };

export type NotaAberta = { texto: string; gravadaEm: string | null };

const SEM_ACESSO = "Só a Controladoria vê a nota sigilosa.";
const SEM_EDICAO = "Só a Controladoria pode mudar a nota sigilosa.";

/**
 * Quais destes arquivos têm nota — para o indicador "Tem nota sigilosa".
 * Para quem não é da Controladoria, sempre vazio, sem ir ao banco: nem o
 * indicador chega à tela. Só o id volta; o cifrado não sai do banco.
 */
export async function arquivosComNotaSigilosa(ctx: Pick<AuthContext, "tenantId" | "sectors">, ids: string[]): Promise<Set<string>> {
  if (!podeVerNotaSigilosa(ctx) || ids.length === 0) return new Set();
  const linhas = await getPrisma().driveFile.findMany({
    where: { tenantId: ctx.tenantId, id: { in: ids }, sigilosaCifrada: { not: null } },
    select: { id: true },
  });
  return new Set(linhas.map((l) => l.id));
}

/**
 * Abre a nota de um arquivo para quem é da Controladoria e registra na
 * Auditoria quem abriu — só o arquivo, nunca o conteúdo. Sem nota, `nota: null`
 * e nada se registra (não houve o que abrir).
 */
export async function abrirNotaSigilosa(
  ctx: AuthContext,
  arquivo: ArquivoConferido
): Promise<{ ok: true; nota: NotaAberta | null } | { ok: false; erro: string }> {
  if (!podeVerNotaSigilosa(ctx)) return { ok: false, erro: SEM_ACESSO };
  const linha = await getPrisma().driveFile.findFirst({
    where: { id: arquivo.id, tenantId: ctx.tenantId },
    select: { sigilosaCifrada: true, sigilosaEm: true },
  });
  if (!linha?.sigilosaCifrada) return { ok: true, nota: null };

  let texto: string;
  try {
    texto = decryptSecret(linha.sigilosaCifrada);
  } catch (err) {
    // Só o tipo do erro: a mensagem da cifra não carrega o valor, mas o log não precisa nem dela.
    console.error("[drive/notaSigilosa] nota que não abre:", err instanceof Error ? err.name : "erro");
    return { ok: false, erro: "A nota não abre com a chave atual. Avise quem cuida do servidor." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.nota_sigilosa_aberta",
    entityType: "DriveFile",
    entityId: arquivo.id,
    metadata: { nome: arquivo.name },
  });
  return { ok: true, nota: { texto, gravadaEm: linha.sigilosaEm?.toISOString() ?? null } };
}

/**
 * Grava, troca ou apaga (texto vazio) a nota de um arquivo. A Auditoria diz que
 * a nota foi gravada ou apagada, sem o texto.
 */
export async function gravarNotaSigilosa(
  ctx: AuthContext,
  arquivo: ArquivoConferido,
  textoPedido: string | null
): Promise<{ ok: true; apagada: boolean } | { ok: false; erro: string }> {
  if (!podeEditarNotaSigilosa(ctx)) return { ok: false, erro: SEM_EDICAO };
  const lida = lerNotaSigilosa(textoPedido);
  if (!lida.ok) return { ok: false, erro: lida.erro };

  await getPrisma().driveFile.update({
    where: { id: arquivo.id, tenantId: ctx.tenantId },
    data: dadosDaNotaSigilosa(lida.texto),
    select: { id: true },
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: lida.texto ? "drive.nota_sigilosa_gravada" : "drive.nota_sigilosa_apagada",
    entityType: "DriveFile",
    entityId: arquivo.id,
    metadata: { nome: arquivo.name },
  });
  return { ok: true, apagada: lida.texto === null };
}

/**
 * As colunas da nota para gravar junto com o arquivo — o que a carga da pasta
 * de rede (passo E) usa no INSERT: o nome original inteiro, cifrado. `null`
 * (ou vazio) limpa a nota. Texto acima do teto é cortado: o nome original de um
 * arquivo não passa de 255 caracteres, e a nota é para a Controladoria ler.
 */
export function dadosDaNotaSigilosa(texto: string | null): { sigilosaCifrada: string | null; sigilosaEm: Date | null } {
  const t = texto?.trim();
  if (!t) return { sigilosaCifrada: null, sigilosaEm: null };
  return { sigilosaCifrada: encryptSecret(t.slice(0, TAMANHO_MAXIMO_DA_NOTA)), sigilosaEm: new Date() };
}
