import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { competenciaValida } from "@/lib/financeiro/periodo";
import { contentDispositionDeAnexo } from "@/lib/drive/zip";
import { empresaContabilVisivel } from "@/lib/contabil/servidor";
import { capaDaEmpresa, conteudoDoLivro } from "@/lib/contabil/razao/livrosServidor";
import { pdfDoLivro, planilhaDoLivro, type LivroDoRazao } from "@/lib/contabil/razao/livrosArquivos";

export const dynamic = "force-dynamic";

const LIVROS: readonly LivroDoRazao[] = ["diario", "razao", "balancete"];

/**
 * Os livros do razão próprio (18/12/2026, FUN-895): o Diário e o Razão com os
 * termos, e o balancete com as sintéticas, em PDF ou planilha, de um período
 * de até 12 meses.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthContext();
  const naoAchou = () => NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  if (!auth.tenantId || !(await podeNoModulo(auth, "contabil_razao", "ver"))) return naoAchou();
  const p = req.nextUrl.searchParams;
  const de = competenciaValida(p.get("de") ?? undefined);
  const ate = competenciaValida(p.get("ate") ?? undefined);
  const livro = p.get("livro") as LivroDoRazao;
  const formato = p.get("formato") === "xlsx" ? "xlsx" : "pdf";
  const numero = Number(p.get("numero") ?? "1");
  const id = p.get("empresa") ?? "";
  if (!de || !ate || !LIVROS.includes(livro) || !/^[0-9a-f-]{36}$/i.test(id)) return naoAchou();
  if (de > ate) return NextResponse.json({ error: "O início do período vem depois do fim." }, { status: 400 });
  const meses = (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5)) - Number(de.slice(5)) + 1;
  if (meses > 12) return NextResponse.json({ error: "O livro cobre até 12 meses." }, { status: 400 });
  if (!Number.isInteger(numero) || numero < 1 || numero > 9999) return NextResponse.json({ error: "Número do livro inválido." }, { status: 400 });
  const empresa = await empresaContabilVisivel(auth, id);
  if (!empresa) return naoAchou();
  const [capa, conteudo] = await Promise.all([capaDaEmpresa(auth.tenantId, empresa.id, numero, de, ate), conteudoDoLivro(auth.tenantId, empresa.id, empresa.baseId, livro, de, ate)]);
  if (!capa) return naoAchou();
  const corpo = formato === "pdf" ? await pdfDoLivro(capa, conteudo) : await planilhaDoLivro(capa, conteudo);
  await logAudit({ tenantId: auth.tenantId, userId: auth.userId, action: "contabil.razao.livro.emitido", entityType: "ContabilLote", entityId: empresa.id, metadata: { livro, de, ate, numero, formato } });
  return new Response(new Uint8Array(corpo), {
    headers: {
      "Content-Type": formato === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDispositionDeAnexo(`${livro}_${empresa.cnpj || "empresa"}_${de}_a_${ate}.${formato}`),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
