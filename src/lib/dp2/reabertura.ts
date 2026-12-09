// O que a reabertura da competência diz (08/12/2026, BUG-1273). Puro.
//
// Reabrir lança as faltas e as horas extras aprovadas que esperavam a
// competência (a falta lançada com a competência fechada diz "reabra para a
// falta descontar"); com algo lançado, a competência volta a aberta e pede
// um cálculo novo.

const vezes = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function textoDaReabertura(comS1298: boolean, horasExtras: number, faltas: number): string {
  const partes = [
    horasExtras > 0 ? vezes(horasExtras, "hora extra aprovada", "horas extras aprovadas") : null,
    faltas > 0 ? vezes(faltas, "falta", "faltas") : null,
  ].filter(Boolean);
  const lancou = partes.length > 0 ? ` Entraram ${partes.join(" e ")} que esperavam a competência: calcule de novo.` : "";
  return `${comS1298 ? "Competência reaberta, com o S-1298 pronto na fila do eSocial." : "Competência reaberta."}${lancou}`;
}
