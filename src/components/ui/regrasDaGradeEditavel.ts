/**
 * As contas da grade editável (09/12/2026, MEL-1280, escolha X15): ler o que
 * se colou do Excel e levar a grade ao texto que as ações do DP já leem ("uma
 * faixa por linha, separadas por ;"). Puro, sem React. Sem regex: o texto
 * colado vem do usuário.
 */

/** Uma grade: linhas de células, todas com o mesmo número de colunas. */
export type Grade = string[][];

const semCr = (texto: string) => texto.split("\r").join("");

/**
 * O que se colou: do Excel e do Sheets vem uma linha por linha e as colunas
 * separadas por tabulação; sem tabulação, cada linha vale por uma célula só.
 * A última linha vazia (o Excel põe uma quebra no fim) sai.
 */
export function lerDaColagem(texto: string, colunas: number): Grade {
  const linhas = semCr(texto).split("\n");
  while (linhas.length > 0 && linhas[linhas.length - 1].trim() === "") linhas.pop();
  return linhas.map((linha) => {
    const celulas = linha.split("\t").map((c) => c.trim());
    return Array.from({ length: colunas }, (_, i) => celulas[i] ?? "");
  });
}

/** A colagem é de mais de uma célula (tem tabulação ou quebra de linha)? */
export function colagemDeVarias(texto: string): boolean {
  const t = semCr(texto).trimEnd();
  return t.includes("\t") || t.includes("\n");
}

/**
 * Cola `colado` na grade a partir da célula (linha, coluna), crescendo a grade
 * quando precisa. As células fora do que se colou ficam como estavam.
 */
export function colarNaGrade(grade: Grade, linha: number, coluna: number, colado: Grade, colunas: number): Grade {
  const nova = grade.map((l) => [...l]);
  colado.forEach((celulas, i) => {
    const alvo = linha + i;
    while (nova.length <= alvo) nova.push(Array.from({ length: colunas }, () => ""));
    celulas.forEach((valor, j) => {
      if (coluna + j < colunas) nova[alvo][coluna + j] = valor;
    });
  });
  return nova;
}

/** A grade no texto das ações do DP: uma linha por faixa, as células com "; ". Linha toda vazia sai. */
export function gradeParaTexto(grade: Grade): string {
  return grade
    .filter((linha) => linha.some((c) => c.trim() !== ""))
    .map((linha) => linha.map((c) => c.trim()).join("; "))
    .join("\n");
}

/** O texto das ações do DP de volta em grade (o valor já gravado, para editar). */
export function textoParaGrade(texto: string, colunas: number): Grade {
  return semCr(texto)
    .split("\n")
    .filter((linha) => linha.trim() !== "")
    .map((linha) => {
      const celulas = linha.split(";").map((c) => c.trim());
      return Array.from({ length: colunas }, (_, i) => celulas[i] ?? "");
    });
}
