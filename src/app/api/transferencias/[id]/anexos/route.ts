import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { FOLGA_DO_ENVELOPE, tamanhoMaximoNoDrive } from "@/lib/drive/limiteServidor";
import { rotuloDoLimite } from "@/lib/drive/tipoDoArquivo";
import { anexarNaTransferencia } from "@/lib/transferencias/anexar";

// Um documento por requisição, com o progresso de cada um na tela, como no
// envio dos Arquivos (src/app/api/arquivos/enviar/route.ts).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const limite = tamanhoMaximoNoDrive();
  if (Number(req.headers.get("content-length") ?? 0) > limite + FOLGA_DO_ENVELOPE) {
    return NextResponse.json({ error: `O arquivo passa de ${rotuloDoLimite(limite)}.` }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ error: "Escolha um arquivo." }, { status: 400 });
  try {
    const r = await anexarNaTransferencia(ctx, (await params).id, { enviados: [arquivo], dosArquivos: [] });
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.naoAchou ? 404 : 400 });
    return NextResponse.json({ ok: true, id: r.ids[0] });
  } catch (err) {
    console.error("[transferencias] anexo", err);
    return NextResponse.json({ error: "Não deu para guardar o arquivo. Tente de novo." }, { status: 500 });
  }
}
