"use server";

// Os valores de um funil das colunas de Contas a pagar e a receber, pedidos
// quando o campo abre no painel do Filtros (13/11/2026; era o funil da coluna
// até 07/12/2026). Ver `opcoesDoFunil`.

import { getAuthContext } from "@/lib/auth/context";
import { leituraNoFoco } from "@/lib/empresas/focoServidor";
import { MODULO_DO_TIPO } from "./acessoDaConta";
import { podeUsarATelaDeContas } from "./acessoDaTelaDeContas";
import { opcoesDoFunil, type OpcaoDoFunilDeContas } from "./data";
import { recorteDaUrl } from "./exportacao";
import { SEM_VALOR_NO_FILTRO, ehChaveDoFunil, funisDaConsulta } from "./paginaDeContas";

/**
 * Os valores de um campo de coluna no painel do Filtros (07/12/2026,
 * MEL-1206): os mesmos do funil, no formato das opções do `FiltrosDaTela`,
 * com o vazio ("(sem categoria)") como "sem".
 */
export async function opcoesDoFiltroDasContas(
  kind: unknown,
  chave: unknown,
  empresa: unknown,
  consulta: unknown
): Promise<{ value: string; label: string; n: number }[] | { erro: string }> {
  const r = await valoresDoFunilDasContas(kind, chave, empresa, consulta);
  if (!Array.isArray(r)) return r;
  return r.map((o) => ({ value: o.valor === "" ? SEM_VALOR_NO_FILTRO : o.valor, label: o.rotulo, n: o.n }));
}

/**
 * O funil de uma coluna: os valores, com a contagem de cada um, do recorte da
 * tela — empresa, competência, situação e os funis das outras colunas.
 *
 * Tudo vem do navegador, então tudo é conferido: o tipo e a coluna contra a
 * lista, o acesso pelo portão da tela, a empresa pelo foco (como a
 * exportação) e os filtros pelos mesmos leitores da página. A consulta é
 * sempre do tenant de quem pede.
 */
export async function valoresDoFunilDasContas(
  kind: unknown,
  chave: unknown,
  empresa: unknown,
  consulta: unknown
): Promise<OpcaoDoFunilDeContas[] | { erro: string }> {
  if (kind !== "PAGAR" && kind !== "RECEBER") return { erro: "Tela desconhecida." };
  if (typeof chave !== "string" || !ehChaveDoFunil(chave)) return { erro: "Coluna desconhecida." };
  if (typeof empresa !== "string" || !empresa) return { erro: "Escolha a empresa (ou todas) antes de filtrar." };

  const ctx = await getAuthContext();
  if (!(await podeUsarATelaDeContas(ctx, MODULO_DO_TIPO[kind]))) return { erro: "Sem acesso a esta tela." };
  const noFoco = await leituraNoFoco(ctx, empresa);
  if (!noFoco.ok) return { erro: noFoco.erro };

  const q = new URLSearchParams(typeof consulta === "string" ? consulta : "");
  const competencia = /^\d{4}-\d{2}$/.test(q.get("competencia") ?? "") ? q.get("competencia")! : undefined;
  return opcoesDoFunil(
    ctx.tenantId,
    kind,
    { recorte: recorteDaUrl(kind, q.get("recorte")), competencia, empresaId: noFoco.empresaId, empresaIds: noFoco.empresaIds, funis: funisDaConsulta(q) },
    chave,
    new Date()
  );
}
