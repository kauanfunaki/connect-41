// A bateria da Ceci (04/12/2026): passa os casos de src/lib/ia/bateria pelos
// processos reais da Ceci e mede o acerto, campo a campo.
//
// Processos (--processos, separados por vírgula; padrão: todos):
//   triagem              a classificação depois do envio (`classificar`, com os exemplos do histórico)
//   revisao              a revisão antes de abrir (`pedirRevisao`): categoria, título, tags e perguntas
//   chat_chamado         abrir chamado pela conversa (`prepararPerguntaDoChat`, até 3 voltas)
//   chat_encaminhamento  a pergunta de outro setor vai para a Ceci certa
//   chat_ajuda           a Ajuda diz onde fica a tela, com o link
//   chat_telas           arquivos e telas de todo o Connect: foi ver, em vez de mandar procurar. Daqui não há
//                        sessão de navegador, e `ler_tela` volta sem a tela: mede a escolha da consulta
//   chat_orquestrador    "já existe algo que faz X?" consulta o Orquestrador
//   fluxo                "Gerar com a Ceci" no Novo fluxo, do texto às etapas
//
// Nada é aberto nem criado: a triagem e a revisão só perguntam à IA; o chat só
// prepara os cartões (ninguém clica em "Abrir chamado"); o fluxo é gerado e
// conferido em memória, sem gravar o rascunho. O que fica no banco é o que
// toda chamada de IA deixa (AgentRun, que conta no teto do agente) e, no chat,
// as conversas — no nome de quem roda (--usuario), renomeadas para
// "[bateria] …" no fim. As perguntas do chat contam no limite do dia dessa
// pessoa (30): rode em lotes. A triagem, a revisão e o fluxo contam no teto
// mensal do agente no escritório: a bateria não passa da metade dele. A bateria para quando o limite do dia chega,
// como a tela pararia; --limite-diario <n> muda o teto (decisão de quem roda).
//
// No PowerShell (o banco precisa terminar em _verificacao; outro, só com
// --banco igual ao nome da URL — decisão de quem roda):
//
//   npx prisma generate
//   npx tsx --env-file=.env.localdev scripts/bateria-ceci.ts --tenant <id> --usuario <id> --rodada antes --processos triagem --lote 1/2
//   npx tsx --env-file=.env.localdev scripts/bateria-ceci.ts --relatorio antes,depois --saida .local/bateria-ceci
//
// As respostas ficam em <saida>/<rodada>/<processo>.json (um caso já gravado
// não roda de novo; --refazer força). --fixture grava a última rodada, sem
// texto livre da produção, em src/lib/ia/bateria/respostasGravadas.json — é o
// que o teste do CI confere.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getPrisma } from "../src/lib/prisma";
import type { AuthContext } from "../src/lib/auth/context";
import { prepararCatalogo } from "../src/lib/chamados/catalogo-servidor";
import { A_CLASSIFICAR, caminhoDaCategoria, categoriasClassificaveis } from "../src/lib/chamados/catalogo";
import { classificar } from "../src/lib/chamados/classificacao";
import { pedirRevisao } from "../src/lib/chamados/revisao";
import { exemplosParaATriagem } from "../src/lib/chamados/historico-servidor";
import { configDoHelpdesk } from "../src/lib/chamados/contexto";
import { categoriaSchema, dadosSchema, tituloDaDescricao } from "../src/lib/chamados/regras";
import { prepararPerguntaDoChat } from "../src/lib/ia/chat/responder";
import { LIMITE_DE_PERGUNTAS_POR_DIA, textoDoPasso } from "../src/lib/ia/chat/regras";
import { gerarEstruturado } from "../src/lib/ai";
import { agenteDoCatalogo, configEfetiva } from "../src/lib/ia/catalogo";
import { gastoDoMes } from "../src/lib/ia/data";
import { getSectorMaps } from "../src/lib/sectors";
import { getEnabledModuleCodes } from "../src/lib/modules";
import { telasParaEscolher } from "../src/lib/fluxos/telas";
import { AGENTE_DOS_FLUXOS, SISTEMA_DA_GERACAO, pedidoDaGeracao, schemaDaGeracao } from "../src/lib/fluxos/geracao";
import { CASOS_DA_TRIAGEM } from "../src/lib/ia/bateria/casosDaTriagem";
import { CASOS_DAS_TELAS, CASOS_DA_AJUDA, CASOS_DE_CHAMADO_NO_CHAT, CASOS_DE_ENCAMINHAMENTO, CASOS_DO_ORQUESTRADOR, type PerfilSimulado } from "../src/lib/ia/bateria/casosDoChat";
import { CASOS_DO_FLUXO } from "../src/lib/ia/bateria/casosDoFluxo";
import {
  avaliarAjuda, avaliarTela, avaliarChamadoNoChat, avaliarEncaminhamento, avaliarFluxo, avaliarOrquestrador, avaliarTriagem, montarRelatorio, taxas,
  type RespostaDaTriagem, type RespostaDoChat, type RespostaDoFluxo, type Rodada,
} from "../src/lib/ia/bateria/avaliacao";
import { avaliarRodada, montarFluxo, paraOFixture, PROCESSOS, type Processo, type RespostasGravadas } from "../src/lib/ia/bateria/rodada";

function argumento(nome: string): string | null {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}
const bandeira = (nome: string) => process.argv.includes(`--${nome}`);
function bancoDaUrl(url: string | undefined): string {
  try { return decodeURIComponent(new URL(url ?? "").pathname.replace(/^\//, "")); } catch { return ""; }
}

const SAIDA = argumento("saida") ?? ".local/bateria-ceci";
const LIMITE_DIARIO = Number(argumento("limite-diario") ?? LIMITE_DE_PERGUNTAS_POR_DIA);
const lerJson = <T>(arquivo: string, padrao: T): T => (existsSync(arquivo) ? (JSON.parse(readFileSync(arquivo, "utf8")) as T) : padrao);
const gravarJson = (arquivo: string, valor: unknown) => { mkdirSync(path.dirname(arquivo), { recursive: true }); writeFileSync(arquivo, `${JSON.stringify(valor, null, 2)}\n`); };
const arquivoDe = (rodada: string, processo: string) => path.join(SAIDA, rodada, `${processo}.json`);

/** O lote "2/4": a segunda das quatro fatias da lista. */
function doLote<T>(lista: readonly T[]): readonly T[] {
  const lote = argumento("lote");
  if (!lote) return lista;
  const [n, de] = lote.split("/").map(Number);
  const tam = Math.ceil(lista.length / de);
  return lista.slice((n - 1) * tam, n * tam);
}
function filtrar<T extends { id: string }>(lista: readonly T[]): readonly T[] {
  const so = argumento("casos")?.split(",").map(s => s.trim()).filter(Boolean);
  return doLote(so ? lista.filter(c => so.includes(c.id)) : lista);
}

// ─── As ferramentas pelo passo que a tela mostra ─────────────────────────────
const FERRAMENTAS_VISTAS = ["sistemas_do_ops_center", "categorias_de_chamado", "propor_abrir_chamado", "listar_minhas_telas", "buscar_nos_manuais", "buscar_nos_arquivos", "ver_pasta_dos_arquivos", "buscar_no_connect", "ler_tela", "buscar_na_ajuda", "buscar_empresa", "contas_do_bpo"];
const PELO_PASSO = new Map(FERRAMENTAS_VISTAS.map(f => [textoDoPasso(f), f]));

type Contexto = { tenantId: string; usuario: string; inicio: Date; caminhos: (id: string) => string | null };

function perfilParaCtx(c: Contexto, perfil: PerfilSimulado): AuthContext {
  return { userId: c.usuario, tenantId: c.tenantId, homeTenantId: c.tenantId, role: perfil.papel, sectors: [...perfil.setores], subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: perfil.setores[0] ?? null, originSector: null };
}

/** Uma conversa com a Ceci: as mensagens em sequência, parando quando `basta` diz que já tem o que precisava. */
async function conversar(c: Contexto, perfil: PerfilSimulado, agente: string, mensagens: readonly string[], basta: (r: RespostaDoChat) => boolean, caminho?: string): Promise<RespostaDoChat & { conversa: string | null }> {
  const ctx = perfilParaCtx(c, perfil);
  const r: RespostaDoChat & { conversa: string | null } = { caso: "", ferramentas: [], texto: "", voltas: 0, erro: null, proposta: null, destino: null, conversa: null };
  for (const mensagem of mensagens) {
    const prep = await prepararPerguntaDoChat(ctx, { agentCode: agente, pergunta: mensagem, conversaId: r.conversa ?? undefined, jaCumprimentada: true, caminho }, { limiteDiario: LIMITE_DIARIO });
    if ("erro" in prep) { r.erro = prep.erro; break; }
    r.voltas++;
    const passos: string[] = [];
    await prep.executar(e => {
      if (e.tipo === "conversa") r.conversa = e.id;
      if (e.tipo === "passo") passos.push(e.texto);
      if (e.tipo === "erro") r.erro = e.texto;
    });
    r.ferramentas.push(...passos.map(p => PELO_PASSO.get(p)).filter((f): f is string => !!f));
    if (!r.conversa) break;
    const db = getPrisma();
    const msgs = await db.agentMessage.findMany({ where: { conversationId: r.conversa, role: "ASSISTENTE" }, orderBy: { createdAt: "asc" }, select: { content: true, proposals: true, failed: true } });
    const ultima = msgs[msgs.length - 1];
    r.texto = msgs.slice(-2).map(m => m.content).join("\n\n");
    if (ultima?.failed) r.erro = ultima.content;
    const propostas = msgs.flatMap(m => (Array.isArray(m.proposals) ? (m.proposals as { ferramenta: string; argumentos?: Record<string, unknown> }[]) : []));
    const chamado = [...propostas].reverse().find(p => p.ferramenta === "propor_abrir_chamado");
    if (chamado?.argumentos) {
      const a = chamado.argumentos;
      const s = (v: unknown) => (typeof v === "string" ? v : "");
      r.proposta = { categoria: c.caminhos(s(a.categoriaId)), titulo: s(a.titulo), descricao: s(a.descricao), setor: s(a.setor), prioridade: s(a.prioridade),
        campos: Array.isArray(a.campos) ? (a.campos as { chave?: unknown; valor?: unknown }[]).map(x => ({ chave: s(x.chave), valor: s(x.valor) })) : [] };
    }
    const enc = await db.auditLog.findFirst({ where: { tenantId: c.tenantId, entityId: r.conversa, action: { in: ["ia.chat.encaminhada", "ia.chat.sem_ia"] } }, orderBy: { createdAt: "desc" }, select: { metadata: true } });
    const para = (enc?.metadata as { para?: unknown } | null)?.para;
    r.destino = typeof para === "string" ? para : null;
    if (r.destino) r.ferramentas.push("encaminhar_pergunta");
    if (r.erro || basta(r)) break;
  }
  return r;
}

async function renomearConversas(c: Contexto) {
  const db = getPrisma();
  const conversas = await db.agentConversation.findMany({ where: { tenantId: c.tenantId, userId: c.usuario, createdAt: { gte: c.inicio }, NOT: { title: { startsWith: "[bateria]" } } }, select: { id: true, title: true } });
  for (const cv of conversas) await db.agentConversation.update({ where: { id: cv.id }, data: { title: `[bateria] ${cv.title}`.slice(0, 120) } });
  return conversas.length;
}

// ─── O teto do mês ───────────────────────────────────────────────────────────
// 05/12/2026: a primeira rodada na produção esgotou o teto mensal da triagem
// do escritório (R$ 10), e os chamados de verdade ficaram sem classificação
// até o mês virar. Antes de cada processo, a bateria confere o que sobra: ela
// não passa da metade do teto, que fica para a equipe. --gastar-teto passa
// por cima (decisão de quem roda).
const CENTAVOS_POR_CHAMADA: Record<string, number> = { triagem_chamados: 1.2, gerador_de_fluxo: 6 };

async function conferirTeto(tenantId: string, agentCode: string, chamadas: number) {
  const def = agenteDoCatalogo(agentCode);
  if (!def || !chamadas || bandeira("gastar-teto")) return;
  const linha = await getPrisma().tenantAgent.findUnique({ where: { tenantId_agentCode: { tenantId, agentCode } }, select: { enabled: true, model: true, monthlyCapCents: true, monthlyCapCalls: true } });
  const teto = configEfetiva(def, linha);
  const gasto = await gastoDoMes(tenantId, agentCode, new Date());
  const previsto = Math.ceil(chamadas * (CENTAVOS_POR_CHAMADA[agentCode] ?? 3));
  const reais = (centavos: number) => `R$ ${(centavos / 100).toFixed(2).replace(".", ",")}`;
  if (gasto.centavos + previsto > teto.tetoMensalCentavos / 2 || gasto.chamadas + chamadas > teto.tetoMensalChamadas / 2) {
    throw new Error(`O agente ${agentCode} já gastou ${reais(gasto.centavos)} (${gasto.chamadas} chamadas) do teto do mês, ${reais(teto.tetoMensalCentavos)} (${teto.tetoMensalChamadas} chamadas). Este lote prevê ${reais(previsto)} em ${chamadas} chamadas e passaria da metade do teto, que fica para a equipe. Rode um lote menor (--lote, --casos), suba o teto em Integrações › Inteligência artificial ou, por decisão de quem roda, use --gastar-teto.`);
  }
}

// ─── Rodar ───────────────────────────────────────────────────────────────────

async function rodar(processos: Processo[], rodada: string) {
  const tenantId = argumento("tenant");
  const banco = bancoDaUrl(process.env.DATABASE_URL);
  if (!banco.endsWith("_verificacao") && argumento("banco") !== banco) {
    throw new Error(`A DATABASE_URL aponta para o banco "${banco || "?"}". A bateria roda no banco de verificação (nome terminado em _verificacao); outro banco, só com --banco ${banco || "<nome>"}.`);
  }
  const db = getPrisma();
  if (!tenantId) {
    const escritorios = await db.tenant.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
    console.log(`Informe o escritório com --tenant <id>:\n${escritorios.map(t => `  ${t.id}  ${t.name}`).join("\n")}`);
    return;
  }
  const usuario = argumento("usuario");
  if (!usuario || !(await db.user.findFirst({ where: { id: usuario, tenantId, active: true }, select: { id: true } }))) throw new Error("Informe --usuario <id>: um usuário ativo do escritório. As chamadas e as conversas ficam no nome dele.");

  await prepararCatalogo(tenantId);
  const linhas = await db.helpdeskCategory.findMany({ where: { tenantId } });
  const cats = linhas.flatMap(cat => { const lida = categoriaSchema.safeParse(cat); return lida.success ? [{ ...lida.data, id: cat.id }] : []; });
  const folhas = categoriasClassificaveis(cats);
  const porNome = new Map(folhas.map(f => [f.name, f]));
  const pendente = cats.find(cat => cat.name === A_CLASSIFICAR);
  if (!pendente) throw new Error("Categoria A classificar não encontrada.");
  const c: Contexto = { tenantId, usuario, inicio: new Date(), caminhos: id => (linhas.some(l => l.id === id) ? caminhoDaCategoria(linhas, id) : null) };
  const refazer = bandeira("refazer");

  const guardar = <R extends { caso: string }>(processo: Processo, fazer: (id: string) => Promise<R>) => async (id: string) => {
    const arq = arquivoDe(rodada, processo);
    const feitas = lerJson<Record<string, R>>(arq, {});
    if (feitas[id] && !refazer) return null;
    const r = await fazer(id);
    feitas[id] = r;
    gravarJson(arq, feitas);
    return r;
  };

  for (const processo of processos) {
    console.log(`\n── ${processo} (${rodada}) ──`);
    if (processo === "triagem" || processo === "revisao") {
      const { sectorCodes } = await configDoHelpdesk(tenantId);
      const setores = processo === "revisao" && sectorCodes.length > 1 ? await db.sector.findMany({ where: { tenantId, code: { in: sectorCodes }, active: true }, select: { code: true, label: true } }) : [];
      const feitas = lerJson<Record<string, unknown>>(arquivoDe(rodada, processo), {});
      await conferirTeto(tenantId, "triagem_chamados", filtrar(CASOS_DA_TRIAGEM).filter(k => refazer || !feitas[k.id]).length);
      for (const caso of filtrar(CASOS_DA_TRIAGEM)) {
        const faltam = [caso.esperada, ...(caso.aceitas ?? [])].filter((n): n is string => !!n && !porNome.has(n));
        if (faltam.length) { console.log(`  ${caso.id} pulado: categoria fora deste banco (${faltam.join(", ")})`); continue; }
        const r = await guardar<RespostaDaTriagem>(processo, async () => {
          const titulo = tituloDaDescricao(caso.texto);
          const exemplos = await exemplosParaATriagem(tenantId, processo === "triagem" ? `${titulo}\n${caso.texto}` : caso.texto);
          if (processo === "triagem") {
            const dados = dadosSchema.parse({ title: titulo.length >= 3 ? titulo : "Pedido", description: caso.texto, categoryId: pendente.id, requesterSectorCode: caso.setor });
            const k = await classificar({ tenantId, userId: usuario, ticketId: `bateria-${caso.id}` }, dados, cats, exemplos);
            return { caso: caso.id, categoria: k.categoryId ? caminhoDaCategoria(cats, k.categoryId) : null, titulo: k.title, tags: k.tags, motivo: k.reason, falha: k.falha };
          }
          try {
            const v = await pedirRevisao({ tenantId, userId: usuario, draftId: `bateria-${caso.id}` }, { description: caso.texto, requesterSectorCode: caso.setor, priority: "MEDIA", requestData: {} }, linhas, setores, exemplos);
            if (!v) return { caso: caso.id, categoria: null, titulo: "", tags: [], motivo: "", falha: "a IA respondeu fora do formato" };
            return { caso: caso.id, categoria: v.categoryId ? caminhoDaCategoria(cats, v.categoryId) : null, titulo: v.titulo, tags: v.tags, motivo: v.motivo, falha: null, perguntas: v.perguntas.map(p => p.text) };
          } catch (err) {
            return { caso: caso.id, categoria: null, titulo: "", tags: [], motivo: "", falha: err instanceof Error ? err.message : String(err) };
          }
        })(caso.id);
        if (r) { const a = avaliarTriagem(caso, r, processo); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} ${a.esperado} → ${a.obtido}`); }
      }
    }
    if (processo === "chat_chamado") {
      for (const caso of filtrar(CASOS_DE_CHAMADO_NO_CHAT)) {
        const r = await guardar<RespostaDoChat>(processo, async () => ({ ...(await conversar(c, caso.perfil, caso.agente, caso.mensagens, x => !!x.proposta)), caso: caso.id }))(caso.id);
        if (r) { const a = avaliarChamadoNoChat(caso, r); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} ${a.esperado} → ${a.obtido} (${r.voltas} volta(s))`); }
      }
    }
    if (processo === "chat_encaminhamento") {
      for (const caso of filtrar(CASOS_DE_ENCAMINHAMENTO)) {
        const r = await guardar<RespostaDoChat>(processo, async () => ({ ...(await conversar(c, caso.perfil, caso.agente, [caso.pergunta], () => true)), caso: caso.id }))(caso.id);
        if (r) { const a = avaliarEncaminhamento(caso, r); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} ${a.esperado} → ${a.obtido}`); }
      }
    }
    if (processo === "chat_ajuda") {
      for (const caso of filtrar(CASOS_DA_AJUDA)) {
        const r = await guardar<RespostaDoChat>(processo, async () => ({ ...(await conversar(c, caso.perfil, "ajuda_do_connect", [caso.pergunta], () => true)), caso: caso.id }))(caso.id);
        if (r) { const a = avaliarAjuda(caso, r); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} ${a.esperado} → ${a.obtido}`); }
      }
    }
    if (processo === "chat_telas") {
      for (const caso of filtrar(CASOS_DAS_TELAS)) {
        const r = await guardar<RespostaDoChat>(processo, async () => ({ ...(await conversar(c, caso.perfil, caso.agente, [caso.pergunta], () => true, "/documentos-fiscais")), caso: caso.id }))(caso.id);
        if (r) { const a = avaliarTela(caso, r); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} ${a.esperado} → ${a.obtido}`); }
      }
    }
    if (processo === "chat_orquestrador") {
      for (const caso of filtrar(CASOS_DO_ORQUESTRADOR)) {
        const r = await guardar<RespostaDoChat>(processo, async () => ({ ...(await conversar(c, caso.perfil, caso.agente, [caso.pergunta], () => true)), caso: caso.id }))(caso.id);
        if (r) { const a = avaliarOrquestrador(caso, r); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} → ${a.obtido}`); }
      }
    }
    if (processo === "fluxo") {
      const { labels } = await getSectorMaps(tenantId);
      const setores = Object.keys(labels);
      const telas = telasParaEscolher(await getEnabledModuleCodes(tenantId)).map(t => ({ href: t.href, rotulo: t.rotulo }));
      const feitos = lerJson<Record<string, unknown>>(arquivoDe(rodada, processo), {});
      await conferirTeto(tenantId, AGENTE_DOS_FLUXOS, filtrar(CASOS_DO_FLUXO).filter(k => refazer || !feitos[k.id]).length);
      for (const caso of filtrar(CASOS_DO_FLUXO)) {
        if (!labels[caso.setor]) { console.log(`  ${caso.id} pulado: setor ${caso.setor} fora deste banco`); continue; }
        const r = await guardar<RespostaDoFluxo>(processo, async () => {
          try {
            const { valor } = await gerarEstruturado({ tenantId, agentCode: AGENTE_DOS_FLUXOS, sistema: SISTEMA_DA_GERACAO,
              texto: pedidoDaGeracao({ setor: caso.setor, nome: caso.nome, labels, telas, fonteRotulo: "uma descrição", fonte: caso.descricao }),
              nome: "rascunho_de_fluxo", schema: schemaDaGeracao(setores, telas.map(t => t.href)), maxTokens: 8000, timeoutMs: 120_000,
              contexto: { userId: usuario, entityType: "bateria_ceci", entityId: caso.id } });
            return { caso: caso.id, bruto: valor, erro: null };
          } catch (err) { return { caso: caso.id, bruto: null, erro: err instanceof Error ? err.message : String(err) }; }
        })(caso.id);
        if (r) { const a = avaliarFluxo(caso, montarFluxo(caso.setor, setores, r)); console.log(`  ${a.ok ? "ok  " : "ERRO"} ${caso.id} ${a.obtido}`); }
      }
    }
  }

  const renomeadas = await renomearConversas(c);
  // O gasto desta execução: as chamadas de IA no nome de quem rodou, desde o começo.
  const gasto = await db.agentRun.groupBy({ by: ["agentCode"], where: { tenantId, userId: usuario, startedAt: { gte: c.inicio } }, _count: { _all: true }, _sum: { costCents: true, inputTokens: true, outputTokens: true } });
  const custo = lerJson<{ execucoes: unknown[] }>(path.join(SAIDA, rodada, "custo.json"), { execucoes: [] });
  custo.execucoes.push({ em: c.inicio.toISOString(), processos, lote: argumento("lote"), casos: argumento("casos"), porAgente: gasto.map(g => ({ agente: g.agentCode, chamadas: g._count._all, centavos: g._sum.costCents, entrada: g._sum.inputTokens, saida: g._sum.outputTokens })) });
  gravarJson(path.join(SAIDA, rodada, "custo.json"), custo);
  const total = gasto.reduce((s, g) => s + (g._sum.costCents ?? 0), 0), chamadas = gasto.reduce((s, g) => s + g._count._all, 0);
  console.log(`\nGasto desta execução: ${chamadas} chamadas de IA, R$ ${(total / 100).toFixed(2).replace(".", ",")} (${gasto.map(g => `${g.agentCode}: ${g._count._all}`).join("; ")}). Conversas renomeadas: ${renomeadas}.`);
}

const lerRodada = (rodada: string) => Object.fromEntries(PROCESSOS.map(p => [p, lerJson<Record<string, unknown>>(arquivoDe(rodada, p), {})]));

function relatorio(rodadas: string[]) {
  const lidas: Rodada[] = rodadas.map(nome => ({ nome, avaliados: avaliarRodada(lerRodada(nome)) }));
  const custos = rodadas.map(r => {
    const custo = lerJson<{ execucoes: { porAgente: { chamadas: number; centavos: number | null }[] }[] }>(path.join(SAIDA, r, "custo.json"), { execucoes: [] });
    const ag = custo.execucoes.flatMap(e => e.porAgente);
    return `- Gasto da rodada **${r}**: ${ag.reduce((s, a) => s + a.chamadas, 0)} chamadas de IA, R$ ${(ag.reduce((s, a) => s + (a.centavos ?? 0), 0) / 100).toFixed(2).replace(".", ",")} em ${custo.execucoes.length} lote(s).`;
  });
  const md = montarRelatorio(lidas, { titulo: rodadas.join(" × "), linhas: custos });
  const saida = path.join(SAIDA, `relatorio-${rodadas.join("-")}.md`);
  writeFileSync(saida, md);
  console.log(md);
  console.log(`Relatório em ${saida}`);
}

function fixture(rodada: string) {
  const respostas = lerRodada(rodada);
  const limpas = paraOFixture(respostas);
  const avaliados = avaliarRodada(limpas);
  const minimos = Object.fromEntries([...new Set(avaliados.map(a => a.processo))].map(p => [p, taxas(avaliados.filter(a => a.processo === p)).pct]));
  const gravadas: RespostasGravadas = { rodada, gravadaEm: new Date().toISOString().slice(0, 10), minimos, respostas: limpas };
  gravarJson(path.join("src", "lib", "ia", "bateria", "respostasGravadas.json"), gravadas);
  console.log(`Fixture da rodada ${rodada} gravada em src/lib/ia/bateria/respostasGravadas.json. Confira o diff antes do commit: o repositório é público.`);
}

async function main() {
  const rel = argumento("relatorio");
  if (rel) return relatorio(rel.split(","));
  const fix = argumento("fixture");
  if (fix) return fixture(fix);
  const pedidos = (argumento("processos") ?? PROCESSOS.join(",")).split(",").map(s => s.trim()) as Processo[];
  const invalidos = pedidos.filter(p => !PROCESSOS.includes(p));
  if (invalidos.length) throw new Error(`Processo desconhecido: ${invalidos.join(", ")}. Use ${PROCESSOS.join(", ")}.`);
  await rodar(pedidos, argumento("rodada") ?? "rodada");
}

if (process.argv[1]?.endsWith("bateria-ceci.ts")) {
  main().then(() => process.exit(0), err => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
}
