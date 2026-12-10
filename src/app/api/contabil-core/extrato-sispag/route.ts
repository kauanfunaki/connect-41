import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { ehUuid } from "@/lib/contabil-core/entradas";
import { conferirExtratoSispag, planilhaDaConferencia, type Arquivo } from "@/lib/contabil-core/servidor/extratoSispag";

export const runtime = "nodejs";

// A conferência Extrato × SISPAG (09/12/2026, porte do contabil-core `50f239d`/`1f8ca9f`, ferramenta do Concilia
// BPO). Só leitura: os arquivos são lidos em memória e nada é gravado. `formato=xlsx` devolve a planilha de
// conferência do BPO; sem ele, o resultado em JSON para a tela. Quem vê o módulo confere (como a Conciliação).

const MB = 15;

async function arquivo(v: FormDataEntryValue | null): Promise<Arquivo | null> {
  if (!(v instanceof File) || v.size === 0) return null;
  return { bytes: new Uint8Array(await v.arrayBuffer()), nome: v.name };
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "contabil_core", "exportar"))) return NextResponse.json({ error: "Sem acesso ao Contábil Core." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: `O envio chegou incompleto. Algum arquivo passa de ${MB} MB?` }, { status: 400 });
  const empresaId = String(form.get("empresaId") ?? "");
  const agenciaId = String(form.get("agenciaId") ?? "");
  if (!ehUuid(empresaId)) return NextResponse.json({ error: "Empresa não informada." }, { status: 400 });
  if (!ehUuid(agenciaId)) return NextResponse.json({ error: "Escolha a conta bancária." }, { status: 400 });
  for (const campo of ["sispag", "extrato"]) {
    const v = form.get(campo);
    if (v instanceof File && v.size > MB * 1024 * 1024) return NextResponse.json({ error: `O arquivo ${v.name} passa de ${MB} MB.` }, { status: 400 });
  }
  try {
    const sispag = await arquivo(form.get("sispag"));
    if (!sispag) return NextResponse.json({ error: "Envie a consulta de pagamentos do SISPAG." }, { status: 400 });
    const r = await conferirExtratoSispag(ctx.tenantId, empresaId.toLowerCase(), agenciaId.toLowerCase(), sispag, await arquivo(form.get("extrato")));
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 400 });
    if (form.get("formato") === "xlsx") {
      const p = await planilhaDaConferencia(r.valor.resultado);
      return new NextResponse(Buffer.from(p.bytes), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${encodeURIComponent(p.nome)}"; filename*=UTF-8''${encodeURIComponent(p.nome)}`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json({ ok: true, ...r.valor });
  } catch (err) {
    console.error("[contabil-core] extrato × sispag", err instanceof Error ? err.name : "erro");
    return NextResponse.json({ error: "Não deu para conferir os arquivos. Tente de novo." }, { status: 500 });
  }
}
