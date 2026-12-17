// O cálculo da folha mensal do DP 2 (11/11/2026), uma pessoa por vez.
//
// Ordem: proventos e descontos do mês → bases → INSS → FGTS → IRRF → líquido →
// encargos da empresa → provisões. Cada linha do holerite leva a conta que a
// gerou (`memoria`), para o DP conferir sem abrir planilha.
//
// Regras escolhidas (e onde mudar se o escritório discordar):
// - Mês comercial de 30 dias; admissão ou desligamento no mês proporcionalizam.
// - Hora extra e adicional noturno sobre a hora com insalubridade e
//   periculosidade (Súm. 132 e OJ 47 SDI-1 do TST) e com os proventos marcados
//   "integra a hora", como a gratificação de função (Súm. 264 do TST).
// - DSR sobre horas extras e adicional noturno: variáveis ÷ dias úteis × dias
//   de descanso (Súm. 172 do TST).
// - Falta e DSR da falta descontam o dia do salário contratual.
// - Vale-transporte: 6% do salário do mês (Lei 7.418/1985, art. 4º).
// - Encargos da empresa sobre a base do INSS sem teto; zero quando a
//   contribuição patronal vai no DAS (Simples, anexos I a III e V).
// - Provisão do mês: 1/12 da remuneração do mês para férias (com 1/3) e 13º,
//   mais os encargos sobre elas.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { calcularInssComOutrasBases, calcularIrrf, type ResultadoInss, type ResultadoIrrf } from "./impostos";
import type { FeriasNoMes } from "./periodosDeFerias";
import { reais, pct, num } from "./formato";
import { percentualDaHoraExtraFixa, type PapelDaRubrica, type RubricaDoMotor } from "./rubricas";
import type { TabelasDaCompetencia } from "./tabelas";
import { MARCA_DA_FIXA } from "./rubricasFixas";
import { ehDomestico } from "./categorias";
import { diasPeloInss, type AfastamentoNoMes } from "./afastamentos";
import { baseDepoisDosImpostos, resolverPensaoComIrrf, valorDaBase, valorSobreBase } from "./basesDeCalculo";
import { descontosDentroDaMargem, remuneracaoDisponivel, type ParcelaDoMes } from "./consignado";
import { ACIDENTE, baseDoFgtsNoAcidente } from "./doencaEmAcidente";
import { descontoDoPlano, type PlanoNoMes } from "./planoDeSaude";
import { adicionalDaAposentadoriaEspecial, alertasDaAposentadoria } from "./licencaPremio";
import { arredondamentoDoLiquido, patronalDaDesonerada } from "./parametrosDaEmpresa";

export type Insalubridade = "NENHUM" | "MINIMO" | "MEDIO" | "MAXIMO";

export const PERCENTUAL_DA_INSALUBRIDADE: Record<Insalubridade, number> = { NENHUM: 0, MINIMO: 10, MEDIO: 20, MAXIMO: 40 };

export type VinculoDoMotor = {
  salarioBase: number;
  /** "HORA_AULA": professor; salarioBase é o valor da hora-aula (funcionalidade-773). */
  tipoSalario: "MENSAL" | "HORISTA" | "HORA_AULA";
  /** Aulas por semana do professor (funcionalidade-773). */
  aulasSemanais?: number | null;
  /** Hora-atividade do professor, em % do mês das aulas (funcionalidade-773). */
  horaAtividade?: number | null;
  horasMensais: number;
  dependentesIrrf: number;
  filhosSalarioFamilia: number;
  insalubridade: Insalubridade;
  periculosidade: boolean;
  /** Contribuição mensal do empregado à previdência complementar (funcionalidade-762). */
  previdenciaComplementar?: number | null;
  /** Autorizou o desconto da contribuição sindical (funcionalidade-774). */
  contribuicaoSindical?: boolean;
  valeTransporte: boolean;
  /** Custo diário do vale-transporte (funcionalidade-753); sem ele, o desconto é 6% sem limite. */
  vtCustoDiario?: number | null;
  aprendiz: boolean;
  /** Categoria do eSocial (Tabela 1); sem ela, empregado (101). Ver categorias.ts. */
  categoria?: string;
  /** Grau de exposição a agente nocivo (grauExp do S-1200): "2", "3" e "4" geram o adicional da aposentadoria especial (funcionalidade-763). */
  grauExposicao?: string | null;
};

export type ConvencaoDoMotor = {
  he50: number;
  he100: number;
  noturno: number;
  piso: number | null;
  nome: string | null;
  /** Mês do desconto da contribuição sindical (nulo = março) e o percentual (nulo = um dia), funcionalidade-774. */
  contribuicaoMes?: number | null;
  contribuicaoPercentual?: number | null;
};

export const CONVENCAO_DA_CLT: ConvencaoDoMotor = { he50: 50, he100: 100, noturno: 20, piso: null, nome: null };

export type EmpresaDoMotor = {
  patronalNoDas: boolean;
  ratAliquota: number;
  fap: number;
  terceirosAliquota: number;
  /** Alíquota da CPRB da empresa desonerada (funcionalidade-758): a patronal sobre a folha segue a reoneração gradual. */
  cprbAliquota?: number | null;
  /** Optante do Simples Nacional (funcionalidade-769): dispensado dos terceiros (LC 123/2006, art. 13, § 3º). */
  simples?: boolean;
  /** Passo do arredondamento do líquido (R$ 1, 5, 10, 50 ou 100), funcionalidade-758. */
  arredondamento?: number | null;
};

/** A patronal do art. 22, I, sobre a folha no ano: 20%, ou a da reoneração gradual para a desonerada (Lei 14.973/2024). */
export function patronalDaFolha(empresa: EmpresaDoMotor, ano: number | undefined): number {
  if (!empresa.cprbAliquota) return INSS_EMPRESA_ALIQUOTA;
  return patronalDaDesonerada(ano ?? new Date().getUTCFullYear());
}

/** `origem` "FIXA" = rubrica fixa do contrato (19/11/2026, funcionalidade-767): só muda a memória do holerite. */
export type EventoDoMotor = { rubrica: RubricaDoMotor; quantidade: number | null; valor: number | null; origem?: "FIXA"; /** A memória do lançamento, quando não é "Valor informado" (diferenças retroativas). */ memoria?: string };

/**
 * Linha que veio de rubrica fixa (23/11/2026): a memória termina dizendo isso,
 * em qualquer rubrica — também nas de horas, como uma hora extra fixa.
 */
export function marcarFixa(itens: ItemDoHolerite[], antes: number, ev: EventoDoMotor): void {
  if (ev.origem !== "FIXA" || itens.length <= antes) return;
  const ultimo = itens[itens.length - 1];
  itens[itens.length - 1] = { ...ultimo, memoria: `${ultimo.memoria} · ${MARCA_DA_FIXA}` };
}

export type ItemDoHolerite = {
  codigo: string;
  nome: string;
  tipo: RubricaDoMotor["tipo"];
  papel: PapelDaRubrica | null;
  /** "30 dias", "10 h", "7,5%"… */
  referencia: string;
  valor: number;
  memoria: string;
  incideInss: boolean;
  incideFgts: boolean;
  incideIrrf: boolean;
  mediaFerias: boolean;
  mediaDecimo: boolean;
  mediaRescisao: boolean;
  /** O contrato do consignado (funcionalidade-750): o grupo descFolha do S-1200 (tpDesc 1). */
  descFolha?: { instFinanc: string; nrDoc: string };
  /**
   * Vale-transporte (bug-1053): os dias úteis do desconto, os mesmos que o
   * pedido do mês usa no quadro de Conferir (src/lib/dp2/valeTransporte.ts).
   */
  diasUteis?: number;
};

export type Encargos = {
  base: number;
  /** Doméstico (LC 150/2015, art. 34): a indenização compensatória de 3,2% (o FGTS da multa, depositado todo mês). */
  indenizacaoCompensatoria?: number;
  inssEmpresa: number;
  rat: number;
  terceiros: number;
  /** Adicional do GILRAT para a aposentadoria especial (12%, 9% ou 6%), funcionalidade-763. */
  aposentadoriaEspecial?: number;
  fgts: number;
  total: number;
  memoria: string[];
};

export type Provisoes = {
  base: number;
  ferias: number;
  tercoFerias: number;
  decimo: number;
  encargosFerias: number;
  encargosDecimo: number;
  total: number;
  memoria: string[];
};

export type CalculoDaPessoa = {
  itens: ItemDoHolerite[];
  proventos: number;
  descontos: number;
  liquido: number;
  baseInss: number;
  baseFgts: number;
  inss: ResultadoInss;
  irrf: ResultadoIrrf;
  fgts: number;
  encargos: Encargos;
  provisoes: Provisoes;
  diasTrabalhados: number;
  /** Dias pagos como salário: os do contrato no mês fora de férias, afastamento pelo INSS e suspensão (funcionalidade-763). */
  diasDeSalario?: number;
  alertas: string[];
};

export type EntradaMensal = {
  ano: number;
  mes: number;
  admissao: Date | null;
  desligamento: Date | null;
  vinculo: VinculoDoMotor;
  eventos: EventoDoMotor[];
  /** As rubricas do motor do escritório, pelo papel (o nome e o código do holerite). */
  rubricas: ReadonlyMap<PapelDaRubrica, RubricaDoMotor>;
  tabelas: TabelasDaCompetencia;
  convencao: ConvencaoDoMotor;
  empresa: EmpresaDoMotor;
  diasUteis: number;
  diasDeDescanso: number;
  /** Os feriados estaduais e municipais do mês (funcionalidade-863), para a memória do DSR. */
  feriadosLocais?: string;
  /** Quais dias são de descanso, para a memória do DSR (calendario.descricaoDoDescanso); sem ele, "domingos e feriados". */
  descricaoDoDescanso?: string;
  /**
   * Férias gravadas que caem no mês (funcionalidade-745): o salário paga só os
   * dias fora delas, e as férias entram para o INSS e o FGTS do mês.
   */
  ferias?: readonly FeriasNoMes[];
  /**
   * Remuneração do colaborador em outra(s) empresa(s) no mês (funcionalidade-769):
   * o INSS daqui ocupa as faixas depois dela e respeita o teto somando as bases.
   */
  outrasBasesInss?: number;
  /** Dias de suspensão disciplinar no mês (funcionalidade-763): saem do salário. */
  diasDeSuspensao?: number;
  /**
   * Os dias úteis do vale-transporte contados no calendário (MEL-1106): os do
   * contrato no mês, fora de férias, afastamento e suspensão. Sem eles, a
   * proporção dos dias de salário (descontoDoValeTransporte).
   */
  diasUteisDoVt?: number;
  /**
   * Afastamentos (S-2230) que caem no mês (funcionalidade-749): os dias pagos
   * pelo INSS saem do salário; os avisos vão para os alertas.
   */
  afastamentos?: readonly AfastamentoNoMes[];
  /** As parcelas do consignado do mês (funcionalidade-750): descontam até a margem de 35%. */
  consignados?: readonly ParcelaDoMes[];
  /** Planos de saúde e odontológicos em que a pessoa está no mês (funcionalidade-762): a parte do empregado desconta. */
  planos?: readonly PlanoNoMes[];
  /** A aposentadoria registrada do colaborador (funcionalidade-763): vira aviso no cálculo. */
  aposentadoria?: { tipo: string; desde: string } | null;
  /** O arredondamento pago no líquido do mês anterior (funcionalidade-758): sai como desconto. */
  arredondamentoAnterior?: number;
  /** Intermitente (funcionalidade-759): as convocações aceitas que terminam no mês. */
  convocacoes?: readonly { inicio: string; fim: string; horas: number }[];
};

export const FGTS_ALIQUOTA = 8;
export const FGTS_ALIQUOTA_APRENDIZ = 2;
export const INSS_EMPRESA_ALIQUOTA = 20;
export const VALE_TRANSPORTE_PCT = 6;

/**
 * O desconto do vale-transporte (funcionalidade-753): 6% do salário do mês,
 * limitado ao custo do benefício — o custo diário × os dias úteis em que a
 * pessoa trabalhou. Sem o custo diário no contrato, fica nos 6%.
 *
 * Os dias (MEL-1106, 04/12/2026, decisão do Kauan): `diasDoCalendario`, os
 * dias úteis do mês contados no calendário fora de férias, afastamento e
 * suspensão (diasUteisDoValeTransporte, src/lib/dp2/valeTransporte.ts), que o
 * cálculo da competência manda. Sem eles (o simulador e os exemplos do catálogo,
 * sempre no mês cheio), os dias úteis do mês na proporção dos dias de salário.
 */
export function descontoDoValeTransporte(salario: number, custoDiario: number | null, diasUteis: number, diasDeSalario: number, diasDoCalendario?: number) {
  const seis = r2((salario * VALE_TRANSPORTE_PCT) / 100);
  if (!custoDiario || custoDiario <= 0) return { valor: seis, limitado: false, diasUteis: diasDoCalendario ?? diasUteis, custo: null as number | null, memoria: `${pct(VALE_TRANSPORTE_PCT)} × ${reais(r2(salario))} (sem o custo diário no contrato, não limitado ao custo)` };
  const dias = diasDoCalendario ?? Math.round((diasUteis * Math.min(30, diasDeSalario)) / 30);
  const custo = r2(custoDiario * dias);
  if (custo < seis) return { valor: custo, limitado: true, diasUteis: dias, custo, memoria: `Custo do benefício ${reais(custoDiario)} × ${dias} dias úteis = ${reais(custo)}, menor que ${pct(VALE_TRANSPORTE_PCT)} × ${reais(r2(salario))} = ${reais(seis)}` };
  return { valor: seis, limitado: false, diasUteis: dias, custo, memoria: `${pct(VALE_TRANSPORTE_PCT)} × ${reais(r2(salario))} (custo do benefício: ${reais(custoDiario)} × ${dias} dias úteis = ${reais(custo)})` };
}

/** Dias do mês comercial (até 30) em que a pessoa esteve contratada. */
export function diasNoMes(ano: number, mes: number, admissao: Date | null, desligamento: Date | null): number {
  const inicio = Date.UTC(ano, mes - 1, 1);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const fim = Date.UTC(ano, mes - 1, ultimoDia);
  if (admissao && admissao.getTime() > fim) return 0;
  if (desligamento && desligamento.getTime() < inicio) return 0;
  const de = admissao && admissao.getTime() > inicio ? admissao.getUTCDate() : 1;
  const ate = desligamento && desligamento.getTime() < fim ? desligamento.getUTCDate() : ultimoDia;
  if (de === 1 && ate === ultimoDia) return 30;
  // Mês incompleto: os dias corridos, com o dia 31 contando só quando a
  // pessoa entrou nele (fevereiro inteiro já vale 30 acima).
  return Math.max(0, Math.min(30, ate - de + 1));
}

export function rubricaDoPapel(rubricas: ReadonlyMap<PapelDaRubrica, RubricaDoMotor>, papel: PapelDaRubrica): RubricaDoMotor {
  const r = rubricas.get(papel);
  if (r) return r;
  // Sem a rubrica no escritório (não deveria: a semeadura cria todas), o motor
  // segue com um nome neutro para não perder o valor.
  return {
    codigo: "—",
    nome: papel,
    tipo: ["FALTA", "DSR_FALTA", "ATRASO", "INSS", "IRRF", "VALE_TRANSPORTE", "ADIANTAMENTO", "PENSAO", "DECIMO_ADIANTADO", "INSS_DECIMO", "IRRF_DECIMO", "FERIAS_LIQUIDO_PAGO", "IRRF_FERIAS"].includes(papel)
      ? "DESCONTO"
      : papel === "FGTS"
        ? "INFORMATIVA"
        : "PROVENTO",
    papel,
    lancamento: "VALOR",
    incideInss: false,
    incideFgts: false,
    incideIrrf: false,
    mediaFerias: false,
    mediaDecimo: false,
    mediaRescisao: false,
  };
}

export function itemDaRubrica(r: RubricaDoMotor, valor: number, referencia: string, memoria: string): ItemDoHolerite {
  return {
    codigo: r.codigo,
    nome: r.nome,
    tipo: r.tipo,
    papel: r.papel,
    referencia,
    valor: r2(valor),
    memoria,
    incideInss: r.incideInss,
    incideFgts: r.incideFgts,
    incideIrrf: r.incideIrrf,
    mediaFerias: r.mediaFerias,
    mediaDecimo: r.mediaDecimo,
    mediaRescisao: r.mediaRescisao,
  };
}

/** O salário do mês cheio (no horista, a hora × as horas do mês). */
/** Semanas por mês do professor (CLT art. 320, § 1º: 4,5 semanas). */
export const SEMANAS_DO_MES = 4.5;

/**
 * O mês do professor (funcionalidade-773): aulas por semana × 4,5 semanas ×
 * valor da hora-aula; a hora-atividade da convenção, em % desse valor; e 1/6
 * de DSR sobre aulas + hora-atividade (Súmula 351 do TST).
 */
export function salarioDoProfessor(
  valorHoraAula: number,
  aulasSemanais: number,
  horaAtividadePct = 0
): { aulas: number; base: number; horaAtividade: number; dsr: number; total: number } {
  const base = r2(aulasSemanais * SEMANAS_DO_MES * valorHoraAula);
  const horaAtividade = r2((base * (horaAtividadePct > 0 ? horaAtividadePct : 0)) / 100);
  const dsr = r2((base + horaAtividade) / 6);
  return { aulas: aulasSemanais, base, horaAtividade, dsr, total: r2(base + horaAtividade + dsr) };
}

/** A conta do mês do professor, para a memória. */
export function memoriaDoProfessor(valorHoraAula: number, aulasSemanais: number, horaAtividadePct = 0): string {
  const p = salarioDoProfessor(valorHoraAula, aulasSemanais, horaAtividadePct);
  return p.horaAtividade > 0
    ? `${p.aulas} aulas/semana × ${num(SEMANAS_DO_MES)} × ${reais(valorHoraAula)} = ${reais(p.base)} + hora-atividade ${pct(horaAtividadePct)} ${reais(p.horaAtividade)} + 1/6 de DSR ${reais(p.dsr)} = ${reais(p.total)}`
    : `${p.aulas} aulas/semana × ${num(SEMANAS_DO_MES)} × ${reais(valorHoraAula)} = ${reais(p.base)} + 1/6 de DSR ${reais(p.dsr)} = ${reais(p.total)}`;
}

export function salarioMensalCheio(v: VinculoDoMotor): number {
  if (v.tipoSalario === "HORA_AULA") return salarioDoProfessor(v.salarioBase, v.aulasSemanais ?? 0, v.horaAtividade ?? 0).total;
  return v.tipoSalario === "HORISTA" ? r2(v.salarioBase * v.horasMensais) : v.salarioBase;
}

/** Uma parcela que integra o valor da hora, além do salário e dos adicionais do contrato. */
export type ParcelaDaHora = { codigo: string; nome: string; valor: number };

/**
 * Os proventos livres marcados "integra a hora" (17/12/2026, Súmula 264 do
 * TST: a hora extra é a hora normal integrada pelas parcelas salariais), pelo
 * valor do mês cheio: o lançado (ou o da fixa do contrato) ou, na rubrica em %
 * sobre uma base, a base montada só com o salário cheio, os adicionais e os
 * valores lançados — sem hora extra, adicional noturno e DSR, que dependem da
 * própria hora (assim a conta não dá volta). Base que depende dos impostos
 * não integra (a pensão sobre o líquido não é parcela salarial).
 */
export function parcelasQueIntegramAHora(
  eventos: readonly EventoDoMotor[],
  mesCheio: { codigo: string; tipo: string; valor: number; papel: string | null }[],
  papelDoCodigo: ReadonlyMap<string, string | null>
): { parcelas: ParcelaDaHora[]; alertas: string[] } {
  const integra = (ev: EventoDoMotor) => ev.rubrica.integraHora === true && ev.rubrica.tipo === "PROVENTO" && ev.rubrica.papel === null;
  const lancados = eventos
    .filter((ev) => ev.rubrica.papel === null && !(ev.rubrica.base && ev.rubrica.lancamento === "PERCENTUAL") && ev.valor !== null)
    .map((ev) => ({ codigo: ev.rubrica.codigo, tipo: ev.rubrica.tipo, valor: ev.valor!, papel: null }));
  const itens = [...mesCheio, ...lancados];
  const parcelas: ParcelaDaHora[] = [];
  const alertas: string[] = [];
  for (const ev of eventos.filter(integra)) {
    const r = ev.rubrica;
    let valor: number;
    if (r.base && r.lancamento === "PERCENTUAL") {
      if (ev.quantidade === null) continue;
      if (baseDepoisDosImpostos(r.base, papelDoCodigo)) {
        alertas.push(`${r.nome}: a base depende dos impostos, então não integra o valor da hora.`);
        continue;
      }
      valor = r2((valorDaBase(r.base, itens, new Set([r.codigo])).valor * ev.quantidade) / 100);
    } else {
      if (ev.valor === null) continue;
      valor = ev.valor;
    }
    if (valor > 0) parcelas.push({ codigo: r.codigo, nome: r.nome, valor });
  }
  return { parcelas, alertas };
}

/** Insalubridade e periculosidade do mês cheio. */
export function adicionaisFixos(v: VinculoDoMotor, salarioMinimo: number): { insalubridade: number; periculosidade: number } {
  const insalubridade = r2((salarioMinimo * PERCENTUAL_DA_INSALUBRIDADE[v.insalubridade]) / 100);
  const periculosidade = v.periculosidade ? r2(salarioMensalCheio(v) * 0.3) : 0;
  return { insalubridade, periculosidade };
}

/** Soma por incidência: proventos somam, descontos subtraem. */
export function baseDe(itens: readonly ItemDoHolerite[], campo: "incideInss" | "incideFgts" | "incideIrrf"): number {
  let total = 0;
  for (const i of itens) {
    if (!i[campo]) continue;
    if (i.tipo === "PROVENTO") total += i.valor;
    else if (i.tipo === "DESCONTO") total -= i.valor;
  }
  return r2(Math.max(0, total));
}

/** A alíquota de terceiros da empresa: zero no optante do Simples (LC 123/2006, art. 13, § 3º). */
export function terceirosDa(empresa: EmpresaDoMotor): number {
  return empresa.simples ? 0 : empresa.terceirosAliquota;
}

export function aliquotaPatronal(empresa: EmpresaDoMotor, ano?: number): number {
  if (empresa.patronalNoDas) return 0;
  return patronalDaFolha(empresa, ano) + empresa.ratAliquota * empresa.fap + terceirosDa(empresa);
}

/**
 * Os encargos do empregador doméstico (LC 150/2015, art. 34; 26/11/2026,
 * funcionalidade-777): INSS patronal 8%, GILRAT 0,8%, o FGTS de 8% e a
 * indenização compensatória de 3,2%, tudo no DAE do Simples Doméstico. Sem
 * terceiros e sem FAP.
 */
export const DOMESTICO = { inssPatronal: 8, gilrat: 0.8, indenizacaoCompensatoria: 3.2 } as const;

export function encargosDoDomestico(base: number, fgts: number): Encargos {
  const inssEmpresa = r2((base * DOMESTICO.inssPatronal) / 100);
  const rat = r2((base * DOMESTICO.gilrat) / 100);
  const indenizacaoCompensatoria = r2((base * DOMESTICO.indenizacaoCompensatoria) / 100);
  return {
    base,
    inssEmpresa,
    rat,
    terceiros: 0,
    fgts,
    indenizacaoCompensatoria,
    total: r2(inssEmpresa + rat + fgts + indenizacaoCompensatoria),
    memoria: [
      `Empregador doméstico (LC 150/2015, art. 34), tudo no DAE`,
      `INSS patronal: ${reais(base)} × ${pct(DOMESTICO.inssPatronal)} = ${reais(inssEmpresa)}`,
      `GILRAT: ${reais(base)} × ${pct(DOMESTICO.gilrat)} = ${reais(rat)}`,
      `Indenização compensatória: ${reais(base)} × ${pct(DOMESTICO.indenizacaoCompensatoria)} = ${reais(indenizacaoCompensatoria)}`,
      `FGTS ${reais(fgts)}`,
    ],
  };
}

export function calcularEncargos(base: number, fgts: number, empresa: EmpresaDoMotor, grauExposicao?: string | null, ano?: number): Encargos {
  const memoria: string[] = [];
  if (empresa.patronalNoDas) {
    memoria.push("Contribuição patronal no DAS (Simples): só o FGTS");
    memoria.push(`FGTS ${reais(fgts)}`);
    return { base, inssEmpresa: 0, rat: 0, terceiros: 0, fgts, total: fgts, memoria };
  }
  // Desoneração (funcionalidade-758): na transição, a patronal sobre a folha é parcial e a CPRB sai na apuração.
  const patronalPct = patronalDaFolha(empresa, ano);
  const inssEmpresa = r2((base * patronalPct) / 100);
  const rat = r2((base * empresa.ratAliquota * empresa.fap) / 100);
  const terceiros = r2((base * terceirosDa(empresa)) / 100);
  memoria.push(
    empresa.cprbAliquota
      ? `INSS da empresa (desonerada, Lei 14.973/2024): ${reais(base)} × ${pct(patronalPct)} = ${reais(inssEmpresa)}; a CPRB sai na apuração, sobre a receita bruta`
      : `INSS da empresa: ${reais(base)} × ${pct(INSS_EMPRESA_ALIQUOTA)} = ${reais(inssEmpresa)}`
  );
  memoria.push(`RAT ajustado: ${reais(base)} × ${pct(empresa.ratAliquota)} × FAP ${num(empresa.fap)} = ${reais(rat)}`);
  memoria.push(empresa.simples ? "Terceiros: o optante do Simples é dispensado (LC 123/2006, art. 13, § 3º)" : `Terceiros: ${reais(base)} × ${pct(empresa.terceirosAliquota)} = ${reais(terceiros)}`);
  // Aposentadoria especial (funcionalidade-763): o adicional do GILRAT de quem é exposto a agente nocivo.
  const especial = adicionalDaAposentadoriaEspecial(base, grauExposicao);
  if (especial.valor > 0) memoria.push(`Adicional da aposentadoria especial: ${reais(base)} × ${pct(especial.aliquota)} = ${reais(especial.valor)} (Lei 8.212/1991, art. 22, II; Lei 8.213/1991, art. 57, § 6º)`);
  memoria.push(`FGTS ${reais(fgts)}`);
  return {
    base,
    inssEmpresa,
    rat,
    terceiros,
    ...(especial.valor > 0 ? { aposentadoriaEspecial: especial.valor } : {}),
    fgts,
    total: r2(inssEmpresa + rat + terceiros + especial.valor + fgts),
    memoria,
  };
}

export function calcularProvisoes(base: number, empresa: EmpresaDoMotor, aprendiz: boolean, domestico = false, ano?: number): Provisoes {
  const ferias = r2(base / 12);
  const tercoFerias = r2(ferias / 3);
  const decimo = r2(base / 12);
  const encargoPct = domestico
    ? DOMESTICO.inssPatronal + DOMESTICO.gilrat + DOMESTICO.indenizacaoCompensatoria + FGTS_ALIQUOTA
    : aliquotaPatronal(empresa, ano) + (aprendiz ? FGTS_ALIQUOTA_APRENDIZ : FGTS_ALIQUOTA);
  const encargosFerias = r2(((ferias + tercoFerias) * encargoPct) / 100);
  const encargosDecimo = r2((decimo * encargoPct) / 100);
  const memoria = [
    `Férias: ${reais(base)} ÷ 12 = ${reais(ferias)}; 1/3 = ${reais(tercoFerias)}`,
    `13º: ${reais(base)} ÷ 12 = ${reais(decimo)}`,
    `Encargos sobre as provisões: ${pct(r2(encargoPct))} (patronal + FGTS)`,
  ];
  return {
    base,
    ferias,
    tercoFerias,
    decimo,
    encargosFerias,
    encargosDecimo,
    total: r2(ferias + tercoFerias + decimo + encargosFerias + encargosDecimo),
    memoria,
  };
}

export function calcularMes(e: EntradaMensal): CalculoDaPessoa {
  const v = e.vinculo;
  const R = (p: PapelDaRubrica) => rubricaDoPapel(e.rubricas, p);
  const itens: ItemDoHolerite[] = [];
  const alertas: string[] = [];
  const salarioMinimo = e.tabelas.salarioMinimo.dados.valor;

  const dias = diasNoMes(e.ano, e.mes, e.admissao, e.desligamento);
  // Férias no mês (funcionalidade-745): o salário e os adicionais pagam só os dias fora delas.
  const feriasDoMes = e.ferias ?? [];
  const diasDeFerias = Math.min(dias, feriasDoMes.reduce((s, f) => s + f.diasDeFerias, 0));
  // Afastamento (funcionalidade-749): do 16º dia em diante o INSS paga, e esses dias saem do salário.
  const afastamentosDoMes = e.afastamentos ?? [];
  const diasDeAfastamento = Math.min(dias - diasDeFerias, diasPeloInss(afastamentosDoMes));
  for (const a of afastamentosDoMes) if (a.alerta) alertas.push(a.alerta);
  // Suspensão disciplinar (funcionalidade-763): os dias não são remunerados.
  const diasSuspenso = Math.min(dias - diasDeFerias - diasDeAfastamento, Math.max(0, e.diasDeSuspensao ?? 0));
  const diasDeSalario = dias - diasDeFerias - diasDeAfastamento - diasSuspenso;
  const cheio = salarioMensalCheio(v);
  const { insalubridade, periculosidade } = adicionaisFixos(v, salarioMinimo);
  const horaNormal = v.tipoSalario === "HORISTA" ? v.salarioBase : cheio / v.horasMensais;
  // As parcelas salariais habituais marcadas na rubrica também integram a hora (Súmula 264 do TST).
  const papelDoCodigoNaHora = new Map<string, string | null>([...e.rubricas.values()].map((r) => [r.codigo, r.papel]));
  for (const ev of e.eventos) papelDoCodigoNaHora.set(ev.rubrica.codigo, ev.rubrica.papel);
  const naHora = parcelasQueIntegramAHora(
    e.eventos,
    [
      { codigo: R("SALARIO").codigo, tipo: "PROVENTO", valor: cheio, papel: "SALARIO" },
      ...(insalubridade > 0 ? [{ codigo: R("INSALUBRIDADE").codigo, tipo: "PROVENTO", valor: insalubridade, papel: "INSALUBRIDADE" }] : []),
      ...(periculosidade > 0 ? [{ codigo: R("PERICULOSIDADE").codigo, tipo: "PROVENTO", valor: periculosidade, papel: "PERICULOSIDADE" }] : []),
    ],
    papelDoCodigoNaHora
  );
  alertas.push(...naHora.alertas);
  const integraNaHora = naHora.parcelas.reduce((s, p) => s + p.valor, 0);
  const horaComAdicionais = horaNormal + (insalubridade + periculosidade + integraNaHora) / v.horasMensais;
  const diaDoSalario = cheio / 30;

  // ── Salário e adicionais fixos ──
  const salario = (cheio * diasDeSalario) / 30;
  const deFerias =
    (diasDeFerias > 0 ? ` (${diasDeFerias} dia(s) de férias)` : "") +
    (diasDeAfastamento > 0 ? ` (${diasDeAfastamento} dia(s) de afastamento pagos pelo INSS)` : "") +
    (diasSuspenso > 0 ? ` (${diasSuspenso} dia(s) de suspensão)` : "");
  itens.push(
    itemDaRubrica(
      R("SALARIO"),
      salario,
      `${diasDeSalario} dias`,
      v.tipoSalario === "HORA_AULA"
        ? `${memoriaDoProfessor(v.salarioBase, v.aulasSemanais ?? 0, v.horaAtividade ?? 0)}${diasDeSalario < 30 ? ` × ${diasDeSalario}/30` : ""}${deFerias}`
        : v.tipoSalario === "HORISTA"
        ? `${reais(v.salarioBase)}/h × ${v.horasMensais} h${diasDeSalario < 30 ? ` × ${diasDeSalario}/30` : ""}${deFerias}`
        : diasDeSalario < 30
          ? `${reais(cheio)} × ${diasDeSalario}/30${deFerias}`
          : `${reais(cheio)} (mês cheio)`
    )
  );
  if (insalubridade > 0) {
    itens.push(
      itemDaRubrica(
        R("INSALUBRIDADE"),
        (insalubridade * diasDeSalario) / 30,
        pct(PERCENTUAL_DA_INSALUBRIDADE[v.insalubridade]),
        `${pct(PERCENTUAL_DA_INSALUBRIDADE[v.insalubridade])} × salário mínimo ${reais(salarioMinimo)}${diasDeSalario < 30 ? ` × ${diasDeSalario}/30` : ""}`
      )
    );
  }
  if (periculosidade > 0) {
    itens.push(itemDaRubrica(R("PERICULOSIDADE"), (periculosidade * diasDeSalario) / 30, "30%", `30% × ${reais(cheio)}${diasDeSalario < 30 ? ` × ${diasDeSalario}/30` : ""}`));
  }

  // ── Férias do mês (funcionalidade-745) ──
  // Pagas antes, no recibo; aqui entram para o INSS e o FGTS do mês (o IRRF das
  // férias é separado), e o que o recibo já pagou sai como desconto.
  const comIncidencia = (i: ItemDoHolerite, inss: boolean): ItemDoHolerite => ({ ...i, incideInss: inss, incideFgts: inss, incideIrrf: false });
  let inssDasFerias = 0;
  let baseDasFerias = 0;
  for (const f of feriasDoMes) {
    const ref = `${f.diasCorridos} dias`;
    itens.push(comIncidencia(itemDaRubrica(R("FERIAS_GOZADAS"), f.ferias, ref, `Férias de ${f.periodo}: parte deste mês (${f.diasCorridos} dias corridos)`), true));
    itens.push(comIncidencia(itemDaRubrica(R("TERCO_FERIAS"), f.terco, "1/3", `1/3 das férias deste mês`), true));
    if (f.abono > 0) itens.push(comIncidencia(itemDaRubrica(R("ABONO_FERIAS"), f.abono, "", "Abono pecuniário (isento)"), false));
    if (f.tercoAbono > 0) itens.push(comIncidencia(itemDaRubrica(R("TERCO_ABONO_FERIAS"), f.tercoAbono, "", "1/3 do abono (isento)"), false));
    // A 1ª parcela do 13º paga no recibo de férias (FUN-1276): só FGTS; abate na 2ª parcela.
    if ((f.decimo ?? 0) > 0) itens.push({ ...itemDaRubrica(R("DECIMO_PRIMEIRA"), f.decimo!, "", "1ª parcela do 13º, paga com as férias (Lei 4.749/1965, art. 2º, § 2º)"), incideInss: false, incideFgts: true, incideIrrf: false });
    inssDasFerias += f.inssRetido;
    baseDasFerias += f.ferias + f.terco;
  }
  inssDasFerias = r2(inssDasFerias);

  // ── Eventos do mês ──
  let variaveisParaDsr = 0;
  let pensao = 0;
  let diferencasRetroativas = 0;
  let inssDasDiferencas = 0;
  const horaTxt = reais(r2(horaComAdicionais));
  // A composição da hora na memória da hora extra e do adicional noturno, quando há mais que o salário.
  const partesDaHora = [
    ...(insalubridade > 0 ? [`insalubridade ${reais(insalubridade)}`] : []),
    ...(periculosidade > 0 ? [`periculosidade ${reais(periculosidade)}`] : []),
    ...naHora.parcelas.map((p) => `${p.codigo} ${p.nome} ${reais(p.valor)}`),
  ];
  const composicaoDaHora = partesDaHora.length ? `; hora = (salário ${reais(cheio)} + ${partesDaHora.join(" + ")}) ÷ ${num(v.horasMensais)} h` : "";
  // Rubricas sobre base de cálculo (funcionalidade-862): calculadas depois, sobre o holerite montado.
  const sobreBase: EventoDoMotor[] = [];
  for (const ev of e.eventos) {
    const r = ev.rubrica;
    const q = ev.quantidade ?? 0;
    const antes = itens.length;
    if (r.base && r.lancamento === "PERCENTUAL" && ev.quantidade !== null) {
      sobreBase.push(ev);
      continue;
    }
    // A hora extra de percentual fixo (08/12/2026, MIG-1173): "HE_75" paga 75%;
    // a HE50 e a HE100 pagam o que a convenção dá ao dia útil e ao domingo.
    const pctFixo = percentualDaHoraExtraFixa(r.papel);
    switch (pctFixo !== null ? "HE_FIXA" : r.papel) {
      case "HE50":
      case "HE100":
      case "HE_FIXA": {
        const pctHe = pctFixo ?? (r.papel === "HE50" ? e.convencao.he50 : e.convencao.he100);
        const valor = q * horaComAdicionais * (1 + pctHe / 100);
        variaveisParaDsr += r2(valor);
        itens.push(itemDaRubrica(r, valor, `${num(q)} h`, `${num(q)} h × ${horaTxt} × ${num(1 + pctHe / 100)}${composicaoDaHora}`));
        break;
      }
      case "NOTURNO": {
        const valor = (q * horaComAdicionais * e.convencao.noturno) / 100;
        variaveisParaDsr += r2(valor);
        itens.push(itemDaRubrica(r, valor, `${num(q)} h`, `${num(q)} h × ${horaTxt} × ${pct(e.convencao.noturno)}${composicaoDaHora}`));
        break;
      }
      case "FALTA":
      case "DSR_FALTA":
        itens.push(itemDaRubrica(r, q * diaDoSalario, `${num(q)} dias`, `${num(q)} × ${reais(cheio)} ÷ 30`));
        break;
      case "ATRASO":
        itens.push(itemDaRubrica(r, q * horaNormal, `${num(q)} h`, `${num(q)} h × ${reais(r2(horaNormal))}`));
        break;
      case "DIFERENCA_RETROATIVA":
        // O INSS da diferença é apurado mês a mês (rubrica do INSS sobre diferenças); fora da base do mês.
        diferencasRetroativas += ev.valor ?? 0;
        itens.push({ ...itemDaRubrica(r, ev.valor ?? 0, "", ev.memoria ?? "Diferenças de meses anteriores (INSS apurado mês a mês)"), incideInss: false });
        break;
      case "LICENCA_PREMIO_INDENIZADA":
        // Licença-prêmio não gozada paga em dinheiro: indenizatória (Súmula 136 do STJ).
        itens.push(itemDaRubrica(r, q * diaDoSalario, `${num(q)} dias`, `${num(q)} dia(s) de licença-prêmio não gozada × ${reais(cheio)} ÷ 30 (indenizatória: sem INSS, FGTS e IRRF)`));
        break;
      case "INSS_DIFERENCA":
        inssDasDiferencas += ev.valor ?? 0;
        itens.push(itemDaRubrica(r, ev.valor ?? 0, "", ev.memoria ?? "INSS das diferenças, pela tabela de cada mês"));
        break;
      case "PENSAO":
        pensao += ev.valor ?? 0;
        itens.push(itemDaRubrica(r, ev.valor ?? 0, "", "Valor informado (deduz da base do IRRF)"));
        break;
      default:
        // Rubrica livre (ou adiantamento): o valor que o DP informou.
        if (ev.valor === null) {
          alertas.push(`${r.nome}: lançamento sem valor, ignorado.`);
          break;
        }
        itens.push(itemDaRubrica(r, ev.valor, "", ev.memoria ?? "Valor informado"));
    }
    marcarFixa(itens, antes, ev);
  }

  if (variaveisParaDsr > 0 && e.diasUteis > 0) {
    const dsr = (variaveisParaDsr / e.diasUteis) * e.diasDeDescanso;
    itens.push(
      itemDaRubrica(
        R("DSR"),
        dsr,
        `${e.diasDeDescanso}/${e.diasUteis}`,
        `${reais(r2(variaveisParaDsr))} ÷ ${e.diasUteis} dias úteis × ${e.diasDeDescanso} ${e.descricaoDoDescanso ?? "domingos e feriados"}${e.feriadosLocais ? ` (com os feriados locais: ${e.feriadosLocais})` : ""}`
      )
    );
  }

  // ── Rubricas sobre base, 1ª etapa (funcionalidade-862): bases só de verbas ──
  const papelDoCodigo = new Map<string, string | null>([...e.rubricas.values()].map((r) => [r.codigo, r.papel]));
  for (const ev of sobreBase) papelDoCodigo.set(ev.rubrica.codigo, ev.rubrica.papel);
  const depoisDosImpostos = sobreBase.filter((ev) => baseDepoisDosImpostos(ev.rubrica.base!, papelDoCodigo));
  for (const ev of sobreBase.filter((x) => !depoisDosImpostos.includes(x))) {
    const antes = itens.length;
    const pctDaBase = ev.quantidade ?? 0;
    const c = valorSobreBase(ev.rubrica.base!, itens, pctDaBase, new Set([ev.rubrica.codigo]));
    if (ev.rubrica.papel === "PENSAO") pensao += c.valor;
    itens.push(itemDaRubrica(ev.rubrica, c.valor, `${num(pctDaBase)}%`, c.memoria));
    marcarFixa(itens, antes, ev);
  }

  // ── Vale-transporte ──
  if (v.valeTransporte && salario > 0) {
    const vt = descontoDoValeTransporte(salario, v.vtCustoDiario ?? null, e.diasUteis, diasDeSalario, e.diasUteisDoVt);
    if (vt.valor > 0) itens.push({ ...itemDaRubrica(R("VALE_TRANSPORTE"), vt.valor, vt.limitado ? `${vt.diasUteis} dias` : pct(VALE_TRANSPORTE_PCT), vt.memoria), diasUteis: vt.diasUteis });
  }

  // ── Contribuição sindical (funcionalidade-774) ──
  // Só com autorização prévia e expressa do empregado (CLT arts. 545 e 578),
  // uma vez por ano, no mês da convenção (março, sem ela): um dia de trabalho
  // (salário ÷ 30) ou o percentual que a convenção fixar.
  if (v.contribuicaoSindical && e.mes === (e.convencao.contribuicaoMes ?? 3) && cheio > 0) {
    const pctDaConvencao = e.convencao.contribuicaoPercentual ?? null;
    const valor = pctDaConvencao !== null ? (cheio * pctDaConvencao) / 100 : cheio / 30;
    itens.push(
      itemDaRubrica(
        R("CONTRIBUICAO_SINDICAL"),
        valor,
        pctDaConvencao !== null ? pct(pctDaConvencao) : "1 dia",
        pctDaConvencao !== null
          ? `${pct(pctDaConvencao)} × ${reais(r2(cheio))} (convenção${e.convencao.nome ? ` ${e.convencao.nome}` : ""}), autorizada pelo empregado`
          : `${reais(r2(cheio))} ÷ 30 = um dia de trabalho, autorizado pelo empregado (CLT arts. 545 e 578)`
      )
    );
  }

  // ── Plano de saúde e odontológico (funcionalidade-762) ──
  // A parte do empregado desconta no mês, sem efeito no INSS, no FGTS e no IRRF
  // (a despesa médica só deduz no ajuste anual; o S-1210 informa o valor).
  for (const p of e.planos ?? []) {
    const d = descontoDoPlano(p);
    if (d.valor > 0) itens.push(itemDaRubrica(R(p.tipo === "ODONTO" ? "PLANO_ODONTO" : "PLANO_SAUDE"), d.valor, p.dependentes.length > 0 ? `${p.dependentes.length} dep.` : "titular", d.memoria));
  }

  // ── Bases, INSS e salário-família ──
  const baseInss = baseDe(itens, "incideInss");
  const inss = calcularInssComOutrasBases(baseInss, e.outrasBasesInss ?? 0, e.tabelas.inss.dados);
  const sf = e.tabelas.salarioFamilia.dados;
  if (v.filhosSalarioFamilia > 0 && baseInss <= sf.limite && dias > 0) {
    const valor = (v.filhosSalarioFamilia * sf.cota * dias) / 30;
    itens.push(
      itemDaRubrica(
        R("SALARIO_FAMILIA"),
        valor,
        `${v.filhosSalarioFamilia} filho(s)`,
        `${v.filhosSalarioFamilia} × ${reais(sf.cota)}${dias < 30 ? ` × ${dias}/30` : ""} (remuneração ${reais(baseInss)} até ${reais(sf.limite)})`
      )
    );
  }
  if (inss.valor > 0) {
    const ja = inssDasFerias > 0 ? `; inclui ${reais(inssDasFerias)} já descontados no recibo de férias` : "";
    itens.push(itemDaRubrica(R("INSS"), inss.valor, inss.faixas.length ? pct(r2((inss.valor / inss.baseLimitada) * 100)) : "", `${inss.memoria.join("; ")}${ja}`));
  }

  // ── FGTS ──
  // Afastamento por acidente do trabalho (funcionalidade-864): o FGTS continua
  // sobre a remuneração dos dias pagos pelo INSS (Lei 8.036, art. 15, § 5º).
  const doAcidente = afastamentosDoMes.filter((a) => a.motivo === ACIDENTE);
  const diasNoAcidente = Math.min(diasDeAfastamento, diasPeloInss(doAcidente));
  const baseDoAcidente = baseDoFgtsNoAcidente(cheio + insalubridade + periculosidade, diasNoAcidente);
  if (baseDoAcidente > 0) {
    itens.push(
      itemDaRubrica(R("BASE_FGTS_ACIDENTE"), baseDoAcidente, `${diasNoAcidente} dias`, `${reais(cheio + insalubridade + periculosidade)} ÷ 30 × ${diasNoAcidente} dia(s) de afastamento por acidente do trabalho pagos pelo INSS: só base do FGTS`)
    );
  }
  const baseFgts = r2(baseDe(itens, "incideFgts") + baseDoAcidente);
  const aliquotaFgts = v.aprendiz ? FGTS_ALIQUOTA_APRENDIZ : FGTS_ALIQUOTA;
  const fgts = r2((baseFgts * aliquotaFgts) / 100);
  if (fgts > 0) itens.push(itemDaRubrica(R("FGTS"), fgts, pct(aliquotaFgts), `${reais(baseFgts)} × ${pct(aliquotaFgts)}`));

  // ── IRRF ──
  const rendimentos = baseDe(itens, "incideIrrf");
  // O INSS das férias já deduziu no IRRF delas (tributação separada).
  // Previdência complementar (funcionalidade-762): desconta na folha e deduz da base do IRRF.
  const previdenciaComplementar = r2(Math.max(0, v.previdenciaComplementar ?? 0));
  if (previdenciaComplementar > 0) {
    itens.push(itemDaRubrica(R("PREVIDENCIA_COMPLEMENTAR"), previdenciaComplementar, "", "Contribuição do empregado à previdência complementar, deduzida da base do IRRF"));
  }
  const irrfCom = (pensaoTotal: number) =>
    calcularIrrf({ rendimentos, inss: r2(Math.max(0, inss.valor - inssDasFerias) + inssDasDiferencas), dependentes: v.dependentesIrrf, pensao: pensaoTotal, previdenciaComplementar }, e.tabelas.irrf.dados);
  // ── Rubricas sobre base, 2ª etapa (funcionalidade-862): bases com os impostos ou os descontos ──
  // A pensão deduz da base do IRRF, e a base dela usa o IRRF: o motor repete a conta até os dois pararem de mudar.
  const codigoDoIrrf = R("IRRF").codigo;
  for (const ev of depoisDosImpostos.filter((x) => x.rubrica.papel === "PENSAO")) {
    const antes = itens.length;
    const pctDaBase = ev.quantidade ?? 0;
    const comIrrf = (irrfV: number) => [...itens, { codigo: codigoDoIrrf, tipo: "DESCONTO", valor: irrfV, papel: "IRRF" }];
    const resolvido = resolverPensaoComIrrf(
      (p) => irrfCom(pensao + p).valor,
      (irrfV) => valorSobreBase(ev.rubrica.base!, comIrrf(irrfV), pctDaBase, new Set([ev.rubrica.codigo])).valor
    );
    const c = valorSobreBase(ev.rubrica.base!, comIrrf(resolvido.irrf), pctDaBase, new Set([ev.rubrica.codigo]));
    pensao += c.valor;
    itens.push(itemDaRubrica(ev.rubrica, c.valor, `${num(pctDaBase)}%`, `${c.memoria} (IRRF de ${reais(resolvido.irrf)}, já com a dedução desta pensão)`));
    marcarFixa(itens, antes, ev);
  }
  const irrf = irrfCom(pensao);
  if (irrf.valor > 0) itens.push(itemDaRubrica(R("IRRF"), irrf.valor, pct(irrf.aliquota), irrf.memoria.join("; ")));
  for (const ev of depoisDosImpostos.filter((x) => x.rubrica.papel !== "PENSAO")) {
    // Depois do INSS e do IRRF, a rubrica não muda mais as bases: vale só no líquido.
    const antes = itens.length;
    const pctDaBase = ev.quantidade ?? 0;
    const c = valorSobreBase(ev.rubrica.base!, itens, pctDaBase, new Set([ev.rubrica.codigo]));
    itens.push({ ...itemDaRubrica(ev.rubrica, c.valor, `${num(pctDaBase)}%`, `${c.memoria} (sobre o holerite já com INSS e IRRF: não entra nas bases)`), incideInss: false, incideFgts: false, incideIrrf: false });
    marcarFixa(itens, antes, ev);
  }

  // O recibo de férias já pagou: o líquido dele e o IRRF retido nele saem da folha.
  for (const f of feriasDoMes) {
    if (f.irrfRetido > 0) itens.push(itemDaRubrica(R("IRRF_FERIAS"), f.irrfRetido, "", "IRRF das férias, retido no recibo (tributação separada)"));
    if (f.liquidoPago > 0) {
      itens.push(
        itemDaRubrica(
          R("FERIAS_LIQUIDO_PAGO"),
          f.liquidoPago,
          "",
          `Pago no recibo de férias: ${reais(r2(f.ferias + f.terco + f.abono + f.tercoAbono + (f.decimo ?? 0)))} − INSS ${reais(f.inssRetido)}${f.irrfRetido ? ` − IRRF ${reais(f.irrfRetido)}` : ""}`
        )
      );
    }
  }
  if (irrf.naoRetido) alertas.push(`IRRF de ${reais(irrf.devido)} não retido (abaixo do mínimo de ${reais(e.tabelas.irrf.dados.minimoRetencao)}).`);

  // ── Empréstimo consignado (funcionalidade-750): a parcela, até 35% da remuneração disponível ──
  if ((e.consignados ?? []).length > 0) {
    for (const d of descontosDentroDaMargem(e.consignados!, remuneracaoDisponivel(itens))) {
      if (d.descontado > 0) {
        itens.push({ ...itemDaRubrica(R("CONSIGNADO"), d.descontado, `${d.parcela.numero}/${d.parcela.parcelas}`, d.memoria), descFolha: { instFinanc: d.parcela.instituicao, nrDoc: d.parcela.contrato } });
      }
      if (d.descontado < d.parcela.valor) {
        alertas.push(`Consignado ${d.parcela.nomeDaInstituicao}, contrato ${d.parcela.contrato}: a parcela de ${reais(d.parcela.valor)} passou da margem; descontado ${reais(d.descontado)}. Avise a instituição.`);
      }
    }
  }

  // ── Arredondamento do mês anterior (funcionalidade-758) ──
  if ((e.arredondamentoAnterior ?? 0) > 0) {
    itens.push(itemDaRubrica(R("ARREDONDAMENTO_ANTERIOR"), e.arredondamentoAnterior ?? 0, "", "Arredondamento pago no líquido do mês anterior"));
  }

  // ── Totais ──
  let proventos = 0;
  let descontos = 0;
  for (const i of itens) {
    if (i.tipo === "PROVENTO") proventos += i.valor;
    else if (i.tipo === "DESCONTO") descontos += i.valor;
  }
  proventos = r2(proventos);
  descontos = r2(descontos);
  let liquido = r2(proventos - descontos);
  // Arredondamento do líquido (funcionalidade-758): completa até o passo da empresa; desconta no mês seguinte.
  const arredondamento = arredondamentoDoLiquido(liquido, e.empresa.arredondamento ?? null);
  if (arredondamento > 0) {
    itens.push(itemDaRubrica(R("ARREDONDAMENTO"), arredondamento, "", `Líquido ${reais(liquido)} arredondado para ${reais(r2(liquido + arredondamento))} (múltiplo de ${reais(e.empresa.arredondamento ?? 0)}); desconta no mês seguinte`));
    proventos = r2(proventos + arredondamento);
    liquido = r2(liquido + arredondamento);
  }

  // ── Conferências ──
  if (v.tipoSalario === "MENSAL" && v.horasMensais >= 220 && v.salarioBase < salarioMinimo && !v.aprendiz) {
    alertas.push(`Salário ${reais(v.salarioBase)} abaixo do mínimo de ${reais(salarioMinimo)}.`);
  }
  if (e.convencao.piso !== null && cheio < e.convencao.piso && !v.aprendiz) {
    alertas.push(`Salário ${reais(cheio)} abaixo do piso da convenção${e.convencao.nome ? ` ${e.convencao.nome}` : ""} (${reais(e.convencao.piso)}).`);
  }
  if (liquido < 0) alertas.push("Líquido negativo: os descontos passaram dos proventos.");
  if (dias < 30 && dias > 0) alertas.push(`Mês proporcional: ${dias} dias.`);
  if (e.desligamento && dias > 0) alertas.push("Desligamento no mês: as verbas rescisórias saem na tela de Rescisões.");

  // Os encargos patronais das diferenças retroativas entram no custo do mês.
  const baseDosEncargos = r2(baseInss + diferencasRetroativas);
  const encargos = ehDomestico(v.categoria) ? encargosDoDomestico(baseDosEncargos, fgts) : calcularEncargos(baseDosEncargos, fgts, e.empresa, v.grauExposicao, e.ano);
  alertas.push(...alertasDaAposentadoria(e.aposentadoria, v.grauExposicao));
  // A provisão é do salário do mês: as férias gozadas não provisionam férias de novo.
  const provisoes = calcularProvisoes(r2(Math.max(0, baseInss - baseDasFerias)), e.empresa, v.aprendiz, ehDomestico(v.categoria), e.ano);
  if (feriasDoMes.length) alertas.push(`Férias no mês (${feriasDoMes.map((f) => f.periodo).join(", ")}): pagas no recibo; aqui entram no INSS e no FGTS do mês.`);

  return { itens, proventos, descontos, liquido, baseInss, baseFgts, inss, irrf, fgts, encargos, provisoes, diasTrabalhados: dias, diasDeSalario, alertas };
}
