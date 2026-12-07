// IBS, CBS e Imposto Seletivo lidos das notas (melhoria-1002, 03/12/2026).
//
// Funções puras sobre a árvore que o leitor de src/lib/fiscal/xml.ts já
// montou (fast-xml-parser, tudo como texto). Devolvem o que a reforma
// tributária pôs em cada documento, para a ficha da nota e para quem confere:
//
// - NF-e/NFC-e (NT 2025.002): por item, `det/imposto/IBSCBS` (CST, cClassTrib
//   e o grupo `gIBSCBS` com base, IBS estadual, IBS municipal e CBS, cada um
//   com alíquota, redução e valor) e `det/imposto/IS`; os totais em
//   `total/IBSCBSTot`, `total/ISTot` e `total/vNFTot`. Os nomes conferem com o
//   que a calculadora oficial da Receita devolve no mesmo grupo (ver
//   src/lib/tributario/calculadora/regras.ts, `lerItem`), que espelha a NF-e.
// - NFS-e do padrão nacional (NT 004/009 da NFS-e, Anexo I v1.01 de
//   24/11/2026, lido em 03/12): o que o emitente declara na DPS
//   (`infDPS/IBSCBS/valores/trib`: CST e cClassTrib), o NBS e o código de
//   tributação nacional (`infDPS/serv/cServ/cNBS` e `cTribNac`) e o que o
//   sistema nacional calculou (`infNFSe/IBSCBS`: localidade de incidência,
//   `valores` com base e alíquotas por ente, `totCIBS` com os valores).
//   A NFS-e tem um "item" só: o serviço.
// - CT-e (NT 2025.001 do CT-e): `infCte/imp/IBSCBS` com a mesma forma do grupo
//   da NF-e e o total em `infCte/imp/vTotDFe`. **Não conferido contra o
//   leiaute oficial nem contra um CT-e real** — a NT não pôde ser lida em
//   03/12; o leitor só acha o grupo se ele estiver nesse lugar, e nada quebra
//   se não estiver (a nota entra sem o bloco).
//
// Nota sem nenhum desses grupos — anterior à reforma, ou emitente que ainda
// não destaca — devolve `null`: nada a mostrar, e não "zero".
//
// Valores em texto decimal como vieram (alíquotas com até 4 casas), nunca
// `number`: é o que a ficha mostra e o que a conferência compara.

type No = Record<string, unknown>;

function ehObjeto(v: unknown): v is No {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function filho(no: unknown, nome: string): unknown {
  if (!ehObjeto(no)) return undefined;
  const v = no[nome];
  return Array.isArray(v) ? v[0] : v;
}

function filhos(no: unknown, nome: string): unknown[] {
  if (!ehObjeto(no)) return [];
  const v = no[nome];
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

function caminho(raiz: unknown, ...nomes: string[]): unknown {
  let atual: unknown = raiz;
  for (const n of nomes) {
    atual = filho(atual, n);
    if (atual === undefined) return undefined;
  }
  return atual;
}

function texto(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (ehObjeto(v) && typeof v["#text"] === "string") return v["#text"].trim() || null;
  return null;
}

/** Decimal do leiaute ("1234.56", "0.1000"); o resto vira `null`. */
function decimal(v: unknown): string | null {
  const t = texto(v);
  return t && /^\d{1,15}(\.\d{1,6})?$/.test(t) ? t : null;
}

/** Código numérico de tamanho fixo (CST com 3, cClassTrib com 6). */
function codigo(v: unknown, tamanho: number): string | null {
  const t = texto(v); // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  return t && new RegExp(`^\\d{${tamanho}}$`).test(t) ? t : null;
}

// ─── Tipos ──────────────────────────────────────────────────────────────────

/** Uma parte do tributo: IBS estadual, IBS municipal ou CBS. */
export type ParcelaDaReforma = {
  aliquota: string | null;
  /** Percentual de redução da alíquota (`pRedAliq`), quando há. */
  reducao: string | null;
  /** Alíquota depois da redução (`pAliqEfet`); sem redução, a própria alíquota. */
  aliquotaEfetiva: string | null;
  valor: string | null;
};

export type ImpostoSeletivoDoItem = {
  cst: string | null;
  cClassTrib: string | null;
  base: string | null;
  aliquota: string | null;
  valor: string | null;
};

export type ItemDaReforma = {
  /** `det/@nItem` na NF-e; 1 na NFS-e e no CT-e. */
  numero: number;
  /** Código e descrição do produto (NF-e); `null` na NFS-e e no CT-e. */
  codigo: string | null;
  descricao: string | null;
  /** NCM do produto (NF-e). */
  ncm: string | null;
  cst: string | null;
  cClassTrib: string | null;
  base: string | null;
  ibsUf: ParcelaDaReforma | null;
  ibsMun: ParcelaDaReforma | null;
  /** IBS do item (UF + município), como o XML declara. */
  ibs: string | null;
  cbs: ParcelaDaReforma | null;
  impostoSeletivo: ImpostoSeletivoDoItem | null;
};

export type TotaisDaReforma = {
  base: string | null;
  ibsUf: string | null;
  ibsMun: string | null;
  ibs: string | null;
  cbs: string | null;
  impostoSeletivo: string | null;
  creditoPresumidoIbs: string | null;
  creditoPresumidoCbs: string | null;
  /** Total da nota com IBS, CBS e IS por fora (`vNFTot`, `vTotNF`, `vTotDFe`). */
  totalComTributos: string | null;
};

export type ReformaDaNota = {
  /** Versão do formato gravado em `fiscal_documents.ibsCbs`. */
  versao: 1;
  documento: "NFE" | "NFSE" | "CTE";
  itens: ItemDaReforma[];
  totais: TotaisDaReforma;
  /** NFS-e: o código NBS do serviço (`cNBS`). */
  nbs: string | null;
  /** NFS-e: o código de tributação nacional do ISSQN (`cTribNac`). */
  codigoTributacaoNacional: string | null;
  /** NFS-e: onde o IBS/CBS incide, pelo cálculo do sistema nacional. */
  localidadeIncidencia: { codigo: string | null; nome: string | null } | null;
};

/** NF-e grande tem até 990 itens; acima disso a nota não é do leiaute. */
const MAXIMO_DE_ITENS = 990;

// ─── NF-e / NFC-e ───────────────────────────────────────────────────────────

/** Um bloco gIBSUF / gIBSMun / gCBS da NF-e e do CT-e. */
function parcelaDaNfe(grupo: unknown, aliquota: string, valor: string): ParcelaDaReforma | null {
  if (!ehObjeto(grupo)) return null;
  const red = filho(grupo, "gRed");
  const a = decimal(filho(grupo, aliquota));
  return {
    aliquota: a,
    reducao: decimal(filho(red, "pRedAliq")),
    aliquotaEfetiva: decimal(filho(red, "pAliqEfet")) ?? a,
    valor: decimal(filho(grupo, valor)),
  };
}

/** O grupo `IBSCBS` (de um item da NF-e ou do CT-e) no formato do item. */
function grupoIbsCbs(ibscbs: unknown): Pick<ItemDaReforma, "cst" | "cClassTrib" | "base" | "ibsUf" | "ibsMun" | "ibs" | "cbs"> {
  const g = filho(ibscbs, "gIBSCBS");
  return {
    cst: codigo(filho(ibscbs, "CST"), 3),
    cClassTrib: codigo(filho(ibscbs, "cClassTrib"), 6),
    base: decimal(filho(g, "vBC")),
    ibsUf: parcelaDaNfe(filho(g, "gIBSUF"), "pIBSUF", "vIBSUF"),
    ibsMun: parcelaDaNfe(filho(g, "gIBSMun"), "pIBSMun", "vIBSMun"),
    ibs: decimal(filho(g, "vIBS")),
    cbs: parcelaDaNfe(filho(g, "gCBS"), "pCBS", "vCBS"),
  };
}

function impostoSeletivo(is: unknown): ImpostoSeletivoDoItem | null {
  if (!ehObjeto(is)) return null;
  return {
    cst: codigo(filho(is, "CSTIS"), 3),
    cClassTrib: codigo(filho(is, "cClassTribIS"), 6),
    base: decimal(filho(is, "vBCIS")),
    aliquota: decimal(filho(is, "pIS")),
    valor: decimal(filho(is, "vIS")),
  };
}

/** `inf` é o `infNFe` já localizado pelo leitor. */
export function reformaDaNfe(inf: unknown): ReformaDaNota | null {
  const itens: ItemDaReforma[] = [];
  for (const [i, det] of filhos(inf, "det").slice(0, MAXIMO_DE_ITENS).entries()) {
    const imposto = filho(det, "imposto");
    const ibscbs = filho(imposto, "IBSCBS");
    const is = filho(imposto, "IS");
    if (!ehObjeto(ibscbs) && !ehObjeto(is)) continue;
    const prod = filho(det, "prod");
    const n = Number(texto(ehObjeto(det) ? det["@nItem"] : null));
    itens.push({
      numero: Number.isInteger(n) && n > 0 ? n : i + 1,
      codigo: texto(filho(prod, "cProd"))?.slice(0, 60) ?? null,
      descricao: texto(filho(prod, "xProd"))?.slice(0, 120) ?? null,
      ncm: codigo(filho(prod, "NCM"), 8),
      ...(ehObjeto(ibscbs) ? grupoIbsCbs(ibscbs) : { cst: null, cClassTrib: null, base: null, ibsUf: null, ibsMun: null, ibs: null, cbs: null }),
      impostoSeletivo: impostoSeletivo(is),
    });
  }

  const total = filho(inf, "total");
  const tot = filho(total, "IBSCBSTot");
  const gIBS = filho(tot, "gIBS");
  const gCBS = filho(tot, "gCBS");
  const totalIs = decimal(caminho(total, "ISTot", "vIS"));
  if (itens.length === 0 && !ehObjeto(tot) && totalIs === null) return null;

  return {
    versao: 1,
    documento: "NFE",
    itens,
    totais: {
      base: decimal(filho(tot, "vBCIBSCBS")),
      ibsUf: decimal(caminho(gIBS, "gIBSUF", "vIBSUF")),
      ibsMun: decimal(caminho(gIBS, "gIBSMun", "vIBSMun")),
      ibs: decimal(filho(gIBS, "vIBS")),
      cbs: decimal(filho(gCBS, "vCBS")),
      impostoSeletivo: totalIs,
      creditoPresumidoIbs: decimal(filho(gIBS, "vCredPres")),
      creditoPresumidoCbs: decimal(filho(gCBS, "vCredPres")),
      totalComTributos: decimal(filho(total, "vNFTot")),
    },
    nbs: null,
    codigoTributacaoNacional: null,
    localidadeIncidencia: null,
  };
}

// ─── CT-e ───────────────────────────────────────────────────────────────────

/** `inf` é o `infCte`. Ver a ressalva do cabeçalho: lugar do grupo não conferido. */
export function reformaDoCte(inf: unknown): ReformaDaNota | null {
  const imp = filho(inf, "imp");
  const ibscbs = filho(imp, "IBSCBS");
  if (!ehObjeto(ibscbs)) return null;
  const item: ItemDaReforma = {
    numero: 1,
    codigo: null,
    descricao: null,
    ncm: null,
    ...grupoIbsCbs(ibscbs),
    impostoSeletivo: null,
  };
  return {
    versao: 1,
    documento: "CTE",
    itens: [item],
    totais: {
      base: item.base,
      ibsUf: item.ibsUf?.valor ?? null,
      ibsMun: item.ibsMun?.valor ?? null,
      ibs: item.ibs,
      cbs: item.cbs?.valor ?? null,
      impostoSeletivo: null,
      creditoPresumidoIbs: null,
      creditoPresumidoCbs: null,
      totalComTributos: decimal(filho(imp, "vTotDFe")),
    },
    nbs: null,
    codigoTributacaoNacional: null,
    localidadeIncidencia: null,
  };
}

// ─── NFS-e do padrão nacional ───────────────────────────────────────────────

function parcelaDaNfse(grupo: unknown, aliquota: string, reducao: string, efetiva: string, valor: string | null): ParcelaDaReforma | null {
  if (!ehObjeto(grupo) && valor === null) return null;
  return {
    aliquota: decimal(filho(grupo, aliquota)),
    reducao: decimal(filho(grupo, reducao)),
    aliquotaEfetiva: decimal(filho(grupo, efetiva)) ?? decimal(filho(grupo, aliquota)),
    valor,
  };
}

/**
 * `inf` é o `infNFSe` e `dps` o `infDPS` de dentro dele. ABRASF (municipal)
 * não tem nada disto: volta `null`.
 */
export function reformaDaNfse(inf: unknown, dps: unknown): ReformaDaNota | null {
  const calculado = filho(inf, "IBSCBS");
  const declarado = filho(dps, "IBSCBS");
  const cServ = caminho(dps, "serv", "cServ");
  const nbs = texto(filho(cServ, "cNBS"))?.replace(/\D/g, "") || null;
  const cTribNac = texto(filho(cServ, "cTribNac"))?.replace(/\D/g, "") || null;
  if (!ehObjeto(calculado) && !ehObjeto(declarado)) return null;

  const trib = caminho(declarado, "valores", "trib");
  const valores = filho(calculado, "valores");
  const tot = filho(calculado, "totCIBS");
  const gIBS = filho(tot, "gIBS");
  const gCBS = filho(tot, "gCBS");
  const vIbsUf = decimal(caminho(gIBS, "gIBSUFTot", "vIBSUF"));
  const vIbsMun = decimal(caminho(gIBS, "gIBSMunTot", "vIBSMun"));
  const vIbs = decimal(filho(gIBS, "vIBSTot"));
  const vCbs = decimal(filho(gCBS, "vCBS"));
  const base = decimal(filho(valores, "vBC"));

  const item: ItemDaReforma = {
    numero: 1,
    codigo: null,
    descricao: null,
    ncm: null,
    cst: codigo(filho(trib, "CST"), 3),
    cClassTrib: codigo(filho(trib, "cClassTrib"), 6),
    base,
    ibsUf: parcelaDaNfse(filho(valores, "uf"), "pIBSUF", "pRedAliqUF", "pAliqEfetUF", vIbsUf),
    ibsMun: parcelaDaNfse(filho(valores, "mun"), "pIBSMun", "pRedAliqMun", "pAliqEfetMun", vIbsMun),
    ibs: vIbs,
    cbs: parcelaDaNfse(filho(valores, "fed"), "pCBS", "pRedAliqCBS", "pAliqEfetCBS", vCbs),
    impostoSeletivo: null,
  };
  const localidade = {
    codigo: texto(filho(calculado, "cLocalidadeIncid")),
    nome: texto(filho(calculado, "xLocalidadeIncid"))?.slice(0, 150) ?? null,
  };

  return {
    versao: 1,
    documento: "NFSE",
    itens: [item],
    totais: {
      base,
      ibsUf: vIbsUf,
      ibsMun: vIbsMun,
      ibs: vIbs,
      cbs: vCbs,
      impostoSeletivo: null,
      creditoPresumidoIbs: decimal(caminho(gIBS, "gIBSCredPres", "vCredPresIBS")),
      creditoPresumidoCbs: decimal(caminho(gCBS, "gCBSCredPres", "vCredPresCBS")),
      totalComTributos: decimal(filho(tot, "vTotNF")),
    },
    nbs: nbs && nbs.length === 9 ? nbs : null,
    codigoTributacaoNacional: cTribNac && cTribNac.length === 6 ? cTribNac : null,
    localidadeIncidencia: localidade.codigo || localidade.nome ? localidade : null,
  };
}

// ─── Para o acervo ──────────────────────────────────────────────────────────

/** Decimal que cabe no `Decimal(12,2)` de `valorIbs`/`valorCbs`; o resto vira nulo. */
export function valorParaOAcervo(v: string | null | undefined): string | null {
  return v && /^\d{1,10}(\.\d{1,2})?$/.test(v) ? v : null;
}

/** Lê de volta o que foi gravado em `fiscal_documents.ibsCbs`; formato estranho vira `null`. */
export function reformaDaColuna(coluna: unknown): ReformaDaNota | null {
  if (!ehObjeto(coluna) || coluna.versao !== 1 || !Array.isArray(coluna.itens) || !ehObjeto(coluna.totais)) return null;
  return coluna as unknown as ReformaDaNota;
}

/**
 * O que completar numa nota que **já está no acervo** quando o mesmo XML sobe
 * de novo (decisão K9 do Kauan, 03/12/2026: a leitura vale daqui para frente,
 * e quem quer o detalhe de uma nota antiga sobe o XML outra vez — o Connect
 * não guarda o XML das notas). Só preenche o que está vazio: nunca muda um
 * total que já estava gravado. `null` quando não há nada a completar.
 */
export function completarComAReforma(
  existente: { ibsCbs: unknown; valorIbs: unknown; valorCbs: unknown },
  lida: { ibsCbs?: ReformaDaNota | null; valorIbs?: string | null; valorCbs?: string | null }
): { ibsCbs: ReformaDaNota; valorIbs?: string; valorCbs?: string } | null {
  if (!lida.ibsCbs || reformaDaColuna(existente.ibsCbs)) return null;
  return {
    ibsCbs: lida.ibsCbs,
    ...(existente.valorIbs == null && lida.valorIbs ? { valorIbs: lida.valorIbs } : {}),
    ...(existente.valorCbs == null && lida.valorCbs ? { valorCbs: lida.valorCbs } : {}),
  };
}

/** Os cClassTrib usados na nota, sem repetir, em ordem — o resumo da linha na ficha. */
export function classificacoesDaNota(r: ReformaDaNota): string[] {
  return [...new Set(r.itens.map((i) => i.cClassTrib).filter((c): c is string => !!c))].sort();
}
