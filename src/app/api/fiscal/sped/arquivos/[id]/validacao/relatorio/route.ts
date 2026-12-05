import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { ErroDoMotor } from "@/lib/sped/motor";
import { abrirMotor, estabelecimentosDaRaiz } from "@/lib/fiscal/motor/servidor";

export const dynamic = "force-dynamic";

const NAO_ENCONTRADO = () => NextResponse.json({ error: "Relatório não encontrado." }, { status: 404 });

/**
 * O relatório da pré-validação no formato do PVA (API-CONNECT §6.4), para a
 * aba Validação de Entrega (04/12/2026, MIG-1056, fase 4). Abre como texto na
 * aba nova; com `?baixar=1`, vem como arquivo `.txt`.
 *
 * A fronteira é a do download do SPED: a raiz da URL só vale se estiver entre
 * as do escritório, e o arquivo só se for de um estabelecimento que a pessoa
 * vê. Fora disso, 404, sem dizer qual dos casos foi.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const auth = await getAuthContext();
  if (!auth.tenantId || !(await podeNoModulo(auth, "fiscal_entregas", "ver"))) return NAO_ENCONTRADO();
  const { id: bruto } = await ctx.params;
  const id = Number(bruto);
  const raiz = req.nextUrl.searchParams.get("raiz") ?? "";
  const rodadaBruta = req.nextUrl.searchParams.get("validacao");
  const rodada = rodadaBruta === null ? undefined : Number(rodadaBruta);
  if (!Number.isSafeInteger(id) || id < 1 || !/^\d{8}$/.test(raiz) || (rodada !== undefined && (!Number.isSafeInteger(rodada) || rodada < 1))) return NAO_ENCONTRADO();
  const motor = await abrirMotor(auth.tenantId);
  if (!motor) return NextResponse.json({ error: "A integração com o motor SPED não está configurada." }, { status: 503 });
  if (!motor.raizes.includes(raiz)) return NAO_ENCONTRADO();

  try {
    const [arquivo, mapa] = await Promise.all([motor.cliente.obterArquivo(raiz, id), estabelecimentosDaRaiz(auth.tenantId, raiz)]);
    if (!mapa.visiveis.some((e) => e.cnpj === arquivo.cnpj)) return NAO_ENCONTRADO();
    const texto = await motor.cliente.relatorioDaValidacao(raiz, id, rodada);
    const baixar = req.nextUrl.searchParams.get("baixar") === "1";
    return new Response(texto, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename="validacao-sped-${id}.txt"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof ErroDoMotor) {
      const status = err.status === 404 ? 404 : err.status >= 400 && err.status < 500 ? 409 : 502;
      return NextResponse.json({ error: err.status === 404 ? "Este arquivo ainda não tem relatório de validação." : err.message, codigo: err.codigo }, { status });
    }
    console.error("[fiscal/sped/validacao/relatorio]", err);
    return NextResponse.json({ error: "Falha ao buscar o relatório no motor SPED." }, { status: 502 });
  }
}
