// As consultas dos blocos de ação do Contábil, do Societário e do Recrutamento
// no Meu dia (02/12/2026, FUN-948 (2C-2)). O mesmo molde de blocosServidor.ts:
// cada bloco é uma lista recortada em quem abre — a carteira dela (o
// CompanyService do setor com ela de responsável) ou o que é dela —, com uma
// contagem e uma leitura curta, sempre com teto. As regras de cada tela não
// são reescritas: o bloco usa as da tela de destino (`situacaoDaLicenca` e
// `AVISO_EM_DIAS` das Licenças, `estadoDaCertidao` e `certidoesDaCarteira`
// das Certidões, a aba "A distribuir" das Transferências).
//
// - Revisão do fechamento: os fechamentos recentes da carteira sem análise ou
//   com achado na última análise (sem recalcular as assinaturas: o "a análise
//   ficou velha" é da tela do fechamento);
// - Transferências a distribuir: as partes sem responsável dos setores que a
//   pessoa coordena (só do Contábil até 07/12/2026);
// - Licenças a renovar: vencidas ou vencendo em até 60 dias, da carteira;
// - Certidões vencendo: vencidas, vencendo em até 15 dias ou positivas a ver;
// - Candidaturas novas: as da triagem nas vagas abertas da pessoa;
// - Vagas fechando inscrição: as da pessoa com o último dia nesta semana.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { quemVeAsTransferencias, setoresADistribuir } from "@/lib/handoffAbas";
import { addDaysToKey, saoPauloParts } from "@/lib/agenda";
import { somarDias } from "@/lib/datas/calendario";
import { inicioDeHoje } from "@/lib/financeiro/consultas";
import { formatCalendarDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { sectorLabel } from "@/lib/sectors";
import { enderecoDe } from "@/lib/enderecoCurto";
import { assuntoDaTransferencia, HANDOFF_STATUS_LABEL, HANDOFF_STATUS_TOM, SEM_ASSUNTO, SITUACOES_COM_O_SETOR } from "@/lib/handoffs";
import { AVISO_EM_DIAS } from "@/lib/societario/licencas";
import { certidoesDaCarteira, ROTULO_DA_CERTIDAO, type CertidaoDaCarteira, type SituacaoDaCertidao, type TipoDeCertidao } from "@/lib/certidoes/regras";
import { DIAS_PARA_VENCER, estadoDaCertidao, type CertidaoQueVale, type EstadoDaCertidao } from "@/lib/certidoes/lista-regras";
import type { TomDoSelo } from "@/components/ui/Selo";
import { CAMPOS_DA_EMPRESA, carteiraDoModulo, empresaDe, POR_BLOCO_DE_ACAO, rotuloDoDia, SEM_CARTEIRA, type DadosDoBlocoDeAcao } from "./blocosComuns";

export type ChaveDosSetores =
  | "contabil-revisao"
  | "contabil-transferencias"
  | "societario-licencas"
  | "societario-certidoes"
  | "recrutamento-candidaturas"
  | "recrutamento-vagas";

type Selo = { texto: string; tom: TomDoSelo };

/** "dd/mm" de uma data "aaaa-mm-dd". */
const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
/** A data-calendário do banco (meia-noite UTC, `@db.Date`) como "aaaa-mm-dd". */
const chaveDaData = (d: Date) => d.toISOString().slice(0, 10);
/** A meia-noite UTC de "aaaa-mm-dd": como as datas-calendário são gravadas. */
const dataDaChave = (dia: string) => new Date(`${dia}T00:00:00Z`);

// ─── Regras puras (testadas em blocosDosSetores.test.ts) ───────────────────

/** Dias de calendário de hoje até o dia; negativo quando já passou. */
export function diasEntre(hojeKey: string, dia: string): number {
  return Math.round((dataDaChave(dia).getTime() - dataDaChave(hojeKey).getTime()) / 86_400_000);
}

/** O selo de um prazo: "Vencida" (perigo), "Vence hoje", "Vence amanhã" ou "Vence em N dias" (atenção). */
export function seloDoVencimento(dia: string, hojeKey: string): Selo {
  const n = diasEntre(hojeKey, dia);
  if (n < 0) return { texto: "Vencida", tom: "perigo" };
  if (n === 0) return { texto: "Vence hoje", tom: "atencao" };
  if (n === 1) return { texto: "Vence amanhã", tom: "atencao" };
  return { texto: `Vence em ${n} dias`, tom: "atencao" };
}

/**
 * O que a revisão pede: sem nenhuma análise, ou achado na última. `null` é a
 * análise limpa — o fechamento não entra no bloco.
 */
export function pedidoDaRevisao(achadosDaUltima: number | null): Selo | null {
  if (achadosDaUltima === null) return { texto: "Sem análise", tom: "atencao" };
  if (achadosDaUltima > 0) return { texto: achadosDaUltima === 1 ? "1 achado" : `${achadosDaUltima} achados`, tom: "perigo" };
  return null;
}

export type CertidaoQuePedeAcao = CertidaoDaCarteira & { estado: Exclude<EstadoDaCertidao, { tipo: "sem" } | { tipo: "regular" }> };

/**
 * As certidões da carteira que pedem ação, pela regra de /certidoes: a que
 * vale é a última que saiu de cada empresa e tipo; entra a positiva que
 * ninguém do setor viu, a vencida e a que vence em até `DIAS_PARA_VENCER`
 * dias. A que nunca saiu fica no atalho "Sem certidão" da tela, não aqui — o
 * bloco é de renovar. Ordem: positiva e vencida primeiro, depois a validade
 * mais próxima.
 */
export function certidoesQuePedemAcao(
  precisa: CertidaoDaCarteira[],
  queVale: (companyId: string, tipo: TipoDeCertidao) => CertidaoQueVale,
  hoje: string
): CertidaoQuePedeAcao[] {
  const lista: CertidaoQuePedeAcao[] = [];
  for (const p of precisa) {
    const estado = estadoDaCertidao(queVale(p.companyId, p.tipo), hoje);
    if (estado.tipo === "sem" || estado.tipo === "regular") continue;
    if (estado.tipo === "positiva" && !estado.aVer) {
      // Positiva já vista: só volta pelo vencimento, como no atalho "Vencendo".
      if (!estado.validaAte || estado.validaAte > somarDias(hoje, DIAS_PARA_VENCER)) continue;
    }
    lista.push({ ...p, estado });
  }
  const urgente = (c: CertidaoQuePedeAcao) => (c.estado.tipo === "positiva" && c.estado.aVer) || c.estado.tipo === "vencida";
  const validade = (c: CertidaoQuePedeAcao) => c.estado.validaAte ?? "9999-12-31";
  return lista.sort((a, b) => Number(urgente(b)) - Number(urgente(a)) || validade(a).localeCompare(validade(b)));
}

// ─── Contábil ──────────────────────────────────────────────────────────────

/** Os fechamentos olhados: os que terminaram nos últimos 90 dias (ou terminam depois). */
const DIAS_DA_REVISAO = 90;
/** Teto da leitura dos fechamentos recentes da carteira. */
const TETO_DE_FECHAMENTOS = 500;

async function revisaoDoFechamento(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/revisao-contabil", rotulo: "Abrir Revisão do fechamento" };
  const empresas = await carteiraDoModulo(ctx, "contabil_revisao", "contabil");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // Pelo índice [tenantId, fim]: só o fechamento recente pede revisão agora.
  const fechamentos = await prisma.revisaoFechamento.findMany({
    where: { tenantId: ctx.tenantId, companyId: { in: empresas }, fim: { gte: dataDaChave(addDaysToKey(hojeKey, -DIAS_DA_REVISAO)) } },
    orderBy: [{ fim: "desc" }, { id: "asc" }],
    take: TETO_DE_FECHAMENTOS,
    select: { id: true, inicio: true, fim: true, company: CAMPOS_DA_EMPRESA },
  });
  const ids = fechamentos.map((f) => f.id);
  // A última execução de cada um, sem o `execucoes: { take: 1 }` aninhado (no
  // Prisma 7 ele lê todas e corta em memória): o groupBy dá a data da última,
  // pelo índice [tenantId, fechamentoId, executadaEm], e depois só essas são
  // lidas — sem o `resultado`, que é o JSON inteiro do motor.
  const ultimas = ids.length
    ? await prisma.revisaoExecucao.groupBy({
        by: ["fechamentoId"],
        where: { tenantId: ctx.tenantId, fechamentoId: { in: ids } },
        _max: { executadaEm: true },
      })
    : [];
  const comData = ultimas.filter((u) => u._max.executadaEm !== null);
  const execucoes = comData.length
    ? await prisma.revisaoExecucao.findMany({
        where: { tenantId: ctx.tenantId, OR: comData.map((u) => ({ fechamentoId: u.fechamentoId, executadaEm: u._max.executadaEm! })) },
        select: { fechamentoId: true, achados: true },
        take: comData.length * 2,
      })
    : [];
  // Duas execuções no mesmo instante (raro): vale a de mais achados.
  const achadosDe = new Map<string, number>();
  for (const e of execucoes) achadosDe.set(e.fechamentoId, Math.max(e.achados, achadosDe.get(e.fechamentoId) ?? 0));

  const pendentes = fechamentos.flatMap((f) => {
    const selo = pedidoDaRevisao(achadosDe.get(f.id) ?? null);
    return selo ? [{ ...f, selo }] : [];
  });
  // O achado primeiro (perigo), depois o sem análise; dentro de cada um, o mais recente.
  pendentes.sort((a, b) => Number(b.selo.tom === "perigo") - Number(a.selo.tom === "perigo"));
  return {
    total: pendentes.length,
    verTodas,
    vazio: "Nenhum fechamento recente da sua carteira pedindo revisão.",
    linhas: pendentes.slice(0, POR_BLOCO_DE_ACAO).map((f) => ({
      id: f.id,
      titulo: empresaDe(f.company),
      detalhe: `Fechamento de ${formatCalendarDate(f.inicio)} a ${formatCalendarDate(f.fim)}`,
      valor: `até ${diaMes(chaveDaData(f.fim))}`,
      selo: f.selo,
      href: `/revisao-contabil/${f.id}`,
      acao: f.selo.tom === "perigo" ? "Revisar" : "Analisar",
    })),
  };
}

async function transferenciasADistribuir(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  // Só quem distribui — a coordenação de cada setor, ou o administrador —, a
  // mesma regra da aba "A distribuir" (`setoresADistribuir`). Para os outros,
  // o "Abrir" cairia em outra aba; por isso o bloco é fora do padrão e só
  // aparece para quem coordena. Nasceu só do Contábil (02/12/2026); desde
  // 07/12/2026 (Notion 07/12, MEL-1185) vale para os setores que a pessoa
  // coordena — `null` é o administrador em "Todos os setores", todos.
  const setores = setoresADistribuir(quemVeAsTransferencias(ctx));
  const verTodas = {
    href: setores?.length === 1 ? `/transferencias?aba=distribuir&setor=${encodeURIComponent(setores[0]!)}` : "/transferencias?aba=distribuir",
    rotulo: "Abrir Transferências",
  };
  if (setores !== null && setores.length === 0) {
    return { linhas: [], total: 0, verTodas, vazio: "A distribuição das transferências é da coordenação de cada setor." };
  }
  const prisma = getPrisma();
  // A aba "A distribuir" (`whereDaAba`, src/lib/handoffAbas.ts): a parte com o
  // setor (nova ou resolvendo) e sem responsável — por isso nunca repete a
  // origem "transferências" do Meu dia, que são as partes com a pessoa. Pelo
  // índice [tenantId, sectorCode, status] da parte; o escopo de leitura
  // (`scopedHandoffWhere`) já está dado: a parte é de um setor da pessoa.
  const where = {
    tenantId: ctx.tenantId,
    ...(setores ? { sectorCode: { in: setores } } : {}),
    status: { in: SITUACOES_COM_O_SETOR },
    assignees: { none: {} },
  };
  const [total, partes] = await Promise.all([
    prisma.handoffSector.count({ where }),
    prisma.handoffSector.findMany({
      where,
      // A que espera há mais tempo primeiro.
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        createdAt: true,
        handoff: {
          select: {
            id: true,
            number: true,
            subject: true,
            fromSector: true,
            entityType: true,
            entityId: true,
            // Algum setor devolveu a parte dele: o selo "Devolvida" da lista.
            sectors: { where: { status: "RETURNED" }, select: { id: true }, take: 1 },
          },
        },
      },
    }),
  ]);
  // A transferência guarda só o tipo e o id da empresa ou pessoa: os nomes e
  // os rótulos dos setores de origem vêm em leituras pelos ids das linhas.
  const idsDe = (tipo: "COMPANY" | "PERSON") => [...new Set(partes.filter((p) => p.handoff.entityType === tipo).map((p) => p.handoff.entityId))];
  const empresasIds = idsDe("COMPANY");
  const pessoasIds = idsDe("PERSON");
  const origens = [...new Set(partes.map((p) => p.handoff.fromSector))];
  const [empresas, pessoas, rotulos] = await Promise.all([
    empresasIds.length
      ? prisma.company.findMany({ where: { tenantId: ctx.tenantId, id: { in: empresasIds } }, select: { id: true, name: true, displayName: true } })
      : Promise.resolve([]),
    pessoasIds.length
      ? prisma.person.findMany({ where: { tenantId: ctx.tenantId, id: { in: pessoasIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
    origens.length
      ? prisma.sector.findMany({ where: { tenantId: ctx.tenantId, code: { in: origens } }, select: { code: true, label: true } })
      : Promise.resolve([]),
  ]);
  const nomes = new Map<string, string>([...empresas.map((e) => [e.id, nomeExibicao(e)] as const), ...pessoas.map((p) => [p.id, p.name] as const)]);
  const rotuloDe = Object.fromEntries(rotulos.map((s) => [s.code, s.label]));
  return {
    total,
    verTodas,
    vazio: "Nenhuma transferência dos seus setores esperando quem cuide.",
    linhas: partes.map((p) => {
      const chegou = saoPauloParts(p.createdAt).dateKey;
      return {
        id: p.id,
        titulo: assuntoDaTransferencia(p.handoff) ?? SEM_ASSUNTO,
        detalhe: [`De ${sectorLabel(rotuloDe, p.handoff.fromSector)}`, nomes.get(p.handoff.entityId)].filter(Boolean).join(" · "),
        valor: chegou === hojeKey ? "Chegou hoje" : `Chegou ${diaMes(chegou)}`,
        selo: p.handoff.sectors.length > 0 ? { texto: HANDOFF_STATUS_LABEL.RETURNED, tom: HANDOFF_STATUS_TOM.RETURNED } : undefined,
        href: enderecoDe("transferencia", p.handoff),
        acao: "Distribuir",
      };
    }),
  };
}

// ─── Societário ────────────────────────────────────────────────────────────

async function licencasARenovar(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/licencas?recorte=atencao", rotulo: "Abrir Licenças" };
  const empresas = await carteiraDoModulo(ctx, "societario_licencas", "societario");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // `situacaoDaLicenca` conta dias de calendário em São Paulo: "vencida" ou
  // "a renovar" é vencer até o fim do dia de hoje + AVISO_EM_DIAS — o mesmo
  // que `expiresAt` antes do começo do dia seguinte. Pelo índice [tenantId, expiresAt].
  const where = {
    tenantId: ctx.tenantId,
    companyId: { in: empresas },
    revokedAt: null,
    expiresAt: { not: null, lt: inicioDeHoje(addDaysToKey(hojeKey, AVISO_EM_DIAS + 1)) },
  };
  const [total, licencas] = await Promise.all([
    prisma.license.count({ where }),
    prisma.license.findMany({
      where,
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        kind: true,
        number: true,
        expiresAt: true,
        company: { select: { name: true, displayName: true, tradeName: true, cnpj: true } },
      },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: `Nenhuma licença da sua carteira vence nos próximos ${AVISO_EM_DIAS} dias.`,
    linhas: licencas.map((l) => {
      const vence = saoPauloParts(l.expiresAt!).dateKey;
      // A busca da tela acha pelo CNPJ (a partir de 4 dígitos) ou pelo nome
      // fantasia, senão a razão social — o CNPJ é o que não erra.
      const cnpj = (l.company.cnpj ?? "").replace(/\D/g, "");
      const busca = cnpj.length >= 4 ? cnpj : l.company.tradeName || l.company.name;
      return {
        id: l.id,
        titulo: l.kind,
        detalhe: [empresaDe(l.company), l.number ? `nº ${l.number}` : null].filter(Boolean).join(" · "),
        valor: rotuloDoDia(vence, hojeKey),
        selo: seloDoVencimento(vence, hojeKey),
        href: `/licencas?recorte=atencao&busca=${encodeURIComponent(busca)}`,
        acao: "Renovar",
      };
    }),
  };
}

/** Teto da leitura das certidões que saíram da carteira (todas as consultas, da mais nova à mais velha). */
const TETO_DE_CERTIDOES = 5000;

async function certidoesVencendo(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/certidoes?recorte=vencendo", rotulo: "Abrir Certidões" };
  const carteira = await carteiraDoModulo(ctx, "societario_certidoes", "societario");
  if (carteira.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // A regra de `listaDasCertidoes` (src/lib/certidoes/lista.ts), sem ela: a
  // função lê também todas as consultas do mês do escritório (o gasto) e
  // devolve empresas por página, e o bloco quer certidões. Empresa ativa, só
  // as certidões que a empresa precisa, e vale a última que saiu.
  const empresas = await prisma.company.findMany({
    where: { tenantId: ctx.tenantId, status: "ACTIVE", id: { in: carteira } },
    select: { id: true, cnpj: true, stateCode: true, city: true, name: true, displayName: true },
    take: 2000,
  });
  const precisa = certidoesDaCarteira(empresas);
  if (precisa.length === 0) return { linhas: [], total: 0, verTodas, vazio: "Nenhuma certidão da sua carteira para renovar." };
  // Pelo índice [tenantId, companyId, tipo, createdAt]; só as que saíram, em cinco colunas.
  const queSairam = await prisma.certidao.findMany({
    where: { tenantId: ctx.tenantId, companyId: { in: [...new Set(precisa.map((p) => p.companyId))] }, situacao: { not: "NAO_SAIU" } },
    select: { companyId: true, tipo: true, situacao: true, validaAte: true, vistaEm: true },
    orderBy: { createdAt: "desc" },
    take: TETO_DE_CERTIDOES,
  });
  const vale = new Map<string, NonNullable<CertidaoQueVale>>();
  for (const r of queSairam) {
    const k = `${r.companyId}:${r.tipo}`;
    if (!vale.has(k)) vale.set(k, { situacao: r.situacao as SituacaoDaCertidao, validaAte: r.validaAte, vista: !!r.vistaEm });
  }
  const lista = certidoesQuePedemAcao(precisa, (companyId, tipo) => vale.get(`${companyId}:${tipo}`) ?? null, hojeKey);
  const empresaPorId = new Map(empresas.map((e) => [e.id, e]));
  return {
    total: lista.length,
    verTodas,
    vazio: "Nenhuma certidão da sua carteira vencendo ou positiva.",
    linhas: lista.slice(0, POR_BLOCO_DE_ACAO).map((c) => {
      const empresa = empresaPorId.get(c.companyId)!;
      const validade = c.estado.validaAte;
      return {
        id: `${c.companyId}:${c.tipo}`,
        titulo: `Certidão ${ROTULO_DA_CERTIDAO[c.tipo]}`,
        detalhe: empresaDe(empresa),
        valor: validade ? `até ${diaMes(validade)}` : undefined,
        selo:
          c.estado.tipo === "positiva" && c.estado.aVer
            ? { texto: "Positiva", tom: "perigo" as const }
            : validade
              ? seloDoVencimento(validade, hojeKey)
              : undefined,
        href: `/certidoes?busca=${encodeURIComponent((empresa.cnpj ?? "").replace(/\D/g, "") || nomeExibicao(empresa))}`,
        acao: c.estado.tipo === "positiva" && c.estado.aVer ? "Ver" : "Renovar",
      };
    }),
  };
}

// ─── Recrutamento ──────────────────────────────────────────────────────────

const VAGA_ABERTA = { in: ["ABERTA" as const, "EM_ANDAMENTO" as const] };
/** Teto das vagas abertas da pessoa. */
const TETO_DE_VAGAS = 300;

async function candidaturasNovas(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/vagas", rotulo: "Abrir Vagas" };
  const prisma = getPrisma();
  // As vagas abertas com a pessoa de responsável; depois as candidaturas pelo
  // índice [tenantId, vagaId]. "Nova" é a da triagem, em andamento — a mesma
  // regra do cartão "Candidaturas novas" do Início (o primeiro degrau do funil).
  const vagas = await prisma.vaga.findMany({
    where: { tenantId: ctx.tenantId, responsibleUserId: ctx.userId, status: VAGA_ABERTA },
    select: { id: true },
    take: TETO_DE_VAGAS,
  });
  const vazio = "Nenhuma candidatura nova nas suas vagas.";
  if (vagas.length === 0) return { linhas: [], total: 0, verTodas, vazio };
  const where = { tenantId: ctx.tenantId, vagaId: { in: vagas.map((v) => v.id) }, stage: "TRIAGEM" as const, status: "EM_ANDAMENTO" as const };
  const [total, candidaturas] = await Promise.all([
    prisma.candidatura.count({ where }),
    prisma.candidatura.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: { id: true, vagaId: true, createdAt: true, person: { select: { name: true } }, vaga: { select: { title: true } } },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio,
    linhas: candidaturas.map((c) => ({
      id: c.id,
      titulo: c.person.name,
      detalhe: c.vaga.title,
      valor: rotuloDoDia(saoPauloParts(c.createdAt).dateKey, hojeKey),
      href: `/vagas/${c.vagaId}/candidaturas/${c.id}`,
      acao: "Triar",
    })),
  };
}

async function vagasFechandoInscricao(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/vagas", rotulo: "Abrir Vagas" };
  const prisma = getPrisma();
  // O último dia de inscrição é data-calendário (meia-noite UTC): compara pela data.
  const where = {
    tenantId: ctx.tenantId,
    responsibleUserId: ctx.userId,
    status: VAGA_ABERTA,
    applicationDeadline: { gte: dataDaChave(hojeKey), lte: dataDaChave(addDaysToKey(hojeKey, 6)) },
  };
  const [total, vagas] = await Promise.all([
    prisma.vaga.count({ where }),
    prisma.vaga.findMany({
      where,
      orderBy: [{ applicationDeadline: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: { id: true, title: true, applicationDeadline: true, company: CAMPOS_DA_EMPRESA },
    }),
  ]);
  // Quantas candidaturas em andamento cada uma tem — uma contagem por vaga, sem ler as candidaturas.
  const contagens = vagas.length
    ? await prisma.candidatura.groupBy({
        by: ["vagaId"],
        where: { tenantId: ctx.tenantId, vagaId: { in: vagas.map((v) => v.id) }, status: "EM_ANDAMENTO" },
        _count: { _all: true },
      })
    : [];
  const quantas = new Map(contagens.map((c) => [c.vagaId, c._count._all]));
  return {
    total,
    verTodas,
    vazio: "Nenhuma vaga sua fecha a inscrição nos próximos 7 dias.",
    linhas: vagas.map((v) => {
      const fecha = chaveDaData(v.applicationDeadline!);
      const n = quantas.get(v.id) ?? 0;
      return {
        id: v.id,
        titulo: v.title,
        detalhe: `${empresaDe(v.company)} · ${n === 0 ? "nenhuma candidatura" : n === 1 ? "1 candidatura" : `${n} candidaturas`} em andamento`,
        valor: rotuloDoDia(fecha, hojeKey),
        selo: fecha === hojeKey ? { texto: "Fecha hoje", tom: "atencao" as const } : undefined,
        href: `/vagas/${v.id}`,
        acao: "Abrir",
      };
    }),
  };
}

export const CONSULTAS_DOS_SETORES: Record<ChaveDosSetores, (ctx: AuthContext, hojeKey: string) => Promise<DadosDoBlocoDeAcao>> = {
  "contabil-revisao": revisaoDoFechamento,
  "contabil-transferencias": transferenciasADistribuir,
  "societario-licencas": licencasARenovar,
  "societario-certidoes": certidoesVencendo,
  "recrutamento-candidaturas": candidaturasNovas,
  "recrutamento-vagas": vagasFechandoInscricao,
};
