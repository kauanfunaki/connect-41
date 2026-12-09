// As etapas do Omie por empresa (09/12/2026, MEL-1287, escolha B do Kauan):
// ao abrir uma empresa, a janela mostra 1 Testar → 2 Prévia → 3 Importar.
//
// Regra pura, sem React nem banco, para dar para testar: o que libera cada
// etapa e o motivo de quando ela não abre. A regra é a mesma de antes — a
// prévia só com a conexão em dia, e o "Importar contas" só depois da prévia
// vista nesta tela —, agora escrita na tela em vez de um botão que aparecia
// do nada.

import type { Saude } from "@/lib/integracoes/execucao";

export type ChaveDaEtapa = "testar" | "previa" | "importar";

export const ETAPAS_DO_OMIE: { chave: ChaveDaEtapa; rotulo: string }[] = [
  { chave: "testar", rotulo: "Testar a conexão" },
  { chave: "previa", rotulo: "Ver a prévia" },
  { chave: "importar", rotulo: "Importar" },
];

/** O que a regra precisa saber da empresa. */
export type EstadoDaEmpresaNoOmie = {
  saude: Saude;
  /** Virou para o Connect: as contas não são mais lidas do Omie. */
  virada: boolean;
  /** A prévia das contas foi vista nesta tela, sem erro. */
  previaFeita: boolean;
  /** As contas já foram importadas (alguma vez, ou agora). */
  importou: boolean;
};

export type RegraDaEtapa = {
  chave: ChaveDaEtapa;
  rotulo: string;
  /** Dá para abrir a etapa agora. */
  liberada: boolean;
  /** Por que não abre — a dica da etapa desabilitada. */
  motivo?: string;
  feita: boolean;
  comErro: boolean;
};

export const MOTIVO_SEM_CONEXAO = "Teste a conexão primeiro: a prévia lê o Omie com a chave desta empresa.";
export const MOTIVO_VIRADA = "A empresa virou para o Connect: as contas não são mais lidas do Omie.";
export const MOTIVO_SEM_PREVIA = "Veja a prévia antes: ela mostra o que entraria, sem gravar nada.";

/** O que libera cada etapa, na ordem Testar → Prévia → Importar. */
export function regraDasEtapas(e: EstadoDaEmpresaNoOmie): RegraDaEtapa[] {
  const conectada = e.saude === "ok";
  const motivoDaPrevia = e.virada ? MOTIVO_VIRADA : !conectada ? MOTIVO_SEM_CONEXAO : undefined;
  const motivoDoImportar = motivoDaPrevia ?? (!e.previaFeita ? MOTIVO_SEM_PREVIA : undefined);
  return [
    { chave: "testar", rotulo: ETAPAS_DO_OMIE[0].rotulo, liberada: true, feita: conectada, comErro: e.saude === "com_erro" },
    { chave: "previa", rotulo: ETAPAS_DO_OMIE[1].rotulo, liberada: !motivoDaPrevia, motivo: motivoDaPrevia, feita: e.previaFeita, comErro: false },
    { chave: "importar", rotulo: ETAPAS_DO_OMIE[2].rotulo, liberada: !motivoDoImportar, motivo: motivoDoImportar, feita: e.importou, comErro: false },
  ];
}

/**
 * A etapa em que a empresa abre: a prévia, quando a conexão está em dia e as
 * contas ainda vêm do Omie (é o que se faz de novo a cada visita); senão,
 * Testar.
 */
export function etapaInicial(e: EstadoDaEmpresaNoOmie): ChaveDaEtapa {
  return e.saude === "ok" && !e.virada ? "previa" : "testar";
}

/** A etapa pedida, ou Testar quando a pedida não está liberada. */
export function etapaPossivel(e: EstadoDaEmpresaNoOmie, pedida: ChaveDaEtapa): ChaveDaEtapa {
  return regraDasEtapas(e).find((r) => r.chave === pedida)?.liberada ? pedida : "testar";
}

/** Os passos do `Stepper` (`StepDef`): a atual em destaque, as não liberadas desabilitadas com o motivo na dica. */
export function passosDoOmie(
  e: EstadoDaEmpresaNoOmie,
  atual: ChaveDaEtapa
): { label: string; status: "done" | "current" | "error" | "upcoming"; disabled: boolean; dica?: string }[] {
  return regraDasEtapas(e).map((r) => ({
    label: r.rotulo,
    status: r.chave === atual ? "current" : r.comErro ? "error" : r.feita ? "done" : "upcoming",
    disabled: !r.liberada,
    ...(r.motivo ? { dica: r.motivo } : {}),
  }));
}

export type SituacaoDaConta = { rotulo: string; tom: "sucesso" | "atencao" | "perigo" | "marca" | "neutro"; dica?: string };

const SITUACAO_DA_SAUDE: Record<Saude, Omit<SituacaoDaConta, "dica">> = {
  nunca_rodou: { rotulo: "Não testada", tom: "marca" },
  ok: { rotulo: "Conectada", tom: "sucesso" },
  com_erro: { rotulo: "Com erro", tom: "perigo" },
  desligada: { rotulo: "Desligada", tom: "neutro" },
  parada: { rotulo: "Parada", tom: "atencao" },
};

/**
 * O selo único da linha da tabela. O erro vence; depois, a virada; depois, a
 * saúde da conexão. O detalhe (o erro, a data da virada, se as contas já vêm)
 * vai na dica do selo — nada de texto de resultado dentro da linha.
 */
export function situacaoDaConta(c: {
  saude: Saude;
  lastError: string | null;
  viradaEm: string | null;
  importouAsContas: boolean;
}): SituacaoDaConta {
  if (c.saude === "com_erro") return { ...SITUACAO_DA_SAUDE.com_erro, ...(c.lastError ? { dica: c.lastError } : {}) };
  if (c.viradaEm) return { rotulo: "Virou para o Connect", tom: "sucesso", dica: `Desde ${c.viradaEm}. As notas continuam entrando.` };
  const base = SITUACAO_DA_SAUDE[c.saude];
  if (c.saude !== "ok") return base;
  return { ...base, dica: c.importouAsContas ? "Contas lidas do Omie a cada 6 horas." : "Contas ainda não importadas." };
}
