import { responderOps } from "@/lib/ops/http";
import { autenticarWatcher } from "@/lib/ops/servidor";
import { slugSchema } from "@/lib/ops/regras";
import { empresasDaCarga } from "@/lib/drive/pastaDeRedeServidor";
export const runtime = "nodejs";
// O robô da pasta de rede v2 (MIG-1120, passo E) pergunta a empresa de cada
// pasta de cliente antes da prévia e da carga. Ver empresasDaCarga.
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  return responderOps(async () => {
    const slug = slugSchema.parse((await context.params).slug);
    const w = await autenticarWatcher(request, slug);
    const corpo = (await request.json().catch(() => null)) as { pastas?: unknown } | null;
    return empresasDaCarga(w, corpo?.pastas);
  });
}
