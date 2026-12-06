import { NextResponse } from "next/server";
import { mensagemDeErroDoBanco } from "@/lib/banco/mascararUrl";

export const dynamic = "force-dynamic";

// Rota pública (src/proxy.ts): quem chama sem login vê só se está de pé. O
// erro do banco vai para o log do servidor, mascarado — a mensagem crua do
// driver traz usuário, host interno e, no erro de parser, a URL com a senha.
export async function GET() {
  const checks = {
    DATABASE_URL: !!process.env.DATABASE_URL,
    JWT_ACCESS_SECRET: !!process.env.JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: !!process.env.JWT_REFRESH_SECRET,
    NODE_ENV: process.env.NODE_ENV ?? "undefined",
  };

  const missing = Object.entries(checks)
    .filter(([, v]) => v === false)
    .map(([k]) => k);

  const ok = missing.length === 0;

  // Testa conexão com o banco se DATABASE_URL estiver presente
  let dbOk = false;
  let dbError: string | null = null;
  if (checks.DATABASE_URL) {
    try {
      const { getPrisma } = await import("@/lib/prisma");
      await getPrisma().$queryRaw`SELECT 1`;
      dbOk = true;
    } catch (err) {
      console.error(`[health] banco indisponível: ${mensagemDeErroDoBanco(err)}`);
      dbError = "sem conexão com o banco (detalhe no log do servidor)";
    }
  }

  return NextResponse.json(
    { ok, checks, missing, db: { ok: dbOk, error: dbError } },
    { status: ok && dbOk ? 200 : 500 }
  );
}
