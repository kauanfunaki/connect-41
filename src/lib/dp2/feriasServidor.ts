// Férias no DP: o cálculo de uma pessoa e a gravação, as mesmas para a janela
// individual, as coletivas e as em grupo (17/12/2026, FUN-1276). As regras
// puras estão em ferias.ts, periodosDeFerias.ts, decimoNasFerias.ts e
// feriasEmGrupo.ts. A permissão e a empresa em foco são de quem chama.

import type { Prisma } from "@/generated/prisma/client";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { regimeDaCategoria } from "./categorias";
import { adiantamentoDoDecimoNasFerias } from "./decimoNasFerias";
import { calcularFerias, type CalculoDeFerias } from "./ferias";
import { faltasDeAntes } from "./historicoAnteriorServidor";
import { linhaDoGrupo, periodoNoGrupo, type LinhaDoGrupo, type TipoDoGrupo } from "./feriasEmGrupo";
import { adicionaisFixos, salarioMensalCheio } from "./mensal";
import { colaboradoresDaEmpresa, decimoPagoForaDaFolha, mediaDaPessoa, periodosDaPessoa, tabelasDoEscritorio, vinculoDoMotor } from "./servidor";
import { competenciaDe, tabelasDaCompetencia } from "./tabelas";
import { formatCalendarDate } from "@/lib/format";

const DIA = 86_400_000;
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const isoDe = (d: Date) => d.toISOString().slice(0, 10);
const br = (iso: string) => iso.split("-").reverse().join("/");
const r2 = (n: number) => Math.round(n * 100) / 100;

export type PessoaDasFerias = Awaited<ReturnType<typeof colaboradoresDaEmpresa>>[number];

/**
 * As faltas injustificadas (não abonadas) da pessoa entre `inicio` e `fim`,
 * "AAAA-MM-DD", inclusive, com as do período lançadas antes do DP (FUN-1274).
 */
export async function faltasNoPeriodo(tenantId: string, personId: string, inicio: string, fim: string): Promise<number> {
  if (fim < inicio) return 0;
  try {
    const [doDp, deAntes] = await Promise.all([
      getPrisma().dp2Ausencia.count({ where: { tenantId, personId, tipo: "FALTA", abonada: false, inicio: { gte: dia(inicio), lte: dia(fim) } } }),
      faltasDeAntes(tenantId, personId, inicio),
    ]);
    return doDp + deAntes;
  } catch (err) {
    // Sem a tabela (deploy antes da migration): o campo começa aberto, como antes.
    console.error("[dp2] faltas do período", err);
    return 0;
  }
}

/** A 1ª parcela do 13º que a pessoa já recebeu no ano: a da folha fechada, a das férias e a de antes do DP. */
export async function primeiraParcelaJaPaga(tenantId: string, companyId: string, personId: string, ano: number): Promise<number> {
  const [daFolha, dasFerias] = await Promise.all([
    getPrisma().dp2Calculo.findFirst({ where: { tenantId, personId, competencia: { companyId, ano, tipo: "DECIMO_1", situacao: "FECHADA" } }, select: { proventos: true } }),
    decimoPagoForaDaFolha(tenantId, [personId], ano),
  ]);
  return r2(Number(daFolha?.proventos ?? 0) + (dasFerias.get(personId) ?? 0));
}

export type EntradaDasFerias = {
  /** "AAAA-MM-DD". */
  inicio: string;
  dias: number;
  abono: number;
  faltas: number;
  dataPagamento: string;
  /** Paga a 1ª parcela do 13º junto (Lei 4.749/1965, art. 2º, § 2º). */
  comDecimo: boolean;
  direitoProporcional?: { dias: number; memoria: string } | null;
};

export type FeriasCalculadas =
  | { ok: true; calculo: Extract<CalculoDeFerias, { ok: true }>; media: { media: number; memoria: string } }
  | { ok: false; erro: string };

/** O recibo de férias de uma pessoa, pelas tabelas e pelas médias do DP. */
export async function calcularFeriasDaPessoa(tenantId: string, companyId: string, pessoa: PessoaDasFerias, e: EntradaDasFerias): Promise<FeriasCalculadas> {
  if (!pessoa.dp2Vinculo) return { ok: false, erro: "Sem contrato no DP." };
  const competencia = e.inicio.slice(0, 7);
  const tab = tabelasDaCompetencia(competencia, await tabelasDoEscritorio(tenantId));
  if (!tab.ok) return { ok: false, erro: `Faltam tabelas para ${competencia}: ${tab.faltam.join(", ")}.` };
  const vinculo = vinculoDoMotor(pessoa.dp2Vinculo);
  const media = await mediaDaPessoa(tenantId, pessoa.id, competencia, "FERIAS");
  let decimo: { valor: number; memoria: string } | null = null;
  if (e.comDecimo) {
    const ano = Number(e.dataPagamento.slice(0, 4));
    const mes = Number(e.dataPagamento.slice(5, 7));
    const [mediaDoAno, jaPago] = await Promise.all([
      mediaDaPessoa(tenantId, pessoa.id, competenciaDe(ano, Math.max(1, mes - 1)), "DECIMO", mes),
      primeiraParcelaJaPaga(tenantId, companyId, pessoa.id, ano),
    ]);
    const adicionais = adicionaisFixos(vinculo, tab.tabelas.salarioMinimo.dados.valor);
    const a = adiantamentoDoDecimoNasFerias({
      admissao: pessoa.admissionDate,
      pagamento: dia(e.dataPagamento),
      remuneracao: r2(salarioMensalCheio(vinculo) + adicionais.insalubridade + adicionais.periculosidade + mediaDoAno.media),
      jaPago,
    });
    if (!a.ok) return a;
    decimo = { valor: a.valor, memoria: a.memoria };
  }
  const calculo = calcularFerias({
    inicio: dia(e.inicio),
    diasDeGozo: e.dias,
    diasDeAbono: e.abono,
    faltas: e.faltas,
    vinculo,
    mediaVariaveis: media.media,
    tabelas: tab.tabelas,
    direitoProporcional: e.direitoProporcional,
    decimo,
  });
  return calculo.ok ? { ok: true, calculo, media } : calculo;
}

/** As folhas mensais dos meses do gozo. */
export async function folhasDoGozo(tenantId: string, companyId: string, inicio: Date, dias: number) {
  const fim = new Date(inicio.getTime() + (dias - 1) * DIA);
  const meses = [inicio, fim].map((d) => ({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }));
  return getPrisma().dp2Competencia.findMany({
    where: { tenantId, companyId, tipo: "MENSAL", OR: meses },
    select: { id: true, ano: true, mes: true, situacao: true, tipo: true },
  });
}

/** As folhas do 13º do ano: a 1ª parcela deixa de pagar quem a recebeu nas férias, e a 2ª abate. */
export async function folhasDoDecimo(tenantId: string, companyId: string, ano: number) {
  return getPrisma().dp2Competencia.findMany({
    where: { tenantId, companyId, ano, tipo: { in: ["DECIMO_1", "DECIMO_2"] } },
    select: { id: true, ano: true, mes: true, situacao: true, tipo: true },
  });
}

export type FolhaTocada = { id: string };

export type PedidoDeFerias = EntradaDasFerias & {
  aquisitivoInicio: string;
  /** Só nas coletivas com menos de 12 meses de casa (CLT art. 140): a véspera do gozo. */
  aquisitivoFim?: string;
  dataAviso: string | null;
  coletiva: boolean;
};

/**
 * Grava as férias de uma pessoa (25/11/2026, funcionalidade-745): refaz o
 * cálculo, liga ao período aquisitivo e deixa a folha dos meses do gozo para
 * calcular de novo. Período que passou do concessivo, ou gozo que passa dele,
 * é devido em dobro (CLT art. 137), que o DP ainda não calcula: não grava.
 */
export async function gravarFeriasDaPessoa(
  a: { tenantId: string; userId: string },
  companyId: string,
  pessoa: PessoaDasFerias,
  e: PedidoDeFerias
): Promise<{ ok: true; id: string; texto: string; folhas: FolhaTocada[] } | { ok: false; erro: string }> {
  const nao = (erro: string) => ({ ok: false as const, erro });
  if (!pessoa.dp2Vinculo || pessoa.dismissalDate || regimeDaCategoria(pessoa.dp2Vinculo.categoria) !== "CLT") return nao("Escolha um empregado ativo com contrato no DP.");
  if (!pessoa.admissionDate) return nao(`${pessoa.name} está sem data de admissão: preencha no cadastro.`);
  const inicio = dia(e.inicio);
  const dataPagamento = dia(e.dataPagamento);
  const proporcional = e.direitoProporcional ?? null;

  // A situação de cada período no dia em que o gozo começa (vale programar férias futuras).
  const periodos = await periodosDaPessoa(a.tenantId, pessoa, inicio);
  const periodo = periodos.find((p) => p.inicio === e.aquisitivoInicio);
  if (!periodo) return nao("Escolha o período aquisitivo.");
  const nomeDoPeriodo = `O período ${br(periodo.inicio)} a ${br(periodo.fim)}`;
  const fim = new Date(inicio.getTime() + (e.dias - 1) * DIA);
  if (proporcional) {
    if (!e.coletiva || periodo.situacao !== "EM_AQUISICAO" || periodo.inicio !== isoDe(pessoa.admissionDate) || !e.aquisitivoFim) return nao("As férias proporcionais são das coletivas de quem tem menos de 12 meses de casa (CLT art. 140).");
  } else {
    if (periodo.situacao === "EM_AQUISICAO") return nao(`${nomeDoPeriodo} ainda estará em aquisição no início do gozo.`);
    if (periodo.situacao === "QUITADO" || periodo.saldo < e.dias + e.abono) return nao(`${nomeDoPeriodo} tem saldo de ${periodo.saldo} dia(s): gozo e abono somam ${e.dias + e.abono}.`);
    if (periodo.situacao === "EM_DOBRO") return nao(`${nomeDoPeriodo} passou do concessivo (${br(periodo.concessivoFim)}): as férias são devidas em dobro (CLT art. 137), e o DP ainda não calcula a dobra.`);
    if (isoDe(fim) > periodo.concessivoFim) return nao(`O gozo termina em ${br(isoDe(fim))}, depois do fim do concessivo (${br(periodo.concessivoFim)}): os dias que passam dele são devidos em dobro (CLT art. 137), e o DP ainda não calcula a dobra.`);
  }
  if (e.abono > 0 && e.coletiva) return nao("Nas férias coletivas, o abono depende de acordo coletivo (CLT art. 143, § 2º): grave sem abono.");

  const prisma = getPrisma();
  const sobrepostas = await prisma.dp2Ferias.findMany({ where: { tenantId: a.tenantId, personId: pessoa.id, inicioGozo: { lte: fim } }, select: { inicioGozo: true, diasGozo: true } });
  if (sobrepostas.some((s) => new Date(s.inicioGozo.getTime() + (s.diasGozo - 1) * DIA) >= inicio)) return nao("Já há férias gravadas nesses dias para esta pessoa.");
  const folhas = await folhasDoGozo(a.tenantId, companyId, inicio, Math.max(1, e.dias));
  const fechada = folhas.find((f) => f.situacao === "FECHADA");
  if (fechada) return nao(`A folha de ${String(fechada.mes).padStart(2, "0")}/${fechada.ano} está fechada: reabra para gravar férias nesse mês.`);
  const doDecimo = e.comDecimo ? await folhasDoDecimo(a.tenantId, companyId, dataPagamento.getUTCFullYear()) : [];
  if (doDecimo.some((f) => f.tipo === "DECIMO_2" && f.situacao === "FECHADA")) return nao(`A 2ª parcela do 13º de ${dataPagamento.getUTCFullYear()} está fechada: grave sem adiantar o 13º.`);

  const r = await calcularFeriasDaPessoa(a.tenantId, companyId, pessoa, e);
  if (!r.ok) return r;
  const c = r.calculo;
  const valor = (nome: string) => c.linhas.find((l) => l.nome === nome)?.valor ?? 0;
  const aReabrir = [...folhas, ...doDecimo].filter((f) => f.situacao === "CALCULADA").map((f) => f.id);

  const id = await prisma.$transaction(async (tx) => {
    const gravada = await tx.dp2Ferias.create({
      data: {
        tenantId: a.tenantId,
        companyId,
        personId: pessoa.id,
        aquisitivoInicio: dia(periodo.inicio),
        aquisitivoFim: dia(proporcional ? e.aquisitivoFim! : periodo.fim),
        inicioGozo: inicio,
        diasGozo: e.dias,
        diasAbono: e.abono,
        faltas: e.faltas,
        dataPagamento,
        dataAviso: e.dataAviso ? dia(e.dataAviso) : null,
        coletiva: e.coletiva,
        decimoAdiantado: c.decimo,
        remuneracao: c.remuneracao,
        ferias: valor("Férias"),
        terco: valor("1/3 constitucional"),
        abono: valor("Abono pecuniário"),
        tercoAbono: valor("1/3 do abono"),
        inss: c.inss.valor,
        irrf: c.irrf.valor,
        liquido: c.liquido,
        fgts: c.fgts,
        recibo: { linhas: c.linhas, memoria: [...c.memoria, `Média: ${r.media.memoria}`], alertas: c.alertas } as Prisma.InputJsonValue,
        criadoPorId: a.userId,
      },
      select: { id: true },
    });
    if (aReabrir.length) await tx.dp2Competencia.updateMany({ where: { id: { in: aReabrir }, tenantId: a.tenantId }, data: { situacao: "ABERTA" } });
    // O planejamento do período cumpriu o papel dele.
    await tx.dp2PlanoDeFerias.deleteMany({ where: { tenantId: a.tenantId, personId: pessoa.id, aquisitivoInicio: dia(periodo.inicio) } });
    return gravada.id;
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.ferias_gravadas",
    entityType: "Dp2Ferias",
    entityId: id,
    metadata: { pessoa: pessoa.name, aquisitivo: `${periodo.inicio} a ${proporcional ? e.aquisitivoFim : periodo.fim}`, inicio: e.inicio, dias: e.dias, abono: e.abono, liquido: c.liquido, ...(c.decimo > 0 ? { decimo: c.decimo } : {}), ...(e.coletiva ? { coletiva: true } : {}) },
  });
  const aviso = dataPagamento.getTime() > c.pagamentoAte.getTime() ? ` Atenção: o pagamento ficou depois do prazo, ${formatCalendarDate(c.pagamentoAte)} (2 dias antes do início, CLT art. 145).` : "";
  return { ok: true, id, texto: `Férias de ${pessoa.name} gravadas. A folha dos meses do gozo lança a parte de cada mês ao calcular.${aviso}`, folhas: [...folhas, ...doDecimo].map((f) => ({ id: f.id })) };
}

// ─── Coletivas e em grupo ───────────────────────────────────────────────────

export type PessoaNoGrupo = {
  personId: string;
  nome: string;
  faltas: number;
  linha: LinhaDoGrupo | null;
  liquido: number | null;
  /** Por que a pessoa fica de fora. */
  motivo: string | null;
};

/** A prévia do grupo: os dias e o líquido de cada um, ou por que fica de fora. Não grava. */
export async function previaDoGrupo(
  tenantId: string,
  companyId: string,
  pessoas: readonly PessoaDasFerias[],
  e: { tipo: TipoDoGrupo; inicio: string; dias: number; dataPagamento: string }
): Promise<PessoaNoGrupo[]> {
  const saida: PessoaNoGrupo[] = [];
  for (const p of pessoas) {
    const base = { personId: p.id, nome: p.name, faltas: 0, linha: null, liquido: null };
    const alvo = periodoNoGrupo({ tipo: e.tipo, inicio: e.inicio, admissao: p.admissionDate, periodos: await periodosDaPessoa(tenantId, p, dia(e.inicio)) });
    if ("motivo" in alvo) {
      saida.push({ ...base, motivo: alvo.motivo });
      continue;
    }
    const faltas = await faltasNoPeriodo(tenantId, p.id, alvo.periodo.inicio, alvo.fim);
    const linha = linhaDoGrupo({ tipo: e.tipo, inicio: e.inicio, dias: e.dias, alvo, faltas });
    if ("motivo" in linha) {
      saida.push({ ...base, faltas, motivo: linha.motivo });
      continue;
    }
    const r = await calcularFeriasDaPessoa(tenantId, companyId, p, { inicio: e.inicio, dias: linha.dias, abono: 0, faltas, dataPagamento: e.dataPagamento, comDecimo: false, direitoProporcional: linha.proporcional });
    saida.push(r.ok ? { ...base, faltas, linha, liquido: r.calculo.liquido, motivo: null } : { ...base, faltas, motivo: r.erro });
  }
  return saida;
}
