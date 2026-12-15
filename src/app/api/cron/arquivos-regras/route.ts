import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { rodarRegrasDosArquivos } from "@/lib/drive/regrasDaPasta/servidor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// A passada das regras da pasta dos Arquivos (15/12/2026, FUN-1335): lê os
// arquivos que chegaram nas pastas com regra, renomeia e move. O agendador
// interno roda a mesma passada de minuto em minuto; esta rota é para acordar de
// fora (o n8n), com o token de serviço, como as outras de /api/cron.
function tokenConfere(recebido: string | null, esperado: string | undefined): boolean {
  if (!recebido || !esperado) return false;
  const a = Buffer.from(recebido), b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!tokenConfere(token, process.env.CRON_SERVICE_TOKEN)) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await rodarRegrasDosArquivos()) });
  } catch (err) {
    console.error("[cron/arquivos-regras]", err instanceof Error ? err.name : "erro");
    return NextResponse.json({ ok: false, error: "Falha na passada das regras dos Arquivos" }, { status: 500 });
  }
}
