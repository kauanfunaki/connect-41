// "Conferir uma lista de chaves" em Documentos fiscais (04/12/2026, MIG-1056,
// fase 4, desenho A). A conferência do SPED Generator trazida para o acervo do
// Connect: tira as chaves de 44 dígitos de qualquer texto (o retorno da SEFAZ,
// uma coluna do Excel, um XML), confere o dígito verificador e diz, de cada
// uma, se o acervo tem a nota.
//
// Puro: a extração, o dígito, a situação e o resumo. A leitura do banco fica em
// `chavesServidor.ts`.

/** Quantas chaves uma conferência leva. */
export const LIMITE_DE_CHAVES = 20_000;

export const SITUACOES_DA_CHAVE = ["no_sistema", "so_catalogo", "nao_encontrada", "chave_invalida"] as const;
export type SituacaoDaChave = (typeof SITUACOES_DA_CHAVE)[number];

export const ROTULO_DA_SITUACAO: Record<SituacaoDaChave, string> = {
  no_sistema: "No sistema",
  so_catalogo: "Só no catálogo",
  nao_encontrada: "Não encontrada",
  chave_invalida: "Chave inválida",
};

const MODELOS: Record<string, string> = { "55": "NF-e", "65": "NFC-e", "57": "CT-e", "67": "CT-e OS" };

const CHAVE = /(?<!\d)(\d{44})(?!\d)/g;
const SEPARADOR_ENTRE_DIGITOS = /(?<=\d)[ .\-/]+(?=\d)/g;

/**
 * As chaves de 44 dígitos do texto, sem repetir, na ordem em que aparecem.
 * Espaço, ponto, hífen e barra entre dígitos caem antes (a chave formatada em
 * blocos), linha por linha: duas linhas nunca viram uma chave só.
 */
export function extrairChaves(texto: string): string[] {
  const vistas = new Set<string>();
  for (const linha of texto.split(/\r\n|\r|\n/)) {
    for (const m of linha.replace(SEPARADOR_ENTRE_DIGITOS, "").matchAll(CHAVE)) vistas.add(m[1]);
  }
  return [...vistas];
}

/** O dígito verificador da chave (módulo 11, pesos 2 a 9 da direita para a esquerda). */
export function chaveValida(chave: string): boolean {
  if (!/^\d{44}$/.test(chave)) return false;
  let soma = 0;
  for (let i = 0; i < 43; i++) soma += Number(chave[42 - i]) * (2 + (i % 8));
  const resto = soma % 11;
  return Number(chave[43]) === (resto < 2 ? 0 : 11 - resto);
}

/** O que a chave diz sozinha: modelo, mês de emissão, emitente, série e número. */
export function partesDaChave(chave: string) {
  return {
    modelo: MODELOS[chave.slice(20, 22)] ?? chave.slice(20, 22),
    emissao: `${chave.slice(4, 6)}/20${chave.slice(2, 4)}`,
    cnpjEmitente: chave.slice(6, 20),
    serie: String(Number(chave.slice(22, 25))),
    numero: String(Number(chave.slice(25, 34))),
  };
}

/**
 * A nota do acervo tem o XML? A que veio do motor com o XML guardado
 * (`renderizavel`) e a que entrou pela Entrada de XML (o Connect leu o XML
 * inteiro, mas não o guarda). A do índice sem XML e a do Omie, não.
 */
export function temXmlNoAcervo(d: { origin: "SPED" | "UPLOAD" | "OMIE"; renderizavel: boolean }): boolean {
  return d.origin === "UPLOAD" || (d.origin === "SPED" && d.renderizavel);
}

/** O que o acervo tem de uma chave: a nota, e se o XML dela está guardado. */
export type AchadoNoAcervo = { comXml: boolean; cancelada: boolean; emitente: string };

/**
 * A situação de uma chave: `no_sistema` (a nota está no acervo e o XML foi lido
 * ou está guardado), `so_catalogo` (o acervo sabe que a nota existe, mas sem o
 * XML), `nao_encontrada` ou `chave_invalida` (o dígito não fecha: digitação ou
 * leitura de imagem, vale dizer isso antes de dizer "não temos").
 */
export function situacaoDaChave(chave: string, achado: AchadoNoAcervo | undefined): SituacaoDaChave {
  if (!chaveValida(chave)) return "chave_invalida";
  if (!achado) return "nao_encontrada";
  return achado.comXml ? "no_sistema" : "so_catalogo";
}

export type LinhaDaConferencia = ReturnType<typeof partesDaChave> & {
  chave: string;
  situacao: SituacaoDaChave;
  emitente: string;
  cancelada: boolean;
};

export type FaltantePorEmitente = { cnpjEmitente: string; emitente: string; emissao: string; modelo: string; quantidade: number; doGrupo: boolean };

export type ResultadoDaConferencia = {
  total: number;
  contagem: Record<SituacaoDaChave, number>;
  canceladas: number;
  /** As não encontradas juntas por emitente, mês e modelo: numa linha, que 80 mil "faltantes" são CT-e de um mês de um CNPJ de fora. */
  faltantes: FaltantePorEmitente[];
  linhas: LinhaDaConferencia[];
};

/**
 * O resultado da conferência. `raizesDoGrupo` são as raízes de CNPJ da empresa
 * (matriz e filiais): a não encontrada emitida por elas é nota da própria
 * empresa, que tinha de estar aqui; a de fora pode ser nota de terceiro que
 * nunca veio. `nomes` dá o nome do emitente que é empresa do escritório.
 */
export function resumirConferencia(chaves: readonly string[], achados: ReadonlyMap<string, AchadoNoAcervo>, raizesDoGrupo: ReadonlySet<string>, nomes: ReadonlyMap<string, string> = new Map()): ResultadoDaConferencia {
  const contagem: Record<SituacaoDaChave, number> = { no_sistema: 0, so_catalogo: 0, nao_encontrada: 0, chave_invalida: 0 };
  const linhas: LinhaDaConferencia[] = [];
  const grupos = new Map<string, FaltantePorEmitente>();
  let canceladas = 0;
  for (const chave of chaves) {
    const achado = achados.get(chave);
    const situacao = situacaoDaChave(chave, achado);
    const partes = partesDaChave(chave);
    const emitente = achado?.emitente || nomes.get(partes.cnpjEmitente) || "";
    contagem[situacao] += 1;
    if (achado?.cancelada) canceladas += 1;
    linhas.push({ chave, situacao, ...partes, emitente, cancelada: !!achado?.cancelada });
    if (situacao !== "nao_encontrada") continue;
    const k = `${partes.cnpjEmitente}|${partes.emissao}|${partes.modelo}`;
    const g = grupos.get(k);
    if (g) g.quantidade += 1;
    else grupos.set(k, { cnpjEmitente: partes.cnpjEmitente, emitente, emissao: partes.emissao, modelo: partes.modelo, quantidade: 1, doGrupo: raizesDoGrupo.has(partes.cnpjEmitente.slice(0, 8)) });
  }
  const faltantes = [...grupos.values()].sort((a, b) => b.quantidade - a.quantidade || a.cnpjEmitente.localeCompare(b.cnpjEmitente) || a.emissao.localeCompare(b.emissao));
  return { total: linhas.length, contagem, canceladas, faltantes, linhas };
}

/**
 * O CSV do resultado: `;`, BOM e a chave como `="…"`, para o Excel não a virar
 * notação científica (o mesmo formato do SPED Generator).
 */
export function csvDaConferencia(linhas: readonly LinhaDaConferencia[]): string {
  const campo = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const corpo = linhas.map((l) => [`="${l.chave}"`, ROTULO_DA_SITUACAO[l.situacao], l.modelo, l.emissao, l.cnpjEmitente, campo(l.emitente), l.serie, l.numero, l.cancelada ? "sim" : ""].join(";"));
  return `﻿${["chave;situacao;modelo;emissao;cnpj_emitente;emitente;serie;numero;cancelada", ...corpo].join("\r\n")}`;
}
