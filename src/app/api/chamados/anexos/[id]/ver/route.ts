import { anexosDoChamado } from "@/lib/chamados/armazenamento";
import { anexoVisivel } from "@/lib/chamados/anexoVisivel";
import { serveInline, tipoDaPrevia } from "@/lib/anexos/previa";
import { leituraDoAnexo } from "@/lib/anexos/previaServidor";
import { disposicaoDoArquivo } from "@/lib/financeiro/pendencias/armazenamento";

export const runtime = "nodejs";

// A pré-visualização do anexo do chamado (02/12/2026, funcionalidade-987):
// imagem e PDF abertos no navegador (inline, e só dentro do próprio Connect —
// ver o `headers()` do next.config); Word e Excel em `?leitura=1`, como texto
// ou células para a tela desenhar. O download continua na rota de cima.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const a = await anexoVisivel(id);
    if (!a) return new Response(null, { status: 404 });
    const tipo = tipoDaPrevia(a.mimeType, a.fileName);
    const leitura = new URL(request.url).searchParams.get("leitura") === "1";
    if (!leitura && !serveInline(tipo)) return new Response(null, { status: 415 });
    const bytes = await anexosDoChamado.lerAnexo(a.fileUrl);
    if (!bytes) return new Response(null, { status: 404 });
    if (leitura) {
      const lido = await leituraDoAnexo(new Uint8Array(bytes), tipo, a.mimeType);
      return Response.json(lido ? { ok: true, leitura: lido } : { ok: false }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": a.mimeType,
        "Content-Disposition": disposicaoDoArquivo(a.fileName, "inline"),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=0, must-revalidate",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
