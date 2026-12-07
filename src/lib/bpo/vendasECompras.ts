// Vendas e notas e Compras do BPO (06/12/2026, MEL-1150, seções 5 A e 6 A do
// paralelo BPO × Omie): as notas que a empresa emitiu e os pedidos de venda e
// de compra em aberto, só para consulta. O Omie é a fonte (K1): o Connect
// mostra o que já grava lendo o Omie (o acervo do Fiscal e o espelho dos
// pedidos) e não escreve nada lá.
//
// Cálculo puro. A leitura do banco é de `vendasEComprasServidor.ts`.

export type TipoDaNota = "NFE" | "NFCE" | "NFSE";
export const TIPOS_DA_NOTA: readonly TipoDaNota[] = ["NFE", "NFSE", "NFCE"];
export const ROTULO_DO_TIPO_DA_NOTA: Record<TipoDaNota, string> = { NFE: "NF-e", NFCE: "NFC-e", NFSE: "NFS-e" };

export type SituacaoDaNota = "AUTORIZADA" | "CANCELADA";

/** Uma linha da contagem por tipo e situação, como o banco agrupa. */
export type ContagemDasNotas = { tipo: TipoDaNota; situacao: SituacaoDaNota; n: number; centavos: number };

export type TotalDasNotas = { n: number; centavos: number };

export type TotaisDasNotas = {
  autorizadas: TotalDasNotas;
  canceladas: TotalDasNotas;
  /** Só as autorizadas: a cancelada não é faturamento. */
  porTipo: Record<TipoDaNota, TotalDasNotas>;
};

/** Os totais do Painel de NF-e do Omie: por situação e, nas autorizadas, por tipo. */
export function totaisDasNotas(contagem: readonly ContagemDasNotas[]): TotaisDasNotas {
  const zero = (): TotalDasNotas => ({ n: 0, centavos: 0 });
  const t: TotaisDasNotas = { autorizadas: zero(), canceladas: zero(), porTipo: { NFE: zero(), NFCE: zero(), NFSE: zero() } };
  for (const c of contagem) {
    const alvo = c.situacao === "CANCELADA" ? t.canceladas : t.autorizadas;
    alvo.n += c.n;
    alvo.centavos += c.centavos;
    if (c.situacao === "AUTORIZADA") {
      t.porTipo[c.tipo].n += c.n;
      t.porTipo[c.tipo].centavos += c.centavos;
    }
  }
  return t;
}

/** O tipo pedido no endereço, ou `null` (todos). */
export function tipoDaUrl(valor: string | null | undefined): TipoDaNota | null {
  return (TIPOS_DA_NOTA as readonly string[]).includes(valor ?? "") ? (valor as TipoDaNota) : null;
}

/** A competência pedida ("AAAA-MM") ou a do mês de hoje. */
export function competenciaDaUrl(valor: string | null | undefined, hojeKey: string): string {
  return valor && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor) ? valor : hojeKey.slice(0, 7); // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
}

// ─── Pedidos ────────────────────────────────────────────────────────────────

export type PedidoDaTela = {
  id: string;
  numero: string;
  /** O cliente (venda) ou o fornecedor (compra). */
  contraparte: string;
  etapa: string;
  /** "AAAA-MM-DD", ou nulo sem previsão. */
  previsao: string | null;
  centavos: number;
};

export type EtapaDosPedidos = { etapa: string; n: number; centavos: number };

/**
 * Os pedidos por etapa, na ordem das etapas (a do Omie, pelo código), como as
 * colunas do Kanban de pedidos do Omie. Etapa sem pedido não aparece.
 */
export function pedidosPorEtapa(pedidos: readonly PedidoDaTela[], ordem: readonly string[]): EtapaDosPedidos[] {
  const porEtapa = new Map<string, EtapaDosPedidos>();
  for (const p of pedidos) {
    const e = porEtapa.get(p.etapa) ?? { etapa: p.etapa, n: 0, centavos: 0 };
    e.n += 1;
    e.centavos += p.centavos;
    porEtapa.set(p.etapa, e);
  }
  const posicao = (etapa: string) => {
    const i = ordem.indexOf(etapa);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...porEtapa.values()].sort((a, b) => posicao(a.etapa) - posicao(b.etapa) || a.etapa.localeCompare(b.etapa, "pt-BR"));
}

/** O nome da etapa de venda: o da empresa no Omie, ou o código. */
export function nomeDaEtapa(codigo: string, nomes: ReadonlyMap<string, string>): string {
  return nomes.get(codigo) ?? `Etapa ${codigo}`;
}
