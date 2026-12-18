// Os livros do razão próprio (18/12/2026, FUN-895): o balancete com as
// sintéticas, o Diário e o Razão, com os termos de abertura e encerramento.
// Puro: o servidor traz as contas, os saldos e os lotes; o PDF e a planilha
// saem de `livrosArquivos.ts`.
//
// A soma das analíticas nas sintéticas é pela classificação (cada conta soma
// em todas as de cima: "1.1.1.01.0001" soma em "1.1.1.01", "1.1.1", "1.1" e
// "1"). O FUN-1467 (src/lib/contabil/dominio/demonstracoes.ts, ainda fora da
// main em 18/12/2026) tem uma regra parecida para o balancete da Domínio:
// unificar as duas quando ele entrar.
//
// Premissas (o setor Contábil não confirmou):
// - O termo leva nome empresarial, CNPJ, NIRE (quando há no cadastro), número
//   do livro, período e número de folhas; as assinaturas saem em linhas em
//   branco (o cadastro não tem o contador responsável).
// - O balancete mostra só as contas com saldo ou movimento no período (e as
//   sintéticas acima delas), como o padrão da Domínio.

import { compararClassificacao, paiDaClassificacao, type Natureza } from "./plano";
import type { SaldoDaConta } from "./partidas";

export type ContaDoLivro = { id: string; classificacao: string; descricao: string; analitica: boolean; natureza: Natureza; nivel: number };
export type LinhaDoBalancete = {
  classificacao: string; descricao: string; nivel: number; analitica: boolean; natureza: Natureza;
  anterior: number; debitos: number; creditos: number; final: number;
};
export type Balancete = { linhas: LinhaDoBalancete[]; totais: { debitos: number; creditos: number } };

/** O balancete hierárquico: cada analítica com saldo ou movimento e as sintéticas acima dela, somadas. */
export function balanceteHierarquico(contas: readonly ContaDoLivro[], saldos: readonly SaldoDaConta[]): Balancete {
  const porClassificacao = new Map(contas.map((c) => [c.classificacao, c]));
  const porId = new Map(contas.map((c) => [c.id, c]));
  const somas = new Map<string, { anterior: number; debitos: number; creditos: number; final: number }>();
  let debitos = 0;
  let creditos = 0;
  for (const s of saldos) {
    const conta = porId.get(s.contaId);
    if (!conta || (!s.anterior && !s.debitos && !s.creditos)) continue;
    debitos += s.debitos;
    creditos += s.creditos;
    // Soma na própria conta e em todas as de cima que existem no plano.
    for (let cls: string | null = conta.classificacao; cls; cls = paiDaClassificacao(cls)) {
      if (cls !== conta.classificacao && !porClassificacao.has(cls)) continue;
      const atual = somas.get(cls) ?? { anterior: 0, debitos: 0, creditos: 0, final: 0 };
      atual.anterior += s.anterior;
      atual.debitos += s.debitos;
      atual.creditos += s.creditos;
      atual.final += s.final;
      somas.set(cls, atual);
    }
  }
  const linhas = [...somas.entries()]
    .map(([cls, v]) => {
      const c = porClassificacao.get(cls)!;
      return { classificacao: cls, descricao: c.descricao, nivel: c.nivel, analitica: c.analitica, natureza: c.natureza, ...v };
    })
    .sort((a, b) => compararClassificacao(a.classificacao, b.classificacao));
  return { linhas, totais: { debitos, creditos } };
}

// ─── Diário ─────────────────────────────────────────────────────────────────

export type LoteDoLivro = {
  numero: number;
  dataKey: string;
  origem: string;
  partidas: { classificacao: string; descricao: string; natureza: Natureza; centavos: number; historico: string }[];
};
export type LinhaDoDiario = { dataKey: string; lote: number; conta: string; historico: string; debito: number; credito: number };

/** O Diário: os lotes em ordem de data e número, uma linha por partida. */
export function linhasDoDiario(lotes: readonly LoteDoLivro[]): { linhas: LinhaDoDiario[]; debitos: number; creditos: number } {
  const ordenados = [...lotes].sort((a, b) => (a.dataKey < b.dataKey ? -1 : a.dataKey > b.dataKey ? 1 : a.numero - b.numero));
  const linhas: LinhaDoDiario[] = [];
  let debitos = 0;
  let creditos = 0;
  for (const l of ordenados) {
    for (const p of l.partidas) {
      const d = p.natureza === "D" ? p.centavos : 0;
      const c = p.natureza === "C" ? p.centavos : 0;
      debitos += d;
      creditos += c;
      linhas.push({ dataKey: l.dataKey, lote: l.numero, conta: `${p.classificacao} ${p.descricao}`, historico: p.historico, debito: d, credito: c });
    }
  }
  return { linhas, debitos, creditos };
}

// ─── Termos ─────────────────────────────────────────────────────────────────

export type DadosDoTermo = {
  livro: string;
  numero: number;
  nomeEmpresarial: string;
  cnpj: string;
  nire: string | null;
  cidade: string | null;
  uf: string | null;
  de: string;
  ate: string;
  folhas: number;
};

export const dataBr = (key: string) => key.split("-").reverse().join("/");

export function cnpjFormatado(cnpj: string): string {
  const d = cnpj.replace(/\D/g, "");
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : cnpj;
}

function identificacao(t: DadosDoTermo): string {
  const partes = [`${t.nomeEmpresarial}, inscrita no CNPJ sob o nº ${cnpjFormatado(t.cnpj)}`];
  if (t.nire) partes.push(`registrada na Junta Comercial sob o NIRE ${t.nire}`);
  if (t.cidade) partes.push(`com sede em ${t.cidade}${t.uf ? `/${t.uf}` : ""}`);
  return partes.join(", ");
}

/** O termo de abertura: o que o livro contém, de quem e de quando. */
export function termoDeAbertura(t: DadosDoTermo): string {
  return `Contém este livro ${t.folhas} folha${t.folhas === 1 ? "" : "s"}, numeradas tipograficamente de 1 a ${t.folhas}, e servirá de ${t.livro} nº ${t.numero} de ${identificacao(t)}, com os lançamentos do período de ${dataBr(t.de)} a ${dataBr(t.ate)}.`;
}

/** O termo de encerramento, com as mesmas informações. */
export function termoDeEncerramento(t: DadosDoTermo): string {
  return `Contém este livro ${t.folhas} folha${t.folhas === 1 ? "" : "s"}, numeradas tipograficamente de 1 a ${t.folhas}, que serviu de ${t.livro} nº ${t.numero} de ${identificacao(t)}, com os lançamentos do período de ${dataBr(t.de)} a ${dataBr(t.ate)}.`;
}

/** O primeiro e o último dia de um intervalo de competências ("AAAA-MM"). */
export function diasDoPeriodo(de: string, ate: string): { de: string; ate: string } {
  const [a, m] = ate.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { de: `${de}-01`, ate: `${ate}-${String(ultimo).padStart(2, "0")}` };
}
