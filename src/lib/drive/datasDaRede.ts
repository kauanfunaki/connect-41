// A data de modificação dos arquivos da pasta de rede que entraram antes de o
// Connect guardar essa data (17/12/2026, MEL-1418). Sem isto, a carga inteira
// apareceria com o dia em que foi enviada. O arquivo é achado pelo SHA-256 do
// que o robô mandou (`drive_network_files`); só a data muda.

import { getPrisma } from "@/lib/prisma";
import { ErroOps } from "@/lib/ops/servidor";
import { lerDataDeModificacao } from "./regras";

export const DATAS_POR_CHAMADA = 5000;

/** O corpo `{ datas: [[sha256, milissegundos], …] }` em segundos, sem o que não é data nem SHA-256. */
export function lerDatasDaRede(corpo: unknown): { s: string; m: number }[] {
  const lista = corpo && typeof corpo === "object" && "datas" in corpo ? (corpo as { datas: unknown }).datas : null;
  if (!Array.isArray(lista) || lista.length === 0) throw new ErroOps("Informe as datas.");
  if (lista.length > DATAS_POR_CHAMADA) throw new ErroOps(`Mande até ${DATAS_POR_CHAMADA} datas por vez.`, 413);
  const porSha = new Map<string, number>();
  for (const item of lista) {
    if (!Array.isArray(item) || typeof item[0] !== "string" || !/^[a-f0-9]{64}$/.test(item[0])) continue;
    const data = lerDataDeModificacao(String(item[1]));
    // O mesmo conteúdo em duas pastas: a data mais antiga é a do original.
    if (data) porSha.set(item[0], Math.min(porSha.get(item[0]) ?? Infinity, data.getTime()));
  }
  return [...porSha].map(([s, m]) => ({ s, m: Math.floor(m / 1000) }));
}

export async function gravarDatasDaRede(tenantId: string, corpo: unknown): Promise<{ ok: true; recebidas: number; gravadas: number }> {
  const datas = lerDatasDaRede(corpo);
  if (datas.length === 0) return { ok: true, recebidas: 0, gravadas: 0 };
  // TIMESTAMPADD a partir de 1970 não depende do fuso da conexão, como o FROM_UNIXTIME.
  const gravadas = await getPrisma().$executeRaw`
    UPDATE drive_network_files n
      JOIN JSON_TABLE(${JSON.stringify(datas)}, '$[*]' COLUMNS (sha CHAR(64) PATH '$.s', em BIGINT PATH '$.m')) d
        ON d.sha COLLATE utf8mb4_unicode_ci = n.sha256
      JOIN drive_files f ON f.id = n.driveFileId AND f.tenantId = ${tenantId}
       SET f.modifiedAt = TIMESTAMPADD(SECOND, d.em, '1970-01-01 00:00:00')
     WHERE n.tenantId = ${tenantId}`;
  return { ok: true, recebidas: datas.length, gravadas };
}
