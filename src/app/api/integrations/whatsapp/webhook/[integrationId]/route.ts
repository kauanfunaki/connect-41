import { NextRequest, NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { lerConfig } from "@/lib/integracoes/data";
import { CODIGOS_COM_WEBHOOK, ehDoAtendimento, provedorDaIntegracao } from "@/lib/whatsapp/provedores";
import { atenderMensagem, tratarNaoTexto, type Conexao } from "@/lib/whatsapp/atendimento";
import { atenderEntrada, atenderMidia } from "@/lib/atendimento/entrada";
import { ehDaMeta, lerCobrancas } from "@/lib/whatsapp/custos";
import { gravarCobrancas } from "@/lib/whatsapp/custos-dados";
import { soDoNumero } from "@/lib/whatsapp/payload";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

/**
 * Chamado pelo provedor de WhatsApp, de fora, sem sessão.
 *
 * O `integrationId` da URL **não autentica nada** — ele só diz qual conexão
 * atende, e é pela conexão que se sabe o provedor (Meta, Evolution). Quem
 * autentica é o `autenticar` do provedor. Tratar o id como segredo seria deixar
 * a porta aberta para qualquer um inventar mensagem de candidato dentro do
 * Connect.
 */
async function carregarConexao(integrationId: string): Promise<Conexao | null> {
  const prisma = getPrisma();
  const linha = await prisma.tenantIntegration.findFirst({
    where: { id: integrationId, integrationCode: { in: CODIGOS_COM_WEBHOOK } },
    select: { id: true, tenantId: true, integrationCode: true, enabled: true, configEnc: true },
  });
  return linha ?? null;
}

/** A verificação de posse por GET, para o provedor que faz uma (a Meta, ao cadastrar o webhook). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ integrationId: string }> }) {
  const { integrationId } = await params;
  const conexao = await carregarConexao(integrationId);
  const provedor = conexao ? provedorDaIntegracao(conexao.integrationCode) : null;
  if (!conexao || !provedor) return new NextResponse("não encontrado", { status: 404 });
  if (!provedor.verificarPosse) return new NextResponse("método não suportado", { status: 405 });

  const r = provedor.verificarPosse(new URL(req.url), lerConfig(conexao.configEnc));
  if (!r.ok) {
    console.error("[whatsapp:webhook] verificação recusada", integrationId, r.motivo);
    return new NextResponse("proibido", { status: 403 });
  }
  // Texto puro, sem JSON: é o que a Meta espera de volta.
  return new NextResponse(r.resposta, {
    status: 200,
    headers: { "content-type": "text/plain" },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ integrationId: string }> }) {
  const { integrationId } = await params;

  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload grande demais" }, { status: 413 });
  }

  const conexao = await carregarConexao(integrationId);
  const provedor = conexao ? provedorDaIntegracao(conexao.integrationCode) : null;
  if (!conexao || !provedor) return NextResponse.json({ error: "não encontrado" }, { status: 404 });

  const config = lerConfig(conexao.configEnc);
  const verificacao = provedor.autenticar(
    { corpoBruto: rawBody, cabecalhos: req.headers, url: new URL(req.url) },
    config
  );
  if (!verificacao.ok) {
    console.error("[whatsapp:webhook] não autenticado", integrationId, verificacao.motivo);
    return NextResponse.json({ error: "não autenticado" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    // 200 mesmo assim: corpo ilegível não melhora com reentrega, e devolver
    // erro só faria o provedor insistir com o mesmo lixo.
    console.error("[whatsapp:webhook] corpo não é JSON", integrationId);
    return NextResponse.json({ ok: true });
  }

  // Na Meta, só o que é do número desta conexão (BUG-1104): o app e o segredo
  // podem ser os mesmos de outro escritório.
  if (ehDaMeta(conexao.integrationCode)) payload = soDoNumero(payload, config.phoneNumberId);

  const evento = provedor.lerEvento(payload);

  // O custo (02/12/2026, FUN-966): a Meta manda a cobrança de cada mensagem
  // enviada no status dela (`pricing`). Grava antes de sair cedo; nunca lança.
  if (ehDaMeta(conexao.integrationCode)) {
    const cobrancas = lerCobrancas(payload);
    if (cobrancas.length > 0) await gravarCobrancas(conexao, cobrancas);
  }

  // Confirmação de entrega e leitura é a maior parte do volume. Sai cedo.
  if (evento.somenteStatus) return NextResponse.json({ ok: true });

  // O número do escritório (Atendimento, 10/11/2026) desvia aqui: nada do
  // atendimento de candidato roda para ele. Mesma regra de idempotência, pelo
  // `waMessageId` único de `AtendimentoMensagem`.
  if (ehDoAtendimento(conexao.integrationCode)) {
    for (const m of evento.mensagens) {
      try {
        console.info("[atendimento:webhook]", m.waMessageId, await atenderEntrada(conexao, provedor, m));
      } catch (err) {
        console.error("[atendimento:webhook] falha ao receber", m.waMessageId, err);
      }
    }
    for (const i of evento.ignoradas) {
      try {
        console.info("[atendimento:webhook]", i.waMessageId, await atenderMidia(conexao, provedor, i));
      } catch (err) {
        console.error("[atendimento:webhook] falha ao receber mídia", i.waMessageId, err);
      }
    }
    return NextResponse.json({ ok: true });
  }

  // ─── Por que o processamento é aguardado, e não solto em background ────────
  //
  // O provedor reentrega quando não recebe 200 em poucos segundos, e uma
  // conversa com o modelo pode passar disso. A tentação é responder 200 e
  // processar depois; num runtime serverless isso mata o trabalho no meio, e o
  // candidato fica sem resposta sem ninguém saber.
  //
  // Então esperamos — e a reentrega é tratada onde ela realmente se resolve: o
  // `waMessageId` único em `WhatsappMessage`. Se o provedor reentregar, a
  // segunda passada para na gravação da entrada e não gera segunda resposta.
  //
  // Desde 30/09 a espera pode ser maior: cada conversa atende uma mensagem por
  // vez, e mensagens seguidas esperam alguns segundos para virar uma resposta
  // só (`src/lib/whatsapp/fila.ts`). A reentrega continua morrendo no mesmo lugar.
  for (const m of evento.mensagens) {
    try {
      const desfecho = await atenderMensagem(conexao, provedor, m);
      console.info("[whatsapp:webhook]", m.waMessageId, desfecho);
    } catch (err) {
      // Uma mensagem que falha não derruba as outras do lote.
      console.error("[whatsapp:webhook] falha ao atender", m.waMessageId, err);
    }
  }

  for (const i of evento.ignoradas) {
    try {
      const desfecho = await tratarNaoTexto(conexao, provedor, i);
      console.info("[whatsapp:webhook]", i.waMessageId, desfecho);
    } catch (err) {
      console.error("[whatsapp:webhook] falha ao tratar não-texto", i.waMessageId, err);
    }
  }

  // Sempre 200: a Meta desativa o webhook depois de muitos erros, e um erro
  // nosso ao processar não é motivo para o provedor reentregar — a reentrega
  // geraria trabalho repetido, não conserto.
  return NextResponse.json({ ok: true });
}
