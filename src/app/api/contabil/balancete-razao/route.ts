import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { ErroDaLeitura, lerBalanceteDaDominio, lerRazaoDaDominio, periodoBR } from "@/lib/contabil/dominio/leitores";
import { competenciaBR, ehCompetencia, ehTipoDaImportacao, formatoDoArquivo, MB_POR_ARQUIVO, MODULO_DO_BALANCETE, ROTULO_DO_TIPO } from "@/lib/contabil/dominio/regras";
import { empresaDoBalancete, gravarImportacaoNoBanco } from "@/lib/contabil/dominio/servidor";

export const runtime = "nodejs";

const responder = (corpo: object, status = 200) => NextResponse.json(corpo, { status });

// A importação do balancete ou do razão exportado da Domínio (18/12/2026, FUN-1463). Rota, e não
// server action, como na Revisão do fechamento: um arquivo por requisição, por XHR, para o navegador
// mostrar o progresso. O arquivo é lido aqui e não fica guardado: só as contas e os lançamentos.
export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return responder({ error: "Não autenticado" }, 401);
  // Sem o módulo, a resposta é a de uma rota que não existe.
  if (!(await podeNoModulo(ctx, MODULO_DO_BALANCETE, "agir"))) return responder({ error: "Não encontrado." }, 404);

  const form = await req.formData().catch(() => null);
  if (!form) return responder({ error: `O envio chegou incompleto. O arquivo passa de ${MB_POR_ARQUIVO} MB?` }, 400);
  const tipo = form.get("tipo");
  const competencia = form.get("competencia");
  const arquivo = form.get("arquivo");
  if (!ehTipoDaImportacao(tipo)) return responder({ error: "Escolha se o arquivo é o balancete ou o razão." }, 400);
  if (!ehCompetencia(competencia)) return responder({ error: "Competência inválida." }, 400);
  if (!(arquivo instanceof File) || arquivo.size === 0) return responder({ error: "Escolha um arquivo." }, 400);
  if (arquivo.size > MB_POR_ARQUIVO * 1024 * 1024) return responder({ error: `O arquivo passa de ${MB_POR_ARQUIVO} MB.` }, 400);

  const empresa = await empresaDoBalancete(ctx, String(form.get("empresa") ?? ""));
  if (!empresa) return responder({ error: "Empresa não encontrada." }, 404);
  const foraDoFoco = await recusaDoFoco(ctx, [empresa.id]);
  if (foraDoFoco) return responder({ error: foraDoFoco }, 400);

  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let gravado;
  let ignoradas: number;
  try {
    const comum = { tenantId: ctx.tenantId, companyId: empresa.id, competencia, arquivoNome: arquivo.name, formato: formatoDoArquivo(arquivo.name), usuarioId: ctx.userId };
    if (tipo === "balancete") {
      const lido = await lerBalanceteDaDominio(arquivo.name, bytes, competencia);
      ignoradas = lido.ignoradas.length;
      gravado = await gravarImportacaoNoBanco({ ...comum, tipo, lido, periodo: lido.periodo ? periodoBR(lido.periodo) : null });
    } else {
      const lido = await lerRazaoDaDominio(arquivo.name, bytes, competencia);
      ignoradas = lido.ignoradas.length;
      gravado = await gravarImportacaoNoBanco({ ...comum, tipo, lido, periodo: lido.periodo ? periodoBR(lido.periodo) : null });
    }
  } catch (err) {
    if (err instanceof ErroDaLeitura) return responder({ error: err.message }, 400);
    console.error("[contabil/balancete-razao] importação", err instanceof Error ? err.name : "erro");
    return responder({ error: "Não deu para ler ou guardar o arquivo. Tente de novo." }, 500);
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "contabil.dominio.importado",
    entityType: "DominioImportacao",
    entityId: gravado.id,
    metadata: { nome: `${ROTULO_DO_TIPO[tipo]} de ${competenciaBR(competencia)} · ${empresa.nome}`, arquivo: arquivo.name, linhas: gravado.linhasLidas, ignoradas, substituiu: gravado.substituiu },
  });
  return responder({ ok: true, id: gravado.id, linhasLidas: gravado.linhasLidas, ignoradas, substituiu: gravado.substituiu });
}
