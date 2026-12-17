// A passagem do escritório para a tabela de rubricas do eSocial (17/12/2026,
// MEL-1422): o que muda nas rubricas de quem já usava a lista padrão antiga do
// Connect (001 Salário, 002 Horas extras 50%…).
//
// - Cada papel do motor com equivalente na tabela ganha a rubrica nova (código,
//   nome, natureza e incidências do eSocial) e leva para ela o que o escritório
//   configurou na antiga: incidências do cálculo, médias, lançamento, contas e
//   base de cálculo. A antiga fica inativa e sem papel, com o histórico.
// - As outras rubricas da tabela entram como livres (as de código já ocupado
//   por uma rubrica do escritório ficam de fora).
// - As livres da lista antiga (009 Comissões…) são candidatas a ficar inativas:
//   quem decide pelo uso é o servidor.
//
// Roda uma vez: o escritório que já tem um código da tabela já passou.
//
// Puro, sem banco.

import { CODIGOS_DA_TABELA, LIVRES_DA_LISTA_ANTIGA, RUBRICAS_PADRAO, type RubricaPadrao } from "./rubricas";

export type RubricaExistente = { id: string; codigo: string; nome: string; papel: string | null };

export type TrocaDePapel = { antigaId: string; nova: RubricaPadrao };

export type PassagemParaTabela = {
  trocas: TrocaDePapel[];
  livres: RubricaPadrao[];
  /** As livres da lista antiga, que ficam inativas se não estiverem em uso. */
  antigasLivres: string[];
};

/** O código livre para a rubrica nova: o da tabela, ou com "9" na frente se o escritório já o usa. */
function codigoLivre(codigo: string, ocupados: Set<string>): string | null {
  for (const c of [codigo, `9${codigo}`]) {
    if (!ocupados.has(c)) {
      ocupados.add(c);
      return c;
    }
  }
  return null;
}

export function passagemParaTabela(existentes: readonly RubricaExistente[]): PassagemParaTabela | null {
  if (existentes.length === 0 || existentes.some((r) => CODIGOS_DA_TABELA.has(r.codigo))) return null;
  const ocupados = new Set(existentes.map((r) => r.codigo));
  const porPapel = new Map<string, RubricaExistente>();
  for (const r of existentes) if (r.papel && !porPapel.has(r.papel)) porPapel.set(r.papel, r);

  const trocas: TrocaDePapel[] = [];
  const livres: RubricaPadrao[] = [];
  for (const r of RUBRICAS_PADRAO) {
    if (!CODIGOS_DA_TABELA.has(r.codigo)) continue;
    if (r.papel) {
      // O papel que o escritório ainda não tem entra pela semeadura de sempre (rubricasQueFaltam).
      const antiga = porPapel.get(r.papel);
      if (!antiga) continue;
      const codigo = codigoLivre(r.codigo, ocupados);
      if (codigo) trocas.push({ antigaId: antiga.id, nova: { ...r, codigo } });
    } else if (!ocupados.has(r.codigo)) {
      ocupados.add(r.codigo);
      livres.push(r);
    }
  }

  const antigasLivres = existentes
    .filter((r) => r.papel === null && LIVRES_DA_LISTA_ANTIGA.some((a) => a.codigo === r.codigo && a.nome === r.nome))
    .map((r) => r.id);
  return { trocas, livres, antigasLivres };
}
