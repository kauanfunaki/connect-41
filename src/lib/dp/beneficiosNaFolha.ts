// O VR e o VA viram rubrica fixa do contrato (07/12/2026, MIG-1173, etapa 3
// do DP único, decisão 3). As regras da carga (scripts/dp-unico-etapa-3.ts):
// o desconto do empregado, mês a mês, de quando o benefício começou até
// quando acabou, numa rubrica de desconto sem incidência (o vale do PAT não
// entra no INSS, no FGTS nem no IRRF).
//
// Puro, sem banco.

export type TipoDaCarga = "VR" | "VA";

/** O tipo de benefício do DP atual (`BenefitType`) que vira rubrica fixa. */
export function tipoDaCarga(tipo: string): TipoDaCarga | null {
  if (tipo === "VALE_REFEICAO") return "VR";
  if (tipo === "VALE_ALIMENTACAO") return "VA";
  return null;
}

/** As rubricas de desconto da carga, pelo nome (o escritório que já as tem não ganha outra). */
export function rubricasDaCarga(tipos: readonly TipoDaCarga[]): { tipo: TipoDaCarga; nome: string }[] {
  const nomes: Record<TipoDaCarga, string> = { VR: "Vale-refeição (desconto)", VA: "Vale-alimentação (desconto)" };
  return (["VR", "VA"] as const).filter((t) => tipos.includes(t)).map((tipo) => ({ tipo, nome: nomes[tipo] }));
}

export type BeneficioDaCarga = {
  personId: string;
  tipo: TipoDaCarga;
  /** O desconto do empregado no mês. */
  desconto: number;
  /** O que a empresa paga: não vira rubrica, vai na observação. */
  valorDaEmpresa: number | null;
  inicio: Date;
  fim: Date | null;
  beneficio: string;
};

const mes = (d: Date) => d.toISOString().slice(0, 7);
const reais = (n: number) => n.toFixed(2).replace(".", ",");

/** A rubrica fixa do contrato que o benefício vira. */
export function rubricaFixaDaCarga(b: BeneficioDaCarga): { valor: number; inicio: string; fim: string | null; observacao: string } {
  const empresa = b.valorDaEmpresa !== null && b.valorDaEmpresa > 0 ? `; a empresa paga R$ ${reais(b.valorDaEmpresa)}` : "";
  return {
    valor: Math.round(b.desconto * 100) / 100,
    inicio: mes(b.inicio),
    fim: b.fim ? mes(b.fim) : null,
    observacao: `${b.beneficio} (carga do DP atual, etapa 3 do DP único${empresa})`.slice(0, 300),
  };
}
