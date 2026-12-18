// Os modelos prontos de obrigação (18/12/2026, FUN-1464 e FUN-1465): o que o
// setor faz toda competência, já com as datas e a regra de aplicação, para o
// escritório usar em Obrigações por regime sem montar do zero. Ficam no
// código, como os modelos de espaço do Quadro (`MODELOS_DE_ESPACO`): nada nasce
// sozinho na carteira. "Usar modelo" abre o formulário de sempre já preenchido;
// o escritório escolhe o kanban, confere e salva — e daí em diante é um modelo
// do escritório como outro qualquer, que se edita e se desliga na mesma tela.
// Sem migration: o modelo salvo é a mesma linha de `ModeloDeObrigacao`.
//
// As atividades de um modelo (as etapas do fechamento) vão na descrição, na
// seção "Atividades:", uma por linha começando com "- ". O motor
// (./geracao.ts) tira essa seção do texto da tarefa e a grava como o
// checklist da tarefa gerada (`separarAtividades`). Quem editar a descrição
// edita o checklist das próximas competências.
//
// Puro, sem banco.

import type { RegraDeData } from "./calendario";
import type { RegraDeAplicacao } from "./regra";

export type ModeloPronto = {
  /** A chave do endereço ("?pronto=ecd"); não muda com o nome. */
  id: string;
  /** O setor a que o modelo serve (o kanban escolhido precisa ser dele). */
  setor: string;
  nome: string;
  /** Uma linha, para a lista dos modelos prontos. */
  resumo: string;
  /** O texto que vai na tarefa, embaixo das datas. */
  descricao: string;
  /** As etapas: viram o checklist de cada tarefa gerada. */
  atividades?: readonly string[];
  datas: RegraDeData;
  aplicacao: RegraDeAplicacao;
};

/** O título da seção da descrição que vira checklist. */
export const TITULO_DAS_ATIVIDADES = "Atividades:";
/** O tamanho do texto de um item de checklist (a coluna `checklist_items.text`). */
const TAMANHO_DO_ITEM = 280;
/** Quantos itens a seção pode ter: mais que isso já não é checklist de uma tarefa. */
export const ATIVIDADES_NO_MAXIMO = 30;

const CARTEIRA_DO_SETOR: RegraDeAplicacao = {
  regimes: [],
  semMovimento: "QUALQUER",
  comFuncionarios: "QUALQUER",
  estados: [],
  cidades: [],
  exigeSetorContratado: true,
};

const soRegimes = (...regimes: string[]): RegraDeAplicacao => ({ ...CARTEIRA_DO_SETOR, regimes });

/**
 * O fechamento do mês do Contábil, nas sete etapas da rotina: do extrato que o
 * cliente manda ao balancete que volta para ele. "NEO" é a classificação do
 * extrato no Contábil Core; a Domínio é o sistema contábil onde o lançamento
 * é importado.
 */
export const ATIVIDADES_DO_FECHAMENTO_CONTABIL = [
  "Extratos recebidos",
  "NEO: extrato classificado no Contábil Core",
  "Exportado para a Domínio",
  "Importado na Domínio",
  "Conciliado",
  "Balancete revisado",
  "Enviado ao cliente",
] as const;

export const MODELOS_PRONTOS: readonly ModeloPronto[] = [
  // ─── Contábil ──────────────────────────────────────────────────────────────
  {
    id: "contabil-fechamento",
    setor: "contabil",
    nome: "Fechamento do mês",
    resumo: "Uma tarefa por empresa da carteira a cada competência, com as sete etapas do fechamento no checklist.",
    descricao: "O fechamento contábil da competência, do extrato ao balancete enviado ao cliente.",
    atividades: ATIVIDADES_DO_FECHAMENTO_CONTABIL,
    // O fechamento da competência vai até o último dia útil do mês seguinte.
    datas: { periodicidade: "MENSAL", mesesAposCompetencia: 1, diaLegal: null, diasUteisAntes: 0, ajuste: "ANTECIPAR" },
    aplicacao: CARTEIRA_DO_SETOR,
  },
  {
    id: "contabil-ecd",
    setor: "contabil",
    nome: "ECD",
    resumo: "Escrituração Contábil Digital do ano: último dia útil de junho do ano seguinte. Lucro Real e Presumido.",
    descricao:
      "Escrituração Contábil Digital (SPED Contábil) do ano. Obrigadas: as empresas do Lucro Real e as do Lucro Presumido que distribuem lucro acima do presumido sem pagar o imposto sobre a diferença — confira antes de transmitir; a do Presumido que não está obrigada pode ser tirada da carteira desta obrigação.",
    datas: { periodicidade: "ANUAL", mesesAposCompetencia: 6, diaLegal: null, diasUteisAntes: 0, ajuste: "ANTECIPAR" },
    aplicacao: soRegimes("LUCRO_REAL", "LUCRO_PRESUMIDO"),
  },
  {
    id: "contabil-ecf",
    setor: "contabil",
    nome: "ECF",
    resumo: "Escrituração Contábil Fiscal do ano: último dia útil de julho do ano seguinte. Fora do Simples.",
    descricao:
      "Escrituração Contábil Fiscal (IRPJ e CSLL do ano). Obrigadas: as empresas fora do Simples Nacional — Lucro Real, Presumido e Arbitrado. O Arbitrado não tem regime próprio no cadastro: inclua à mão se houver.",
    datas: { periodicidade: "ANUAL", mesesAposCompetencia: 7, diaLegal: null, diasUteisAntes: 0, ajuste: "ANTECIPAR" },
    aplicacao: soRegimes("LUCRO_REAL", "LUCRO_PRESUMIDO"),
  },
  {
    id: "contabil-defis",
    setor: "contabil",
    nome: "DEFIS",
    resumo: "Declaração do Simples Nacional do ano: 31 de março do ano seguinte. Só Simples Nacional.",
    descricao: "Declaração de Informações Socioeconômicas e Fiscais do Simples Nacional, do ano anterior.",
    // "Até 31 de março": em fim de semana ou feriado, entrega antes.
    datas: { periodicidade: "ANUAL", mesesAposCompetencia: 3, diaLegal: 31, diasUteisAntes: 0, ajuste: "ANTECIPAR" },
    aplicacao: soRegimes("SIMPLES_NACIONAL"),
  },
  {
    id: "contabil-irpj-csll-trimestral",
    setor: "contabil",
    nome: "IRPJ/CSLL trimestral",
    resumo: "DARF do trimestre até o último dia útil do mês seguinte (abril, julho, outubro e janeiro). Presumido e Real.",
    descricao:
      "Apuração do IRPJ e da CSLL do trimestre e o DARF (cota única ou primeira cota) até o último dia útil do mês seguinte ao fim do trimestre. Vale para o Lucro Presumido e o Lucro Real trimestral — a empresa do Real anual (estimativa mensal) pode ser tirada da carteira desta obrigação.",
    datas: { periodicidade: "TRIMESTRAL", mesesAposCompetencia: 1, diaLegal: null, diasUteisAntes: 0, ajuste: "ANTECIPAR" },
    aplicacao: soRegimes("LUCRO_PRESUMIDO", "LUCRO_REAL"),
  },
  {
    id: "contabil-distribuicao-de-lucros",
    setor: "contabil",
    nome: "Distribuição de lucros",
    resumo: "O lucro distribuído no ano e o informe de rendimentos aos sócios até o último dia útil de fevereiro.",
    descricao:
      "Apurar o lucro distribuído aos sócios no ano e entregar o informe de rendimentos a cada sócio até o último dia útil de fevereiro do ano seguinte. Distribuição acima do lucro presumido pede a escrituração contábil (ECD).",
    datas: { periodicidade: "ANUAL", mesesAposCompetencia: 2, diaLegal: null, diasUteisAntes: 0, ajuste: "ANTECIPAR" },
    aplicacao: soRegimes("SIMPLES_NACIONAL", "LUCRO_PRESUMIDO", "LUCRO_REAL"),
  },
];

export function modeloPronto(id: string | null | undefined): ModeloPronto | null {
  return (id && MODELOS_PRONTOS.find((m) => m.id === id)) || null;
}

/** Os modelos prontos dos setores dados, na ordem do catálogo. */
export function modelosProntosDosSetores(setores: readonly string[]): ModeloPronto[] {
  return MODELOS_PRONTOS.filter((m) => setores.includes(m.setor));
}

/** A descrição que o formulário recebe: o texto e, se houver, a seção das atividades. */
export function descricaoDoModeloPronto(m: Pick<ModeloPronto, "descricao" | "atividades">): string {
  if (!m.atividades?.length) return m.descricao;
  return [m.descricao, "", TITULO_DAS_ATIVIDADES, ...m.atividades.map((a) => `- ${a}`)].join("\n");
}

/** A chave que compara nomes: sem acento, sem maiúscula, sem espaço sobrando. */
export function chaveDoNome(nome: string): string {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** O modelo pronto já foi usado no setor: há um modelo do escritório com o mesmo nome. */
export function jaCadastrado(m: Pick<ModeloPronto, "nome" | "setor">, doEscritorio: readonly { nome: string; sectorCode: string }[]): boolean {
  const chave = chaveDoNome(m.nome);
  return doEscritorio.some((d) => d.sectorCode === m.setor && chaveDoNome(d.nome) === chave);
}

/**
 * Separa a seção "Atividades:" da descrição: o texto que vai na tarefa e as
 * linhas que viram checklist. A seção começa na linha "Atividades:" e segue
 * pelas linhas que começam com "- ", "* " ou "• "; a primeira linha que não é
 * item encerra a seção, e o que vier depois continua no texto. Sem a seção, o
 * texto fica como veio e o checklist sai vazio.
 */
export function separarAtividades(descricao: string | null | undefined): { texto: string | null; atividades: string[] } {
  if (!descricao) return { texto: descricao ?? null, atividades: [] };
  const linhas = descricao.split(/\r?\n/);
  const titulo = chaveDoNome(TITULO_DAS_ATIVIDADES);
  const inicio = linhas.findIndex((l) => chaveDoNome(l) === titulo || chaveDoNome(l) === titulo.replace(/:$/, ""));
  if (inicio < 0) return { texto: descricao, atividades: [] };

  const atividades: string[] = [];
  let fim = inicio + 1;
  for (; fim < linhas.length; fim++) {
    const item = /^\s*(?:[-*•])\s+(.+?)\s*$/.exec(linhas[fim]);
    if (!item) break;
    if (atividades.length < ATIVIDADES_NO_MAXIMO) atividades.push(item[1].slice(0, TAMANHO_DO_ITEM));
  }
  if (atividades.length === 0) return { texto: descricao, atividades: [] };

  const resto = [...linhas.slice(0, inicio), ...linhas.slice(fim)];
  const texto = resto.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { texto: texto || null, atividades };
}
