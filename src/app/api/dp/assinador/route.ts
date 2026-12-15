import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { VERSAO_DO_ASSINADOR } from "@/lib/dp2/esocial/versaoDoAssinador";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** As telas que usam o Assinador: envio e busca do eSocial, importação dos colaboradores, consignado da competência. */
const MODULOS_DO_ASSINADOR = ["dp2_esocial", "dp2_colaboradores", "dp2_competencia"] as const;

/**
 * O exe compilado no Docker (estágio "assinador" do Dockerfile) e, em
 * desenvolvimento, o do `dotnet publish` do README do Assinador.
 */
const CAMINHOS = ["ferramentas/AssinadorDoConnect.exe", "ferramentas/assinador/publicar/AssinadorDoConnect.exe"];

async function acharExe(): Promise<{ caminho: string; tamanho: number } | null> {
  for (const relativo of CAMINHOS) {
    const caminho = path.join(process.cwd(), relativo);
    const info = await stat(caminho).catch(() => null);
    if (info?.isFile()) return { caminho, tamanho: info.size };
  }
  return null;
}

// O download do Assinador do Connect (15/12/2026, FUN-1353): a pessoa do DP baixa
// o exe e dá dois cliques; ele se instala e abre com o Windows. Vai em stream
// (são ~100 MB com o .NET dentro).
export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const permitido = (await Promise.all(MODULOS_DO_ASSINADOR.map((m) => podeNoModulo(ctx, m, "ver")))).some(Boolean);
  if (!permitido) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });

  const exe = await acharExe();
  if (!exe) return NextResponse.json({ error: "O Assinador não está neste servidor." }, { status: 404 });

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "folha.download.assinador",
    metadata: { arquivo: "AssinadorDoConnect.exe", versao: VERSAO_DO_ASSINADOR },
  });
  const corpo = Readable.toWeb(createReadStream(exe.caminho)) as ReadableStream<Uint8Array>;
  return new Response(corpo, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="AssinadorDoConnect.exe"',
      "Content-Length": String(exe.tamanho),
      "Cache-Control": "private, no-store",
      "X-Versao-Do-Assinador": VERSAO_DO_ASSINADOR,
    },
  });
}
