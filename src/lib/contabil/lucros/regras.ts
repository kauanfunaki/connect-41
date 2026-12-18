// A distribuição de lucros do Contábil (18/12/2026, FUN-1470): as contas por
// sócio e mês, a retenção da Lei 15.270/2025 e o aviso do limite isento. Puro
// (sem banco): o servidor lê os pagamentos e entrega aqui.
//
// A lei (Lei 15.270/2025, art. 2º, que põe o art. 6º-A na Lei 9.250/1995,
// conferido no texto do Planalto em 18/12/2026): a partir de janeiro de 2026,
// o lucro ou dividendo pago por uma mesma pessoa jurídica a uma mesma pessoa
// física residente no Brasil acima de R$ 50.000,00 num mesmo mês sofre
// retenção de 10% sobre o TOTAL pago no mês (não só sobre o excedente). Ficam
// fora (§ 3º) os lucros de resultados apurados até 2025 cuja distribuição foi
// aprovada até 31/12/2025.
//
// Premissas (o Contábil não respondeu; escolhido o padrão mais seguro):
// - O limite e a alíquota são parâmetros do escritório (`DistribuicaoLucroParametro`),
//   com os da lei como padrão: quem configura ajusta se a lei mudar.
// - O pagamento marcado "fora da retenção" (transição do § 3º) não entra na
//   soma do mês nem na base do imposto.
// - Sócio pessoa jurídica (CNPJ) não tem retenção: a regra é para pessoa física.
//   Sócio sem documento é tratado como pessoa física (o lado mais seguro).
// - Pagamentos antes de 2026 não têm retenção (a lei vale a partir de janeiro de 2026).
// - O limite isento contábil é só um aviso: compara o total distribuído no ano
//   com o valor informado (lucro presumido menos impostos, ou lucro contábil).

export const MODULO_LUCROS = "contabil_lucros";

/** Os da Lei 15.270/2025, em centavos e porcento. */
export const PARAMETROS_DA_LEI = { limiteMensalCentavos: 5_000_000, aliquota: 10 } as const;
export const INICIO_DA_RETENCAO = "2026-01";

export type ParametrosDaRetencao = { limiteMensalCentavos: number; aliquota: number };

export type PagamentoDeLucro = {
  id: string;
  /** A chave do sócio: o partnerId ou, sem ele, o documento ou o nome. */
  socioChave: string;
  socioNome: string;
  socioDocumento: string | null;
  competencia: string;
  valorCentavos: number;
  foraDaRetencao: boolean;
};

export type MesDoSocio = {
  competencia: string;
  socioChave: string;
  socioNome: string;
  socioDocumento: string | null;
  /** Tudo o que foi pago no mês. */
  totalCentavos: number;
  /** O que entra na regra da retenção (sem o "fora da retenção"). */
  baseCentavos: number;
  pessoaJuridica: boolean;
  /** A base passou do limite do mês. */
  passouDoLimite: boolean;
  irrfCentavos: number;
};

export function chaveDoSocio(p: { partnerId: string | null; socioDocumento: string | null; socioNome: string }): string {
  return p.partnerId ?? (p.socioDocumento ? `doc:${p.socioDocumento}` : `nome:${p.socioNome.trim().toUpperCase()}`);
}

export function ehPessoaJuridica(documento: string | null): boolean {
  return (documento ?? "").replace(/\D/g, "").length === 14;
}

/** A retenção de um mês: 10% sobre o total quando a base passa do limite. */
export function irrfDoMes(baseCentavos: number, competencia: string, pessoaJuridica: boolean, p: ParametrosDaRetencao): { passou: boolean; irrf: number } {
  if (pessoaJuridica || competencia < INICIO_DA_RETENCAO) return { passou: false, irrf: 0 };
  const passou = baseCentavos > p.limiteMensalCentavos;
  return { passou, irrf: passou ? Math.round((baseCentavos * p.aliquota) / 100) : 0 };
}

/** Os pagamentos somados por mês e sócio, com a retenção. Ordem: mês, depois nome. */
export function resumoPorMesESocio(pagamentos: readonly PagamentoDeLucro[], p: ParametrosDaRetencao): MesDoSocio[] {
  const grupos = new Map<string, MesDoSocio>();
  for (const pg of pagamentos) {
    const chave = `${pg.competencia}|${pg.socioChave}`;
    const g = grupos.get(chave) ?? {
      competencia: pg.competencia,
      socioChave: pg.socioChave,
      socioNome: pg.socioNome,
      socioDocumento: pg.socioDocumento,
      totalCentavos: 0,
      baseCentavos: 0,
      pessoaJuridica: ehPessoaJuridica(pg.socioDocumento),
      passouDoLimite: false,
      irrfCentavos: 0,
    };
    g.totalCentavos += pg.valorCentavos;
    if (!pg.foraDaRetencao) g.baseCentavos += pg.valorCentavos;
    grupos.set(chave, g);
  }
  const linhas = [...grupos.values()];
  for (const g of linhas) {
    const r = irrfDoMes(g.baseCentavos, g.competencia, g.pessoaJuridica, p);
    g.passouDoLimite = r.passou;
    g.irrfCentavos = r.irrf;
  }
  return linhas.sort((a, b) => a.competencia.localeCompare(b.competencia) || a.socioNome.localeCompare(b.socioNome, "pt-BR"));
}

export type AvisoDoLimite = { limiteCentavos: number; distribuidoCentavos: number; excedeu: boolean; base: string };

/** O aviso informativo do limite isento do ano: só quando há limite informado. */
export function avisoDoLimiteIsento(pagamentos: readonly PagamentoDeLucro[], ano: number, limite: { valorCentavos: number; base: string } | null): AvisoDoLimite | null {
  if (!limite) return null;
  const distribuido = pagamentos.filter((p) => p.competencia.startsWith(`${ano}-`)).reduce((s, p) => s + p.valorCentavos, 0);
  return { limiteCentavos: limite.valorCentavos, distribuidoCentavos: distribuido, excedeu: distribuido > limite.valorCentavos, base: limite.base };
}

export const BASES_DO_LIMITE = { PRESUMIDO: "Lucro presumido menos os impostos", CONTABIL: "Lucro contábil" } as const;

export type LinhaDoInforme = { competencia: string; valorCentavos: number; irrfCentavos: number };

/** O informe anual de um sócio: os 12 meses (os sem pagamento com zero) e o total. */
export function informeDoSocio(resumo: readonly MesDoSocio[], socioChave: string, ano: number): { meses: LinhaDoInforme[]; total: LinhaDoInforme } {
  const meses: LinhaDoInforme[] = [];
  for (let m = 1; m <= 12; m++) {
    const competencia = `${ano}-${String(m).padStart(2, "0")}`;
    const r = resumo.find((x) => x.socioChave === socioChave && x.competencia === competencia);
    meses.push({ competencia, valorCentavos: r?.totalCentavos ?? 0, irrfCentavos: r?.irrfCentavos ?? 0 });
  }
  const total = meses.reduce((t, l) => ({ competencia: "Total", valorCentavos: t.valorCentavos + l.valorCentavos, irrfCentavos: t.irrfCentavos + l.irrfCentavos }), { competencia: "Total", valorCentavos: 0, irrfCentavos: 0 });
  return { meses, total };
}
