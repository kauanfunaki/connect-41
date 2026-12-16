// "Avisar a diretoria" (02/12/2026, funcionalidade-989, CHA-22 do Societário).
// Decisão do Kauan: no comentário do cartão do processo, o Societário marca o
// que os sócios precisam saber (uma intercorrência que mexe no prazo); os
// comentários marcados entram num resumo único por dia útil, por sócio, e numa
// visão "Para a diretoria" na Gestão. Sem assinatura por processo.
//
// O canal (02/12/2026, decisão do Kauan): e-mail, pelo SMTP do escritório, uma
// vez por dia útil no fim da tarde, para quem está em "Quem recebe". O envio
// mora em paraDiretoriaServidor.ts (`enviarResumoDaDiretoria`).
//
// Desde 16/12/2026 (MEL-1370, pedido do Kauan): em qualquer tarefa do quadro, e
// quem comenta escolhe quem recebe, entre os de "Quem recebe". O resumo sai por
// pessoa, só com o que é para ela.
//
// Regra pura, sem banco.

export type AvisoDoResumo = {
  processoNumero: number | null;
  /** "Constituição · Padaria Bom Grão". */
  processoTitulo: string;
  comentario: string;
  autor: string;
  quando: Date;
  /** O caminho do processo (ou do cartão, sem processo), relativo. */
  href: string;
};

export type ResumoDaDiretoria = {
  assunto: string;
  texto: string;
  html: string;
  /** Quantas tarefas e processos: um grupo por cartão. */
  processos: number;
  avisos: number;
};

/** A visão na Gestão que o resumo linka. */
export const CAMINHO_DA_VISAO = "/gestao/diretoria";

/** O comentário como texto corrido: os links do Markdown viram só o nome. */
export function textoDoComentario(conteudo: string): string {
  const t = conteudo
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > 600 ? `${t.slice(0, 599)}…` : t;
}

/** Os ids de quem recebe, como ficaram gravados; o que não for texto sai. */
export function lerDiretoria(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 191))];
}

/**
 * Quem recebe um aviso (16/12/2026, MEL-1370): os escolhidos no comentário, só
 * entre os que ainda estão em "Quem recebe". Sem escolha gravada (os avisos de
 * antes), todos.
 */
export function quemRecebe(destinatarios: unknown, diretoria: readonly string[]): string[] {
  if (destinatarios === null || destinatarios === undefined) return [...diretoria];
  const escolhidos = new Set(lerDiretoria(destinatarios));
  return diretoria.filter((id) => escolhidos.has(id));
}

type AvisoPendente = { destinatarios: unknown; resumidoPara: unknown };

/** Os avisos que faltam mandar a esta pessoa. */
export function pendentesDaPessoa<T extends AvisoPendente>(avisos: readonly T[], pessoa: string, diretoria: readonly string[]): T[] {
  return avisos.filter((a) => quemRecebe(a.destinatarios, diretoria).includes(pessoa) && !lerDiretoria(a.resumidoPara).includes(pessoa));
}

/** Todos os que recebem o aviso já receberam? Sem ninguém para receber, ainda não. */
export function avisoCompleto(a: AvisoPendente, diretoria: readonly string[]): boolean {
  const para = quemRecebe(a.destinatarios, diretoria);
  const ja = new Set(lerDiretoria(a.resumidoPara));
  return para.length > 0 && para.every((id) => ja.has(id));
}

/**
 * A escolha do formulário do comentário: `null` grava "todos" (ninguém
 * configurado em "Quem recebe", ou tela antiga sem o campo); lista vazia é
 * recusa — marcou "Avisar" e não escolheu ninguém.
 */
export function destinatariosDoFormulario(pedidos: readonly unknown[] | null, diretoria: readonly string[]): string[] | null {
  if (diretoria.length === 0 || pedidos === null) return null;
  const pedidosSet = new Set(pedidos);
  return diretoria.filter((id) => pedidosSet.has(id));
}

/** Segunda a sexta (os feriados ficam com a jornada do escritório, decisão 23). */
export function ehDiaUtil(dia: Date): boolean {
  const d = dia.getUTCDay();
  return d >= 1 && d <= 5;
}

/** Hora de Brasília a partir da qual o resumo do dia sai: o fim da tarde. */
export const HORA_DO_RESUMO = 17;

/** É hora do resumo: dia útil (pelo dia de Brasília, "2026-12-02") e a partir das 17h. */
export function ehHoraDoResumo(dateKey: string, hora: number): boolean {
  return hora >= HORA_DO_RESUMO && ehDiaUtil(new Date(`${dateKey}T12:00:00Z`));
}

/** O dia do assunto do e-mail, "02/12/2026", a partir de "2026-12-02". */
export function diaDoResumo(dateKey: string): string {
  const [ano, mes, dia] = dateKey.split("-");
  return `${dia}/${mes}/${ano}`;
}

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Agrupa por processo, na ordem do primeiro aviso de cada um. */
export function agruparPorProcesso<T extends AvisoDoResumo>(avisos: readonly T[]): { href: string; titulo: string; numero: number | null; avisos: T[] }[] {
  const grupos = new Map<string, { href: string; titulo: string; numero: number | null; avisos: T[] }>();
  for (const a of [...avisos].sort((x, y) => x.quando.getTime() - y.quando.getTime())) {
    const g = grupos.get(a.href) ?? { href: a.href, titulo: a.processoTitulo, numero: a.processoNumero, avisos: [] };
    g.avisos.push(a);
    grupos.set(a.href, g);
  }
  return [...grupos.values()];
}

/**
 * O resumo do dia: um bloco por processo, com os comentários marcados desde o
 * último resumo. Sem aviso, não há resumo (dia sem comentário marcado não
 * manda nada). `baseUrl` faz os links absolutos, para o e-mail.
 */
export function montarResumoDaDiretoria(avisos: readonly AvisoDoResumo[], dia: string, baseUrl: string): ResumoDaDiretoria | null {
  if (avisos.length === 0) return null;
  const grupos = agruparPorProcesso(avisos);
  const base = baseUrl.replace(/\/+$/, "");
  const nomeDoGrupo = (g: (typeof grupos)[number]) => (g.numero != null ? `Processo nº ${g.numero} — ${g.titulo}` : g.titulo);
  // Qualquer tarefa do quadro desde 16/12/2026 (MEL-1370): o assunto conta comentários, não processos.
  const assunto = `Para a diretoria · ${dia} · ${avisos.length} ${avisos.length === 1 ? "comentário" : "comentários"}`;

  const texto = [
    `Comentários marcados para a diretoria (${dia}).`,
    "",
    ...grupos.flatMap((g) => [
      nomeDoGrupo(g),
      ...g.avisos.map((a) => `- ${HORA.format(a.quando)} · ${a.autor}: ${a.comentario}`),
      `  ${base}${g.href}`,
      "",
    ]),
    `Tudo na Gestão: ${base}${CAMINHO_DA_VISAO}`,
  ].join("\n");

  const html = [
    `<p>Comentários marcados para a diretoria (${escapar(dia)}).</p>`,
    ...grupos.map(
      (g) =>
        `<h3 style="margin:16px 0 4px"><a href="${escapar(base + g.href)}">${escapar(nomeDoGrupo(g))}</a></h3><ul>${g.avisos
          .map((a) => `<li>${escapar(HORA.format(a.quando))} · <b>${escapar(a.autor)}</b>: ${escapar(a.comentario)}</li>`)
          .join("")}</ul>`,
    ),
    `<p><a href="${escapar(base + CAMINHO_DA_VISAO)}">Ver tudo na Gestão</a></p>`,
  ].join("");

  return { assunto, texto, html, processos: grupos.length, avisos: avisos.length };
}
