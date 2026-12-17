import { resultadoSchema } from "@/lib/bpo/proFrotas/conectado";
import { buildProFrotasWorkbook, reportFileName } from "@/lib/bpo/proFrotas/report";
import { abrirPorta, recusa } from "../porta";

/** O relatório em Excel do resultado que está na tela, salvo ou não. Não grava nada. */
export async function POST(req: Request) {
  const p = await abrirPorta("exportar");
  if (!p.ok) return p.resposta;
  const lido = resultadoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return recusa("O resultado chegou incompleto. Valide de novo.", 400);
  const livro = await buildProFrotasWorkbook(lido.data);
  const nome = encodeURIComponent(reportFileName(lido.data.settings.periodEnd));
  return new Response(Buffer.from(await livro.xlsx.writeBuffer()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nome}"; filename*=UTF-8''${nome}`,
      "Cache-Control": "no-store",
    },
  });
}
