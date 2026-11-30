import { consultaDoConcilpro } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { listarArquivos } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// Os Razões enviados da empresa, o mais novo primeiro (Bloco D, Fase D3b, 30/11/2026): porte do `GET /arquivos`.

export async function GET(req: Request) {
  return consultaDoConcilpro(req, "arquivos", "arquivos", (c) => listarArquivos(c));
}
