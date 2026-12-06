// O envio único de documentos do Fiscal (06/12/2026, MEL-1132, decisão 3 A). Puro.
//
// A Entrada de XML (grava no acervo do Connect) e o Enviar documentos (manda ao
// motor do SPED) viraram um envio só. O motor aceita XML, PDF, imagem, CSV e
// ZIP, até 500 MB em partes; o acervo lê só XML, até 5 MB por arquivo e 50 por
// leitura, e a leitura vai por Server Action, com corpo de até 10 MB. Esta
// regra separa, dos arquivos escolhidos, o que entra no acervo e em quantas
// leituras, e diz por que o resto fica só no motor.

export const TETO_DO_XML_NO_ACERVO = 5 * 1024 * 1024;
export const XMLS_POR_LEITURA = 50;
/** Abaixo dos 10 MB da Server Action, com folga para o envelope do formulário. */
export const BYTES_POR_LEITURA = 8 * 1024 * 1024;

type Arquivo = { name: string; size: number };

export const ehXml = (a: Pick<Arquivo, "name">) => /\.xml$/i.test(a.name.trim());

export type ParaOAcervo<T extends Arquivo> = {
  /** As leituras, na ordem: cada uma com até 50 XML e até 8 MB. */
  leituras: T[][];
  /** Os arquivos que não são XML (vão só ao motor). */
  naoXml: T[];
  /** Os XML acima de 5 MB (vão só ao motor). */
  grandes: T[];
};

export function separarParaOAcervo<T extends Arquivo>(arquivos: readonly T[]): ParaOAcervo<T> {
  const leituras: T[][] = [];
  const naoXml: T[] = [];
  const grandes: T[] = [];
  let atual: T[] = [];
  let bytes = 0;
  for (const a of arquivos) {
    if (!ehXml(a)) { naoXml.push(a); continue; }
    if (a.size > TETO_DO_XML_NO_ACERVO) { grandes.push(a); continue; }
    if (atual.length > 0 && (atual.length >= XMLS_POR_LEITURA || bytes + a.size > BYTES_POR_LEITURA)) {
      leituras.push(atual);
      atual = [];
      bytes = 0;
    }
    atual.push(a);
    bytes += a.size;
  }
  if (atual.length > 0) leituras.push(atual);
  return { leituras, naoXml, grandes };
}

/** A frase do que ficou fora do acervo, ou `null` quando tudo entrou na leitura. */
export function foraDoAcervo(p: Pick<ParaOAcervo<Arquivo>, "naoXml" | "grandes">): string | null {
  const partes: string[] = [];
  if (p.naoXml.length) partes.push(`${p.naoXml.length} arquivo(s) que não são XML (PDF, imagem, CSV ou ZIP)`);
  if (p.grandes.length) partes.push(`${p.grandes.length} XML acima de 5 MB`);
  return partes.length ? `Foram só ao motor: ${partes.join(" e ")}. O acervo do Connect lê XML de até 5 MB.` : null;
}
