// Rescisão gravada no DP 2 (25/11/2026, funcionalidade-746, entrega 2.3): o
// cálculo de uma pessoa a partir das entradas da tela (o mesmo para mostrar,
// gravar e gerar o S-2299).

import { consignadosNaRescisao } from "./consignadoServidor";
import { afastamentosDosXml } from "./afastamentos";
import { avisoDeEstabilidade } from "./doencaEmAcidente";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";
import { getPrisma } from "@/lib/prisma";
import { calcularRescisaoDoDp2, type CalculoDaRescisao } from "./rescisao";
import { diasDeFeriasPorFaltas } from "@/lib/rescisao/constantes";
import { faltasNoPeriodo } from "./feriasServidor";
import { mediaDaPessoa, periodosDaPessoa, tabelasDoEscritorio, vinculoDoMotor } from "./servidor";
import { tabelasDaCompetencia } from "./tabelas";
import type { Prisma } from "@/generated/prisma/client";

export type AvisoDaRescisao = "INDENIZADO" | "TRABALHADO" | "DISPENSADO";

export type EntradaDaTela = {
  desligamento: string;
  motivo: MotivoCanonico;
  aviso: AvisoDaRescisao;
  vencidos: number;
  faltas: number;
  saldoFgts: number | null;
  adiantado: number;
};

type PessoaComContrato = { id: string; admissionDate: Date | null; dp2Vinculo: Parameters<typeof vinculoDoMotor>[0] | null };

/** Calcula a rescisão de uma pessoa pelas tabelas e pela média do DP 2. */
export async function calcularRescisaoDaPessoa(
  tenantId: string,
  pessoa: PessoaComContrato,
  e: EntradaDaTela
): Promise<{ ok: true; calculo: CalculoDaRescisao; media: { media: number; memoria: string } } | { ok: false; erro: string }> {
  if (!pessoa.dp2Vinculo) return { ok: false, erro: "Sem contrato no DP." };
  if (!pessoa.admissionDate) return { ok: false, erro: "Sem data de admissão no cadastro da pessoa." };
  const competencia = e.desligamento.slice(0, 7);
  const tab = tabelasDaCompetencia(competencia, await tabelasDoEscritorio(tenantId));
  if (!tab.ok) return { ok: false, erro: `Faltam tabelas para ${competencia}: ${tab.faltam.join(", ")}.` };
  const media = await mediaDaPessoa(tenantId, pessoa.id, competencia, "RESCISAO");
  // Intermitente (funcionalidade-759): a média das parcelas remuneratórias dos meses com remuneração nos últimos 12.
  let mediaDoIntermitente: { valor: number; meses: number } | null = null;
  if (pessoa.dp2Vinculo.categoria === "111") {
    const fim = new Date(`${e.desligamento}T00:00:00.000Z`);
    const inicio = new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() - 12, 1));
    const calculos = await getPrisma().dp2Calculo.findMany({
      where: { tenantId, personId: pessoa.id, competencia: { tipo: "MENSAL" } },
      select: { itens: true, competencia: { select: { ano: true, mes: true } } },
    });
    const porMes = calculos
      .filter((c) => {
        const d = new Date(Date.UTC(c.competencia.ano, c.competencia.mes - 1, 1));
        return d >= inicio && d < new Date(Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth() + 1, 1));
      })
      .map((c) =>
        ((c.itens as unknown as { tipo: string; papel: string | null; incideInss: boolean; valor: number }[]) ?? [])
          .filter((i) => i.tipo === "PROVENTO" && i.incideInss && i.papel !== "FERIAS_INTERMITENTE" && i.papel !== "TERCO_INTERMITENTE")
          .reduce((s, i) => s + i.valor, 0)
      )
      .filter((v) => v > 0);
    mediaDoIntermitente = porMes.length ? { valor: Math.round((porMes.reduce((s, v) => s + v, 0) / porMes.length) * 100) / 100, meses: porMes.length } : { valor: 0, meses: 0 };
  }
  const periodos = await periodosNaRescisao(tenantId, pessoa, e);
  const calculo = calcularRescisaoDoDp2({
    motivo: e.motivo,
    admissao: pessoa.admissionDate,
    desligamento: new Date(`${e.desligamento}T00:00:00.000Z`),
    avisoIndenizado: e.aviso === "INDENIZADO",
    avisoDispensado: e.aviso === "DISPENSADO",
    vinculo: vinculoDoMotor(pessoa.dp2Vinculo),
    mediaVariaveis: media.media,
    periodosVencidos: e.vencidos,
    vencidos: periodos.vencidos,
    inicioDoPeriodoEmCurso: periodos.inicioDoAtual,
    faltas: e.faltas,
    saldoFgts: e.saldoFgts,
    decimoAdiantado: e.adiantado,
    tabelas: tab.tabelas,
    mediaDoIntermitente,
    // Consignado (funcionalidade-750): o saldo devedor no mês do desligamento.
    consignados: await consignadosNaRescisao(tenantId, pessoa.id, e.desligamento),
  });
  // Estabilidade do acidente do trabalho (funcionalidade-864): o aviso vai com os alertas do cálculo.
  const s2230 = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, personId: pessoa.id, tipo: "S-2230", situacao: { notIn: ["REJEITADO", "TESTE"] } },
    orderBy: { createdAt: "asc" },
    select: { xml: true },
  });
  const estabilidade = avisoDeEstabilidade(afastamentosDosXml(s2230.map((x) => x.xml)), e.desligamento);
  if (estabilidade) calculo.alertas.unshift(estabilidade);
  // Quem tem rescisão sai da folha do mês, e os lançamentos dele (hora extra, comissão, falta) não entram no termo.
  const lancamentos = await getPrisma().dp2Evento.findMany({
    where: { tenantId, personId: pessoa.id, competencia: { tipo: "MENSAL", ano: Number(competencia.slice(0, 4)), mes: Number(competencia.slice(5, 7)) } },
    select: { rubrica: { select: { nome: true } } },
  });
  if (lancamentos.length > 0) {
    calculo.alertas.unshift(`Há lançamentos na folha de ${competencia.split("-").reverse().join("/")} (${[...new Set(lancamentos.map((l) => l.rubrica.nome))].join(", ")}) que não entram nesta rescisão: some por fora antes de pagar.`);
  }
  const depois = await feriasDepoisDoDesligamento(tenantId, pessoa.id, e.desligamento);
  if (depois) calculo.alertas.unshift(`Há férias gravadas que terminam depois do desligamento (início em ${depois.split("-").reverse().join("/")}): elas baixam o saldo pago aqui. Exclua as que não serão gozadas e refaça o recibo.`);
  if (periodos.emDobro) calculo.alertas.unshift("Há férias vencidas que passaram do concessivo: são devidas em dobro também na rescisão (CLT arts. 137 e 146), e o DP ainda paga o valor simples. Calcule a dobra por fora antes de pagar.");
  return { ok: true, calculo, media };
}

/** O início das férias gravadas cujo gozo passa do desligamento, ou nulo. O gozo tem até 30 dias. */
export async function feriasDepoisDoDesligamento(tenantId: string, personId: string, desligamento: string): Promise<string | null> {
  const fim = new Date(`${desligamento}T00:00:00.000Z`);
  const gravadas = await getPrisma().dp2Ferias.findMany({ where: { tenantId, personId, inicioGozo: { gte: new Date(fim.getTime() - 30 * 86_400_000) } }, select: { inicioGozo: true, diasGozo: true }, orderBy: { inicioGozo: "desc" } });
  const passa = gravadas.find((g) => g.inicioGozo.getTime() + (g.diasGozo - 1) * 86_400_000 > fim.getTime());
  return passa ? passa.inicioGozo.toISOString().slice(0, 10) : null;
}

/**
 * Os períodos de férias na rescisão como as férias gravadas os deixaram
 * (17/12/2026, FUN-1277): quem gozou parte de um período vencido recebe só o
 * saldo dele (antes, cada vencido pagava 30 dias), e o período em curso começa
 * onde as férias coletivas o puseram (CLT art. 140).
 */
async function periodosNaRescisao(tenantId: string, pessoa: PessoaComContrato, e: EntradaDaTela) {
  const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const todos = await periodosDaPessoa(tenantId, { id: pessoa.id, admissionDate: pessoa.admissionDate, dismissalDate: null }, dia(e.desligamento));
  const completos = todos.filter((p) => p.situacao === "A_GOZAR" || p.situacao === "EM_DOBRO");
  const atual = todos.find((p) => p.situacao === "EM_AQUISICAO");
  const usados = e.vencidos > 0 ? completos.slice(-e.vencidos) : [];
  const vencidos: { inicio: Date; fim: Date; dias: number }[] = [];
  for (const p of usados) {
    const faltas = await faltasNoPeriodo(tenantId, pessoa.id, p.inicio, p.fim);
    vencidos.push({ inicio: dia(p.inicio), fim: dia(p.fim), dias: Math.max(0, Math.min(p.saldo, diasDeFeriasPorFaltas(faltas) - p.usados)) });
  }
  return { vencidos, inicioDoAtual: atual ? dia(atual.inicio) : null, emDobro: usados.some((p) => p.situacao === "EM_DOBRO") };
}

/** Os dados da rescisão para gravar (valores e linhas como saíram do cálculo). */
export function dadosDaRescisao(c: CalculoDaRescisao, media: { memoria: string }) {
  return {
    proventos: c.proventos,
    descontos: c.descontos,
    liquido: c.liquido,
    fgts: c.fgts,
    multaFgts: c.multaFgts,
    linhas: c.linhas as unknown as Prisma.InputJsonValue,
    alertas: [...c.alertas, ...c.faltando, `Média de variáveis: ${media.memoria}`] as unknown as Prisma.InputJsonValue,
  };
}
