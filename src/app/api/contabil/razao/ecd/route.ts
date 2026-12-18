import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { contentDispositionDeAnexo } from "@/lib/drive/zip";
import { empresaContabilVisivel } from "@/lib/contabil/servidor";
import { montarEcd } from "@/lib/contabil/razao/ecdServidor";
import { arquivoDaEcd } from "@/lib/contabil/razao/ecd";

export const dynamic = "force-dynamic";

/**
 * O arquivo da ECD (SPED Contábil) do razão próprio (18/12/2026, FUN-897), do
 * ano inteiro da matriz com as filiais, para importar no PVA. Não assina nem
 * transmite. Com erro na conferência (lote desbalanceado, mês aberto, balanço
 * que não fecha), o arquivo é recusado — a tela mostra o motivo antes.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthContext();
  const naoAchou = () => NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  if (!auth.tenantId || !(await podeNoModulo(auth, "contabil_razao", "ver"))) return naoAchou();
  const p = req.nextUrl.searchParams;
  const ano = Number(p.get("ano"));
  const numero = Number(p.get("numero") ?? "1");
  const id = p.get("empresa") ?? "";
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100 || !/^[0-9a-f-]{36}$/i.test(id)) return naoAchou();
  if (!Number.isInteger(numero) || numero < 1 || numero > 9999) return NextResponse.json({ error: "Número do livro inválido." }, { status: 400 });
  const empresa = await empresaContabilVisivel(auth, id);
  if (!empresa) return naoAchou();
  const ecd = await montarEcd(auth.tenantId, empresa.baseId, ano, numero);
  if (!ecd) return naoAchou();
  const erros = ecd.problemas.filter((x) => x.tom === "erro");
  if (erros.length) return NextResponse.json({ error: erros.map((x) => x.titulo).join(" ") }, { status: 409 });
  await logAudit({
    tenantId: auth.tenantId, userId: auth.userId, action: "contabil.razao.ecd.gerada", entityType: "ContabilPlano", entityId: empresa.baseId,
    metadata: { ano, numero, linhas: ecd.linhas.length, lotes: ecd.entrada.lotes.length, avisos: ecd.problemas.length },
  });
  const cnpj = ecd.entrada.empresa.cnpj.replace(/\D/g, "") || "empresa";
  return new Response(new Uint8Array(arquivoDaEcd(ecd.linhas)), {
    headers: {
      "Content-Type": "text/plain; charset=iso-8859-1",
      "Content-Disposition": contentDispositionDeAnexo(`ECD_${cnpj}_${ano}.txt`),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
