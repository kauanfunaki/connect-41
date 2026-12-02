import type { AuthContext } from "@/lib/auth/context";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { setorDoApoio, setoresDoApoio, type ReguaDoApoio } from "./setorDoApoio";
import { abasDoApoio, type AbaDoApoio, type ChaveDaAba } from "./abas";
import { getEnabledModuleCodes } from "@/lib/modules";
import { lerOrdemDoMenuDoSetor } from "@/lib/menuDoSetorDb";

export type SetorDoApoio = {
  /** O setor que a tela mostra. */
  setor: string;
  rotulo: string;
  /** Os setores que a pessoa pode abrir aqui — o seletor só aparece com mais de um, fora de um setor. */
  setores: { code: string; label: string }[];
  /** A pessoa está dentro de um setor: a tela é a desse setor, sem seletor. */
  noSetor: boolean;
};

/**
 * O setor de uma tela do Apoio (Senhas, Manuais) para esta pessoa — ver
 * `setorDoApoio`. Nulo: nenhum setor ao alcance, e a tela não abre. `regua`:
 * "ver" nos manuais e nos fluxos, que a Diretoria lê (02/12/2026); "agir" nas
 * senhas.
 */
export async function setorDaTelaDoApoio(ctx: AuthContext, pedido?: string | null, regua: ReguaDoApoio = "agir"): Promise<SetorDoApoio | null> {
  if (!ctx.tenantId) return null;
  const { labels, options } = await getSectorMaps(ctx.tenantId);
  const disponiveis = setoresDoApoio(ctx, options.map((o) => o.value), regua);
  // Dentro de um setor, a tela é a dele: o `?setor=` não troca (o seletor nem aparece).
  const noSetor = !!ctx.activeSector && disponiveis.includes(ctx.activeSector);
  const setor = setorDoApoio(ctx, disponiveis, noSetor ? null : pedido);
  if (!setor) return null;
  return { setor, rotulo: sectorLabel(labels, setor), setores: disponiveis.map((code) => ({ code, label: sectorLabel(labels, code) })), noSetor };
}

/**
 * As abas do Apoio para esta pessoa (02/12/2026, melhoria-949): os módulos
 * ligados no escritório, na ordem e com o olho do organizador do setor em que
 * ela está — em "Todos os setores", a ordem padrão. Ver `abasDoApoio`.
 */
export async function abasDoApoioDaPessoa(ctx: AuthContext, aberta?: ChaveDaAba): Promise<AbaDoApoio[]> {
  if (!ctx.tenantId) return [];
  const [ligados, ordem, { options }] = await Promise.all([
    getEnabledModuleCodes(ctx.tenantId),
    ctx.activeSector ? lerOrdemDoMenuDoSetor(ctx.tenantId, ctx.activeSector).then((o) => o.ordem) : Promise.resolve(null),
    getSectorMaps(ctx.tenantId),
  ]);
  // A aba Senhas pede a régua de agir (02/12/2026, FUN-962): quem só lê, como a
  // Diretoria, não tem setor nela, e a aba sai — senão o /apoio abriria nela e
  // daria "não encontrado".
  const semSenhas = setoresDoApoio(ctx, options.map((o) => o.value), "agir").length === 0;
  return abasDoApoio((m) => ligados.has(m), ordem, aberta).filter((a) => !(semSenhas && a.chave === "senhas"));
}
