// Modelos por função do Meu dia (02/12/2026, FUN-948 — os "modelos do ponto
// C" que o Kauan aprovou junto com a alternativa B). Um modelo é um conjunto
// pronto de blocos para uma função de um setor: escolher no Configurar liga os
// blocos dele e desliga os outros blocos, sem mexer nas origens das listas e
// sem tirar o que o setor fixou.
//
// Ficam no código nesta entrega: modelo editável pelo coordenador pediria
// tabela própria (migration) e tela para geri-los. DP, DP 2, Contábil,
// Societário e Recrutamento entraram com os blocos deles no 2C-2 (02/12/2026).
//
// Só regra: sem banco.

import { definicaoDoBloco, TASK_WIDGETS, type TaskWidgetKey } from "@/lib/taskWidgets";

export type ModeloDoMeuDia = {
  chave: string;
  rotulo: string;
  /** O setor do catálogo — agrupa a lista do Configurar. */
  setor: string;
  blocos: readonly TaskWidgetKey[];
};

export const MODELOS_DO_MEU_DIA: readonly ModeloDoMeuDia[] = [
  {
    chave: "bpo-analista",
    rotulo: "Analista do BPO",
    setor: "bpo",
    blocos: ["agora", "bpo-contas-hoje", "bpo-conciliacao", "andamento", "fila", "prazos-semana"],
  },
  {
    chave: "bpo-contas-a-pagar",
    rotulo: "Contas a pagar",
    setor: "bpo",
    blocos: ["agora", "bpo-contas-hoje", "bpo-aprovacoes", "andamento", "prazos-semana"],
  },
  {
    chave: "bpo-coordenacao",
    rotulo: "Coordenação do BPO",
    setor: "bpo",
    blocos: ["agora", "bpo-aprovacoes", "andamento", "reunioes", "prazos-semana"],
  },
  {
    chave: "fiscal-analista",
    rotulo: "Analista fiscal",
    setor: "fiscal",
    blocos: ["agora", "fiscal-obrigacoes", "fiscal-guias", "andamento", "fila", "prazos-semana"],
  },
  {
    chave: "fiscal-apuracao",
    rotulo: "Apuração e guias",
    setor: "fiscal",
    blocos: ["agora", "fiscal-guias", "fiscal-obrigacoes", "andamento"],
  },
  {
    chave: "fiscal-coordenacao",
    rotulo: "Coordenação do Fiscal",
    setor: "fiscal",
    blocos: ["agora", "fiscal-obrigacoes", "andamento", "reunioes", "prazos-semana"],
  },
  // ─── 2C-2 (02/12/2026) ───
  {
    chave: "dp-analista",
    rotulo: "Analista de DP",
    setor: "dp",
    blocos: ["agora", "dp-ferias", "dp-desligamentos", "andamento", "fila", "prazos-semana"],
  },
  {
    chave: "dp-admissoes",
    rotulo: "Admissões",
    setor: "dp",
    blocos: ["agora", "dp-admissoes", "dp-exames", "andamento", "prazos-semana"],
  },
  {
    chave: "dp-coordenacao",
    rotulo: "Coordenação do DP",
    setor: "dp",
    blocos: ["agora", "dp-admissoes", "dp-desligamentos", "andamento", "reunioes", "prazos-semana"],
  },
  {
    chave: "dp2-folha",
    rotulo: "Analista de folha",
    // No DP desde 07/12/2026 (MIG-1173, etapa 1 do DP único).
    setor: "dp",
    blocos: ["agora", "dp2-folha", "andamento", "fila", "prazos-semana"],
  },
  {
    chave: "contabil-analista",
    rotulo: "Analista contábil",
    setor: "contabil",
    blocos: ["agora", "contabil-revisao", "andamento", "fila", "prazos-semana"],
  },
  {
    chave: "contabil-coordenacao",
    rotulo: "Coordenação do Contábil",
    setor: "contabil",
    blocos: ["agora", "contabil-transferencias", "contabil-revisao", "andamento", "reunioes", "prazos-semana"],
  },
  {
    chave: "societario-analista",
    rotulo: "Analista societário",
    setor: "societario",
    blocos: ["agora", "societario", "societario-licencas", "societario-certidoes", "andamento", "fila"],
  },
  {
    chave: "societario-coordenacao",
    rotulo: "Coordenação do Societário",
    setor: "societario",
    blocos: ["agora", "societario", "societario-licencas", "andamento", "reunioes", "prazos-semana"],
  },
  {
    chave: "recrutamento-recrutador",
    rotulo: "Recrutamento",
    setor: "recrutamento",
    blocos: ["agora", "recrutamento-candidaturas", "recrutamento-vagas", "reunioes", "andamento"],
  },
  {
    chave: "recrutamento-coordenacao",
    rotulo: "Coordenação do Recrutamento",
    setor: "recrutamento",
    blocos: ["agora", "recrutamento-vagas", "andamento", "reunioes", "prazos-semana"],
  },
];

/**
 * Os modelos que servem a um alvo: os que têm algum bloco de setor que ele
 * alcança. Pelo bloco, e não pelo código do setor: o módulo pode ter mudado
 * de setor no escritório, e o admin sem setor alcança todos.
 */
export function modelosDisponiveis(disponiveis: readonly TaskWidgetKey[]): ModeloDoMeuDia[] {
  return MODELOS_DO_MEU_DIA.filter((m) => m.blocos.some((k) => definicaoDoBloco(k).setores && disponiveis.includes(k)));
}

type Limites = { disponiveis: readonly TaskWidgetKey[]; fixos: readonly TaskWidgetKey[] };

/** Os blocos (não as origens) que o modelo deixa ligados, para este alvo. */
function blocosDoModelo(modelo: ModeloDoMeuDia, { disponiveis, fixos }: Limites): Set<TaskWidgetKey> {
  return new Set([...modelo.blocos.filter((k) => disponiveis.includes(k)), ...fixos]);
}

/** O que fica visível ao escolher o modelo: as origens como estão e os blocos do modelo, com os fixos. */
export function aplicarModelo(atuais: readonly TaskWidgetKey[], modelo: ModeloDoMeuDia, limites: Limites): TaskWidgetKey[] {
  const doModelo = blocosDoModelo(modelo, limites);
  return TASK_WIDGETS.filter((w) => (w.grupo === "origem" ? atuais.includes(w.key) : doModelo.has(w.key))).map((w) => w.key);
}

/** O modelo cujos blocos são exatamente os ligados agora — o que o seletor mostra; senão nenhum. */
export function modeloEmUso(atuais: readonly TaskWidgetKey[], modelos: readonly ModeloDoMeuDia[], limites: Limites): string | null {
  const ligados = TASK_WIDGETS.filter((w) => w.grupo === "bloco" && atuais.includes(w.key) && limites.disponiveis.includes(w.key)).map(
    (w) => w.key,
  );
  for (const m of modelos) {
    const doModelo = blocosDoModelo(m, limites);
    if (doModelo.size === ligados.length && ligados.every((k) => doModelo.has(k))) return m.chave;
  }
  return null;
}
