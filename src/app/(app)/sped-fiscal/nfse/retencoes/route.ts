import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { podeNoModulo } from "@/lib/auth/modulo";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { periodoDasRetencoes, ROTULO_DO_SENTIDO } from "@/lib/fiscal/motor/nfse";
import { carregarRetencoesNfse } from "@/lib/fiscal/motor/telas/nfse";

export const dynamic = "force-dynamic";

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status, headers: { "Cache-Control": "no-store" } });
const reais = (centavos: number) => centavos / 100;

/**
 * "Baixar planilha" da aba Retenções da NFS-e: o mesmo resumo da tela (por
 * competência e sentido), do período De/Até da URL, em Excel.
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "fiscal_acervo", "ver"))) return erro("Não encontrado.", 404);
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const tela = await prepararTelaDoMotor(params);
  if (!tela?.contexto) return erro("A integração com o motor SPED não está configurada.", 404);
  const periodo = periodoDasRetencoes(params.de, params.ate, tela.contexto.competencia);
  if (periodo.erro) return erro(periodo.erro, 422);
  const r = await carregarRetencoesNfse(tela, periodo);
  if (r.erro !== null) return erro(r.erro, r.status || 502);

  const planilha = await gerarPlanilhaDeTabelas({
    abas: [{
      aba: "Retenções", tabela: "Retencoes_NFSe",
      colunas: [
        { nome: "Competência", tipo: "texto", largura: 12 }, { nome: "Sentido", tipo: "texto", largura: 12 },
        { nome: "Notas", tipo: "inteiro" }, { nome: "Com retenção", tipo: "inteiro" }, { nome: "Retenção não lida", tipo: "inteiro" }, { nome: "Canceladas (fora)", tipo: "inteiro" },
        { nome: "CSRF (PIS+COFINS+CSLL)", tipo: "reais" }, { nome: "IRRF", tipo: "reais" }, { nome: "INSS retido", tipo: "reais" }, { nome: "ISS retido", tipo: "reais" }, { nome: "Total retido", tipo: "reais" },
      ],
      linhas: r.dados.linhas.map((l) => [l.competencia, ROTULO_DO_SENTIDO[l.sentido], l.notas, l.comRetencao, l.naoLidas, l.canceladas, reais(l.csrf), reais(l.irrf), reais(l.inss), reais(l.iss), reais(l.total)]),
      semLinhas: "Nenhuma NFS-e no período.",
    }],
    filtros: [
      ["Raiz", tela.contexto.raiz],
      ["Período", `${periodo.de} a ${periodo.ate}`],
      ["Fonte", "Acervo de documentos fiscais do Connect. Retenção não lida: a NFS-e veio do índice do SPED, sem o XML; não é zero."],
      ...(r.dados.truncada ? [["Atenção", "O período passou do teto de notas lidas de uma vez: a soma está incompleta."] as [string, string]] : []),
    ],
  });
  const arquivo = `retencoes-nfse-${tela.contexto.raiz}-${periodo.de}-a-${periodo.ate}.xlsx`;
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "fiscal.exportacao.retencoes_nfse",
    metadata: { raiz: tela.contexto.raiz, de: periodo.de, ate: periodo.ate, formato: "xlsx", arquivo },
  });
  return new NextResponse(new Uint8Array(planilha), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${arquivo}"`, "Cache-Control": "no-store" },
  });
}
