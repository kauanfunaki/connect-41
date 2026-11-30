import { after, NextRequest, NextResponse } from "next/server";
import { ArquivoGrande, bytesDe, idValido, MB } from "@/lib/contabil-core/conciliacao/rotaDaRevisao";
import { auditarConcilpro, autorizarConcilpro, erroDoConcilpro, recusaDoConcilpro, respostaSemCache, semEmpresa } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { enviarArquivo, processarArquivo } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";
// O processamento roda depois da resposta (`after`) e tem até 600 s (`SEGUNDOS_DO_PROCESSAMENTO`); a folga
// cobre a gravação.
export const maxDuration = 620;

// Enviar o Razão de fornecedores ao ConcilPro (Bloco D, Fase D3b, 30/11/2026): porte do `POST /upload`
// (`concilpro.execute`). Responde na hora com o id e "PROCESSANDO"; a leitura (planilha, ou PDF pelas colunas e
// pela IA do escritório), a gravação e a conciliação FIFO rodam depois da resposta, como o `BackgroundTasks`
// do original. A tela consulta `/arquivos/{id}/status`.

export async function POST(req: NextRequest) {
  const a = await autorizarConcilpro("agir");
  if (a.recusa) return a.recusa;
  try {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: `O envio chegou incompleto. O arquivo passa de ${MB} MB?` }, { status: 400 });
    const empresaId = idValido(form.get("empresa"));
    if (!empresaId) return semEmpresa();
    const f = form.get("arquivo") ?? form.get("file");
    if (!(f instanceof File)) return NextResponse.json({ error: "Envie o arquivo do Razão de fornecedores." }, { status: 400 });
    const bytes = await bytesDe(f);
    const r = await enviarArquivo({ tenantId: a.ctx.tenantId, empresaId, userId: a.ctx.userId }, bytes, f.name);
    if (!r.ok) return recusaDoConcilpro(r);
    await auditarConcilpro(a.ctx, r.valor.auditoria);
    if (r.valor.processar) {
      const arquivoId = r.valor.resposta.arquivoId;
      const quem = a.ctx.userId;
      after(() => processarArquivo(arquivoId, quem));
    }
    return respostaSemCache({ ok: true, envio: r.valor.resposta });
  } catch (err) {
    if (err instanceof ArquivoGrande) return NextResponse.json({ error: `Arquivo maior que o limite de ${MB} MB.` }, { status: 413 });
    return erroDoConcilpro("envio", err, "Não foi possível receber o arquivo para processamento.");
  }
}
