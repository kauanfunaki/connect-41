import { NextResponse } from "next/server";
import { ehDia } from "@/lib/controladoria/datas";
import { ehUuid } from "@/lib/contabil-core/entradas";
import { notasDoAcervo } from "@/lib/bpo/proFrotas/servidor";
import { abrirPorta, empresaDoPedido, recusa } from "../porta";

export const dynamic = "force-dynamic";

/** As NF-e recebidas pela empresa (e pelas outras pedidas) na janela, e as chaves já cobradas. */
export async function GET(req: Request) {
  const p = await abrirPorta("ver");
  if (!p.ok) return p.resposta;
  const q = new URL(req.url).searchParams;
  const [de, ate, periodo] = [q.get("de"), q.get("ate"), q.get("periodo")];
  const outras = q.getAll("outra");
  if (!ehDia(de) || !ehDia(ate) || !ehDia(periodo) || outras.length > 50 || !outras.every(ehUuid)) return recusa("Pedido inválido.", 400);
  const empresa = await empresaDoPedido(p, q.get("empresa") ?? "");
  if (empresa instanceof NextResponse) return empresa;
  return NextResponse.json(await notasDoAcervo(p.tenantId, empresa.id, outras, { de, ate }, periodo), { headers: { "Cache-Control": "no-store" } });
}
