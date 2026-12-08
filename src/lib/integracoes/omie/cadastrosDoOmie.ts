// Os departamentos e os projetos do Omie no Connect (06/12/2026, MEL-1150,
// seção 8 A do paralelo BPO × Omie). Antes, o departamento do Omie só era
// casado com um centro de custo que já existisse (pelo código ou pelo nome), e
// departamento novo no Omie não aparecia; os projetos do Omie não eram lidos.
// Agora a leitura das contas traz as duas listas e grava o código do Omie em
// cada centro e projeto (`omieCode`): o que já existe é casado, o que falta é
// criado.
//
// Cálculo puro. A gravação é de `sincronizacaoFinanceiro.ts`.
//
// `geral/projetos` `ListarProjetos`: { pagina, total_de_paginas, cadastro:
// [{ codigo, codInt, nome, inativo }] }. A lista é lida pela primeira lista
// da resposta, como as outras do Omie: o nome do campo muda de método para
// método.

import { chaveDaCategoria } from "@/lib/dre/calculo";
import { primeiraLista, totalDePaginas, type DepartamentoDoOmie } from "./financeiro";

export type ProjetoDoOmie = { codigo: string; nome: string; inativo: boolean };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

export function paginaDeProjetos(corpo: unknown): { itens: unknown[]; totalDePaginas: number } {
  return { itens: primeiraLista(corpo, ["cadastro", "projetos"]), totalDePaginas: totalDePaginas(corpo, "total_de_paginas") };
}

export function lerProjetos(itens: unknown[]): ProjetoDoOmie[] {
  return itens
    .map(obj)
    .map((p) => ({ codigo: texto(p.codigo), nome: texto(p.nome).slice(0, 120), inativo: texto(p.inativo) === "S" }))
    .filter((p) => p.codigo && p.nome);
}

/** Um centro de custo ou projeto do Connect, como o espelho o compara. */
export type CadastroDoConnect = { id: string; name: string; code?: string | null; omieCode: string | null; active: boolean };

/** Um departamento ou projeto do Omie, como o espelho o grava. */
export type CadastroDoOmie = { codigo: string; nome: string; estrutura?: string | null; inativo: boolean };

export type PlanoDoEspelho = {
  /** O que já existe no Connect: ganha o código do Omie e a situação de lá. */
  ligar: { id: string; omieCode: string; active: boolean }[];
  /** O que não tem par no Connect: nasce com o nome e o código do Omie. */
  criar: { name: string; code: string | null; omieCode: string; active: boolean }[];
};

/**
 * O que gravar para o Connect espelhar uma lista do Omie.
 *
 * O par de cada item do Omie é, nesta ordem: o do Connect com o mesmo código
 * do Omie; o de código igual ao código ou à estrutura do Omie (só centros de
 * custo, como `centrosDosDepartamentos`); o de mesmo nome (sem acento nem
 * caixa). Um registro do Connect é par de um item só. Sem par, cria — a não
 * ser que o nome já exista noutro registro ligado a outro código do Omie, que
 * aí fica de fora (o nome é único por empresa).
 *
 * O nome do Connect não muda: quem renomeou um centro aqui continua vendo o
 * nome dele. A situação (ativo/inativo) segue a do Omie, que é a fonte.
 */
export function planoDoEspelhoDeCadastros(doOmie: readonly CadastroDoOmie[], doConnect: readonly CadastroDoConnect[]): PlanoDoEspelho {
  const usados = new Set<string>();
  const porOmie = new Map(doConnect.filter((c) => c.omieCode).map((c) => [c.omieCode!, c]));
  const porCodigo = new Map(doConnect.filter((c) => c.code).map((c) => [c.code!.trim(), c]));
  const porNome = new Map(doConnect.map((c) => [chaveDaCategoria(c.name), c]));
  const nomesTomados = new Set(doConnect.map((c) => chaveDaCategoria(c.name)));
  const plano: PlanoDoEspelho = { ligar: [], criar: [] };

  for (const o of doOmie) {
    const livre = (c: CadastroDoConnect | undefined) => (c && !usados.has(c.id) && (!c.omieCode || c.omieCode === o.codigo) ? c : undefined);
    const par =
      livre(porOmie.get(o.codigo)) ??
      livre(porCodigo.get(o.codigo)) ??
      (o.estrutura ? livre(porCodigo.get(o.estrutura)) : undefined) ??
      livre(porNome.get(chaveDaCategoria(o.nome)));
    if (par) {
      usados.add(par.id);
      if (par.omieCode !== o.codigo || par.active === o.inativo) plano.ligar.push({ id: par.id, omieCode: o.codigo, active: !o.inativo });
      continue;
    }
    const chave = chaveDaCategoria(o.nome);
    if (nomesTomados.has(chave)) continue;
    nomesTomados.add(chave);
    plano.criar.push({ name: o.nome.slice(0, 120), code: null, omieCode: o.codigo, active: !o.inativo });
  }
  return plano;
}

/**
 * O projeto do título do Omie no Connect (08/12/2026, MEL-1150 fase 1, módulo
 * 2): pelo código do Omie (`cCodProjeto`) e o `omieCode` que o espelho grava
 * em cada projeto.
 *
 * - `{ projetoId }`: o projeto do Connect ligado ao código — a conta passa a
 *   ter este;
 * - `null`: nada a mudar — o título não disse o projeto (campo ausente), ou
 *   disse que não tem (vazio ou zero). Sem projeto no Omie, o do Connect fica,
 *   como a categoria que o Omie não informa: o campo ainda não foi visto numa
 *   resposta real, e um zero em todos os títulos apagaria a classificação de
 *   uma empresa inteira;
 * - `{ semPar: true }`: o Omie tem projeto, mas o Connect ainda não tem o
 *   projeto com esse código (o espelho não rodou, ou falhou) — o projeto da
 *   conta fica como está, e a leitura conta para o resumo.
 */
export function projetoDoTitulo(
  codigo: string | null | undefined,
  projetoPorCodigo: ReadonlyMap<string, string>
): { projetoId: string } | { semPar: true } | null {
  if (!codigo) return null;
  const projetoId = projetoPorCodigo.get(codigo);
  return projetoId ? { projetoId } : { semPar: true };
}

/** Os departamentos do Omie como o espelho lê. */
export function departamentosParaOEspelho(departamentos: readonly DepartamentoDoOmie[]): CadastroDoOmie[] {
  return departamentos.map((d) => ({ codigo: d.codigo, nome: d.nome, estrutura: d.estrutura, inativo: d.inativo }));
}
