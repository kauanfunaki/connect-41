// O caminho de pastas soltas, subindo pelos pais (17/12/2026, FUN-1420). O
// `pastaParaAEquipe` (src/lib/drive/servidor.ts) carrega todas as pastas do
// escopo; nas pastas do escritório são milhares. Para as regras basta o caminho:
// uma consulta por nível, com todas as pastas do nível juntas.

import type { AuthContext } from "@/lib/auth/context";
import { PROFUNDIDADE_MAXIMA, caminhoDaPasta, equipeAlcancaCaminho, type PastaDoDrive } from "@/lib/drive/regras";
import { lerPastas } from "@/lib/drive/servidor";

/** O caminho de cada pasta, da raiz até ela. Fica de fora a que não existe ou tem um pai faltando. */
export async function caminhosDasPastas(tenantId: string, ids: readonly string[]): Promise<Map<string, PastaDoDrive[]>> {
  const mapa = new Map<string, PastaDoDrive>();
  let faltam = [...new Set(ids)];
  for (let nivel = 0; faltam.length > 0 && nivel <= PROFUNDIDADE_MAXIMA; nivel++) {
    const pastas = await lerPastas({ tenantId, id: { in: faltam } });
    for (const p of pastas) mapa.set(p.id, p);
    faltam = [...new Set(pastas.flatMap((p) => (p.parentId && !mapa.has(p.parentId) ? [p.parentId] : [])))];
  }
  const caminhos = new Map<string, PastaDoDrive[]>();
  for (const id of new Set(ids)) {
    const caminho = caminhoDaPasta(id, mapa);
    if (caminho) caminhos.set(id, caminho);
  }
  return caminhos;
}

/** A pasta e o caminho, se quem pede a alcança — a mesma régua de abrir a pasta. */
export async function pastaComCaminho(ctx: AuthContext, pastaId: string): Promise<{ pasta: PastaDoDrive; caminho: PastaDoDrive[] } | null> {
  const caminho = (await caminhosDasPastas(ctx.tenantId, [pastaId])).get(pastaId) ?? null;
  if (!caminho || !equipeAlcancaCaminho(ctx, caminho)) return null;
  return { pasta: caminho[caminho.length - 1], caminho };
}
