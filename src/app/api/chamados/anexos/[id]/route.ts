import { anexosDoChamado } from "@/lib/chamados/armazenamento";
import { anexoVisivel } from "@/lib/chamados/anexoVisivel";
import { respostaDoAnexo } from "@/lib/financeiro/pendencias/armazenamento";

export const runtime = "nodejs";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    // A regra de quem vê é a mesma da pré-visualização (`anexoVisivel`, 02/12/2026).
    const a = await anexoVisivel(id);
    if (!a) return new Response(null, { status: 404 });
    const bytes = await anexosDoChamado.lerAnexo(a.fileUrl);
    return bytes ? respostaDoAnexo(bytes, a) : new Response(null, { status: 404 });
  } catch { return new Response(null, { status: 404 }); }
}
