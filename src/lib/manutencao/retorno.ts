// O retorno de quem usa uma tela em teste (04/12/2026, FUN-1038) — as regras,
// sem banco. O "Contar o que achou" da faixa vira um item do Controle interno:
// "Algo deu errado" é Bug, "Tenho uma sugestão" é Melhoria. Aqui mora o que o
// item leva (título e descrição) e o que o formulário aceita; quem grava é
// src/app/(app)/manutencao/retorno-actions.ts.

import { formatInstantDateTime } from "@/lib/format";

export const TIPOS_DE_RETORNO = {
  problema: { rotulo: "Algo deu errado", tipo: "BUG" },
  sugestao: { rotulo: "Tenho uma sugestão", tipo: "IMPROVEMENT" },
} as const;
export type TipoDeRetorno = keyof typeof TIPOS_DE_RETORNO;

export function lerTipoDeRetorno(valor: unknown): TipoDeRetorno | null {
  return valor === "problema" || valor === "sugestao" ? valor : null;
}

/** O texto do retorno: curto, para a pessoa não desistir no meio. */
export const TEXTO_MAXIMO_DO_RETORNO = 2000;

/** A imagem da tela: até 8 MB (a ação de servidor aceita 10 MB com o envelope). */
export const IMAGEM_MAXIMA_DO_RETORNO_MB = 8;
export const FORMATOS_DA_IMAGEM_DO_RETORNO = ".png,.jpg,.jpeg,.webp";

/** O começo do texto que entra no título: até aqui, cortado na palavra. */
const COMECO_NO_TITULO = 80;
/** O título do item cabe em 200 (a coluna do Controle interno). */
const TITULO_MAXIMO = 200;

/** O texto numa linha só, sem espaço sobrando. */
const emUmaLinha = (texto: string) => texto.replace(/\s+/g, " ").trim();

function cortar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  const corte = texto.slice(0, limite - 1);
  const espaco = corte.lastIndexOf(" ");
  return `${(espaco > limite / 2 ? corte.slice(0, espaco) : corte).trimEnd()}…`;
}

export type DadosDoRetorno = {
  tipo: TipoDeRetorno;
  texto: string;
  /** O nome da tela, como no menu. */
  tela: string;
  /** O endereço em que a pessoa estava: caminho e busca. */
  endereco: string;
  quem: { nome: string; setores: string[] };
  quando: Date;
  /** O aviso da faixa, se a Tech escreveu um. */
  aviso?: string | null;
};

/** "Em teste · Conciliação bancária: O saldo ficou acima do extrato…" */
export function tituloDoRetorno(d: Pick<DadosDoRetorno, "tela" | "texto">): string {
  const prefixo = `Em teste · ${d.tela}: `;
  const espaco = Math.min(COMECO_NO_TITULO, TITULO_MAXIMO - prefixo.length);
  return cortar(`${prefixo}${cortar(emUmaLinha(d.texto), Math.max(espaco, 20))}`, TITULO_MAXIMO);
}

/**
 * A descrição do item: o texto da pessoa, inteiro, e de onde veio — a tela, o
 * endereço, quem mandou (nome e setor) e quando, no horário de São Paulo.
 */
export function descricaoDoRetorno(d: DadosDoRetorno): string {
  const setores = d.quem.setores.length ? d.quem.setores.join(", ") : "sem setor";
  const linhas = [
    d.texto.trim(),
    "",
    "---",
    `Retorno de tela em teste: ${TIPOS_DE_RETORNO[d.tipo].rotulo}.`,
    `Tela: ${d.tela}`,
    `Endereço: ${d.endereco}`,
    `Quem mandou: ${d.quem.nome} (${setores})`,
    `Quando: ${formatInstantDateTime(d.quando)}`,
  ];
  if (d.aviso?.trim()) linhas.push(`Aviso da faixa: ${emUmaLinha(d.aviso)}`);
  return linhas.join("\n");
}

/** O id curto do item ("BUG-123") a partir do endereço curto dele (/controle-interno/bug-123). */
export function idCurtoDoEndereco(endereco: string): string {
  return (endereco.split("/").pop() ?? "").toUpperCase();
}

/**
 * O endereço que a página mandou, conferido: caminho que começa em "/" (e não
 * "//", outro site), sem quebra de linha, até 500 caracteres. Fora disso, `null`.
 */
export function lerEnderecoDoRetorno(valor: unknown): { caminho: string; endereco: string } | null {
  if (typeof valor !== "string" || valor.length > 500 || !valor.startsWith("/") || valor.startsWith("//") || /[\r\n]/.test(valor)) return null;
  const caminho = valor.split(/[?#]/)[0];
  return { caminho, endereco: valor };
}
