import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { disposicaoDoArquivo } from "@/lib/financeiro/pendencias/armazenamento";
import { ehCompetencia, MODULO_DO_BALANCETE } from "@/lib/contabil/dominio/regras";
import { empresaDoBalancete } from "@/lib/contabil/dominio/servidor";
import { gerarPdfDasDemonstracoes } from "@/lib/contabil/dominio/demonstracoesServidor";

export const runtime = "nodejs";

// O PDF das demonstrações (Balanço, DRE, DFC, DLPA e balancete) da empresa na competência (18/12/2026,
// FUN-1467), para baixar e conferir antes de mandar ao cliente. Gerado na hora, do balancete
// importado: nada fica guardado por aqui (guardar é o "Enviar ao cliente", que põe nos Arquivos).
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, MODULO_DO_BALANCETE, "ver"))) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  const mes = req.nextUrl.searchParams.get("mes");
  if (!ehCompetencia(mes)) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  const empresa = await empresaDoBalancete(ctx, req.nextUrl.searchParams.get("empresa") ?? "");
  if (!empresa) return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
  const r = await gerarPdfDasDemonstracoes(ctx.tenantId, empresa.id, mes);
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 404 });
  return new NextResponse(Buffer.from(r.pdf.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": disposicaoDoArquivo(r.pdf.nome, "attachment"),
      "Cache-Control": "private, no-store",
    },
  });
}
