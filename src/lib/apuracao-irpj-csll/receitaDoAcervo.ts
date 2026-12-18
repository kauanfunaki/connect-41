// A receita do trimestre sugerida pelo acervo fiscal (18/12/2026, FUN-900).
//
// Puro: recebe as notas que a empresa emitiu no trimestre (o servidor lê do
// `FiscalDocument`) e devolve a sugestão por atividade, que a pessoa confere e
// corrige antes de apurar. É ponto de partida, não a receita bruta: o acervo
// não sabe de devolução recebida, de venda sem nota nem da atividade de cada
// item. Premissas:
// - NFS-e autorizada → "Serviços em geral" (32%).
// - NF-e e NFC-e autorizadas → "Comércio e indústria" (8%), fora as que só
//   têm CFOP que não é receita bruta: devolução de compra (x.2xx), ativo e
//   material de uso (x.5xx: a venda do imobilizado é ganho de capital, que se
//   informa à parte), crédito de ICMS (x.6xx) e remessas e outras (x.9xx)
//   e as de finalidade ajuste, devolução, crédito ou débito.
// - Cancelada fica de fora. Nota sem valor (linha parcial do SPED) também, e
//   é contada para a tela avisar.
// - Retenção de IRRF e de CSLL vem das NFS-e que a declaram no XML.

import type { Atividade } from "./parametros";

export type NotaParaReceita = {
  tipo: "NFE" | "NFCE" | "NFSE" | "CTE";
  situacao: "AUTORIZADA" | "CANCELADA";
  centavos: number | null;
  cfops: string | null;
  finalidade: string | null;
  /** { "IRRF": "15.00", "CSLL": "10.00", … } da NFS-e, quando o XML trouxe. */
  retencoes: unknown;
};

export type SugestaoDaReceita = {
  receitas: { atividade: Atividade; centavos: number; notas: number }[];
  retencoes: { irrf: number; csll: number };
  consideradas: number;
  /** Fora da receita: canceladas, remessas e ajustes. */
  foraDaReceita: number;
  semValor: number;
  /** NF-e sem CFOP lido (veio sem XML): entrou como venda, e a tela avisa. */
  semCfop: number;
};

/** CFOP que não é receita bruta: x.2xx, x.5xx, x.6xx e x.9xx. */
function cfopSemReceita(cfop: string): boolean {
  const c = cfop.replace(/\D/g, "");
  return c.length === 4 && ["2", "5", "6", "9"].includes(c[1]);
}

const FINALIDADES_FORA = new Set(["3", "4", "5", "6"]);

function centavosDoTexto(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export function sugerirReceita(notas: readonly NotaParaReceita[]): SugestaoDaReceita {
  let servicos = 0;
  let nServicos = 0;
  let vendas = 0;
  let nVendas = 0;
  let irrf = 0;
  let csll = 0;
  let foraDaReceita = 0;
  let semValor = 0;
  let semCfop = 0;
  for (const n of notas) {
    if (n.tipo === "CTE" || n.situacao !== "AUTORIZADA") {
      foraDaReceita++;
      continue;
    }
    if (n.centavos === null) {
      semValor++;
      continue;
    }
    if (n.tipo === "NFSE") {
      servicos += n.centavos;
      nServicos++;
      if (n.retencoes && typeof n.retencoes === "object") {
        const r = n.retencoes as Record<string, unknown>;
        irrf += centavosDoTexto(r.IRRF);
        csll += centavosDoTexto(r.CSLL);
      }
      continue;
    }
    if (n.finalidade && FINALIDADES_FORA.has(n.finalidade)) {
      foraDaReceita++;
      continue;
    }
    const cfops = (n.cfops ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    if (cfops.length > 0 && cfops.every(cfopSemReceita)) {
      foraDaReceita++;
      continue;
    }
    if (cfops.length === 0) semCfop++;
    vendas += n.centavos;
    nVendas++;
  }
  const receitas: SugestaoDaReceita["receitas"] = [];
  if (nVendas > 0) receitas.push({ atividade: "COMERCIO_INDUSTRIA", centavos: vendas, notas: nVendas });
  if (nServicos > 0) receitas.push({ atividade: "SERVICOS_GERAIS", centavos: servicos, notas: nServicos });
  return { receitas, retencoes: { irrf, csll }, consideradas: nVendas + nServicos, foraDaReceita, semValor, semCfop };
}
