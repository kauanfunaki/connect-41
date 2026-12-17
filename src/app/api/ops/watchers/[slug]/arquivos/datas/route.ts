import { responderOps } from "@/lib/ops/http";
import { autenticarWatcher } from "@/lib/ops/servidor";
import { slugSchema } from "@/lib/ops/regras";
import { gravarDatasDaRede } from "@/lib/drive/datasDaRede";
export const runtime = "nodejs";
// As datas de modificação dos arquivos que a carga já mandou (17/12/2026,
// MEL-1418): scripts/datas-da-rede.mjs lê do estado do robô e manda aqui.
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  return responderOps(async () => {
    const slug = slugSchema.parse((await context.params).slug);
    const w = await autenticarWatcher(request, slug);
    return gravarDatasDaRede(w.tenantId, await request.json().catch(() => null));
  });
}
