/**
 * A empresa do próprio escritório (06/12/2026, MEL-1141, alternativa A do
 * Kauan): `Company.isOfficeCompany`. A equipe do escritório é o quadro dela,
 * nos Colaboradores do DP — o DP serve de RH de qualquer escritório sem
 * cadastro à parte. Quem marca é o administrador, na ficha da empresa. Só
 * regra, sem Prisma: a leitura é ./doEscritorioServidor.ts.
 */

/** O nome da empresa no seletor dos Colaboradores. */
export function rotuloDaEmpresaDoEscritorio(nome: string): string {
  return `${nome} · do escritório`;
}

/**
 * As empresas do seletor com as do escritório marcadas e no alto — é a
 * primeira que o Recrutamento e o DP procuram quando cuidam da equipe.
 */
export function comAsDoEscritorioNoAlto<T extends { id: string; nome: string }>(empresas: readonly T[], doEscritorio: ReadonlySet<string>): T[] {
  const marcadas = empresas.filter((e) => doEscritorio.has(e.id)).map((e) => ({ ...e, nome: rotuloDaEmpresaDoEscritorio(e.nome) }));
  return [...marcadas, ...empresas.filter((e) => !doEscritorio.has(e.id))];
}

/**
 * A empresa em que entra o funcionário interno cadastrado sem empresa: a do
 * escritório, quando há uma só. Com mais de uma (matriz e filial), quem
 * cadastra escolhe — nada é presumido.
 */
export function empresaDaEquipe(doEscritorio: readonly string[]): string | null {
  return doEscritorio.length === 1 ? doEscritorio[0]! : null;
}
