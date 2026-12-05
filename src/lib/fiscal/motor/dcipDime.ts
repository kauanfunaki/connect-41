// A tela DCIP e DIME do Fiscal (04/12/2026, MIG-1056 fase 3, desenho C). Puro.
//
// O que vai para a DIME sai pronto do motor (`resumo` de §11.2.5): o Quadro 46
// e o item 075 do Quadro 09 são os créditos declarados na DCIP
// (`creditos_dcip`), o Quadro 12 são os lançamentos com código de recolhimento,
// e os "sem item" ficam só no E111 do SPED. A lista junta os ajustes do resumo
// com as decisões (`ajuste_apuracao`, §5), que trazem os campos da DIME e da
// DCIP e quem lançou.

import type { DcipDime, TabelasIcms } from "@/lib/sped/telasDoMotor";

export const CAMINHO_DA_DCIP = "/sped-fiscal/dcip-dime";

export type DecisaoDoAjuste = { chave: Record<string, unknown>; valor: Record<string, unknown>; decidido_por: string | null };

export type LancamentoDaDcip = {
  id: number;
  codigo: string;
  descricao: string;
  observacao: string | null;
  valor: string | null;
  /** O efeito da natureza no imposto, pela tabela do motor ("reduz o imposto"); `null` sem tabela. */
  efeito: { rotulo: string; texto: string; reduz: boolean } | null;
  subtipoDcip: string | null;
  /** "Q05 item 075", "Q04 item 040"; `null` é "só no SPED". */
  dime: string | null;
  dcip: { numero: string; origem: string | null } | null;
  quadro12: { codReceita: string; classe: string | null; vencimento: string | null } | null;
  por: string | null;
  noQuadro46: boolean;
  noQuadro12: boolean;
  semItem: boolean;
};

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : typeof v === "number" ? String(v) : null);

export function lancamentosDaDcip(d: DcipDime, decisoes: readonly DecisaoDoAjuste[], naturezas: TabelasIcms["naturezas"] | null): LancamentoDaDcip[] {
  const porId = new Map(decisoes.map((x) => [Number(x.chave.id), x]));
  const q46 = new Set(d.resumo.quadro_46_ids);
  const q12 = new Set(d.resumo.quadro_12_ids);
  const sem = new Set(d.resumo.sem_item_ids);
  return d.ajustes.map((a) => {
    const v = porId.get(a.id)?.valor ?? {};
    const nat = naturezas?.[a.natureza];
    const credito = texto(v.dime_item_credito);
    const debito = texto(v.dime_item_debito);
    const numero = texto(v.dcip_numero);
    const codReceita = texto(v.cod_receita);
    return {
      id: a.id,
      codigo: a.codigo,
      descricao: a.descricao,
      observacao: texto(v.observacao),
      valor: a.valor,
      efeito: nat ? { rotulo: nat.rotulo, texto: nat.efeito, reduz: /reduz/i.test(nat.efeito) } : null,
      subtipoDcip: a.subtipo_dcip,
      dime: [credito ? `Q05 item ${credito}` : null, debito ? `Q04 item ${debito}` : null].filter(Boolean).join(" · ") || null,
      dcip: numero ? { numero, origem: texto(v.dcip_origem) } : null,
      quadro12: codReceita ? { codReceita, classe: texto(v.classe_vencimento), vencimento: texto(v.dt_vencimento) } : null,
      por: porId.get(a.id)?.decidido_por ?? null,
      noQuadro46: q46.has(a.id),
      noQuadro12: q12.has(a.id),
      semItem: sem.has(a.id),
    };
  });
}

export type ResumoDaDime = {
  lancamentos: number;
  total: string | null;
  quadro46: { linhas: number; valor: string | null };
  /** O item 075 do Quadro 09 é o total do Quadro 46 (os créditos declarados na DCIP). */
  item075: string | null;
  quadro12: { linhas: number };
  semItem: number;
};

export function resumoDaDime(d: DcipDime): ResumoDaDime {
  return {
    lancamentos: d.ajustes.length,
    total: d.resumo.total,
    quadro46: { linhas: d.resumo.quadro_46_ids.length, valor: d.resumo.creditos_dcip },
    item075: d.resumo.creditos_dcip,
    quadro12: { linhas: d.resumo.quadro_12_ids.length },
    semItem: d.resumo.sem_item_ids.length,
  };
}

/** Só as filiais de Santa Catarina têm DCIP e DIME; UF vazia (cadastro sem UF) fica de fora. */
export function filiaisDeSc<T extends { uf: string }>(estabelecimentos: readonly T[]): T[] {
  return estabelecimentos.filter((e) => e.uf.toUpperCase() === "SC");
}
