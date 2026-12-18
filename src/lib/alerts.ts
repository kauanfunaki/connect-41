// Motor de alertas proativos — disparado por um scheduler externo (n8n) via
// POST /api/cron/alerts, sem sessão de usuário. Cada checagem é independente e
// best-effort (uma falha numa checagem ou num tenant não derruba as demais).
// Dedup por dia usa AlertDispatch: cada condição só notifica uma vez por dia
// mesmo que o job rode várias vezes. Lembrete de reunião não entra aqui — o
// Kauan já cobre isso com o overlay focal em tempo real (MeetingAttendee.
// acknowledgedAt + polling no client), que é mais preciso que um cron diário.
import { condicoesDeQuemVeAsListas } from "@/lib/drive/quemVe";
import { getPrisma } from "@/lib/prisma";
import { notifySector, notifyUser } from "@/lib/notifications";
import { HANDOFF_PARADA_DIAS, SITUACOES_COM_O_SETOR, tituloDaTransferencia } from "@/lib/handoffs";
import { sectorLabel } from "@/lib/sectors";
import { statusPrazoPagamento } from "@/lib/rescisaoChecklist";
import { calcularValidade } from "@/lib/relatoriosRH";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { isModuleEnabled, setorDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { atuaisPorDocumento, faixaDeAviso } from "@/lib/certificados/certificados";
import { mensagemDoAviso, seVencerParaCurto } from "@/lib/certificados/usos";
import { diasAte } from "@/lib/societario/licencas";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { avisoDeContasAPagar, avisoDeOrcamento, avisoDePendenciasVencidas, maiorEstouro } from "@/lib/financeiro/alertas";
import { serieEconomica } from "@/lib/dre/dataEconomica";
import { orcamentosAprovados, MODULO_DE_ORCAMENTO } from "@/lib/dre/orcamento/dados";
import { porGrupoOrcado } from "@/lib/dre/orcamento/grade";
import { comTitulos, itensDaGestao } from "@/lib/gestao/itens";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { hojeIso, somarDias } from "@/lib/datas/calendario";
import { chaveDoRisco, DIAS_DEPOIS_DA_DATA_LEGAL, mensagemDoRisco, riscoDeMulta } from "@/lib/obrigacoes/riscoDeMulta";
import { pedidosAoClienteLigados } from "@/lib/financeiro/pendencias/setor";
import { MARCA_DA_DEMONSTRACAO, SO_EMPRESA_DE_VERDADE } from "@/lib/demonstracao/marca";
import {
  DIAS_DE_AVISO_DO_VENCIMENTO,
  MODULO_ARQUIVOS,
  caminhoDaPasta,
  caminhoNaLixeira,
  faixaDoVencimento,
  listasDoCaminho,
  mapaDePastas,
  textoDoVencimento,
} from "@/lib/drive/regras";
import { lerPastas } from "@/lib/drive/servidor";
import { representantesDasChaves, setorDasAutorizacoes } from "@/lib/autorizacoes/servidor";
import { processarConferencias } from "@/lib/autorizacoes/serpro";
import { acompanharNoSerpro } from "@/lib/serpro/acompanhamento";
import { processarPedidosDoSitfis } from "@/lib/serpro/situacaoFiscal";
import { rotinaDaDctfweb } from "@/lib/serpro/dctfwebDoMes";
import { rotinaDasCertidoes } from "@/lib/certidoes/servidor";
import { chaveDoProtocoloParado, mensagemDoProtocoloParado, protocoloParado } from "@/lib/societario/protocoloParado";
import { diasParaCobrarOProtocolo } from "@/lib/societario/protocoloParadoServidor";
import { configuracaoDoSerpro, ehSoftwareHouse } from "@/lib/serpro/cliente";
import { validadeDoTermo } from "@/lib/serpro/termo";
import { CODIGO_DA_INTEGRACAO } from "@/lib/serpro/regras";
import { integracaoDoCatalogo } from "@/lib/integracoes/catalogo";
import {
  diasEntre as diasAteODia,
  faixaDeAviso as faixaDaAutorizacao,
  FAIXAS_DA_VALIDACAO,
  FAIXAS_DO_VENCIMENTO as FAIXAS_DA_VALIDADE,
  MODULO_AUTORIZACOES,
  prazoParaValidar,
  textoDoAvisoDeValidacao,
  textoDoAvisoDeVencimento,
} from "@/lib/autorizacoes/regras";
import { rescisoesDoDp } from "@/lib/dp/cicloServidor";
import { destinatariosDaEmpresa } from "@/lib/empresas/responsaveisDoServico";
import { responsaveisDasEmpresas } from "@/lib/empresas/responsaveisDoServicoServidor";

const DAY_MS = 24 * 60 * 60 * 1000;

const PROBATION_CHECKPOINTS = [40, 45, 85, 90] as const; // dias desde a admissão (5 dias de antecedência + no dia)
// Mora em src/lib/handoffs.ts desde 10/11/2026: o relógio âmbar da lista de
// transferências usa o mesmo número.
const HANDOFF_STALE_DAYS = HANDOFF_PARADA_DIAS;
const DOCUMENT_WARNING_DAYS = 30;
const ADMISSAO_PENDENTE_DAYS = 5; // link gerado, colaborador ainda não preencheu
const ADMISSAO_CONFERENCIA_DAYS = 2; // colaborador preencheu, DP ainda não concluiu
const RESCISAO_WARNING_DAYS = 3; // antecedência do prazo do art. 477 §6
const TRAINING_WARNING_DAYS = 30; // reciclagem de treinamento vencendo

function startOfDayUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function daysBetween(a: Date, b: Date): number {
  return Math.floor((startOfDayUTC(b).getTime() - startOfDayUTC(a).getTime()) / DAY_MS);
}

// Tenta reservar o disparo de hoje para essa chave; retorna false se já foi
// disparada hoje (inclusive por uma execução concorrente/anterior do job).
async function tryDispatch(tenantId: string, alertKey: string, today: Date): Promise<boolean> {
  const prisma = getPrisma();
  try {
    await prisma.alertDispatch.create({
      data: { tenantId, alertKey, sentOn: today },
    });
    return true;
  } catch {
    return false; // violação do @@unique([tenantId, alertKey, sentOn]) — já disparado hoje
  }
}

// As férias vencendo e o ASO do DP atual (`vacations`, `exames_admissionais`)
// saíram em 07/12/2026 (MIG-1173, etapa 2 do DP único): o DP avisa os dois
// pelos avisos de vencimento (`notificarAvisosDoDp2`, abaixo em `runForTenant`)
// — férias a vencer e em dobro pelos períodos aquisitivos das férias gravadas,
// e o ASO periódico pelo último S-2220 da pessoa.

async function checkProbationDeadlines(tenantId: string, today: Date): Promise<number> {
  const prisma = getPrisma();
  const oldestCheckpoint = Math.max(...PROBATION_CHECKPOINTS);
  const earliestAdmission = new Date(today.getTime() - oldestCheckpoint * DAY_MS);

  const people = await prisma.person.findMany({
    where: {
      tenantId,
      type: "COLABORADOR",
      employmentStatus: { in: ["ATIVO", "ADMISSAO_EM_ANDAMENTO"] },
      admissionDate: { not: null, gte: earliestAdmission },
    },
    select: { id: true, name: true, admissionDate: true },
  });

  let sent = 0;
  for (const p of people) {
    const dias = daysBetween(p.admissionDate!, today);
    if (!PROBATION_CHECKPOINTS.includes(dias as (typeof PROBATION_CHECKPOINTS)[number])) continue;
    const key = `PROBATION_DEADLINE:${p.id}:${dias}`;
    if (!(await tryDispatch(tenantId, key, today))) continue;
    const message = `Contrato de experiência de ${p.name} completa ${dias} dias.`;
    await notifySector("dp", { tenantId, type: "PROBATION_DEADLINE", message, entityType: "PERSON", entityId: p.id });
    sent++;
  }
  return sent;
}


// A transferência agora é por setor (HandoffSector, ver migration
// 20260716130000_transferencias_multi_setor_alerta_reuniao do Kauan) — cada
// setor de destino tem seu próprio status/responsável, então o alerta de
// "parado" é por linha de HandoffSector, não mais por Handoff inteiro.
// A ausência de HandoffView (visualização) continua sendo olhada no Handoff
// pai, que é o nível em que a visualização é registrada.
async function checkHandoffsParados(tenantId: string, today: Date): Promise<number> {
  const prisma = getPrisma();
  const limit = new Date(today.getTime() - HANDOFF_STALE_DAYS * DAY_MS);

  const pendentes = await prisma.handoffSector.findMany({
    where: {
      tenantId,
      // Só a parte que está com o setor (nova ou resolvendo). A devolvida
      // (10/11/2026) espera quem pediu, e não conta como parada no destino.
      status: { in: SITUACOES_COM_O_SETOR },
      createdAt: { lte: limit },
      handoff: { views: { none: {} } },
    },
    include: {
      handoff: { select: { id: true, subject: true, createdAt: true } },
      assignees: { select: { userId: true } },
    },
  });
  if (pendentes.length === 0) return 0;

  // O nome do setor, e não o código (10/11/2026, pedido do Kauan): o aviso
  // dizia "no setor fiscal". Inclui os inativos, como o getSectorMaps.
  const setores = await prisma.sector.findMany({ where: { tenantId }, select: { code: true, label: true } });
  const rotulos = Object.fromEntries(setores.map((s) => [s.code, s.label]));

  let sent = 0;
  for (const hs of pendentes) {
    const key = `HANDOFF_STALE:${hs.id}`;
    if (!(await tryDispatch(tenantId, key, today))) continue;
    const dias = daysBetween(hs.handoff.createdAt, today);
    const message = `Transferência "${tituloDaTransferencia(hs.handoff)}" parada há ${dias} dia(s) sem visualização no setor ${sectorLabel(rotulos, hs.sectorCode)}.`;
    // O aviso abre a transferência (10/11/2026): o id dela, sem `entityType` —
    // ver `linkDaNotificacao`.
    const alvo = { entityType: undefined, entityId: hs.handoff.id };
    if (hs.assignees.length > 0) {
      // Um aviso por responsável — com `assignedTo` só o primeiro era avisado,
      // e os demais designados nunca ficavam sabendo que a transferência parou.
      for (const { userId } of hs.assignees) {
        await notifyUser(userId, {
          tenantId,
          type: "HANDOFF_STALE",
          message,
          ...alvo,
        });
      }
    } else {
      await notifySector(hs.sectorCode, {
        tenantId,
        type: "HANDOFF_STALE",
        message,
        ...alvo,
      });
    }
    sent++;
  }
  return sent;
}

// Notifica quem fez o upload — é sempre alguém com contexto do documento,
// independente da entidade (PERSON/COMPANY/VAGA/PIPELINE_ITEM) a que ele
// pertence. O alerta continua diário (dedup) enquanto o vencimento não for
// resolvido (trocar o documento remove/atualiza o expiresAt).
async function checkDocumentosVencendo(tenantId: string, today: Date): Promise<number> {
  const prisma = getPrisma();
  const limit = new Date(today.getTime() + DOCUMENT_WARNING_DAYS * DAY_MS);

  const docs = await prisma.document.findMany({
    where: { tenantId, expiresAt: { not: null, lte: limit } },
    select: { id: true, fileName: true, category: true, expiresAt: true, uploadedById: true, entityType: true, entityId: true },
  });

  let sent = 0;
  for (const d of docs) {
    const key = `DOC_EXPIRING:${d.id}`;
    if (!(await tryDispatch(tenantId, key, today))) continue;
    const overdue = d.expiresAt! < today;
    const dias = Math.abs(daysBetween(today, d.expiresAt!));
    const message = overdue
      ? `Documento "${d.fileName}" (${d.category}) vencido há ${dias} dia(s).`
      : `Documento "${d.fileName}" (${d.category}) vence em ${dias} dia(s).`;
    await notifyUser(d.uploadedById, {
      tenantId,
      type: "DOC_EXPIRING",
      message,
      entityType: d.entityType === "COMPANY" ? "COMPANY" : d.entityType === "PERSON" ? "PERSON" : undefined,
      entityId: d.entityType === "COMPANY" || d.entityType === "PERSON" ? d.entityId : undefined,
    });
    sent++;
  }
  return sent;
}

// Admissão digital emperrada — dois estados acionáveis, ambos notificam quem
// gerou o link (o responsável do DP), não o setor inteiro: (1) link PENDENTE há
// dias sem o colaborador preencher; (2) já PREENCHIDO mas o DP não concluiu a
// conferência. Nag diário (dedup) enquanto não resolver.
async function checkAdmissoesParadas(tenantId: string, today: Date): Promise<number> {
  const prisma = getPrisma();
  const pendenteLimit = new Date(today.getTime() - ADMISSAO_PENDENTE_DAYS * DAY_MS);
  const conferenciaLimit = new Date(today.getTime() - ADMISSAO_CONFERENCIA_DAYS * DAY_MS);

  const links = await prisma.admissaoLink.findMany({
    where: {
      tenantId,
      OR: [
        { status: "PENDENTE", createdAt: { lte: pendenteLimit } },
        { status: "PREENCHIDO", submittedAt: { lte: conferenciaLimit } },
      ],
    },
    include: { person: { select: { id: true, name: true } } },
  });

  let sent = 0;
  for (const link of links) {
    const key = `ADMISSAO_STALE:${link.id}:${link.status}`;
    if (!(await tryDispatch(tenantId, key, today))) continue;
    const message =
      link.status === "PENDENTE"
        ? `${link.person.name} ainda não preencheu a admissão digital (link enviado há ${daysBetween(link.createdAt, today)} dia(s)).`
        : `Admissão de ${link.person.name} aguardando conferência há ${daysBetween(link.submittedAt!, today)} dia(s).`;
    await notifyUser(link.createdById, { tenantId, type: "ADMISSAO_STALE", message, entityType: "PERSON", entityId: link.personId });
    sent++;
  }
  return sent;
}

// ─── Financeiro (18/09) ──────────────────────────────────────────────────────
//
// As checagens acima são de DP e nasceram antes dos módulos; as três abaixo são
// do BPO e **só rodam com o módulo ligado** no cliente. As regras de texto e de
// estouro são puras, em `src/lib/financeiro/alertas.ts`, com teste.

const MODULO_CONTAS_PAGAR = "bpo_contas_pagar";

/** Abaixo disso, estouro de orçamento é troco de arredondamento, não notícia. */
const ESTOURO_MINIMO_CENTAVOS = 100_00;

function setorPadrao(code: string): string {
  return getModuleDef(code)?.sectorCode ?? "bpo";
}

/**
 * Reserva um aviso cuja chave já carrega o **dia de São Paulo** (ou a
 * competência).
 *
 * O `tryDispatch` dedupe pelo dia UTC, que vira às 21h de Brasília: sem isto, o
 * aviso das contas de hoje sairia de novo às 21h, com o mesmo texto. Aqui a
 * pergunta é "esta chave já saiu alguma vez?", e a chave é única por dia civil
 * daqui.
 */
async function reservarPorChave(tenantId: string, alertKey: string, today: Date): Promise<boolean> {
  const prisma = getPrisma();
  const jaSaiu = await prisma.alertDispatch.findFirst({ where: { tenantId, alertKey }, select: { id: true } });
  if (jaSaiu) return false;
  return tryDispatch(tenantId, alertKey, today);
}

/** Um dia antes, em chave de dia civil (`AAAA-MM-DD`). */
function diaAnterior(dateKey: string): string {
  const [ano, mes, dia] = dateKey.split("-").map(Number);
  const d = new Date(Date.UTC(ano!, mes! - 1, dia! - 1));
  return d.toISOString().slice(0, 10);
}

// O que vence hoje e o que venceu ontem e segue em aberto, num aviso só para o
// setor que opera as contas a pagar.
async function checkContasAPagar(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, MODULO_CONTAS_PAGAR))) return 0;

  const hojeKey = saoPauloParts(new Date()).dateKey;
  const ontemKey = diaAnterior(hojeKey);
  const alertKey = `FINANCE_CONTAS_DIA:${hojeKey}`;
  const prisma = getPrisma();

  // A pergunta barata primeiro: já avisei hoje? O motor roda a cada 15 minutos, e
  // sem isto a consulta das contas sairia 96 vezes por dia para nada. Reservar
  // aqui, porém, seria pior: numa manhã sem vencimento a chave queimaria, e a
  // conta lançada às 10h não avisaria ninguém.
  if (await prisma.alertDispatch.findFirst({ where: { tenantId, alertKey }, select: { id: true } })) return 0;

  const contas = await prisma.financeEntry.findMany({
    where: {
      tenantId,
      kind: "PAGAR",
      status: { in: ["PROVISORIO", "CONFERIDO"] },
      paidAt: null,
      dueDate: { gte: new Date(`${ontemKey}T00:00:00-03:00`), lte: new Date(`${hojeKey}T23:59:59.999-03:00`) },
      // A conta fictícia da demonstração não avisa o setor (15/10/2026).
      company: SO_EMPRESA_DE_VERDADE,
    },
    select: { amount: true, paidPrincipal: true, dueDate: true },
  });

  const resumo = { venceHoje: 0, totalHoje: 0, venceramOntem: 0, totalOntem: 0 };
  for (const c of contas) {
    const dia = saoPauloParts(c.dueDate).dateKey;
    // O que falta pagar: com baixa parcial (lote C), o saldo.
    const centavos = centavosDeDecimal(c.amount) - centavosDeDecimal(c.paidPrincipal);
    if (dia === hojeKey) {
      resumo.venceHoje += 1;
      resumo.totalHoje += centavos;
    } else if (dia === ontemKey) {
      resumo.venceramOntem += 1;
      resumo.totalOntem += centavos;
    }
  }

  const message = avisoDeContasAPagar(resumo);
  if (!message) return 0;
  if (!(await reservarPorChave(tenantId, alertKey, today))) return 0;

  const setor = (await setorDoModulo(tenantId, MODULO_CONTAS_PAGAR)) ?? setorPadrao(MODULO_CONTAS_PAGAR);
  await notifySector(setor, { tenantId, type: "FINANCE_CONTAS_DIA", message });
  return 1;
}

// Pendência vencida sem resposta avisa **quem a abriu**, não o setor: o cliente
// já recebe o lembrete por e-mail (ver `pendencias/lembrete.ts`), e quem cobra é
// quem pediu.
async function checkPendenciasVencidas(tenantId: string, today: Date): Promise<number> {
  if (!(await pedidosAoClienteLigados(tenantId))) return 0;

  const hojeKey = saoPauloParts(new Date()).dateKey;
  const prisma = getPrisma();
  const porAutor = await prisma.clientRequest.groupBy({
    by: ["createdById"],
    where: {
      tenantId,
      status: "ABERTA",
      dueDate: { lt: new Date(`${hojeKey}T00:00:00-03:00`) },
      createdById: { not: null },
      company: SO_EMPRESA_DE_VERDADE,
    },
    _count: { _all: true },
  });

  let sent = 0;
  for (const linha of porAutor) {
    const userId = linha.createdById;
    if (!userId) continue;
    const message = avisoDePendenciasVencidas(linha._count._all);
    if (!message) continue;
    if (!(await reservarPorChave(tenantId, `PENDENCIAS_VENCIDAS:${userId}:${hojeKey}`, today))) continue;
    await notifyUser(userId, { tenantId, type: "PENDENCIAS_VENCIDAS", message });
    sent++;
  }
  return sent;
}

// Solicitação do portal sem resposta ao cliente no dia em que a resposta vence,
// e de novo no primeiro dia de atraso — duas vezes no máximo por solicitação,
// pela chave sem data (`reservarPorChave`). O prazo foi prometido ao cliente na
// tela dele; quem recebe é o responsável, ou o setor quando ninguém assumiu.
async function checkSolicitacoesNoPrazo(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, "portal_solicitacoes"))) return 0;

  const hojeKey = saoPauloParts(new Date()).dateKey;
  const fimDeHoje = new Date(`${hojeKey}T23:59:59-03:00`);
  const pendentes = await getPrisma().serviceRequest.findMany({
    where: {
      tenantId,
      status: { in: ["ABERTA", "EM_ANDAMENTO", "AGUARDANDO_CLIENTE"] },
      firstResponseAt: null,
      responseDue: { lte: fimDeHoje },
      company: SO_EMPRESA_DE_VERDADE,
    },
    select: {
      id: true,
      number: true,
      sectorCode: true,
      assigneeId: true,
      responseDue: true,
      company: { select: { name: true, displayName: true } },
    },
    take: 500,
  });

  let sent = 0;
  for (const s of pendentes) {
    const venceHoje = saoPauloParts(s.responseDue).dateKey === hojeKey;
    const chave = `SOLICITACAO_PRAZO:${s.id}:${venceHoje ? "hoje" : "atrasada"}`;
    if (!(await reservarPorChave(tenantId, chave, today))) continue;
    const empresa = nomeExibicao(s.company);
    const message = venceHoje
      ? `A resposta da solicitação nº ${s.number} (${empresa}) vence hoje.`
      : `A solicitação nº ${s.number} (${empresa}) passou do prazo de resposta ao cliente.`;
    const aviso = { tenantId, type: "SOLICITACAO_PRAZO", message, entityId: s.id };
    if (s.assigneeId) await notifyUser(s.assigneeId, aviso);
    else await notifySector(s.sectorCode, aviso);
    sent++;
  }
  return sent;
}

// Orçamento estourado no mês: uma vez por empresa e por competência — o estouro
// não desfaz, e repetir todo dia seria cobrar a mesma coisa trinta vezes.
//
// Só as empresas com versão APROVADA do ano entram na conta, e a DRE do mês só é
// montada para quem ainda não foi avisado: é a parte cara da checagem.
async function checkOrcamentoEstourado(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, MODULO_DE_ORCAMENTO))) return 0;

  const hojeKey = saoPauloParts(new Date()).dateKey;
  const competencia = hojeKey.slice(0, 7);
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));

  const prisma = getPrisma();
  const versoes = await prisma.budget.findMany({
    where: { tenantId, year: ano, status: "APROVADO", company: SO_EMPRESA_DE_VERDADE },
    select: { companyId: true, company: { select: { name: true, displayName: true } } },
    distinct: ["companyId"],
  });
  if (versoes.length === 0) return 0;

  const setor = (await setorDoModulo(tenantId, MODULO_DE_ORCAMENTO)) ?? setorPadrao(MODULO_DE_ORCAMENTO);
  let sent = 0;

  for (const v of versoes) {
    const alertKey = `ORCAMENTO_ESTOURADO:${v.companyId}:${competencia}`;
    const jaSaiu = await prisma.alertDispatch.findFirst({ where: { tenantId, alertKey }, select: { id: true } });
    if (jaSaiu) continue;

    const orcamento = (await orcamentosAprovados(tenantId, v.companyId, [ano])).get(ano);
    if (!orcamento) continue;
    const serie = await serieEconomica(tenantId, v.companyId, [competencia], { tipo: "todos" }, { impostosNoEbitda: true, modelo: orcamento.modelo });
    const realizado = serie.get(competencia)?.resultado.porGrupo ?? {};

    const estouro = maiorEstouro(realizado, porGrupoOrcado(orcamento.grade, [mes], orcamento.modelo), ESTOURO_MINIMO_CENTAVOS);
    if (!estouro) continue;
    if (!(await reservarPorChave(tenantId, alertKey, today))) continue;

    await notifySector(setor, {
      tenantId,
      type: "ORCAMENTO_ESTOURADO",
      message: avisoDeOrcamento(nomeExibicao(v.company), competencia, estouro),
      entityType: "COMPANY",
      entityId: v.companyId,
    });
    sent++;
  }
  return sent;
}

type TenantResult = { tenantId: string; sent: number; errors: string[] };

// Prazo legal de pagamento da rescisão (CLT art. 477 §6). É o passivo mais
// caro do ciclo de desligamento e o único prazo aqui que gera multa automática
// ao empregador, então avisa com antecedência e volta a avisar quando estoura.
//
// Desde 07/12/2026 (MIG-1173, etapa 2 do DP único) lê a rescisão gravada no
// DP (`Dp2Rescisao`), e não o desligamento do DP atual. A rescisão do DP não
// tem situação de "finalizada": o que diz que ela foi paga é a data de
// pagamento gravada na tela de Rescisões. Sem ela, avisa a 3 dias, no dia e
// uma vez depois de vencer — sem a data, o Connect não sabe se o pagamento
// saiu, e o aviso diário de antes viraria ruído.
async function checkRescisoesPrazo(tenantId: string, today: Date): Promise<number> {
  const gravadas = await rescisoesDoDp(
    tenantId,
    {},
    { dataPagamento: null, desligamento: { gte: new Date(today.getTime() - 20 * DAY_MS) } },
    1000
  );

  let sent = 0;
  for (const t of gravadas) {
    const { dueDate, diasRestantes, status } = statusPrazoPagamento(t.desligamento, today);
    // Avisa a 3 dias, no dia, e uma vez vencido.
    if (diasRestantes > RESCISAO_WARNING_DAYS || diasRestantes < -1) continue;

    const key = `RESCISAO_PRAZO:${t.id}:${status === "VENCIDO" ? "vencido" : diasRestantes}`;
    if (!(await tryDispatch(tenantId, key, today))) continue;

    const nome = t.person.name;
    const message =
      status === "VENCIDO"
        ? `Prazo de pagamento da rescisão de ${nome} venceu ontem. Se já foi paga, grave a data do pagamento em DP › Rescisões.`
        : diasRestantes === 0
          ? `Prazo de pagamento da rescisão de ${nome} vence hoje.`
          : `Prazo de pagamento da rescisão de ${nome} vence em ${diasRestantes} dia(s) (${dueDate.toISOString().slice(0, 10)}).`;

    await notifySector("dp", { tenantId, type: "RESCISAO_PRAZO", message, entityType: "PERSON", entityId: t.personId });
    sent++;
  }
  return sent;
}

// Reciclagem de treinamento vencendo. O enum TrainingParticipantStatus já tinha
// VENCIDO, mas nada calculava — dependia de alguém marcar à mão, então na
// prática ninguém era avisado. A validade vem de Training.validityMonths
// contada a partir da data da turma.
async function checkTreinamentosVencendo(tenantId: string, today: Date): Promise<number> {
  const prisma = getPrisma();

  const participants = await prisma.trainingParticipant.findMany({
    where: {
      tenantId,
      status: { in: ["REALIZADO", "CONCLUIDO"] },
      class: { training: { validityMonths: { not: null } } },
      // Colaborador desligado não precisa reciclar.
      person: { active: true, employmentStatus: { not: "DESLIGADO" } },
    },
    select: {
      id: true,
      personId: true,
      person: { select: { name: true } },
      class: { select: { date: true, training: { select: { name: true, validityMonths: true } } } },
    },
  });

  let sent = 0;
  for (const p of participants) {
    const validadeAte = calcularValidade(p.class.date, p.class.training.validityMonths);
    if (!validadeAte) continue;

    const dias = daysBetween(today, validadeAte);
    if (dias > TRAINING_WARNING_DAYS) continue;

    // Vencido notifica uma vez só (não todo dia, pra sempre); dentro da janela
    // notifica por marco de dias restantes.
    const key = `TRAINING_EXPIRING:${p.id}:${dias < 0 ? "vencido" : dias}`;
    if (!(await tryDispatch(tenantId, key, today))) continue;

    const message =
      dias < 0
        ? `Treinamento "${p.class.training.name}" de ${p.person.name} está vencido desde ${validadeAte.toISOString().slice(0, 10)}.`
        : dias === 0
          ? `Treinamento "${p.class.training.name}" de ${p.person.name} vence hoje.`
          : `Treinamento "${p.class.training.name}" de ${p.person.name} vence em ${dias} dia(s).`;

    await notifySector("dp", { tenantId, type: "TRAINING_EXPIRING", message, entityType: "PERSON", entityId: p.personId });
    sent++;
  }
  return sent;
}

// Certificado digital A1 vencendo — 60, 30, 15 e 7 dias antes e no vencimento
// (decisão de 23/09). Um aviso por faixa, uma vez só na vida do certificado: a
// chave não leva o dia. Importar tarde não dispara as faixas que já passaram —
// com 10 dias, sai só o de 15. Só o certificado mais novo de cada CNPJ/CPF
// avisa: o antigo de quem já renovou está "substituído".
const MODULO_CERTIFICADOS = "tech_certificados";

async function checkCertificadosVencendo(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, MODULO_CERTIFICADOS))) return 0;
  const prisma = getPrisma();
  const certs = await prisma.digitalCertificate.findMany({
    where: { tenantId },
    select: { id: true, documento: true, titular: true, expiresAt: true, companyId: true, cofreEntrada: true, renovacaoStatus: true },
  });
  const setor = (await setorDoModulo(tenantId, MODULO_CERTIFICADOS)) ?? getModuleDef(MODULO_CERTIFICADOS)!.sectorCode;
  const agora = new Date();
  // O que para se ele vencer (05/11/2026): os usos do documento, registrados
  // pelo robô e pelo Serpro ou declarados à mão (ver certificados/usos.ts).
  const atuais = [...atuaisPorDocumento(certs).values()].filter((c) => faixaDeAviso(c.expiresAt, agora) !== null);
  const usos = atuais.length
    ? await prisma.digitalCertificateUse.findMany({
        where: { tenantId, documento: { in: atuais.map((c) => c.documento) } },
        select: { documento: true, uso: true, descricao: true, declarado: true, ultimoUsoAt: true },
      })
    : [];

  let sent = 0;
  for (const c of atuais) {
    // Quem marcou "não renovar" já decidiu: o aviso só faria barulho.
    if (c.renovacaoStatus === "NAO_RENOVAR") continue;
    const faixa = faixaDeAviso(c.expiresAt, agora)!;
    if (!(await reservarPorChave(tenantId, `CERT_EXPIRING:${c.id}:${faixa}`, today))) continue;

    const message = mensagemDoAviso({
      titular: c.titular,
      expiresAt: c.expiresAt,
      agora,
      impactoCurto: seVencerParaCurto(usos.filter((u) => u.documento === c.documento), agora),
    });
    await notifySector(setor, {
      tenantId,
      type: "CERT_EXPIRING",
      message,
      ...(c.companyId ? { entityType: "COMPANY" as const, entityId: c.companyId } : {}),
    });
    sent++;
  }
  return sent;
}

// O certificado e o termo de autorização da conexão do Serpro (Fase 3,
// 27/10/2026): vencido um dos dois, o Connect para de chamar o Serpro. Mesmas
// faixas dos certificados (60, 30, 15 e 7 dias, no dia e vencido), um aviso
// por faixa e por data — renovar volta a avisar. Vai para o setor da
// integração (o Fiscal). Só a conexão de produção ligada.
async function checkSerproVencendo(tenantId: string, today: Date): Promise<number> {
  const cfg = await configuracaoDoSerpro(tenantId);
  if (!cfg || !cfg.ligada || cfg.ambiente !== "producao") return 0;
  const itens: { chave: string; data: string; nome: string }[] = [];
  if (cfg.certificado?.ok && cfg.certificado.validoAte) {
    itens.push({ chave: `SERPRO_CERT:${cfg.certificado.validoAte}`, data: cfg.certificado.validoAte, nome: `O certificado do Serpro${cfg.certificado.titular ? ` (${cfg.certificado.titular})` : ""}` });
  }
  if (cfg.termo && ehSoftwareHouse(cfg)) {
    const ate = validadeDoTermo(cfg.termo);
    itens.push({ chave: `SERPRO_TERMO:${ate}`, data: ate, nome: "O termo de autorização do Serpro" });
  }
  const setor = integracaoDoCatalogo(CODIGO_DA_INTEGRACAO)!.sectorCode ?? "fiscal";
  const agora = new Date();
  let sent = 0;
  for (const item of itens) {
    const vence = new Date(`${item.data}T12:00:00Z`);
    const faixa = faixaDeAviso(vence, agora);
    if (faixa === null) continue;
    if (!(await reservarPorChave(tenantId, `${item.chave}:${faixa}`, today))) continue;
    const dias = diasAte(vence, agora);
    const data = item.data.split("-").reverse().join("/");
    const quando = dias < 0 ? `venceu em ${data}` : dias === 0 ? "vence hoje" : `vence em ${dias} dia(s), ${data}`;
    const message = `${item.nome} ${quando}. Sem ele, o Connect para de chamar o Serpro.`.slice(0, 255);
    await notifySector(setor, { tenantId, type: "SERPRO_VENCIMENTO", message });
    sent++;
  }
  return sent;
}

// Arquivo dos Arquivos (Drive) com vencimento — contrato, procuração, certidão,
// alvará (09/10/2026, quando a aba Documentos da empresa se juntou aos
// Arquivos). Faixas de 30 e 7 dias, no dia, e vencido; um aviso por faixa,
// uma vez só na vida do arquivo, como nos certificados.
//
// Quem é avisado respeita a pasta: pasta de setor avisa quem a vê (quem não vê a
// pasta não fica sabendo do arquivo) — desde 11/12/2026 (MIG-1120) a pasta tem
// uma lista de setores, e vai para quem é de um setor de cada lista do
// caminho, a mesma régua de `podeVerCaminho`; fora disso, quem cuida da empresa (os
// responsáveis de cada setor e o da empresa), depois quem enviou, e por fim o
// setor que opera o módulo. O aviso abre a pasta do arquivo.
// Exportada para o teste ponta a ponta rodar só esta checagem no banco local.
export async function checkArquivosVencendo(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, MODULO_ARQUIVOS))) return 0;
  const prisma = getPrisma();
  const hoje = saoPauloParts(new Date()).dateKey;
  const limite = new Date(`${hoje}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + DIAS_DE_AVISO_DO_VENCIMENTO);

  const arquivos = await prisma.driveFile.findMany({
    where: { tenantId, deletedAt: null, expiresAt: { not: null, lte: limite } },
    select: { id: true, name: true, expiresAt: true, folderId: true, uploadedByUserId: true, folder: { select: { companyId: true } } },
    take: 500,
  });
  if (arquivos.length === 0) return 0;

  const escopos = new Set(arquivos.map((a) => a.folder.companyId));
  const ids = [...escopos].filter((x): x is string => x !== null);
  const [pastas, empresas, responsaveis] = await Promise.all([
    lerPastas({ tenantId, OR: [{ companyId: { in: ids } }, ...(escopos.has(null) ? [{ companyId: null }] : [])] }),
    prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, responsibleUserId: true } }),
    // Todos os responsáveis de cada setor contratado (09/12/2026, MEL-1283).
    responsaveisDasEmpresas(tenantId, ids),
  ]);
  const mapa = mapaDePastas(pastas);
  const empresaPorId = new Map(empresas.map((e) => [e.id, e]));
  const setorDoDrive = (await setorDoModulo(tenantId, MODULO_ARQUIVOS)) ?? getModuleDef(MODULO_ARQUIVOS)!.sectorCode;

  let sent = 0;
  for (const a of arquivos) {
    const caminho = caminhoDaPasta(a.folderId, mapa);
    if (!caminho || caminhoNaLixeira(caminho)) continue;
    const venceEm = a.expiresAt!.toISOString().slice(0, 10);
    const faixa = faixaDoVencimento(venceEm, hoje);
    if (faixa === null) continue;
    if (!(await reservarPorChave(tenantId, `DRIVE_FILE_EXPIRING:${a.id}:${faixa}`, today))) continue;

    const empresa = a.folder.companyId ? empresaPorId.get(a.folder.companyId) : undefined;
    const aviso = {
      tenantId,
      type: "DRIVE_FILE_EXPIRING",
      message: textoDoVencimento({ arquivo: a.name, onde: empresa ? nomeExibicao(empresa) : "pastas do escritório", venceEm, hoje }),
      entityId: a.folderId,
    };
    const listas = listasDoCaminho(caminho);
    if (listas.length > 0) {
      const quemVe = await prisma.user.findMany({
        where: { tenantId, active: true, AND: condicoesDeQuemVeAsListas(listas) },
        select: { id: true },
      });
      for (const u of quemVe) await notifyUser(u.id, aviso);
    } else {
      const pessoas = new Set<string>(
        destinatariosDaEmpresa((a.folder.companyId && responsaveis.get(a.folder.companyId)) || [], empresa?.responsibleUserId)
      );
      if (pessoas.size === 0 && a.uploadedByUserId) pessoas.add(a.uploadedByUserId);
      if (pessoas.size > 0) for (const id of pessoas) await notifyUser(id, aviso);
      else await notifySector(setorDoDrive, aviso);
    }
    sent++;
  }
  return sent;
}

// Autorização de acesso na Receita (09/10/2026, preparação para o Serpro):
// o prazo de 30 dias para o escritório validar no Portal — faltando 10 e 3
// dias, no último dia e quando cai — e o fim da validade — 60, 30 e 7 dias
// antes, no dia e vencida. Um aviso por faixa, uma vez só, para o setor do
// módulo. A chave leva a data do evento (cadastro, validade): um pedido novo
// depois de cair, ou a renovação, volta a avisar. O aviso abre a ficha da
// matriz, onde está o botão de atualizar. Empresa inativa não avisa.
// Exportada para o teste ponta a ponta rodar só esta checagem no banco local.
export async function checkAutorizacoes(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, MODULO_AUTORIZACOES))) return 0;
  const prisma = getPrisma();
  const hoje = saoPauloParts(new Date()).dateKey;
  const limite = new Date(`${hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + FAIXAS_DA_VALIDADE[0]);

  const registros = await prisma.accessAuthorization.findMany({
    where: {
      tenantId,
      OR: [{ status: "PENDING_VALIDATION", receivedAt: { not: null } }, { status: "ACTIVE", expiresAt: { not: null, lte: limite } }],
    },
    select: { id: true, documento: true, status: true, receivedAt: true, expiresAt: true },
  });
  if (registros.length === 0) return 0;
  const empresas = await representantesDasChaves(tenantId);
  const setor = await setorDasAutorizacoes(tenantId);

  let sent = 0;
  for (const r of registros) {
    const empresa = empresas.get(r.documento);
    if (!empresa) continue;
    const validar = r.status === "PENDING_VALIDATION";
    const data = (validar ? prazoParaValidar(r.receivedAt!.toISOString().slice(0, 10)) : r.expiresAt!.toISOString().slice(0, 10));
    const faixa = faixaDaAutorizacao(diasAteODia(hoje, data), validar ? FAIXAS_DA_VALIDACAO : FAIXAS_DA_VALIDADE);
    if (faixa === null) continue;
    // Caiu há muito tempo: ninguém avisou na época (o módulo estava desligado, ou
    // o registro veio tarde). Avisar agora seria barulho sobre coisa velha.
    if (faixa === "passou" && diasAteODia(data, hoje) > 7) continue;
    const tipo = validar ? "AUTORIZACAO_VALIDAR" : "AUTORIZACAO_VENCENDO";
    if (!(await reservarPorChave(tenantId, `${tipo}:${r.id}:${data}:${faixa}`, today))) continue;

    await notifySector(setor, {
      tenantId,
      type: tipo,
      message: validar ? textoDoAvisoDeValidacao(empresa.nome, data, hoje) : textoDoAvisoDeVencimento(empresa.nome, data, hoje),
      entityType: "COMPANY",
      entityId: empresa.id,
    });
    sent++;
  }
  return sent;
}

/**
 * As guias das empresas com o envio automático ligado (16/12/2026, FUN-1373). O
 * que falhou ou ficou sem resposta avisa o setor: sozinho, ninguém saberia.
 */
async function enviarGuiasNaVez(tenantId: string): Promise<number> {
  const { enviarGuiasAutomaticas, soltarEnviosPresos } = await import("@/lib/guias/porEmailServidor");
  // Com o módulo desligado nada sai, mas o envio à mão que caiu no meio ainda é solto.
  const ligado = await isModuleEnabled(tenantId, MODULO_AUTORIZACOES);
  const { aConferir } = ligado ? await enviarGuiasAutomaticas(tenantId) : { aConferir: await soltarEnviosPresos(tenantId) };
  if (aConferir === 0) return 0;
  await notifySector(await setorDasAutorizacoes(tenantId), {
    tenantId,
    type: "GUIA_POR_EMAIL_CONFERIR",
    message: aConferir === 1 ? "1 guia por e-mail precisa de conferência" : `${aConferir} guias por e-mail precisam de conferência`,
  });
  return 1;
}

// ─── Gestão: processo ou card parado, prazo vencendo ─────────────────────────
//
// Veio do painel 41-gestao (29/09). A regra de "parado" e de "prazo" é a de
// `src/lib/gestao/regras.ts`, com os limites de cada setor — a mesma que o
// painel e a carga dos coordenadores mostram.
//
// Não repete o que já tem alerta próprio: transferência parada é de
// `checkHandoffsParados`, e pendência do BPO vencida é de
// `checkPendenciasVencidas`. Card não iniciado só avisa pelo prazo (é fila).
//
// Cada parada avisa uma vez: a chave leva a data da última movimentação, então
// o item que andou e parou de novo avisa de novo — e o que continua parado não
// avisa todo dia.
const MODULO_GESTAO = "gestao_painel";

async function coordenadoresDoSetor(tenantId: string, setor: string): Promise<string[]> {
  const us = await getPrisma().user.findMany({
    where: { tenantId, active: true, role: "SECTOR_ADMIN", sectors: { some: { sectorCode: setor } } },
    select: { id: true },
  });
  return us.map((u) => u.id);
}

async function checkItensDaGestao(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, MODULO_GESTAO))) return 0;
  const itens = await itensDaGestao(tenantId, "todos", today);
  const coordenadores = new Map<string, string[]>();
  // Card, pendência e solicitação das empresas da demonstração não avisam
  // ninguém (15/10/2026): o card fictício vencido apareceria para o
  // responsável todos os dias até a limpeza.
  const daDemonstracao = new Set(
    (
      await getPrisma().company.findMany({
        where: { tenantId, name: { startsWith: MARCA_DA_DEMONSTRACAO } },
        select: { id: true },
      })
    ).map((e) => e.id)
  );
  let sent = 0;
  // O título vai na mensagem: busca só dos que podem avisar, parados ou com
  // prazo (melhoria-662) — e não o de todo item em aberto do escritório.
  const candidatos = await comTitulos(
    tenantId,
    itens.filter(({ item, c }) => item.origem !== "TRANSFERENCIA" && (c.parado !== null || c.prazo !== null))
  );

  for (const { item, c } of candidatos) {
    if (item.origem === "TRANSFERENCIA") continue;
    if (item.empresaId && daDemonstracao.has(item.empresaId)) continue;
    // Um tipo para cada (05/10/2026): a pessoa pode desligar o "parado" e
    // manter o prazo. Até aqui os dois saíam como GESTAO_ALERTA.
    const avisos: { chave: string; mensagem: string; tipo: "GESTAO_PARADO" | "GESTAO_PRAZO" }[] = [];
    if (c.parado !== null) {
      avisos.push({
        chave: `GESTAO_PARADO:${item.origem}:${item.id}:${item.ultimaMovimentacao.toISOString().slice(0, 10)}`,
        mensagem: `Parado há ${c.parado} dias, sem nenhuma movimentação: ${item.titulo}`,
        tipo: "GESTAO_PARADO",
      });
    }
    // Pendência espera o cliente; a solicitação tem o aviso de prazo próprio
    // (`checkSolicitacoesNoPrazo`) — aqui o prazo dela sairia em dobro.
    if (c.prazo && item.origem !== "PENDENCIA" && item.origem !== "SOLICITACAO" && item.prazo) {
      avisos.push({
        chave: `GESTAO_PRAZO:${item.origem}:${item.id}:${item.prazo.toISOString().slice(0, 10)}:${c.prazo.situacao}`,
        mensagem:
          c.prazo.situacao === "VENCIDO"
            ? `Prazo vencido há ${c.prazo.dias} ${c.prazo.dias === 1 ? "dia" : "dias"}: ${item.titulo}`
            : c.prazo.dias === 0
              ? `Prazo vence hoje: ${item.titulo}`
              : c.prazo.dias === 1
                ? `Prazo vence amanhã: ${item.titulo}`
                : `Prazo vence em ${c.prazo.dias} dias: ${item.titulo}`,
        tipo: "GESTAO_PRAZO",
      });
    }
    for (const aviso of avisos) {
      if (!(await reservarPorChave(tenantId, aviso.chave, today))) continue;
      const input = { tenantId, type: aviso.tipo, message: aviso.mensagem.slice(0, 480) };
      let destino = item.responsaveis;
      if (destino.length === 0) {
        if (!coordenadores.has(item.setor)) coordenadores.set(item.setor, await coordenadoresDoSetor(tenantId, item.setor));
        destino = coordenadores.get(item.setor)!;
      }
      if (destino.length > 0) for (const userId of destino) await notifyUser(userId, input);
      else await notifySector(item.setor, input);
      sent++;
    }
  }
  return sent;
}

// Risco de multa nas obrigações por regime (lote 2, 28/10/2026): a atividade
// do kanban ainda aberta perto da DATA LEGAL, no dia e logo depois dela. O
// prazo interno (o vencimento da atividade) já avisa pela Gestão; este é o
// aviso de que a multa está perto. Vai para quem está na atividade e, sem
// ninguém nela, para os coordenadores do setor do modelo.
async function checkObrigacoesEmRiscoDeMulta(tenantId: string, today: Date): Promise<number> {
  const prisma = getPrisma();
  const hoje = hojeIso();
  // Folga generosa na consulta; a regra fina (dias úteis) está em `riscoDeMulta`.
  const obrigacoes = await prisma.obrigacaoGerada.findMany({
    where: {
      tenantId,
      dataLegal: { gte: somarDias(hoje, -DIAS_DEPOIS_DA_DATA_LEGAL), lte: somarDias(hoje, 15) },
      pipelineItemId: { not: null },
      company: SO_EMPRESA_DE_VERDADE,
    },
    select: {
      id: true,
      dataLegal: true,
      modelo: { select: { nome: true, sectorCode: true } },
      company: { select: { name: true, displayName: true } },
      pipelineItem: {
        select: { id: true, stage: { select: { type: true, isTerminal: true } }, assignees: { select: { userId: true } } },
      },
    },
  });
  if (obrigacoes.length === 0) return 0;

  const feriados = new Set((await feriadosDoEscritorio(tenantId)).keys());
  const coordenadores = new Map<string, string[]>();
  let sent = 0;
  for (const o of obrigacoes) {
    const item = o.pipelineItem;
    if (!item || item.stage.type === "DONE" || item.stage.isTerminal) continue;
    const risco = riscoDeMulta(o.dataLegal, hoje, feriados);
    if (!risco) continue;
    if (!(await reservarPorChave(tenantId, chaveDoRisco(o.id, risco), today))) continue;
    const input = {
      tenantId,
      type: "OBRIGACAO_MULTA",
      message: mensagemDoRisco(risco, { obrigacao: o.modelo.nome, empresa: nomeExibicao(o.company), dataLegal: o.dataLegal }).slice(0, 250),
      entityId: item.id,
    };
    let destino = item.assignees.map((a) => a.userId);
    if (destino.length === 0) {
      const setor = o.modelo.sectorCode;
      if (!coordenadores.has(setor)) coordenadores.set(setor, await coordenadoresDoSetor(tenantId, setor));
      destino = coordenadores.get(setor)!;
    }
    if (destino.length > 0) for (const userId of destino) await notifyUser(userId, input);
    else await notifySector(o.modelo.sectorCode, input);
    sent++;
  }
  return sent;
}

/**
 * O protocolo parado no órgão (lote 5, 28/10/2026): pendente há N dias, sem
 * resposta, avisa o responsável do processo para cobrar o órgão — e de novo a
 * cada N dias. Sem responsável, os coordenadores do setor. As regras estão em
 * src/lib/societario/protocoloParado.ts.
 */
async function checkProtocolosParados(tenantId: string, today: Date): Promise<number> {
  if (!(await isModuleEnabled(tenantId, "societario_processos"))) return 0;
  const dias = await diasParaCobrarOProtocolo(tenantId);
  if (dias <= 0) return 0;
  const agora = new Date();
  const protocolos = await getPrisma().processProtocol.findMany({
    where: {
      tenantId,
      outcome: "PENDENTE",
      submittedAt: { lte: new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000) },
      process: { status: { in: ["EM_ANDAMENTO", "AGUARDANDO_ORGAO"] }, company: SO_EMPRESA_DE_VERDADE },
    },
    select: {
      id: true,
      submittedAt: true,
      organ: { select: { name: true, acronym: true } },
      process: { select: { id: true, ownerUserId: true, title: true, type: { select: { name: true } }, company: { select: { name: true, displayName: true } } } },
    },
    take: 500,
  });
  if (protocolos.length === 0) return 0;

  const setor = (await setorDoModulo(tenantId, "societario_processos")) ?? "societario";
  let coordenadores: string[] | null = null;
  let sent = 0;
  for (const p of protocolos) {
    const parado = protocoloParado(p.submittedAt, agora, dias);
    if (!parado) continue;
    if (!(await reservarPorChave(tenantId, chaveDoProtocoloParado(p.id, parado.volta), today))) continue;
    const input = {
      tenantId,
      type: "PROCESS_PROTOCOLO_PARADO",
      message: mensagemDoProtocoloParado({
        orgao: p.organ.acronym || p.organ.name,
        empresa: nomeExibicao(p.process.company),
        processo: p.process.title ? `${p.process.type.name} (${p.process.title})` : p.process.type.name,
        diasParado: parado.diasParado,
      }),
      entityId: p.process.id,
    };
    let destino = p.process.ownerUserId ? [p.process.ownerUserId] : null;
    if (!destino) destino = coordenadores ??= await coordenadoresDoSetor(tenantId, setor);
    if (destino.length > 0) for (const userId of destino) await notifyUser(userId, input);
    else await notifySector(setor, input);
    sent++;
  }
  return sent;
}

async function runForTenant(tenantId: string, today: Date): Promise<TenantResult> {
  const checks: Array<[string, () => Promise<number>]> = [
    // Não é alerta: retoma a triagem de chamado que ficou em "Aguardando
    // triagem" (10/11/2026). Vem antes de "chamados", que despacha os avisos.
    ["chamados em triagem", async () => (await import("@/lib/chamados/triagem-servidor")).retomarTriagens(tenantId)],
    ["chamados", async () => (await import("@/lib/chamados/alertas")).verificarSla(tenantId, today)],
    ["probation", () => checkProbationDeadlines(tenantId, today)],
    // Os avisos de vencimento do DP no sino (07/12/2026, funcionalidade-757): uma vez por aviso.
    // Desde a etapa 2 do DP único (MIG-1173) são também os avisos de férias e
    // de ASO do DP — os de `vacations` e `exames_admissionais` saíram.
    [
      "avisos do DP",
      async () =>
        (await isModuleEnabled(tenantId, "dp2_painel"))
          ? (await import("@/lib/dp2/avisosNotificacao")).notificarAvisosDoDp2(tenantId, saoPauloParts(new Date()).dateKey, (chave) => reservarPorChave(tenantId, chave, today))
          : 0,
    ],
    ["handoffs", () => checkHandoffsParados(tenantId, today)],
    ["documentos", () => checkDocumentosVencendo(tenantId, today)],
    ["admissoes", () => checkAdmissoesParadas(tenantId, today)],
    ["rescisoes", () => checkRescisoesPrazo(tenantId, today)],
    ["treinamentos", () => checkTreinamentosVencendo(tenantId, today)],
    ["contas a pagar", () => checkContasAPagar(tenantId, today)],
    ["pendências", () => checkPendenciasVencidas(tenantId, today)],
    ["solicitações", () => checkSolicitacoesNoPrazo(tenantId, today)],
    ["orçamento", () => checkOrcamentoEstourado(tenantId, today)],
    ["certificados", () => checkCertificadosVencendo(tenantId, today)],
    ["arquivos", () => checkArquivosVencendo(tenantId, today)],
    ["autorizações", () => checkAutorizacoes(tenantId, today)],
    ["serpro vencimento", () => checkSerproVencendo(tenantId, today)],
    // Não é alerta: é o lote da conferência das autorizações no Serpro, que
    // anda aqui porque precisa de um relógio e o agendador já roda por tenant.
    ["serpro", () => processarConferencias(tenantId)],
    // Também não são alertas (Fase 1 do Integra Contador, 20/10/2026): os
    // Eventos de Atualização do dia e a Caixa Postal, e o relatório de situação
    // fiscal pedido na ficha, que o Serpro entrega depois do tempo de espera.
    ["serpro eventos", () => acompanharNoSerpro(tenantId)],
    ["serpro sitfis", () => processarPedidosDoSitfis(tenantId)],
    // A DCTFWeb do mês (17/11/2026): recibo e DARF das empresas marcadas.
    ["serpro dctfweb", () => rotinaDaDctfweb(tenantId)],
    // A guia que vai sozinha ao cliente por e-mail, 15 minutos depois de criada (16/12/2026, FUN-1373).
    ["guias por e-mail", () => enviarGuiasNaVez(tenantId)],
    // Nem esta: a rotina das certidões do trimestre, um lote por passada (28/10/2026).
    ["certidões", () => rotinaDasCertidoes(tenantId)],
    // O e-mail diário de vencimentos do Societário (12/11/2026), o que o Radar
    // Societário mandava: uma vez por dia, a partir das 7h, para a lista da tela de Licenças.
    ["vencimentos por e-mail", async () => (await import("@/lib/societario/avisoDeVencimentoServidor")).enviarVencimentosDoDia(tenantId, today)],
    // O resumo "Para a diretoria" (02/12/2026, funcionalidade-989): por e-mail, em dia útil, a partir das 17h.
    ["resumo para a diretoria", async () => (await import("@/lib/societario/paraDiretoriaServidor")).enviarResumoDaDiretoria(tenantId, today)],
    ["gestão", () => checkItensDaGestao(tenantId, today)],
    ["risco de multa", () => checkObrigacoesEmRiscoDeMulta(tenantId, today)],
    ["protocolo parado", () => checkProtocolosParados(tenantId, today)],
  ];

  let sent = 0;
  const errors: string[] = [];
  for (const [name, run] of checks) {
    try {
      sent += await run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[alerts] falha na checagem "${name}" (tenant ${tenantId})`, err);
      errors.push(`${name}: ${msg}`);
    }
  }
  return { tenantId, sent, errors };
}

export async function runAlertEngine(): Promise<{ tenants: number; alertsSent: number; results: TenantResult[] }> {
  const prisma = getPrisma();
  const today = startOfDayUTC(new Date());

  const tenants = await prisma.tenant.findMany({ where: { active: true }, select: { id: true } });

  const results: TenantResult[] = [];
  for (const t of tenants) {
    results.push(await runForTenant(t.id, today));
  }

  return {
    tenants: results.length,
    alertsSent: results.reduce((acc, r) => acc + r.sent, 0),
    results,
  };
}

const SCHEDULER_INTERVAL_MS = 15 * 60 * 1000;

// Cache em globalThis pelo mesmo motivo do getPrisma() (src/lib/prisma.ts):
// sobrevive ao HMR do Turbopack em dev, e garante que só existe um
// setInterval por processo mesmo se register() for chamado mais de uma vez.
const globalForScheduler = globalThis as unknown as { __alertSchedulerStarted?: boolean };

// Gatilho interno (chamado por instrumentation.ts na subida do servidor) —
// substitui a dependência de um scheduler externo (n8n) chamando
// POST /api/cron/alerts. A rota continua existindo como gatilho manual/backup
// (ex: forçar uma checagem fora do intervalo), mas deixa de ser o caminho
// principal. O dedup diário via AlertDispatch protege mesmo se os dois
// caminhos rodarem próximos um do outro.
export function startAlertScheduler(): void {
  if (globalForScheduler.__alertSchedulerStarted) return;
  globalForScheduler.__alertSchedulerStarted = true;

  const run = () => {
    runAlertEngine()
      .then((result) => console.log("[alerts] execução do scheduler interno", result))
      .catch((err) => console.error("[alerts] falha no scheduler interno", err));
    // Import dinâmico evita ciclo alerts ↔ recurringObligations no module graph.
    import("@/lib/recurringObligations")
      .then(({ generateRecurringObligations }) => generateRecurringObligations())
      .then((r) => {
        if (r.generated > 0) console.log("[obligations] itens gerados", r);
      })
      .catch((err) => console.error("[obligations] falha na geração", err));
    // A lixeira dos Arquivos (09/10/2026): o que passou de 30 dias some do
    // banco e do disco. Lote pequeno por passada; sem nada vencido, são duas
    // consultas por índice.
    import("@/lib/drive/lixeira")
      .then(({ esvaziarLixeiraVencida }) => esvaziarLixeiraVencida())
      .then((r) => {
        if (r.arquivos > 0 || r.pastas > 0) console.log("[drive] lixeira esvaziada", r);
      })
      .catch((err) => console.error("[drive] falha ao esvaziar a lixeira", err));
    // O log de chamadas da API (07/12/2026, FUN-1161): o que passou de 90 dias
    // sai, em lotes. Sem nada vencido, uma consulta pelo índice.
    import("@/lib/api-v1/registroDeChamadas")
      .then(({ limparChamadasAntigas }) => limparChamadasAntigas())
      .then((n) => {
        if (n > 0) console.log("[api-v1] chamadas antigas apagadas do log", n);
      })
      .catch((err) => console.error("[api-v1] falha ao limpar o log de chamadas", err instanceof Error ? err.name : err));
    // As Idempotency-Keys da escrita pela API (08/12/2026, FUN-1217): valem 24 horas.
    import("@/lib/api-v1/escrita")
      .then(({ limparIdempotenciaVencida }) => limparIdempotenciaVencida())
      .then((n) => {
        if (n > 0) console.log("[api-v1] Idempotency-Keys vencidas apagadas", n);
      })
      .catch((err) => console.error("[api-v1] falha ao limpar as Idempotency-Keys", err instanceof Error ? err.name : err));
    // O sandbox de demonstração da API (08/12/2026, FUN-1219): uma vez por dia, a
    // partir das 3h, recoloca as empresas de exemplo. Sem API_SANDBOX_CHAVE, nada.
    import("@/lib/api-v1/sandbox")
      .then(({ recriarSandboxSeForODia }) => recriarSandboxSeForODia())
      .then((feito) => {
        if (feito) console.log("[api-v1] sandbox de demonstração recolocado");
      })
      .catch((err) => console.error("[api-v1] falha no sandbox de demonstração", err instanceof Error ? err.name : err));
    // A repetição até uma data ou sem fim (21/10/2026): as próximas contas
    // nascem conforme o horizonte anda. Sem série para estender, uma consulta.
    import("@/lib/financeiro/repeticaoServidor")
      .then(({ estenderSeries }) => estenderSeries())
      .then((r) => {
        if (r.criadas > 0) console.log("[repeticao] contas criadas", r);
      })
      .catch((err) => console.error("[repeticao] falha ao estender as séries", err));
    // A rotina automática do DP 2 (30/11/2026, funcionalidade-765): no dia
    // configurado, abre (e calcula) a competência do mês. Sem empresa com
    // rotina, uma consulta.
    import("@/lib/dp2/rotinaServidor")
      .then(({ executarRotinasDoDp2 }) => executarRotinasDoDp2())
      .then((r) => {
        if (r.abertas > 0 || r.calculadas > 0 || r.falhas > 0) console.log("[dp2] rotina automática", r);
      })
      .catch((err) => console.error("[dp2] falha na rotina automática", err));
    // A situação da inscrição estadual pelo arquivo da Receita do PR (16/12/2026,
    // MEL-1371): uma rodada boa por dia, a partir das 7h. Sem escritório com ela
    // ligada, uma consulta.
    import("@/lib/societario/ieDoPr/servidor")
      .then(({ rodarRotinaDaIE }) => rodarRotinaDaIE())
      .then((r) => {
        if (r.rodadas > 0) console.log("[ie-do-pr] rodada do dia", r);
      })
      .catch((err) => console.error("[ie-do-pr] falha na rotina", err instanceof Error ? err.message : err));
    // As obrigações por regime (22/10/2026): as próximas competências da
    // carteira nascem, e a empresa que mudou de regime perde as futuras que
    // deixou de ter. Sem modelo cadastrado, uma consulta.
    import("@/lib/obrigacoes/geracao")
      .then(({ gerarObrigacoesPorRegime }) => gerarObrigacoesPorRegime())
      .then((r) => {
        if (r.criadas > 0 || r.removidas > 0 || r.reprogramadas > 0) console.log("[obrigacoes] carteira ajustada", r);
      })
      .catch((err) => console.error("[obrigacoes] falha na geração por regime", err));
    // Os processos societários nos Quadros (27/11/2026, funcionalidade-844): a
    // carga inicial dos cartões, em lotes, e o ajuste do que um gancho perdeu.
    // Idempotente: um cartão por processo, e só se grava o que difere.
    import("@/lib/kanban/cartaoDoProcessoServidor")
      .then(({ reconciliarCartoesDosProcessos }) => reconciliarCartoesDosProcessos())
      .then((r) => {
        if (r.verificados > 0) console.log("[processos-no-quadro] cartões conferidos", r);
      })
      .catch((err) => console.error("[processos-no-quadro] falha na reconciliação", err));
    // Os gatilhos dos quadros (02/12/2026, funcionalidade-955): o evento que
    // aconteceu desde a última passada vira tarefa no quadro escolhido, uma vez
    // só (o disparo tem chave única). Sem gatilho ligado, uma consulta.
    import("@/lib/kanban/gatilhosServidor")
      .then(({ rodarGatilhosDosQuadros }) => rodarGatilhosDosQuadros())
      .then((r) => {
        if (r.abertas > 0) console.log("[gatilhos] tarefas abertas", r);
      })
      .catch((err) => console.error("[gatilhos] falha na passada", err));
    // Transferência e chamado recebidos viram tarefa (18/12/2026, FUN-1472): o
    // que chegou desde a última passada abre a tarefa, e a origem que fechou por
    // outro caminho conclui a dela. Sem opção ligada, três consultas.
    import("@/lib/kanban/origensRecebidasServidor")
      .then(async ({ abrirTarefasRecebidas, concluirTarefasDasOrigensFechadas }) => ({ abertas: await abrirTarefasRecebidas(), concluidas: await concluirTarefasDasOrigensFechadas() }))
      .then((r) => {
        if (r.abertas > 0 || r.concluidas > 0) console.log("[abertura automática] transferências e chamados", r);
      })
      .catch((err) => console.error("[abertura automática] falha na passada", err));
    // Os envios ao cliente (22/10/2026): o agendado sai na hora marcada, e o
    // lembrete de não lido sai quando o prazo vence — cada um travado antes do
    // e-mail, então duas passadas juntas não mandam em dobro. Sem nada
    // vencido, duas consultas por índice.
    import("@/lib/envios/agendador")
      .then(({ rodarEnviosAutomaticos }) => rodarEnviosAutomaticos())
      .then((r) => {
        if (r.agendados.publicados > 0 || r.lembretes.lembrados > 0) console.log("[envios] agendados e lembretes", r);
      })
      .catch((err) => console.error("[envios] falha nos envios agendados e lembretes", err));
  };

  run(); // primeira execução já na subida, não espera os 15min iniciais
  setInterval(run, SCHEDULER_INTERVAL_MS);
}
