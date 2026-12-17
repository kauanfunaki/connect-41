// A lista das regras do escritório que a pessoa alcança, e as pastas para
// escolher onde pôr uma nova (17/12/2026, FUN-1420). Parte das regras, que são
// poucas, e sobe pelos pais: nunca lê a árvore inteira, que tem dezenas de
// milhares de pastas.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { nomeExibicao } from "@/lib/companyName";
import { CHAVE_ENVIADOS, equipeAlcancaCaminho, ordenarPastas, podeVerCaminho } from "@/lib/drive/regras";
import { garantirPastasDaEmpresa, lerPastas } from "@/lib/drive/servidor";
import { caminhosDasPastas } from "./caminho";
import { ordenarRegras, type RegraNaLista } from "./listaDasRegras";
import { podeConfigurarRegra } from "./regras";
import { pastasComRegra } from "./servidor";

export async function regrasDoEscritorio(ctx: AuthContext): Promise<RegraNaLista[]> {
  const prisma = getPrisma();
  const { tenantId } = ctx;
  const regras = await prisma.driveFolderRule.findMany({ where: { tenantId }, select: { id: true, folderId: true, tipo: true, ativa: true } });
  if (regras.length === 0) return [];
  const caminhos = await caminhosDasPastas(tenantId, regras.map((r) => r.folderId));
  const visiveis = regras.flatMap((r) => {
    const caminho = caminhos.get(r.folderId) ?? null;
    return caminho && equipeAlcancaCaminho(ctx, caminho) ? [{ ...r, caminho }] : [];
  });
  const ids = visiveis.map((r) => r.id);
  const empresasIds = [...new Set(visiveis.flatMap((r) => r.caminho[0].companyId ?? []))];
  const [ultimas, revisoes, empresas] = await Promise.all([
    prisma.driveRuleRun.groupBy({ by: ["ruleId"], where: { tenantId, ruleId: { in: ids } }, _max: { createdAt: true } }),
    prisma.driveRuleRun.groupBy({ by: ["ruleId"], where: { tenantId, ruleId: { in: ids }, situacao: "REVISAO", arquivo: { deletedAt: null } }, _count: { _all: true } }),
    prisma.company.findMany({ where: { tenantId, id: { in: empresasIds } }, select: { id: true, name: true, displayName: true, logoUrl: true } }),
  ]);
  const ultimaDe = new Map(ultimas.map((u) => [u.ruleId, u._max.createdAt]));
  const revisarDe = new Map(revisoes.map((r) => [r.ruleId, r._count._all]));
  const empresaDe = new Map(empresas.map((e) => [e.id, { id: e.id, nome: nomeExibicao(e), logoUrl: e.logoUrl }]));
  return ordenarRegras(
    visiveis.map((r) => ({
      id: r.id,
      pastaId: r.folderId,
      caminho: r.caminho.map((p) => p.name).join(" › "),
      empresa: empresaDe.get(r.caminho[0].companyId ?? "") ?? null,
      tipo: r.tipo,
      ativa: r.ativa,
      podeConfigurar: podeConfigurarRegra(ctx, r.caminho),
      ultimaEm: ultimaDe.get(r.id)?.toISOString() ?? null,
      paraRevisar: revisarDe.get(r.id) ?? 0,
    }))
  );
}

export type NivelDePastas = {
  /** O caminho até a pasta aberta; vazio no primeiro nível. */
  caminho: { id: string; nome: string }[];
  /** A pasta aberta pode receber uma regra desta pessoa. */
  podeEscolher: boolean;
  pastas: { id: string; nome: string; comRegra: boolean }[];
};

/** Um nível das pastas de uma empresa (ou do escritório), para andar até onde a regra vai ficar. `null` se não alcança. */
export async function nivelDePastas(ctx: AuthContext, companyId: string | null, pastaId: string | null): Promise<NivelDePastas | null> {
  const { tenantId } = ctx;
  const caminho = pastaId ? ((await caminhosDasPastas(tenantId, [pastaId])).get(pastaId) ?? null) : [];
  if (!caminho || (pastaId && !equipeAlcancaCaminho(ctx, caminho)) || caminho.some((p) => p.companyId !== companyId)) return null;
  if (companyId && !pastaId) {
    if (!(await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { id: true } }))) return null;
    // As pastas do modelo nascem quando alguém abre os Arquivos da empresa: aqui também.
    await garantirPastasDaEmpresa(tenantId, companyId);
  }
  const filhas = (await lerPastas({ tenantId, companyId, parentId: pastaId, deletedAt: null })).filter((p) => podeVerCaminho(ctx, [...caminho, p]));
  const comRegra = await pastasComRegra(tenantId, filhas.map((p) => p.id));
  return {
    caminho: caminho.map((p) => ({ id: p.id, nome: p.name })),
    podeEscolher: caminho.length > 0 && podeConfigurarRegra(ctx, caminho),
    pastas: ordenarPastas(filhas).map((p) => ({ id: p.id, nome: p.systemKey === CHAVE_ENVIADOS ? `${p.name} (o que chega pelo portal)` : p.name, comRegra: comRegra.has(p.id) })),
  };
}
