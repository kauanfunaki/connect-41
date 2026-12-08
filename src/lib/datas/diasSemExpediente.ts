// Os dias sem expediente do escritório (07/12/2026, FUN-1192, Notion 07/12
// ponto 15). Puro, sem banco: `src/lib/feriados.ts` lê o cadastro de
// /admin/feriados e passa para cá.
//
// O cadastro guarda quatro tipos de dia:
//   - FERIADO: estadual, municipal — feriado oficial, como sempre foi;
//   - SEM_EXPEDIENTE: ponte ou outro dia em que o escritório não abre;
//   - TROCA: o escritório trabalha num feriado e folga noutro dia (o feriado
//     cai na terça, a folga é na segunda);
//   - FERIAS_COLETIVAS: um intervalo de datas.
//
// Daí saem dois calendários:
//   - os **feriados oficiais** (nacionais + FERIADO): a data legal da
//     obrigação e o vencimento bancário. O escritório fechar não muda o dia em
//     que o governo ou o banco cobram;
//   - os **dias sem expediente** (os oficiais + SEM_EXPEDIENTE + a folga da
//     TROCA + FERIAS_COLETIVAS, menos o feriado trabalhado na TROCA): tudo o
//     que conta dia de trabalho da equipe — prazos em dias úteis, agenda,
//     prazo interno, SLA do chamado, sequência da Academia.

import { ehFimDeSemana, somarDias } from "./calendario";

export const TIPOS_DO_DIA = ["FERIADO", "SEM_EXPEDIENTE", "TROCA", "FERIAS_COLETIVAS"] as const;
export type TipoDoDia = (typeof TIPOS_DO_DIA)[number];

export const ROTULO_DO_TIPO: Record<TipoDoDia, string> = {
  FERIADO: "Feriado",
  SEM_EXPEDIENTE: "Sem expediente",
  TROCA: "Troca de feriado",
  FERIAS_COLETIVAS: "Férias coletivas",
};

/** Férias coletivas de até 30 dias por cadastro (a CLT divide em períodos de no máximo 30). */
export const MAXIMO_DE_FERIAS_COLETIVAS = 30;

export type DiaDoCadastro = {
  /** "AAAA-MM-DD"; nas férias coletivas, o primeiro dia. */
  data: string;
  nome: string;
  tipo: TipoDoDia;
  /** FERIAS_COLETIVAS: o último dia. */
  fim: string | null;
  /** TROCA: o feriado em que o escritório trabalha. */
  feriadoTrabalhado: string | null;
};

export function lerTipoDoDia(valor: unknown): TipoDoDia {
  return (TIPOS_DO_DIA as readonly unknown[]).includes(valor) ? (valor as TipoDoDia) : "FERIADO";
}

/** Os dias de `inicio` a `fim`, inclusive. */
export function diasDoIntervalo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  for (let d = inicio; d <= fim && dias.length <= 366; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/** Os feriados oficiais: os nacionais e os FERIADO do cadastro. Na data que é nacional, fica o nome do nacional. */
export function feriadosOficiais(cadastro: readonly DiaDoCadastro[], nacionais: ReadonlyMap<string, string>): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const d of cadastro) if (d.tipo === "FERIADO") mapa.set(d.data, d.nome);
  for (const [data, nome] of nacionais) mapa.set(data, nome);
  return mapa;
}

/**
 * Os dias sem expediente do escritório: os oficiais, mais os dias que o
 * escritório não abre, menos os feriados que ele trabalha por troca. O nome do
 * feriado vence o do dia do escritório na mesma data.
 */
export function diasSemExpediente(cadastro: readonly DiaDoCadastro[], nacionais: ReadonlyMap<string, string>): Map<string, string> {
  const mapa = feriadosOficiais(cadastro, nacionais);
  for (const d of cadastro) {
    if (d.tipo === "FERIADO") continue;
    const dias = d.tipo === "FERIAS_COLETIVAS" && d.fim ? diasDoIntervalo(d.data, d.fim) : [d.data];
    for (const dia of dias) if (!mapa.has(dia)) mapa.set(dia, d.nome);
  }
  for (const d of cadastro) if (d.tipo === "TROCA" && d.feriadoTrabalhado) mapa.delete(d.feriadoTrabalhado);
  return mapa;
}

/** Tudo o que o calendário do campo de data marca: os dias sem expediente e os feriados oficiais (o trabalhado por troca também). */
export function diasMarcados(cadastro: readonly DiaDoCadastro[], nacionais: ReadonlyMap<string, string>): Map<string, string> {
  const mapa = diasSemExpediente(cadastro, nacionais);
  for (const [data, nome] of feriadosOficiais(cadastro, nacionais)) if (!mapa.has(data)) mapa.set(data, nome);
  return mapa;
}

export type EntradaDoDia = {
  tipo: unknown;
  data: string | null | undefined;
  nome: string | null | undefined;
  fim?: string | null;
  feriadoTrabalhado?: string | null;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Confere o que veio do formulário. `feriadoOficial(dia)` diz o nome do
 * feriado oficial no dia (nacional ou cadastrado), ou null.
 */
export function validarDiaDoCadastro(
  entrada: EntradaDoDia,
  feriadoOficial: (dia: string) => string | null,
): { erro: string } | { dia: DiaDoCadastro } {
  const tipo = lerTipoDoDia(entrada.tipo);
  const data = entrada.data?.trim() ?? "";
  const nome = entrada.nome?.trim() ?? "";
  if (!ISO.test(data)) return { erro: tipo === "FERIAS_COLETIVAS" ? "Informe o primeiro dia das férias coletivas." : "Informe a data." };
  if (!nome) return { erro: "Informe o nome." };
  if (nome.length > 120) return { erro: "O nome passa de 120 caracteres." };

  const oficial = feriadoOficial(data);
  if (tipo === "FERIADO") {
    if (oficial) return { erro: `Esse dia já é feriado (${oficial}).` };
    return { dia: { data, nome, tipo, fim: null, feriadoTrabalhado: null } };
  }
  if (tipo === "FERIAS_COLETIVAS") {
    const fim = entrada.fim?.trim() ?? "";
    if (!ISO.test(fim)) return { erro: "Informe o último dia das férias coletivas." };
    if (fim < data) return { erro: "O último dia vem antes do primeiro." };
    if (diasDoIntervalo(data, fim).length > MAXIMO_DE_FERIAS_COLETIVAS) {
      return { erro: `Férias coletivas de até ${MAXIMO_DE_FERIAS_COLETIVAS} dias por cadastro; para mais, cadastre outro período.` };
    }
    return { dia: { data, nome, tipo, fim, feriadoTrabalhado: null } };
  }
  // SEM_EXPEDIENTE e TROCA: um dia que seria de trabalho.
  if (ehFimDeSemana(data)) return { erro: "Esse dia já é fim de semana." };
  if (oficial) return { erro: `Esse dia já é feriado (${oficial}).` };
  if (tipo === "SEM_EXPEDIENTE") return { dia: { data, nome, tipo, fim: null, feriadoTrabalhado: null } };

  const trabalhado = entrada.feriadoTrabalhado?.trim() ?? "";
  if (!ISO.test(trabalhado)) return { erro: "Informe o feriado em que o escritório vai trabalhar." };
  if (!feriadoOficial(trabalhado)) return { erro: "A data trabalhada precisa ser um feriado." };
  return { dia: { data, nome, tipo, fim: null, feriadoTrabalhado: trabalhado } };
}

/** O que a lista de /admin/feriados diz embaixo do nome. */
export function detalheDoDia(d: Pick<DiaDoCadastro, "tipo" | "fim" | "feriadoTrabalhado">, dataBR: (iso: string) => string): string | null {
  if (d.tipo === "FERIAS_COLETIVAS" && d.fim) return `Até ${dataBR(d.fim)}`;
  if (d.tipo === "TROCA" && d.feriadoTrabalhado) return `No lugar do feriado de ${dataBR(d.feriadoTrabalhado)}, que terá expediente`;
  return null;
}
