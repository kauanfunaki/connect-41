import { after, NextRequest, NextResponse } from "next/server";
import { sincronizarTodasAsContasOmie } from "@/lib/integracoes/omie/sincronizacao";
import { sincronizarTodoOFinanceiroOmie } from "@/lib/integracoes/omie/sincronizacaoFinanceiro";
import { lerEstoquesDaMadrugada } from "@/lib/integracoes/omie/estoqueServidor";
import { lerProducoesDaMadrugada } from "@/lib/integracoes/omie/producaoServidor";
import { lerNotasDaMadrugada } from "@/lib/integracoes/omie/recebimentosServidor";

export const dynamic = "force-dynamic";

// Notas emitidas no Omie → acervo fiscal (Fase 1b). Chamado pelo n8n a cada
// 30 minutos, sem sessão. Na mesma chamada, as contas a pagar e a receber das
// empresas que já importaram as contas uma vez (no máximo a cada 6 h cada), para
// não precisar de outro workflow no n8n — mesmo padrão das outras rotas de cron (token de
// serviço; "/api/cron/" já está em PUBLIC_PATHS no proxy). Só lê o Omie.
//
// Também a leitura do espelho do estoque (06/12/2026, MEL-1145): entre 2h e 6h,
// algumas empresas por chamada, depois da resposta (`after`), para o n8n não
// esperar a leitura do estoque. Fora desse horário, não faz nada.
//
// Depois do estoque, a da Produção (08/12/2026, FUN-1227): uma depois da
// outra, para o "Falta comprar" usar o saldo já relido e a fila do Omie não
// receber as duas leituras ao mesmo tempo.
//
// Depois da Produção, a das notas de entrada (os recebimentos de NF-e,
// 08/12/2026, módulo 5 do plano do BPO), na mesma fila e pelo mesmo motivo.
export async function POST(req: NextRequest) {
  const expected = process.env.CRON_SERVICE_TOKEN;
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!expected || !token || token !== expected) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }

  after(async () => {
    await lerEstoquesDaMadrugada().catch((err) => {
      console.error("[cron/omie-notas] estoque", err);
    });
    await lerProducoesDaMadrugada().catch((err) => {
      console.error("[cron/omie-notas] produção", err);
    });
    await lerNotasDaMadrugada().catch((err) => {
      console.error("[cron/omie-notas] notas de entrada", err);
    });
  });

  try {
    const contas = await sincronizarTodasAsContasOmie();
    const financeiro = await sincronizarTodoOFinanceiroOmie();
    // 200 mesmo com conta em erro: o erro fica na conta (tela de Integrações), e
    // uma chave vencida não deve deixar o cron inteiro vermelho.
    return NextResponse.json({ ok: true, contas, financeiro });
  } catch (err) {
    console.error("[cron/omie-notas]", err);
    return NextResponse.json({ ok: false, error: "Falha ao ler as notas do Omie" }, { status: 500 });
  }
}
