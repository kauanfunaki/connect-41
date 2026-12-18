// O plano referencial da Receita no plano único (18/12/2026, FUN-897): o tipo
// do plano (COD_PLAN_REF do 0000 da ECD) e a conta referencial de cada
// analítica (COD_CTA_REF do I051). Puro: a tela e o servidor usam.
//
// Premissas (o setor Contábil não confirmou; escolhido o mais seguro):
// - O Connect não traz a tabela de contas referenciais da Receita: a pessoa
//   digita o código (só números e pontos, como "1.01.01.01.01") e o PVA confere
//   se ele existe no plano escolhido.
// - Sem tipo gravado, o tipo sai do regime da empresa: Lucro Real → 1, Lucro
//   Presumido → 2; nos demais regimes fica vazio e a ECD sai sem I051.
// - A cópia de outra empresa casa as contas pela classificação e só preenche
//   as que estão sem referencial: não apaga o que alguém já mapeou.

export const PLANOS_REFERENCIAIS: Record<string, string> = {
  "1": "PJ em geral – Lucro Real",
  "2": "PJ em geral – Lucro Presumido",
};

export const MAX_REFERENCIAL = 60;

/** O código referencial digitado, limpo; vazio é "sem referencial". Inválido dá null. */
export function referencialValido(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  if (!t) return "";
  if (t.length > MAX_REFERENCIAL || !/^\d+(\.\d+)*$/.test(t)) return null;
  return t;
}

/** O tipo do plano referencial: o gravado, ou o que sai do regime da empresa. */
export function planoReferencialDaEmpresa(gravado: string | null | undefined, regime: string | null | undefined): string {
  if (gravado && PLANOS_REFERENCIAIS[gravado]) return gravado;
  if (regime === "LUCRO_REAL") return "1";
  if (regime === "LUCRO_PRESUMIDO") return "2";
  return "";
}

export type ContaParaCopiar = { id: string; classificacao: string; analitica: boolean; referencial: string | null };

/**
 * A cópia do mapeamento de outra empresa: para cada analítica do destino sem
 * referencial, o referencial da conta de mesma classificação na origem.
 */
export function copiaDoReferencial(origem: readonly ContaParaCopiar[], destino: readonly ContaParaCopiar[]): { mudar: { id: string; referencial: string }[]; jaTinham: number; semPar: number } {
  const daOrigem = new Map(origem.filter((c) => c.analitica && c.referencial).map((c) => [c.classificacao, c.referencial!]));
  const mudar: { id: string; referencial: string }[] = [];
  let jaTinham = 0;
  let semPar = 0;
  for (const c of destino) {
    if (!c.analitica) continue;
    if (c.referencial) { jaTinham++; continue; }
    const ref = daOrigem.get(c.classificacao);
    if (ref) mudar.push({ id: c.id, referencial: ref });
    else semPar++;
  }
  return { mudar, jaTinham, semPar };
}
