// A Prévia de fechamento do BPO (05/12/2026, MIG-1084, fase 5 do SPED no
// Connect). Era a "Conferência fiscal" do Fiscal, fora do menu; veio para o
// BPO com o nome e o lugar do "Financeiro" do SPED Generator. Os números são
// do motor do SPED: nada é recalculado aqui. Puro (sem banco), para a tela de
// servidor, os componentes de cliente e os testes.

export const MODULO_DA_PREVIA = "bpo_previa_fechamento";
export const CAMINHO_DA_PREVIA = "/previa-de-fechamento";
/** O endereço antigo, no Fiscal: leva para cá. */
export const CAMINHO_ANTIGO_DA_PREVIA = "/sped-fiscal/motor/conferencia";

export const ABAS_DA_PREVIA = [
  { chave: "previa", rotulo: "Prévia" },
  { chave: "omie", rotulo: "Conferência do Omie" },
  { chave: "pagamentos", rotulo: "Pagamentos sem nota" },
] as const;
export type AbaDaPrevia = (typeof ABAS_DA_PREVIA)[number]["chave"];

export function abaDaPrevia(pedida: string | undefined): AbaDaPrevia {
  return ABAS_DA_PREVIA.find((a) => a.chave === pedida)?.chave ?? "previa";
}

/** As abas do endereço antigo: "confronto" juntava a conferência do Omie e os pagamentos; abre na do Omie. */
export function abaDoEnderecoAntigo(antiga: string | undefined): AbaDaPrevia {
  return antiga === "confronto" ? "omie" : "previa";
}

/**
 * "Só sem decisão" é o padrão da Conferência do Omie (desenho B, 04/12/2026):
 * a lista mostra só o que falta decidir até a pessoa pedir "Todas".
 */
export const FILTRO_DA_DECISAO = "decisao";
export function soSemDecisao(valor: string | null | undefined): boolean {
  return valor !== "todas";
}

/**
 * As decisões de um documento do relatório do Omie (§13.10), na ordem e com os
 * nomes do SPED Generator: "pendente" é "falta mesmo". O vazio desfaz.
 */
export const DECISOES_DO_OMIE = [
  { valor: "aceito", rotulo: "Aceito" },
  { valor: "corrigido", rotulo: "Corrigido" },
  { valor: "pendente", rotulo: "Falta mesmo" },
] as const;
export type DecisaoDoOmie = (typeof DECISOES_DO_OMIE)[number]["valor"] | "";

export function rotuloDaDecisao(valor: string | null | undefined): string | null {
  if (!valor) return null;
  return DECISOES_DO_OMIE.find((d) => d.valor === valor)?.rotulo ?? valor;
}

/** Quantos documentos uma decisão em lote leva de uma vez: a página da lista. */
export const LOTE_MAXIMO_DA_DECISAO = 50;

const numero = (v: string | null | undefined): number | null => {
  if (v === null || v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export type SaldoDaPrevia = {
  /** Débito e crédito do mês, como o motor mandou. */
  debito: string | null;
  credito: string | null;
  /** O que sobra a pagar; no saldo credor, o valor sem o sinal. */
  aPagar: string | null;
  credor: boolean;
  parcial: boolean;
  /**
   * O contrato (ou RPA) a emitir para o saldo chegar a zero:
   * `a pagar ÷ alíquota reduzida`, calculado pelo motor (`financeiro.contratos_para_zerar`
   * do SPED Generator). Só existe com saldo a pagar: com saldo credor seria
   * zero, e um zero ali se leria como "não precisa de contrato".
   */
  contrato: string | null;
  aliquotaDoContrato: string | null;
};

export function saldoDaPrevia(p: {
  aliquotas: { presumida: string | null };
  totais: { debito: string | null; credito: string | null; a_pagar: string | null; parcial: boolean };
  contratos_para_zerar?: string | null;
}): SaldoDaPrevia {
  const aPagar = numero(p.totais.a_pagar);
  const credor = aPagar !== null && aPagar < 0;
  const contrato = aPagar !== null && aPagar > 0 && numero(p.contratos_para_zerar) !== null ? p.contratos_para_zerar! : null;
  return {
    debito: p.totais.debito,
    credito: p.totais.credito,
    aPagar: credor && p.totais.a_pagar ? p.totais.a_pagar.replace(/^-/, "") : p.totais.a_pagar,
    credor,
    parcial: p.totais.parcial,
    contrato,
    aliquotaDoContrato: contrato ? p.aliquotas.presumida : null,
  };
}

/** As linhas da prévia por grupo: faturamento (débito), entradas (crédito) e o que vier de outro grupo. */
export function linhasPorGrupo<L extends { grupo: string }>(linhas: readonly L[]): { faturamento: L[]; entradas: L[]; outras: L[] } {
  return {
    faturamento: linhas.filter((l) => l.grupo === "faturamento"),
    entradas: linhas.filter((l) => l.grupo === "entrada"),
    outras: linhas.filter((l) => l.grupo !== "faturamento" && l.grupo !== "entrada"),
  };
}

/** A empresa escolhida no BPO vira a raiz do CNPJ que o motor usa (a matriz e as filiais juntas). */
export function raizDaEmpresa(cnpj: string | null | undefined): string | null {
  const digitos = (cnpj ?? "").replace(/\D/g, "");
  return digitos.length === 14 ? digitos.slice(0, 8) : null;
}

/** O endereço da tela com o recorte de agora e o que muda; vazio tira o parâmetro. */
export function hrefDaPrevia(atual: Record<string, string | undefined>, mudar: Record<string, string | null | undefined> = {}): string {
  const junto: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...atual, ...mudar })) if (v) junto[k] = v;
  const q = new URLSearchParams(junto).toString();
  return q ? `${CAMINHO_DA_PREVIA}?${q}` : CAMINHO_DA_PREVIA;
}
