// Porte de `extrato/triagem.py` do Contábil Core (`1f8ca9f`, 08/12/2026, ADR-023): o que é este PDF,
// antes de insistir em lê-lo.
//
// O caso que motivou: o extrato do Itaú exportado em Excel e IMPRESSO em PDF. O Excel quebra as
// colunas em páginas diferentes (datas e históricos numas páginas, valores soltos em outras); nenhum
// leitor consegue saber qual valor é de qual lançamento. Sem a triagem, a recusa era genérica
// ("extração não verificável") e mandava o contador procurar defeito no arquivo errado.
//
// Mede a FORMA do texto, sem olhar o conteúdo: quantas linhas começam com data, quantas dessas
// terminam com valor, quantas são só um valor. As contagens vão para o log, nunca o texto.

const DATA_NO_INICIO = /^\s*\d{2}\/\d{2}(\/\d{2,4})?\b/;
const VALOR_NO_FIM = /-?\(?\d[\d.]*,\d{2}\)?\s*[DC]?\s*$/;
const SO_VALOR = /^\s*-?\(?\d{1,3}(\.\d{3})*,\d{2}\)?\s*[DC-]?\s*$/;

export const MSG_PLANILHA_IMPRESSA =
  "Este PDF parece ser uma planilha impressa: as datas e os históricos estão separados dos valores (os valores " +
  "aparecem sozinhos, em outras linhas ou páginas), então não dá para saber qual valor é de qual lançamento. Envie a " +
  "própria planilha do extrato (.xls ou .xlsx) ou o PDF gerado direto pelo banco.";

export type FormaDoTexto = { linhas: number; comData: number; dataComValor: number; soValor: number };

export function medir(linhas: readonly string[]): FormaDoTexto {
  const uteis = linhas.filter((l) => l.trim());
  const comData = uteis.filter((l) => DATA_NO_INICIO.test(l));
  return {
    linhas: uteis.length,
    comData: comData.length,
    dataComValor: comData.filter((l) => VALOR_NO_FIM.test(l)).length,
    soValor: uteis.filter((l) => SO_VALOR.test(l)).length,
  };
}

/**
 * Datas sem valor de um lado, valores sem data do outro. Num extrato de verdade, quase toda linha com
 * data termina com valor; na planilha impressa, quase nenhuma termina, e os valores aparecem sozinhos
 * em quantidade parecida. Um extrato com histórico quebrado em duas linhas tem datas sem valor, mas
 * não uma coluna inteira de valores soltos.
 */
export function planilhaImpressa(forma: FormaDoTexto): boolean {
  if (forma.comData < 10 || forma.soValor < 10) return false;
  return forma.dataComValor <= 0.1 * forma.comData && forma.soValor >= 0.5 * forma.comData;
}

/** O rastro do PDF não lido (`_registrar_recusa`): só contagens e quem tentou ler, sem texto do arquivo. */
export function registrarRecusa(motivo: string, bancoSigla: string | null, leitor: string | null, forma: FormaDoTexto): void {
  console.warn("extrato.pdf_nao_lido", JSON.stringify({ motivo, bancoSigla, leitor, ...forma }));
}
