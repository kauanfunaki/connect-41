/**
 * Os papéis de um contato numa empresa (06/12/2026, MEL-1141, alternativa A do
 * Kauan): "fulano, da empresa X, contato administrativo", como no Acessórias.
 * Um contato tem um ou mais papéis em cada empresa, gravados em
 * `ContactCompany.roles` como códigos separados por vírgula. Só regra, sem
 * Prisma: serve também aos componentes "use client".
 */

import type { GrupoDeCor } from "@/lib/aparencia/cores";

export const PAPEIS_DO_CONTATO = [
  { codigo: "administrativo", rotulo: "Administrativo" },
  { codigo: "financeiro", rotulo: "Financeiro" },
  { codigo: "socio", rotulo: "Sócio" },
  { codigo: "responsavel_legal", rotulo: "Responsável legal" },
  { codigo: "fiscal", rotulo: "Fiscal" },
  { codigo: "rh", rotulo: "RH" },
  { codigo: "recebe_guias", rotulo: "Recebe guias" },
  { codigo: "outro", rotulo: "Outro" },
] as const;

export type PapelDoContato = (typeof PAPEIS_DO_CONTATO)[number]["codigo"];

const CODIGOS = new Set<string>(PAPEIS_DO_CONTATO.map((p) => p.codigo));

export function ePapelDoContato(valor: string): valor is PapelDoContato {
  return CODIGOS.has(valor);
}

/** "administrativo,recebe_guias" → ["administrativo", "recebe_guias"], na ordem da lista e sem o que não é papel. */
export function lerPapeis(gravado: string | null | undefined): PapelDoContato[] {
  if (!gravado) return [];
  const marcados = new Set(gravado.split(",").map((p) => p.trim()));
  return PAPEIS_DO_CONTATO.map((p) => p.codigo).filter((c) => marcados.has(c));
}

/** A volta de `lerPapeis`: sem repetição, na ordem da lista, só códigos válidos. */
export function gravarPapeis(papeis: readonly string[]): string {
  return lerPapeis(papeis.join(",")).join(",");
}

export function rotuloDoPapel(codigo: string): string {
  return PAPEIS_DO_CONTATO.find((p) => p.codigo === codigo)?.rotulo ?? codigo;
}

/** O filtro de papel da lista casa com o código inteiro dentro da lista gravada. */
export function temOPapel(gravado: string | null | undefined, papel: string): boolean {
  return lerPapeis(gravado).includes(papel as PapelDoContato);
}

/**
 * A área de uso de cada papel (08/12/2026, Notion 07/12, ponto 7, tema 10A,
 * MEL-1187): a cor do ponto no selo neutro do papel, em Contatos. A cor é a da
 * área (`--c41-grupo-…`, como no menu e no portal), não uma cor nova por papel.
 * "Outro" fica sem área: ponto cinza.
 */
const AREA_DO_PAPEL: Record<PapelDoContato, GrupoDeCor | null> = {
  administrativo: "atendimento",
  financeiro: "financeiro",
  socio: "pessoas",
  responsavel_legal: "processos",
  fiscal: "fiscal",
  rh: "pessoas",
  recebe_guias: "fiscal",
  outro: null,
};

/** A cor CSS do ponto do papel: a da área de uso, ou o cinza apagado. */
export function corDoPapel(codigo: PapelDoContato): string {
  const area = AREA_DO_PAPEL[codigo];
  return area ? `var(--c41-grupo-${area})` : "var(--c41-fg-muted)";
}
