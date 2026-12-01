// Rescisão no DP 2 (11/11/2026): as verbas vêm do cálculo de rescisão que já
// existe no Connect (`src/lib/rescisao/calculo.ts`, o da conferência do TRCT);
// o DP 2 soma o que lá ficou de fora — INSS, IRRF e FGTS — com as tabelas do
// DP 2.
//
// Incidências (as exceções que tornavam a rescisão difícil):
// - Saldo de salário: INSS, IRRF e FGTS, como um mês comum.
// - 13º proporcional: INSS e IRRF próprios (tributação exclusiva), FGTS.
// - Aviso prévio indenizado: só FGTS (sem INSS, Lei 8.212 art. 28 § 9º e
//   jurisprudência do STJ; sem IRRF por ser indenização).
// - Férias vencidas e proporcionais indenizadas, com 1/3: sem INSS, IRRF e
//   FGTS (Súm. 386 do STJ).
// - Desconto do aviso não cumprido (pedido de demissão): só desconta.
//
// Puro, sem banco.

import { descontosNaRescisao, type SaldoNaRescisao } from "./consignado";
import { r2 } from "@/lib/rescisao/constantes";
import { calcularRescisao, type PeriodoFerias, type VerbaCalculada } from "@/lib/rescisao/calculo";
import { CONFIG_PADRAO } from "@/lib/rescisao/config";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";
import { calcularInss, calcularIrrf, type ResultadoInss, type ResultadoIrrf } from "./impostos";
import { reais, pct } from "./formato";
import { FGTS_ALIQUOTA, FGTS_ALIQUOTA_APRENDIZ, salarioMensalCheio, type VinculoDoMotor } from "./mensal";
import type { TabelasDaCompetencia } from "./tabelas";

export type EntradaDaRescisao = {
  motivo: MotivoCanonico;
  admissao: Date;
  desligamento: Date;
  avisoIndenizado: boolean;
  avisoDispensado: boolean;
  vinculo: VinculoDoMotor;
  mediaVariaveis: number;
  /** Quantos períodos aquisitivos completos estão vencidos e não gozados. */
  periodosVencidos: number;
  faltas: number;
  saldoFgts: number | null;
  decimoAdiantado: number;
  tabelas: TabelasDaCompetencia;
  /**
   * Intermitente (funcionalidade-759): a média mensal das parcelas remuneratórias
   * dos meses em que recebeu nos últimos 12 (Portaria MTP 671/2021). O aviso e a
   * multa saem dela; saldo, 13º e férias já foram pagos a cada convocação.
   */
  mediaDoIntermitente?: { valor: number; meses: number } | null;
  /** O saldo devedor do consignado (funcionalidade-750): desconta até 35% do líquido das verbas. */
  consignados?: readonly SaldoNaRescisao[];
};

export type LinhaDaRescisao = {
  chave: string;
  nome: string;
  tipo: "PROVENTO" | "DESCONTO" | "INFORMATIVA";
  valor: number;
  memoria: string;
  /** Por que não entrou, quando não entrou. */
  motivo: string | null;
  /** O contrato do consignado (funcionalidade-750): o descFolha do S-2299. */
  descFolha?: { instFinanc: string; nrDoc: string };
};

export type CalculoDaRescisao = {
  linhas: LinhaDaRescisao[];
  proventos: number;
  descontos: number;
  liquido: number;
  inssMes: ResultadoInss;
  irrfMes: ResultadoIrrf;
  inssDecimo: ResultadoInss;
  irrfDecimo: ResultadoIrrf;
  baseFgts: number;
  fgts: number;
  multaFgts: number | null;
  faltando: string[];
  alertas: string[];
};

const NOMES: Record<string, string> = {
  saldo_salario: "Saldo de salário",
  aviso_previo: "Aviso prévio indenizado",
  decimo_terceiro: "13º salário proporcional",
  ferias_vencidas: "Férias vencidas indenizadas",
  ferias_proporcionais: "Férias proporcionais indenizadas",
  terco_constitucional: "1/3 sobre férias indenizadas",
};

const DIA = 24 * 60 * 60 * 1000;

/** O período aquisitivo em curso: o último aniversário da admissão até o desligamento. */
export function inicioDoPeriodoAtual(admissao: Date, desligamento: Date): Date {
  let ano = desligamento.getUTCFullYear();
  let inicio = new Date(Date.UTC(ano, admissao.getUTCMonth(), admissao.getUTCDate()));
  if (inicio > desligamento) {
    ano -= 1;
    inicio = new Date(Date.UTC(ano, admissao.getUTCMonth(), admissao.getUTCDate()));
  }
  return inicio < admissao ? admissao : inicio;
}

/** Os períodos vencidos, contados para trás a partir do período em curso. */
export function periodosVencidosAte(inicioAtual: Date, quantos: number): PeriodoFerias[] {
  const periodos: PeriodoFerias[] = [];
  for (let i = quantos; i >= 1; i--) {
    const inicio = new Date(Date.UTC(inicioAtual.getUTCFullYear() - i, inicioAtual.getUTCMonth(), inicioAtual.getUTCDate()));
    const fim = new Date(Date.UTC(inicioAtual.getUTCFullYear() - i + 1, inicioAtual.getUTCMonth(), inicioAtual.getUTCDate()) - DIA);
    periodos.push({ inicio, fim });
  }
  return periodos;
}

function valorDe(v: VerbaCalculada | undefined): number {
  return v && v.situacao === "CALCULADO" && v.valor !== null ? v.valor : 0;
}

export function calcularRescisaoDoDp2(e: EntradaDaRescisao): CalculoDaRescisao {
  const v = e.vinculo;
  const intermitente = v.categoria === "111";
  const inicioAtual = inicioDoPeriodoAtual(e.admissao, e.desligamento);
  const base = calcularRescisao(
    {
      motivo: e.motivo,
      admissao: e.admissao,
      desligamento: e.desligamento,
      avisoIndenizado: e.avisoIndenizado,
      avisoDispensado: e.avisoDispensado,
      salarioBase: intermitente ? (e.mediaDoIntermitente?.valor ?? 0) : salarioMensalCheio(v),
      feriasVencidas: periodosVencidosAte(inicioAtual, Math.max(0, Math.min(2, e.periodosVencidos))),
      inicioPeriodoAquisitivoAtual: inicioAtual,
      faltasInjustificadas: e.faltas,
      mediaVariaveis: intermitente ? 0 : e.mediaVariaveis,
      saldoFgtsInformado: e.saldoFgts,
      // O adiantamento sai como desconto aqui: o INSS e o IRRF do 13º são
      // sobre o 13º inteiro, não sobre o que sobra dele.
      decimoTerceiroAdiantado: 0,
      aprendiz: v.aprendiz,
    },
    {
      ...CONFIG_PADRAO,
      insalubridadeGrau: v.insalubridade,
      periculosidadeAplica: v.periculosidade,
    }
  );

  const linhas: LinhaDaRescisao[] = [];
  // Intermitente: o que já foi pago a cada convocação não volta na rescisão (CLT art. 452-A, § 6º).
  const pagoNaConvocacao = new Set(intermitente ? ["saldo_salario", "decimo_terceiro", "ferias_vencidas", "ferias_proporcionais", "terco_constitucional"] : []);
  for (const chave of Object.keys(NOMES)) {
    const verba = base.verbas[chave];
    if (!verba) continue;
    if (pagoNaConvocacao.has(chave)) {
      linhas.push({ chave, nome: NOMES[chave], tipo: "PROVENTO", valor: 0, memoria: "", motivo: "Intermitente: pago a cada convocação (CLT art. 452-A, § 6º)" });
      continue;
    }
    const valor = valorDe(verba);
    const desconto = chave === "aviso_previo" && valor < 0;
    linhas.push({
      chave,
      nome: desconto ? "Desconto do aviso prévio não cumprido" : NOMES[chave],
      tipo: desconto ? "DESCONTO" : "PROVENTO",
      valor: Math.abs(valor),
      memoria: verba.formula ?? "",
      motivo: verba.situacao === "CALCULADO" ? null : verba.motivo,
    });
  }

  const saldo = intermitente ? 0 : valorDe(base.verbas.saldo_salario);
  const decimo = intermitente ? 0 : valorDe(base.verbas.decimo_terceiro);
  const aviso = Math.max(0, valorDe(base.verbas.aviso_previo));

  const inssMes = calcularInss(saldo, e.tabelas.inss.dados);
  const irrfMes = calcularIrrf({ rendimentos: saldo, inss: inssMes.valor, dependentes: v.dependentesIrrf, pensao: 0 }, e.tabelas.irrf.dados);
  const inssDecimo = calcularInss(decimo, e.tabelas.inss.dados);
  const irrfDecimo = calcularIrrf({ rendimentos: decimo, inss: inssDecimo.valor, dependentes: v.dependentesIrrf, pensao: 0, decimo: true }, e.tabelas.irrf.dados);

  const descontosCalculados: [string, string, number, string][] = [
    ["inss_mes", "INSS sobre o saldo de salário", inssMes.valor, inssMes.memoria.join("; ")],
    ["irrf_mes", "IRRF sobre o saldo de salário", irrfMes.valor, irrfMes.memoria.join("; ")],
    ["inss_decimo", "INSS sobre o 13º", inssDecimo.valor, inssDecimo.memoria.join("; ")],
    ["irrf_decimo", "IRRF sobre o 13º", irrfDecimo.valor, irrfDecimo.memoria.join("; ")],
  ];
  for (const [chave, nome, valor, memoria] of descontosCalculados) {
    if (valor > 0) linhas.push({ chave, nome, tipo: "DESCONTO", valor, memoria, motivo: null });
  }
  if (e.decimoAdiantado > 0 && decimo > 0) {
    linhas.push({ chave: "decimo_adiantado", nome: "Adiantamento do 13º", tipo: "DESCONTO", valor: r2(e.decimoAdiantado), memoria: "Já pago na 1ª parcela", motivo: null });
  }

  // Consignado (funcionalidade-750): o saldo devedor desconta até 35% do líquido das verbas.
  const avisosDoConsignado: string[] = [];
  if ((e.consignados ?? []).length > 0) {
    const liquidoDasVerbas = linhas.reduce((s, l) => s + (l.tipo === "PROVENTO" ? l.valor : l.tipo === "DESCONTO" ? -l.valor : 0), 0);
    for (const d of descontosNaRescisao(e.consignados!, liquidoDasVerbas)) {
      if (d.descontado > 0) {
        linhas.push({ chave: "consignado", nome: `Empréstimo consignado (${d.saldo.nomeDaInstituicao})`, tipo: "DESCONTO", valor: d.descontado, memoria: d.memoria, motivo: null, descFolha: { instFinanc: d.saldo.instituicao, nrDoc: d.saldo.contrato } });
      }
      if (d.resta > 0) {
        avisosDoConsignado.push(`Consignado ${d.saldo.nomeDaInstituicao}, contrato ${d.saldo.contrato}: sobram ${reais(d.resta)} além da margem da rescisão; a instituição cobra pela garantia do FGTS ou direto do trabalhador. Avise a instituição do desligamento.`);
      }
    }
  }

  const aliquotaFgts = v.aprendiz ? FGTS_ALIQUOTA_APRENDIZ : FGTS_ALIQUOTA;
  const baseFgts = r2(saldo + decimo + aviso);
  const fgts = r2((baseFgts * aliquotaFgts) / 100);
  linhas.push({
    chave: "fgts",
    nome: "FGTS da rescisão (guia)",
    tipo: "INFORMATIVA",
    valor: fgts,
    memoria: `(saldo ${reais(saldo)} + 13º ${reais(decimo)} + aviso ${reais(aviso)}) × ${pct(aliquotaFgts)}`,
    motivo: null,
  });
  const domestico = v.categoria === "104";
  const multa = domestico ? undefined : base.verbas.fgts_multa;
  const multaFgts = multa && multa.situacao === "CALCULADO" ? multa.valor : null;
  // Doméstico (LC 150/2015, art. 22; funcionalidade-777): não há a multa de 40%; no lugar dela, a
  // indenização compensatória de 3,2% depositada todo mês. A rescisão recolhe no DAE rescisório.
  const avisosDoDomestico: string[] = [];
  if (domestico) {
    const baseInssResc = r2(saldo + decimo);
    const indenizacao = r2((baseFgts * 3.2) / 100);
    linhas.push({ chave: "fgts_multa", nome: "Multa do FGTS (guia)", tipo: "INFORMATIVA", valor: 0, memoria: "", motivo: "Empregado doméstico: no lugar da multa de 40%, a indenização compensatória de 3,2% (LC 150/2015, art. 22)" });
    linhas.push({ chave: "indenizacao_compensatoria", nome: "Indenização compensatória 3,2% (DAE)", tipo: "INFORMATIVA", valor: indenizacao, memoria: `${reais(baseFgts)} × 3,2%`, motivo: null });
    linhas.push({ chave: "inss_patronal_domestico", nome: "INSS patronal 8% (DAE)", tipo: "INFORMATIVA", valor: r2(baseInssResc * 0.08), memoria: `(saldo ${reais(saldo)} + 13º ${reais(decimo)}) × 8%`, motivo: null });
    linhas.push({ chave: "gilrat_domestico", nome: "GILRAT 0,8% (DAE)", tipo: "INFORMATIVA", valor: r2(baseInssResc * 0.008), memoria: `(saldo ${reais(saldo)} + 13º ${reais(decimo)}) × 0,8%`, motivo: null });
    const dae = r2(
      inssMes.valor + inssDecimo.valor + irrfMes.valor + irrfDecimo.valor + fgts + indenizacao + r2(baseInssResc * 0.08) + r2(baseInssResc * 0.008)
    );
    avisosDoDomestico.push(
      `DAE rescisório do doméstico: ${reais(dae)} (INSS do empregado, INSS patronal 8%, GILRAT 0,8%, FGTS 8%, indenização compensatória 3,2% e IRRF). Emita no eSocial Doméstico depois do S-2299.`
    );
    const motivo = e.motivo;
    avisosDoDomestico.push(
      motivo === "DISPENSA_SEM_JUSTA_CAUSA" || motivo === "RESCISAO_INDIRETA"
        ? "A indenização compensatória depositada no contrato (3,2% ao mês) é liberada ao empregado com o FGTS (LC 150/2015, art. 22)."
        : motivo === "ACORDO_MUTUO"
          ? "Acordo entre as partes: confira a divisão da indenização compensatória depositada (LC 150/2015, art. 22, § 2º, metade na culpa recíproca)."
          : "Neste motivo, a indenização compensatória depositada (3,2% ao mês) volta ao empregador (LC 150/2015, art. 22, § 1º)."
    );
  }
  if (multa) {
    linhas.push({ chave: "fgts_multa", nome: "Multa do FGTS (guia)", tipo: "INFORMATIVA", valor: multaFgts ?? 0, memoria: multa.formula ?? "", motivo: multa.situacao === "CALCULADO" ? null : multa.motivo });
  }

  let proventos = 0;
  let descontos = 0;
  for (const l of linhas) {
    if (l.tipo === "PROVENTO") proventos += l.valor;
    else if (l.tipo === "DESCONTO") descontos += l.valor;
  }
  proventos = r2(proventos);
  descontos = r2(descontos);
  const alertas: string[] = [...avisosDoConsignado, ...avisosDoDomestico];
  if (irrfMes.naoRetido || irrfDecimo.naoRetido) alertas.push("Há IRRF abaixo do mínimo de retenção, não descontado.");
  if (intermitente) {
    alertas.push(
      e.mediaDoIntermitente && e.mediaDoIntermitente.valor > 0
        ? `Intermitente: aviso prévio e multa do FGTS pela média de ${reais(e.mediaDoIntermitente.valor)} dos ${e.mediaDoIntermitente.meses} mês(es) com remuneração nos últimos 12 (Portaria MTP 671/2021). Saldo, 13º e férias já foram pagos a cada convocação.`
        : "Intermitente sem remuneração nos últimos 12 meses: sem base para o aviso prévio. Saldo, 13º e férias já foram pagos a cada convocação."
    );
  }
  return {
    linhas,
    proventos,
    descontos,
    liquido: r2(proventos - descontos),
    inssMes,
    irrfMes,
    inssDecimo,
    irrfDecimo,
    baseFgts,
    fgts,
    multaFgts,
    // Doméstico: sem multa de 40%, o saldo do FGTS não faz falta.
    faltando: domestico ? base.inputsFaltantes.filter((f) => !/fgts/i.test(String(f))) : base.inputsFaltantes,
    alertas,
  };
}
