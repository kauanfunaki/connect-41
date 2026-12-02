"use server";

// "Gerar com a Ceci" no Novo fluxo (02/12/2026, funcionalidade-983; decisões
// 29–37 dos Ajustes Gerais). A Ceci escreve o rascunho a partir de uma
// descrição ou de um manual do setor; o rascunho vira um fluxo em versão 0, já
// na árvore, com o selo "Rascunho da Ceci", e uma proposta pendente. Abre no
// editor; nada vale até "Salvar versão 1", que fecha a proposta como aprovada
// (sem mudança) ou editada.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { getEnabledModuleCodes } from "@/lib/modules";
import { getSectorMaps } from "@/lib/sectors";
import { gerarEstruturado } from "@/lib/ai";
import { estadoDosAgentes } from "@/lib/ia/data";
import { inicioDoDiaEmSaoPaulo } from "@/lib/ia/chat/regras";
import { criarProposta } from "@/lib/ia/propostas";
import { textoDoHtml } from "@/lib/ia/ferramentas-ajuda";
import { lerFluxo } from "@/lib/fluxos/etapas";
import { ehTelaDoConnect, telasParaEscolher } from "@/lib/fluxos/telas";
import { MODULO_FLUXOS, podeEditarOsFluxos } from "@/lib/fluxos/regras";
import { pastaDoEscritorio } from "@/lib/fluxos/servidor";
import {
  AGENTE_DOS_FLUXOS,
  GERACOES_POR_DIA,
  LIMITE_DA_DESCRICAO,
  LIMITE_DO_MANUAL,
  SISTEMA_DA_GERACAO,
  etapasDaGeracao,
  schemaDaGeracao,
  type FonteDaGeracao,
} from "@/lib/fluxos/geracao";

export type EntradaDaGeracao = { pastaId: string; titulo: string; fonte: FonteDaGeracao; texto?: string; manualId?: string };

/** O manual do setor como texto, página a página, no teto do que vai ao modelo. */
async function textoDoManual(tenantId: string, setor: string, manualId: string): Promise<{ titulo: string; texto: string } | null> {
  const manual = await getPrisma().manualDocument.findFirst({
    // Só manual do setor da pasta (decisão 35): nunca de outro setor.
    where: { id: manualId, tenantId, sectorCode: setor },
    select: { title: true, pages: { orderBy: { order: "asc" }, select: { title: true, content: true } } },
  });
  if (!manual) return null;
  const texto = manual.pages
    .map((p) => `## ${p.title}\n${p.content ? textoDoHtml(p.content) : ""}`)
    .join("\n\n")
    .slice(0, LIMITE_DO_MANUAL);
  return { titulo: manual.title, texto };
}

export async function gerarRascunhoDeFluxo(entrada: EntradaDaGeracao): Promise<{ error: string } | { id: string }> {
  const ctx = await getAuthContext();
  const { tenantId, userId } = ctx;
  if (!tenantId || !userId) return { error: "Não autenticado" };
  const ligados = await getEnabledModuleCodes(tenantId);
  if (!ligados.has(MODULO_FLUXOS)) return { error: "O Repositório de fluxos está desligado." };
  const pasta = await pastaDoEscritorio(ctx, entrada.pastaId);
  if (!pasta) return { error: "Pasta não encontrada." };
  // Gera quem já edita fluxos no setor (decisão 30).
  if (!podeEditarOsFluxos(ctx, pasta.sectorCode)) return { error: "Sem permissão para criar fluxo neste setor." };
  const nome = (entrada.titulo ?? "").trim();
  if (!nome || nome.length > 160) return { error: "Dê um nome ao fluxo (até 160 letras)." };

  const estado = (await estadoDosAgentes(tenantId, [AGENTE_DOS_FLUXOS])).get(AGENTE_DOS_FLUXOS);
  if (!estado?.ligado || !estado.temChave) return { error: "A Ceci · Fluxos não está ligada. Peça a quem administra em Administração › IA." };

  const prisma = getPrisma();
  const hoje = await prisma.agentRun.count({ where: { tenantId, agentCode: AGENTE_DOS_FLUXOS, userId, startedAt: { gte: inicioDoDiaEmSaoPaulo(new Date()) } } });
  if (hoje >= GERACOES_POR_DIA) return { error: `Você já gerou ${GERACOES_POR_DIA} fluxos hoje. Amanhã a Ceci volta a gerar.` };

  let fonte: string;
  let fonteRotulo: string;
  if (entrada.fonte === "manual") {
    const manual = entrada.manualId ? await textoDoManual(tenantId, pasta.sectorCode, entrada.manualId) : null;
    if (!manual) return { error: "Escolha um manual deste setor." };
    if (manual.texto.trim().length < 50) return { error: "Esse manual tem pouco texto para virar fluxo." };
    fonte = manual.texto;
    fonteRotulo = `o manual “${manual.titulo}”`;
  } else {
    const texto = (entrada.texto ?? "").trim();
    if (texto.length < 30) return { error: "Descreva o processo com mais detalhes: quem faz o quê, em que ordem e o que decide." };
    if (texto.length > LIMITE_DA_DESCRICAO) return { error: `A descrição passa de ${LIMITE_DA_DESCRICAO} caracteres.` };
    fonte = texto;
    fonteRotulo = "uma descrição";
  }

  const { labels } = await getSectorMaps(tenantId);
  const setores = Object.keys(labels);
  const telas = telasParaEscolher(ligados).map((t) => ({ href: t.href, rotulo: t.rotulo }));
  const pedido = [
    `Setor do fluxo: ${labels[pasta.sectorCode] ?? pasta.sectorCode} (código "${pasta.sectorCode}").`,
    `Nome do fluxo: ${nome}.`,
    `Setores do escritório (código — nome): ${setores.map((c) => `${c} — ${labels[c]}`).join("; ")}.`,
    `Telas do Connect (endereço — nome): ${telas.map((t) => `${t.href} — ${t.rotulo}`).join("; ")}.`,
    "",
    `O processo, a partir de ${fonteRotulo}:`,
    fonte,
  ].join("\n");

  let valor: unknown;
  let runId: string | null;
  try {
    ({ valor, runId } = await gerarEstruturado({
      tenantId,
      agentCode: AGENTE_DOS_FLUXOS,
      sistema: SISTEMA_DA_GERACAO,
      texto: pedido,
      nome: "rascunho_de_fluxo",
      schema: schemaDaGeracao(setores, telas.map((t) => t.href)),
      maxTokens: 8000,
      timeoutMs: 120_000,
      contexto: { userId, entityType: "pasta_de_fluxos", entityId: pasta.id },
    }));
  } catch (err) {
    console.error("[gerarRascunhoDeFluxo]", err);
    return { error: err instanceof Error && err.message ? err.message : "A Ceci não respondeu agora. Tente de novo." };
  }

  const gerado = etapasDaGeracao(valor, { setores: new Set(setores), telas: new Set(telas.map((t) => t.href)), setorDoFluxo: pasta.sectorCode });
  if (!gerado.ok) return { error: gerado.erro };
  // O mesmo leitor do "Salvar versão": não grava v0 que quebre o desenho de quem só lê.
  const lido = lerFluxo(gerado.etapas, { telaValida: ehTelaDoConnect, setores: new Set(setores) });
  if (!lido.ok) return { error: `A Ceci montou um fluxo com um problema (${lido.mensagem}). Tente de novo ou descreva com mais detalhes.` };
  const avisos = [...gerado.avisos, ...lido.avisos.map((a) => a.mensagem)];

  try {
    const ultimo = await prisma.flowDoc.findFirst({ where: { folderId: pasta.id }, orderBy: { order: "desc" }, select: { order: true } });
    const fluxo = await prisma.flowDoc.create({
      data: { tenantId, folderId: pasta.id, title: nome, steps: lido.etapas, ownerUserId: userId, createdById: userId, order: (ultimo?.order ?? -1) + 1 },
    });
    await criarProposta({
      tenantId,
      agentCode: AGENTE_DOS_FLUXOS,
      sectorCode: pasta.sectorCode,
      runId,
      entityType: "FlowDoc",
      entityId: fluxo.id,
      title: `Rascunho do fluxo “${nome}”`,
      payload: { fonte: entrada.fonte, fonteRotulo, etapas: lido.etapas, avisos },
      confidence: null,
      createdById: userId,
    });
    await logAudit({ tenantId, userId, action: "fluxo.create", entityType: "FlowDoc", entityId: fluxo.id, metadata: { title: nome, pasta: pasta.title, geradoPelaCeci: true, fonte: entrada.fonte } });
    revalidatePath("/apoio/fluxos");
    return { id: fluxo.id };
  } catch (err) {
    console.error("[gerarRascunhoDeFluxo] gravação", err);
    return { error: "Erro ao gravar o rascunho." };
  }
}
