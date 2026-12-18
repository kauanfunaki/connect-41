// O que a Domínio já tem (passo 1, 18/12/2026, MIG-1085): a leitura do SPED de
// ICMS/IPI dela e do relatório de entradas dela, e a comparação com as nossas
// entradas. Porte de `dominio_sped.py`, `depara_contabil.comparar` e
// `ferramentas/carregar_entradas_dominio.py` do SPED Generator — lá o relatório
// de entradas entrava por script da TI; aqui os dois sobem pela tela. Puro:
// quem lê o arquivo e grava é o servidor.
//
// O SPED DELA É A PROVA EXATA: casa pela chave da NF-e e do CT-e. O RELATÓRIO
// DE ENTRADAS É A REDE DE BAIXO: não traz chave nem CNPJ do fornecedor, só
// número, série, data, valor, CFOP e o nome, então casa por número + série +
// valor. É mais fraco, e é o melhor que o arquivo permite. Ele só é consultado
// para o que o SPED não casou.

import { normalizeHeader } from "@/lib/csv";
import type { Entrada } from "./lancamentos";

export type TipoDoArquivoDaDominio = "sped" | "entradas";

/** Uma nota de entrada que a Domínio tem. Do SPED vem a chave; do relatório, não. */
export type DocumentoDaDominio = {
  chave: string;
  numero: string;
  serie: string;
  centavos: number;
  /** "AAAA-MM". */
  competencia: string;
  fornecedor: string;
  cfop: string;
  /** "AAAA-MM-DD", ou vazio. */
  data: string;
};

export type LeituraDaDominio =
  | { ok: true; cnpj: string; competencias: string[]; documentos: DocumentoDaDominio[] }
  | { ok: false; erro: string };

const DATA_DO_SPED = /^\d{8}$/;

/** "1234,56" (SPED) → centavos. */
function centavosDoSped(texto: string): number {
  const t = (texto ?? "").trim();
  if (!t) return 0;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** DDMMAAAA → AAAA-MM-DD. */
function dataDoSped(ddmmaaaa: string): string {
  const d = (ddmmaaaa ?? "").trim();
  return DATA_DO_SPED.test(d) ? `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}` : "";
}

const REGISTROS_LIDOS = ["|0000|", "|0150|", "|C100|", "|C190|", "|D100|", "|D190|", "|C990|", "|D990|"];

/**
 * As entradas de um EFD ICMS/IPI da Domínio: NF-e (C100) e CT-e do frete
 * tomado (D100) com indicador de operação 0. Uma passada, em fluxo: o arquivo
 * da matriz passa de um milhão de linhas, e o resto é pulado antes de partir a
 * linha. Recusa o EFD Contribuições (a data do 0000 fica noutro campo) e o
 * arquivo sem 0000: aceito com a obrigação errada, ele contradiria a
 * comparação em silêncio.
 */
export function lerSpedDaDominio(linhas: Iterable<string>): LeituraDaDominio {
  let cnpj = "";
  let competencia = "";
  const nomes = new Map<string, string>();
  const documentos = new Map<string, DocumentoDaDominio>();
  let atual: DocumentoDaDominio | null = null;
  for (const crua of linhas) {
    const bruta = crua.charCodeAt(0) === 0xfeff ? crua.slice(1) : crua;
    if (!REGISTROS_LIDOS.some((r) => bruta.startsWith(r))) continue;
    const c = bruta.replace(/\r?\n?$/, "").split("|");
    const reg = c[1];
    if (reg === "0000") {
      if (DATA_DO_SPED.test(c[4] ?? "")) {
        cnpj = (c[7] ?? "").replace(/\D/g, "");
        competencia = `${c[4].slice(4, 8)}-${c[4].slice(2, 4)}`;
      } else if (DATA_DO_SPED.test(c[6] ?? "")) {
        return { ok: false, erro: "Este arquivo é o EFD Contribuições. Envie o SPED de ICMS/IPI da Domínio." };
      } else {
        return { ok: false, erro: "O registro 0000 não tem a data do período. Confira se o arquivo é um SPED e se não veio cortado." };
      }
      continue;
    }
    if (!competencia) return { ok: false, erro: "O arquivo não começa pelo registro 0000. Confira se é o SPED de ICMS/IPI da Domínio." };
    if (reg === "0150") {
      nomes.set(c[2] ?? "", (c[3] ?? "").trim());
      continue;
    }
    if (reg === "C100" || reg === "D100") {
      atual = null;
      if ((c[2] ?? "") !== "0") continue;
      const nfe = reg === "C100";
      const numero = (nfe ? c[8] : c[9]) ?? "";
      const chave = ((nfe ? c[9] : c[10]) ?? "").trim() || `sem-chave:${c[4] ?? ""}:${numero}`;
      atual = {
        chave, numero, serie: (c[7] ?? "").trim(),
        centavos: centavosDoSped((nfe ? c[12] : c[15]) ?? ""),
        competencia, fornecedor: nomes.get(c[4] ?? "") ?? "", cfop: "",
        data: dataDoSped((nfe ? c[10] : c[11]) ?? ""),
      };
      if (!documentos.has(chave)) documentos.set(chave, atual);
      else atual = null;
      continue;
    }
    if ((reg === "C190" || reg === "D190") && atual && !atual.cfop) {
      atual.cfop = (c[3] ?? "").trim();
      continue;
    }
    if (reg === "C990" || reg === "D990") atual = null;
  }
  if (!competencia) return { ok: false, erro: "O arquivo não tem o registro 0000. Confira se é o SPED de ICMS/IPI da Domínio." };
  if (cnpj.length !== 14) return { ok: false, erro: "O CNPJ do registro 0000 não tem 14 dígitos: sem ele não dá para dizer de qual estabelecimento é o arquivo." };
  return { ok: true, cnpj, competencias: [competencia], documentos: [...documentos.values()] };
}

// Os rótulos do cabeçalho do relatório "Acompanhamento de entradas". As colunas
// vêm intercaladas com colunas vazias (células mescladas na exportação), então
// a posição sai do rótulo.
const ROTULOS_DO_RELATORIO = { data: "data", numero: "nota", serie: "serie", cfop: "cfop", fornecedor: "fornecedor", valor: "valorcontabil" } as const;

/** "1.234,56", "1234,56", "1234.56" ou o número que a planilha devolve → centavos. */
export function centavosDaCelula(texto: string): number | null {
  const t = (texto ?? "").trim().replace(/^R\$\s*/, "");
  if (!t) return null;
  const normal = /,\d{1,2}$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  const n = Number(normal);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** "DD/MM/AAAA" ou "AAAA-MM-DD" → "AAAA-MM-DD", ou vazio. */
function dataDaCelula(texto: string): string {
  const t = (texto ?? "").trim();
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : "";
}

/**
 * O relatório de entradas da Domínio, já em linhas (a planilha salva como
 * .xlsx ou .csv). O CNPJ do estabelecimento sai de dentro do arquivo (a linha
 * "CNPJ:"), nunca do nome: carregar as entradas de uma filial no CNPJ de outra
 * deixaria duplicar numa e esconder nota legítima na outra.
 */
export function lerRelatorioDeEntradas(linhas: readonly (readonly string[])[]): LeituraDaDominio {
  let cnpj = "";
  let cabecalho: { linha: number; colunas: Record<keyof typeof ROTULOS_DO_RELATORIO, number> } | null = null;
  for (let r = 0; r < Math.min(40, linhas.length) && !cabecalho; r++) {
    const celulas = linhas[r].map((c) => String(c ?? "").trim());
    if (!cnpj) {
      const i = celulas.findIndex((v) => normalizeHeader(v).startsWith("cnpj"));
      if (i >= 0) {
        const junto = celulas[i].replace(/\D/g, "");
        cnpj = junto.length === 14 ? junto : (celulas.slice(i + 1).map((v) => v.replace(/\D/g, "")).find((v) => v.length > 0) ?? "");
      }
    }
    const normal = celulas.map(normalizeHeader);
    const colunas = Object.fromEntries(Object.entries(ROTULOS_DO_RELATORIO).map(([campo, rotulo]) => [campo, normal.indexOf(rotulo)])) as Record<keyof typeof ROTULOS_DO_RELATORIO, number>;
    if (Object.values(colunas).every((i) => i >= 0)) cabecalho = { linha: r, colunas };
  }
  if (!cabecalho) return { ok: false, erro: "Não achei a linha com as colunas Data, Nota, Série, CFOP, Fornecedor e Valor Contábil. É mesmo o relatório de entradas da Domínio?" };
  if (cnpj.length !== 14) return { ok: false, erro: "Não achei o CNPJ do estabelecimento no alto do relatório. Sem ele as entradas poderiam ir para a filial errada." };
  const { colunas } = cabecalho;
  const documentos: DocumentoDaDominio[] = [];
  for (const linha of linhas.slice(cabecalho.linha + 1)) {
    const cel = (i: number) => String(linha[i] ?? "").trim();
    const numero = cel(colunas.numero).replace(/\.0+$/, "");
    if (!/\d/.test(numero)) continue;
    const centavos = centavosDaCelula(cel(colunas.valor));
    const data = dataDaCelula(cel(colunas.data));
    if (centavos === null || !data) continue;
    documentos.push({
      chave: "", numero, serie: cel(colunas.serie).replace(/\.0+$/, ""), centavos, competencia: data.slice(0, 7),
      fornecedor: cel(colunas.fornecedor).slice(0, 180), cfop: cel(colunas.cfop).replace(/\D/g, "").slice(0, 4), data,
    });
  }
  if (!documentos.length) return { ok: false, erro: "O relatório não tem nenhuma nota com data e valor." };
  return { ok: true, cnpj, competencias: [...new Set(documentos.map((d) => d.competencia))].sort(), documentos };
}

/** Só os dígitos, sem zero à esquerda: "000123" e "123" são a mesma nota, e série vazia é a "0". */
export function numeroSemZeros(texto: string): string {
  return (texto ?? "").replace(/\D/g, "").replace(/^0+/, "") || "0";
}

/** A chave do relatório de entradas: número, série e valor. */
export function chaveDoRelatorio(numero: string, serie: string, centavos: number): string {
  return `${numeroSemZeros(numero)}|${numeroSemZeros(serie)}|${centavos}`;
}

export type OrigemNaDominio = "sped" | "relatorio";

export type ComparacaoComADominio = {
  /** As nossas entradas que ela já tem, e por qual arquivo. */
  origem: Record<string, OrigemNaDominio>;
  /** As notas do SPED dela que nós não temos — "investigar". */
  soDominio: DocumentoDaDominio[];
};

/**
 * A diferença: primeiro pela chave do SPED dela, depois, para o que sobrou,
 * por número + série + valor no relatório de entradas. A nota do relatório
 * casa uma vez só: duas nossas com o mesmo número, série e valor não somem
 * as duas por causa de uma linha dela.
 */
export function compararComADominio(entradas: readonly Entrada[], doSped: readonly DocumentoDaDominio[], doRelatorio: readonly DocumentoDaDominio[]): ComparacaoComADominio {
  const chavesDela = new Set(doSped.map((d) => d.chave));
  const nossas = new Set(entradas.map((e) => e.chave));
  const noRelatorio = new Map<string, number>();
  for (const d of doRelatorio) {
    const k = chaveDoRelatorio(d.numero, d.serie, d.centavos);
    noRelatorio.set(k, (noRelatorio.get(k) ?? 0) + 1);
  }
  const origem: Record<string, OrigemNaDominio> = {};
  for (const e of entradas) {
    if (chavesDela.has(e.chave)) {
      origem[e.chave] = "sped";
      continue;
    }
    const k = chaveDoRelatorio(e.numero, e.serie, e.centavos);
    const restam = noRelatorio.get(k) ?? 0;
    if (restam > 0) {
      origem[e.chave] = "relatorio";
      noRelatorio.set(k, restam - 1);
    }
  }
  return { origem, soDominio: doSped.filter((d) => !nossas.has(d.chave)) };
}

/**
 * O mês pode ir no lote sem duplicar? Com "sobe também" ligado, sempre (tudo
 * sobe, nada é retido). Senão, só com alguma rede contra a duplicidade: o SPED
 * dela do mês ou o relatório de entradas do estabelecimento. O relatório é a
 * lista completa do que ela tem — mês sem linha nele é mês em que ela não
 * lançou nada —, então vale para qualquer mês, não só os que ele cobre.
 */
export function mesConferivel(r: { incluirOQueADominioTem: boolean; temSpedDoMes: boolean; temRelatorio: boolean }): boolean {
  return r.incluirOQueADominioTem || r.temSpedDoMes || r.temRelatorio;
}

/** A conta do passo 1, em documentos. Fecha por construção; a tela mostra o selo. */
export type ContaDoMes = {
  entradas: number;
  naDominioPeloSped: number;
  naDominioPeloRelatorio: number;
  vaoSubir: number;
  naoVaoSubir: number;
  fornecedoresSemDePara: number;
  fora: number;
  /** Com "sobe também", o que ela tem é só informação e não sai da conta. */
  incluirOQueADominioTem: boolean;
};

export function contaFecha(c: ContaDoMes): boolean {
  const jaNaDominio = c.incluirOQueADominioTem ? 0 : c.naDominioPeloSped + c.naDominioPeloRelatorio;
  return c.entradas === jaNaDominio + c.vaoSubir + c.naoVaoSubir + c.fora;
}
