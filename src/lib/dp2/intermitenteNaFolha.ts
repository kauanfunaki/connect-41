// A folha do intermitente (categoria 111), 30/11/2026, funcionalidade-759.
//
// O mês paga as convocações aceitas que terminam nele (intermitente.ts): a
// remuneração (salário), o DSR, as férias proporcionais com 1/3 e o 13º
// proporcional. O motor de sempre calcula o INSS, o IRRF e o FGTS do mês; o 13º
// tem o INSS e o IRRF dele, à parte, como no 13º normal, e entra no FGTS e nos
// encargos. Sem provisões: tudo já foi pago.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { calcularInss, calcularIrrf } from "./impostos";
import { reais, pct } from "./formato";
import { totalDoMes } from "./intermitente";
import { calcularEncargos, calcularMes, itemDaRubrica, rubricaDoPapel, type CalculoDaPessoa, type EntradaMensal, type EventoDoMotor, type Provisoes } from "./mensal";
import type { PapelDaRubrica } from "./rubricas";

const SEM_PROVISOES: Provisoes = {
  base: 0,
  ferias: 0,
  tercoFerias: 0,
  decimo: 0,
  encargosFerias: 0,
  encargosDecimo: 0,
  total: 0,
  memoria: ["Sem provisões: o intermitente recebe as férias e o 13º proporcionais a cada convocação"],
};

export function calcularMesDoIntermitente(e: EntradaMensal): CalculoDaPessoa {
  const v = e.vinculo;
  const R = (p: PapelDaRubrica) => rubricaDoPapel(e.rubricas, p);
  const conv = e.convocacoes ?? [];
  const t = totalDoMes(v.salarioBase, conv);
  const evento = (papel: PapelDaRubrica, valor: number, memoria: string): EventoDoMotor[] => (valor > 0 ? [{ rubrica: R(papel), quantidade: null, valor, memoria }] : []);
  const base = r2(t.remuneracao + t.dsr);
  const horasDoMes = conv.reduce((s, x) => s + x.horas, 0);
  const c = calcularMes({
    ...e,
    // O mês do intermitente é o das convocações: sem proporcional de dias, sem férias gozadas e sem arredondamento.
    admissao: null,
    desligamento: null,
    ferias: [],
    // As horas do mês são as convocadas: a hora das horas extras e das faltas é a do contrato.
    vinculo: { ...v, tipoSalario: "MENSAL", salarioBase: t.remuneracao, horasMensais: horasDoMes > 0 ? horasDoMes : v.horasMensais > 0 ? v.horasMensais : 220 },
    empresa: { ...e.empresa, arredondamento: null },
    eventos: [
      ...e.eventos,
      ...evento("DSR", t.dsr, "DSR das convocações do mês (domingos e feriados de cada período)"),
      ...evento("FERIAS_INTERMITENTE", t.ferias, `Férias proporcionais: ${reais(base)} (remuneração + DSR) ÷ 12`),
      ...evento("TERCO_INTERMITENTE", t.terco, `1/3 das férias proporcionais: ${reais(t.ferias)} ÷ 3`),
      ...evento("DECIMO_INTERMITENTE", t.decimo, `13º proporcional: ${reais(base)} (remuneração + DSR) ÷ 12`),
    ],
  });
  const itens = c.itens
    .filter((i) => !(i.papel === "SALARIO" && i.valor === 0))
    .map((i) => (i.papel === "SALARIO" ? { ...i, referencia: `${String(conv.reduce((s, x) => s + x.horas, 0)).replace(".", ",")} h`, memoria: t.memorias.join(" | ") } : i));
  // A memória das parcelas das convocações (o motor as recebe como lançamentos de valor).
  const memoriaDe: Partial<Record<PapelDaRubrica, string>> = {
    DSR: "DSR das convocações do mês (domingos e feriados de cada período)",
    FERIAS_INTERMITENTE: `Férias proporcionais: ${reais(base)} (remuneração + DSR) ÷ 12`,
    TERCO_INTERMITENTE: `1/3 das férias proporcionais: ${reais(t.ferias)} ÷ 3`,
    DECIMO_INTERMITENTE: `13º proporcional: ${reais(base)} (remuneração + DSR) ÷ 12; INSS e IRRF à parte`,
  };
  for (const i of itens) if (i.papel && memoriaDe[i.papel] && i.memoria === "Valor informado") i.memoria = memoriaDe[i.papel]!;
  const alertas = c.alertas.filter((a) => !a.startsWith("Salário ") && !a.startsWith("Mês proporcional"));
  if (conv.length === 0) alertas.push("Intermitente sem convocação aceita que termine no mês: nada a pagar além dos lançamentos.");
  if (e.desligamento && e.desligamento.getUTCFullYear() === e.ano && e.desligamento.getUTCMonth() + 1 === e.mes) alertas.push("Desligamento no mês: as verbas rescisórias saem na tela de Rescisões.");

  // O 13º do intermitente: INSS e IRRF próprios (tributação exclusiva), como no 13º normal.
  let descontos = c.descontos;
  let inssDecimo = 0;
  if (t.decimo > 0) {
    const inss = calcularInss(t.decimo, e.tabelas.inss.dados);
    inssDecimo = inss.valor;
    if (inss.valor > 0) itens.push(itemDaRubrica(R("INSS_DECIMO"), inss.valor, "", inss.memoria.join("; ")));
    const irrf = calcularIrrf({ rendimentos: t.decimo, inss: inss.valor, dependentes: v.dependentesIrrf, pensao: 0, decimo: true }, e.tabelas.irrf.dados);
    if (irrf.valor > 0) itens.push(itemDaRubrica(R("IRRF_DECIMO"), irrf.valor, pct(irrf.aliquota), irrf.memoria.join("; ")));
    descontos = r2(descontos + inss.valor + irrf.valor);
  }
  const liquido = r2(c.proventos - descontos);
  // A empresa paga a patronal também sobre o 13º (o FGTS dele já está no do mês).
  const encargos = t.decimo > 0 ? calcularEncargos(r2(c.baseInss + t.decimo), c.fgts, e.empresa, v.grauExposicao, e.ano) : c.encargos;
  if (inssDecimo > 0) encargos.memoria = [...encargos.memoria, `Base patronal com o 13º do intermitente (${reais(t.decimo)})`];
  return { ...c, itens, descontos, liquido, encargos, provisoes: SEM_PROVISOES, alertas, diasTrabalhados: c.diasTrabalhados };
}
