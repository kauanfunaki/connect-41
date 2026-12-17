// Os passos da nova transferência e o que cada um confere antes do
// "Continuar" (02/12/2026, melhoria-959, escolha "A · Mesmo Stepper, quatro
// passos" e decisão 38 do Kauan). Puro: o formulário (HandoffForm) usa, e os
// testes conferem sem montar a tela.
//
// O antigo passo 2, "Setores e tarefas", juntava setores, perguntas do modelo,
// tarefas e descrição, e rolava muito. Virou dois: "Setores e responsáveis"
// (quem faz o quê) e "Detalhes do pedido" (as perguntas que ficaram no modelo,
// o prazo e a Descrição).

import { erroDoPrazo } from "@/lib/handoffPrazo";
import { FALTA_O_CONTRATO } from "@/lib/transferencias/anexosNaTela";

export const PASSOS_DA_TRANSFERENCIA = ["Empresa e assunto", "Setores e responsáveis", "Detalhes do pedido", "Revisar e enviar"] as const;

export const PASSO_DA_EMPRESA = 0;
export const PASSO_DOS_SETORES = 1;
export const PASSO_DOS_DETALHES = 2;
export const PASSO_DA_REVISAO = 3;

/** Os campos que o servidor pode apontar no erro (`CampoDaTransferencia`, sem o "geral"). */
export type CampoDoPasso = "entidade" | "assunto" | "prioridade" | "origem" | "setores" | "prazo" | "contrato" | "documentos";

/** Em que passo mora cada campo: o erro do servidor volta a pessoa para ele. */
export const PASSO_DO_CAMPO: Record<CampoDoPasso, number> = {
  entidade: PASSO_DA_EMPRESA,
  assunto: PASSO_DA_EMPRESA,
  prioridade: PASSO_DA_EMPRESA,
  origem: PASSO_DOS_SETORES,
  setores: PASSO_DOS_SETORES,
  prazo: PASSO_DOS_DETALHES,
  contrato: PASSO_DOS_DETALHES,
  documentos: PASSO_DOS_DETALHES,
};

export type DadosDoAssistente = {
  /** "COMPANY" ou "PERSON": muda só o texto do erro. */
  ehEmpresa: boolean;
  entidade: string;
  /** O assunto já resolvido: o rótulo do modelo ou o texto de "Outro assunto". */
  assunto: string;
  outroAssunto: boolean;
  origem: string;
  /** Quantos setores de destino estão marcados (sem contar a origem). */
  setores: number;
  /** O modelo escolhido tem data-limite. */
  comPrazo: boolean;
  /** "AAAA-MM-DD" ou "". */
  prazo: string;
  /** O modelo exige o contrato de prestação de serviço (17/12/2026, MEL-1438). */
  exigeContrato: boolean;
  /** Quantos arquivos estão no campo do contrato. */
  contratos: number;
};

/**
 * Os erros que barram o "Continuar" de um passo. O passo dos detalhes só
 * confere o prazo e o contrato (as perguntas do modelo são opcionais, como sempre foram); a
 * revisão não tem o que conferir — o servidor confere tudo de novo no envio.
 */
export function errosDoPasso(passo: number, d: DadosDoAssistente, hoje: string): Partial<Record<CampoDoPasso, string>> {
  const e: Partial<Record<CampoDoPasso, string>> = {};
  if (passo === PASSO_DA_EMPRESA) {
    if (!d.entidade) e.entidade = `Escolha ${d.ehEmpresa ? "a empresa" : "a pessoa"}.`;
    if (!d.assunto) e.assunto = d.outroAssunto ? "Escreva o assunto." : "Escolha um assunto ou escreva o seu em “Outro assunto”.";
  }
  if (passo === PASSO_DOS_SETORES) {
    if (!d.origem) e.origem = "Escolha o setor que pede a transferência.";
    if (d.setores === 0) e.setores = "Escolha pelo menos um setor para receber.";
  }
  if (passo === PASSO_DOS_DETALHES && d.exigeContrato && d.contratos === 0) e.contrato = FALTA_O_CONTRATO;
  if (passo === PASSO_DOS_DETALHES && d.comPrazo) {
    const erro = erroDoPrazo(d.prazo, hoje);
    if (erro) e.prazo = erro;
  }
  return e;
}
