// Acerto da data de pagamento (01/12/2026, melhoria-866).
//
// Como na Domínio (Utilitários › Acerto Data de Pagamento): a folha já
// calculada foi paga em outro dia. A data vai no S-1210 (dtPgto) e decide o
// mês do IRRF (regime de caixa), então o acerto:
// - grava a data na competência (vale para os próximos S-1210 gerados);
// - troca a data nos S-1210 da competência que ainda não foram enviados;
// - avisa dos já enviados com outra data: esses pedem retificação.
// O recibo de férias e a rescisão têm a data deles, acertada do mesmo jeito.
//
// Puro, sem banco.

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) =>
  Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);

/** A data e o motivo do acerto, conferidos. */
export function lerAcerto(e: {
  data: string;
  motivo: string;
}): { ok: true; data: string; motivo: string } | { ok: false; erro: string } {
  const data = e.data.trim();
  if (!DATA.test(data) || iso(new Date(`${data}T00:00:00Z`)) !== data)
    return { ok: false, erro: "Informe a nova data do pagamento." };
  const motivo = e.motivo.trim().slice(0, 300);
  if (motivo.length < 5)
    return {
      ok: false,
      erro: "Diga o motivo do acerto (ex.: o cliente pagou no dia 7).",
    };
  return { ok: true, data, motivo };
}

/** A data de pagamento (dtPgto) que está no XML do S-1210, ou nula. */
export function dtPgtoDoXml(xml: string): string | null {
  return /<dtPgto>(\d{4}-\d{2}-\d{2})<\/dtPgto>/.exec(xml)?.[1] ?? null;
}

/**
 * O XML do S-1210 com a data nova: troca o dtPgto, ou o põe antes do tpPgto
 * quando o evento saiu sem data (com a pendência "Informe a data").
 */
export function trocarDtPgto(xml: string, data: string): string {
  if (/<dtPgto>[^<]*<\/dtPgto>/.test(xml)) // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
    return xml.replace(/<dtPgto>[^<]*<\/dtPgto>/g, `<dtPgto>${data}</dtPgto>`);
  return xml.replace(/<tpPgto>/g, `<dtPgto>${data}</dtPgto><tpPgto>`);
}

/** A pendência que o S-1210 sem data leva (eventos.ts → eventoS1210). */
export const PENDENCIA_SEM_DATA =
  "Informe a data do pagamento ao gerar os periódicos.";

type Pendencia = { texto: string; bloqueia: boolean };

/** As pendências do S-1210 depois do acerto (sem a da data) e a situação que ele passa a ter. */
export function pendenciasDepoisDoAcerto<T extends Pendencia>(
  pendencias: readonly T[],
): { pendencias: T[]; situacao: "PRONTO" | "PENDENCIA" } {
  const resto = pendencias.filter((p) => p.texto !== PENDENCIA_SEM_DATA);
  return {
    pendencias: resto,
    situacao: resto.some((p) => p.bloqueia) ? "PENDENCIA" : "PRONTO",
  };
}

/** As situações em que o S-1210 ainda não saiu do Connect: o acerto troca a data nele. */
export const S1210_A_ENVIAR = ["PENDENCIA", "PRONTO"] as const;
/** Já saiu (ou foi aceito): mudar a data pede retificação. */
export const S1210_ENVIADO = ["ENVIADO", "ACEITO"] as const;

/** Os S-1210 da competência já enviados com data diferente da data certa. */
export function enviadosComOutraData<
  T extends { situacao: string; xml: string },
>(eventos: readonly T[], data: string | null): T[] {
  if (!data) return [];
  return eventos.filter(
    (e) =>
      (S1210_ENVIADO as readonly string[]).includes(e.situacao) &&
      dtPgtoDoXml(e.xml) !== data,
  );
}

/** O prazo de pagamento da rescisão: 10 dias corridos do término do contrato (CLT art. 477, § 6º). */
export function prazoDaRescisao(desligamento: string): string {
  const d = new Date(`${desligamento}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 10);
  return iso(d);
}

/** "02/07/2027" */
export const dataBr = (data: string) => data.split("-").reverse().join("/");
