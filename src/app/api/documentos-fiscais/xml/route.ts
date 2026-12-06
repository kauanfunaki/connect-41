import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { grupoDaEmpresa, podeVerOAcervo } from "@/lib/fiscal/chavesServidor";
import { zipDoAcervo, type PedidoDoZip } from "@/lib/fiscal/zipDoAcervoServidor";
import { ErroDoZip } from "@/lib/fiscal/zipDoAcervo";
import { ehFinalidade } from "@/lib/fiscal/finalidade";
import type { FiltroDoAcervo } from "@/lib/fiscal/data";

export const dynamic = "force-dynamic";

const TIPOS = ["NFE", "NFCE", "CTE", "NFSE"] as const;
const DESTINOS = ["PENDENTE", "LANCADO", "IGNORADO"] as const;
const corpoSchema = z.object({ empresa: z.string().min(1).max(64), chaves: z.array(z.string().max(60)).min(1).max(20_000) });

const erro = (mensagem: string, status: number) => NextResponse.json({ error: mensagem }, { status });

/**
 * Os XML do acervo de Documentos fiscais num ZIP (04/12/2026, MIG-1056, fase 4):
 *
 * - `GET ?empresa=…&competencia=…&tipo=…&destino=…&finalidade=…&q=…`: o "Baixar
 *   todos em ZIP" da lista, com os mesmos filtros da tela (a empresa só);
 * - `POST {empresa, chaves}`: o "Baixar os XML" da conferência de chaves (a
 *   empresa e as filiais), que não cabem numa URL.
 *
 * A régua é a da tela: o setor do módulo e o módulo ligado; a empresa tem de
 * ser do escritório. Fora disso, 404. O download vai para a Auditoria
 * (05/12/2026, FUN-1111), com o filtro ou o número de chaves pedidas.
 */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const valor = (k: string) => p.get(k) || undefined;
  const tipo = valor("tipo");
  const destino = valor("destino");
  const finalidade = valor("finalidade");
  const filtro: FiltroDoAcervo = {
    competencia: valor("competencia") && /^\d{4}-\d{2}$/.test(valor("competencia")!) ? valor("competencia") : undefined,
    tipo: (TIPOS as readonly string[]).includes(tipo ?? "") ? (tipo as FiltroDoAcervo["tipo"]) : undefined,
    destino: (DESTINOS as readonly string[]).includes(destino ?? "") ? (destino as FiltroDoAcervo["destino"]) : undefined,
    finalidade: ehFinalidade(finalidade) ? finalidade : undefined,
    busca: valor("q")?.slice(0, 120),
  };
  return responder(p.get("empresa") ?? "", { filtro }, filtro.competencia ?? "acervo");
}

export async function POST(req: NextRequest) {
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return erro("Pedido inválido.", 400);
  return responder(corpo.data.empresa, { chaves: corpo.data.chaves }, "conferencia");
}

async function responder(empresa: string, pedido: PedidoDoZip, rotulo: string) {
  const ctx = await getAuthContext();
  if (!(await podeVerOAcervo(ctx))) return erro("Não encontrado.", 404);
  const grupo = empresa ? await grupoDaEmpresa(ctx.tenantId, empresa) : null;
  if (!grupo) return erro("Empresa não encontrada.", 404);
  try {
    const zip = await zipDoAcervo(ctx.tenantId, grupo, pedido);
    const arquivo = `xmls-${rotulo}-${zip.noZip}.zip`;
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "fiscal.download.xmls_acervo",
      metadata: {
        companyId: empresa,
        ...("chaves" in pedido ? { chavesPedidas: pedido.chaves.length } : { ...(pedido.filtro.competencia ? { competencia: pedido.filtro.competencia } : {}), ...(pedido.filtro.tipo ? { tipo: pedido.filtro.tipo } : {}) }),
        noZip: zip.noZip,
        arquivo,
      },
    });
    return new Response(zip.bytes as Uint8Array<ArrayBuffer>, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${arquivo}"`,
        "Cache-Control": "private, no-store",
        "X-Xmls-No-Zip": String(zip.noZip),
        "X-Fora-Do-Zip": String(zip.fora),
      },
    });
  } catch (err) {
    if (err instanceof ErroDoZip) return erro(err.message, err.status);
    console.error("[documentos-fiscais/xml]", err);
    return erro("Falha ao montar o ZIP dos XML.", 502);
  }
}
