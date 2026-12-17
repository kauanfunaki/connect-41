// O ciclo do colaborador no DP único (07/12/2026, MIG-1173, etapa 2): as
// regras puras com que o Connect lê férias, afastamentos e rescisões do DP —
// as gravadas pelas telas do antigo DP 2 (`Dp2Ferias`, `Dp2Rescisao` e os
// S-2230 do eSocial) —, para a Agenda, os alertas, os Indicadores de RH, o
// Meu dia, a Home, os gatilhos do Quadro e a Ceci lerem a mesma coisa.
//
// Antes cada um lia as tabelas do DP atual (`vacations`, `absences`,
// `terminations`), que a etapa 5 apaga (docs/DP-UNICO.md).
//
// Sem banco: o servidor está em `cicloServidor.ts`.

import { periodosAquisitivos, type FeriasDoPeriodo, type HistoricoDeFerias, type SituacaoDoPeriodo } from "@/lib/dp2/periodosDeFerias";
import { NOME_DO_MOTIVO } from "@/lib/dp2/afastamentos";
import { PRAZO_PAGAMENTO_DIAS, statusPrazoPagamento, type PrazoStatus } from "@/lib/rescisaoChecklist";
import type { PersonEmploymentStatus } from "@/generated/prisma/enums";

const DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const meiaNoite = (dia: string) => new Date(`${dia.slice(0, 10)}T00:00:00.000Z`);

// ─── Férias ─────────────────────────────────────────────────────────────────

/** O último dia do gozo ("AAAA-MM-DD"): o início mais os dias, menos um. */
export function fimDoGozo(inicioGozo: Date, diasGozo: number): string {
  return iso(new Date(inicioGozo.getTime() + (Math.max(1, diasGozo) - 1) * DIA));
}

/** O dia da volta ("AAAA-MM-DD"): o dia seguinte ao fim do gozo. */
export function retornoDoGozo(inicioGozo: Date, diasGozo: number): string {
  return iso(new Date(inicioGozo.getTime() + Math.max(1, diasGozo) * DIA));
}

/** A pessoa está de férias no dia ("AAAA-MM-DD")? */
export function emGozoNoDia(inicioGozo: Date, diasGozo: number, dia: string): boolean {
  return iso(inicioGozo) <= dia && dia <= fimDoGozo(inicioGozo, diasGozo);
}

export type PessoaDasFerias = {
  admissao: Date | null;
  desligamento: Date | null;
  /** As férias gravadas, com o início do gozo (para olhar o passado: as gravadas depois de `ref` não contam). */
  ferias: readonly (FeriasDoPeriodo & { inicioGozo?: Date | null; gravadaEm?: Date | null })[];
  /** As férias de antes do DP (FUN-1274). */
  historico?: HistoricoDeFerias | null;
};

export type PeriodoEmAberto = {
  /** "AAAA-MM-DD": o início do período aquisitivo. */
  aquisitivoInicio: string;
  /** O último dia para conceder sem pagar em dobro. */
  concessivoFim: Date;
  saldo: number;
  situacao: Extract<SituacaoDoPeriodo, "A_GOZAR" | "EM_DOBRO">;
};

/**
 * Os períodos de férias em aberto da pessoa no dia `ref`: os aquisitivos já
 * completos que ainda têm saldo (a gozar ou em dobro). É o "férias em aberto"
 * das telas de antes — o registro com o fim do concessivo —, tirado das férias
 * gravadas no DP. Sem admissão, nada.
 */
export function periodosEmAberto(p: PessoaDasFerias, ref: Date): PeriodoEmAberto[] {
  if (!p.admissao || p.admissao > ref) return [];
  if (p.desligamento && p.desligamento <= ref) return [];
  const ate = (d: Date | null | undefined) => !d || d <= ref;
  const gravadas = p.ferias.filter((f) => ate(f.gravadaEm ?? null));
  return periodosAquisitivos(p.admissao, ref, gravadas, p.desligamento, p.historico)
    .filter((x): x is typeof x & { situacao: "A_GOZAR" | "EM_DOBRO" } => x.situacao === "A_GOZAR" || x.situacao === "EM_DOBRO")
    .map((x) => ({ aquisitivoInicio: x.inicio, concessivoFim: meiaNoite(x.concessivoFim), saldo: x.saldo, situacao: x.situacao }));
}

// ─── Rescisão ───────────────────────────────────────────────────────────────

export type PrazoDaRescisao = { ate: Date; diasRestantes: number; status: PrazoStatus; pago: boolean };

/**
 * O prazo de pagamento da rescisão gravada (CLT art. 477 §6º, 10 dias do
 * término). Com a data de pagamento gravada (`dataPagamento`), a rescisão foi
 * paga: o prazo não cobra mais ninguém.
 */
export function prazoDaRescisao(desligamento: Date, dataPagamento: Date | null, hoje: Date): PrazoDaRescisao {
  const s = statusPrazoPagamento(desligamento, hoje);
  return { ate: s.dueDate, diasRestantes: s.diasRestantes, status: s.status, pago: dataPagamento !== null };
}

/**
 * A rescisão ainda pede o DP: sem pagamento gravado e com o prazo de
 * pagamento a vencer ou vencido há menos de 30 dias — depois disso, a lista
 * de "em andamento" deixaria de ser lista (a rescisão do DP não tem situação
 * de "finalizada"; o que fecha é o pagamento gravado).
 */
export function rescisaoEmAndamento(desligamento: Date, dataPagamento: Date | null, hoje: Date): boolean {
  if (dataPagamento) return false;
  const p = prazoDaRescisao(desligamento, null, hoje);
  return p.diasRestantes >= -30;
}

export { PRAZO_PAGAMENTO_DIAS };

/**
 * O que a rescisão gravada escreve na ficha (decisão 2): a data do
 * desligamento e a situação "Desligado" — o que o DP atual gravava ao
 * finalizar o desligamento.
 */
export function dadosDoDesligamento(desligamento: Date) {
  return { dismissalDate: desligamento, employmentStatus: "DESLIGADO" as const };
}

/** Excluída a rescisão, a ficha volta: sem data de desligamento e ativa. */
export const DESFAZ_O_DESLIGAMENTO = { dismissalDate: null, employmentStatus: "ATIVO" as const };

// ─── Afastamentos ───────────────────────────────────────────────────────────

export type AfastamentoDoDp = { motivo: string; inicio: string; fim: string | null };

/** O afastamento está em aberto no dia ("AAAA-MM-DD")? Começou e ainda não terminou. */
export function afastamentoAbertoNoDia(a: AfastamentoDoDp, dia: string): boolean {
  return a.inicio <= dia && (a.fim === null || a.fim >= dia);
}

// ─── A situação do dia ──────────────────────────────────────────────────────
//
// "Em férias" e "Afastado" saem do DP no dia (08/12/2026, BUG-1273): as telas
// do DP antigo gravavam `Person.employmentStatus = EM_FERIAS/AFASTADO/ATIVO`
// ao lançar e ao encerrar férias e afastamentos; o DP único (as férias em
// `Dp2Ferias` e o S-2230 do eSocial) não grava. Ler o campo deixava todo mundo
// "Ativo" — ou "Em férias" para sempre, quem saiu de férias pelo DP antigo.
// O resumo da empresa, a lista, o selo da ficha e a Ceci leem daqui.

/** O que o DP diz da pessoa no dia: de férias (gozo) ou afastada (S-2230 aberto). */
export type SituacaoNoDp = "EM_FERIAS" | "AFASTADO";

/**
 * A situação do vínculo no dia: a admissão em andamento e o desligamento
 * ficam como gravados (a admissão e a rescisão gravam); o resto é o que o DP
 * diz no dia — afastado, em férias ou ativo. O "Em férias" ou "Afastado"
 * gravado à mão (ou pelo DP antigo) sem nada no DP vira "Ativo".
 */
export function situacaoDoDia(gravada: PersonEmploymentStatus, noDp: SituacaoNoDp | null | undefined): PersonEmploymentStatus {
  if (gravada === "DESLIGADO" || gravada === "ADMISSAO_EM_ANDAMENTO") return gravada;
  return noDp ?? "ATIVO";
}

/** O nome do motivo do afastamento (Tabela 18 do eSocial) — é dado médico: só para quem pode ver. */
export function nomeDoMotivo(motivo: string): string {
  return NOME_DO_MOTIVO[motivo] ?? `motivo ${motivo} do eSocial`;
}

/**
 * Os dias corridos de afastamento dentro da janela [de, ate] ("AAAA-MM-DD"),
 * para o absenteísmo. O afastamento sem fim conta até `ate`.
 */
export function diasDeAfastamentoNaJanela(a: AfastamentoDoDp, de: string, ate: string): number {
  const ini = a.inicio > de ? a.inicio : de;
  const fim = a.fim === null || a.fim > ate ? ate : a.fim;
  if (fim < ini) return 0;
  return Math.round((meiaNoite(fim).getTime() - meiaNoite(ini).getTime()) / DIA) + 1;
}

/**
 * Os dias corridos de ausência dentro da janela [de, ate] ("AAAA-MM-DD"),
 * somando as pessoas, para o absenteísmo (08/12/2026, BUG-1273): o
 * afastamento (S-2230), o atestado e a falta. O mesmo dia da mesma pessoa
 * conta uma vez, mesmo em dois registros. O período sem fim conta até `ate`.
 */
export function diasAusentesNaJanela(periodos: readonly { personId: string; inicio: string; fim: string | null }[], de: string, ate: string): number {
  const dias = new Set<string>();
  for (const p of periodos) {
    const ini = p.inicio > de ? p.inicio : de;
    const fim = p.fim === null || p.fim > ate ? ate : p.fim;
    for (let t = meiaNoite(ini).getTime(); t <= meiaNoite(fim).getTime(); t += DIA) dias.add(`${p.personId}|${iso(new Date(t))}`);
  }
  return dias.size;
}

// ─── Endereços ──────────────────────────────────────────────────────────────

/** As telas do DP de cada passo do ciclo (em `/dp/…` desde 10/12/2026, MEL-1320; antes `/dp2/…`). */
export type TelaDoCiclo = "contrato" | "ferias" | "rescisao" | "afastamento" | "aso";

/**
 * O evento do eSocial que filtra a lista de DP › eSocial (08/12/2026,
 * BUG-1273): o afastamento é o S-2230 e o ASO, o S-2220.
 */
const EVENTO_DA_TELA: Partial<Record<TelaDoCiclo, string>> = { afastamento: "S-2230", aso: "S-2220" };

/**
 * O endereço da tela do DP para a pessoa: a empresa vai junto (as telas do DP
 * trabalham uma empresa por vez), e a pessoa já vem aberta onde a tela aceita.
 * O afastamento (S-2230) e o ASO (S-2220) são DP › eSocial. Desde 09/12/2026
 * (MEL-1280, escolha RD1) abrem o que o nome promete: o afastamento, a fila
 * filtrada pelo S-2230 da pessoa; o ASO, a janela do S-2220 com a pessoa
 * escolhida (`?gerar=`).
 */
export function enderecoNoDp(tela: TelaDoCiclo, p: { personId: string; companyId: string | null }): string {
  const q = new URLSearchParams();
  if (p.companyId) q.set("empresa", p.companyId);
  const evento = EVENTO_DA_TELA[tela];
  if (evento) q.set(tela === "aso" ? "gerar" : "tipo", evento);
  q.set("pessoa", p.personId);
  const base = { contrato: "/dp/colaboradores", ferias: "/dp/ferias", rescisao: "/dp/rescisoes", afastamento: "/dp/esocial", aso: "/dp/esocial" }[tela];
  const query = q.toString();
  return query ? `${base}?${query}` : base;
}

// ─── A pessoa que não está na tela ──────────────────────────────────────────
//
// O atalho da ficha (Férias, Rescisão, Contrato e salário), a Agenda e o Meu
// dia abrem a tela do DP com `?pessoa=`. As telas só acham a pessoa na lista
// da empresa — com contrato, e nas Férias não desligada e com vínculo de
// emprego. Antes, quem não estava na lista abria a tela vazia, sem dizer por
// quê, às vezes noutra empresa (08/12/2026, BUG-1273). Agora a tela diz o
// motivo e, se a pessoa está noutra empresa, oferece abrir lá.

export type PessoaPedidaNaTela = {
  nome: string;
  /** A empresa em que o DP lista a pessoa (a da ficha). */
  companyId: string | null;
  temContrato: boolean;
  desligamento: Date | null;
  /** O contrato é de categoria sem vínculo de emprego (sócio, autônomo, estagiário). */
  semVinculoDeEmprego: boolean;
  emAdmissao: boolean;
};

export type PessoaForaDaTela = { texto: string; outraEmpresa: string | null };

const OQUE_A_TELA_FAZ: Record<"contrato" | "ferias" | "rescisao", string> = {
  contrato: "abrir o contrato",
  ferias: "lançar as férias",
  rescisao: "calcular a rescisão",
};

/** Por que a pessoa pedida não aparece na tela da empresa `empresaDaTela`. */
export function pessoaForaDaTela(p: PessoaPedidaNaTela, tela: "contrato" | "ferias" | "rescisao", empresaDaTela: string): PessoaForaDaTela {
  if (!p.companyId) return { texto: `${p.nome} não está em nenhuma empresa: escolha a empresa na ficha da pessoa para ${OQUE_A_TELA_FAZ[tela]}.`, outraEmpresa: null };
  if (p.companyId !== empresaDaTela) return { texto: `${p.nome} é de outra empresa, não desta.`, outraEmpresa: p.companyId };
  if (!p.temContrato) {
    const admissao = p.emAdmissao ? " A admissão ainda está em andamento: o contrato nasce ao concluí-la." : "";
    return { texto: `${p.nome} ainda não tem contrato no DP: cadastre em DP › Colaboradores para ${OQUE_A_TELA_FAZ[tela]}.${admissao}`, outraEmpresa: null };
  }
  if (tela === "ferias" && p.semVinculoDeEmprego) return { texto: `O contrato de ${p.nome} é de categoria sem vínculo de emprego (sócio, autônomo ou estagiário): não tem férias.`, outraEmpresa: null };
  if (tela === "rescisao" && p.semVinculoDeEmprego) return { texto: `O contrato de ${p.nome} é de categoria sem vínculo de emprego (sócio, autônomo ou estagiário): o término sai no eSocial (S-2399), sem rescisão.`, outraEmpresa: null };
  if (tela === "ferias" && p.desligamento) {
    return { texto: `${p.nome} foi desligado(a) em ${iso(p.desligamento).split("-").reverse().join("/")}: as férias vencidas e proporcionais entram na rescisão.`, outraEmpresa: null };
  }
  return { texto: `${p.nome} não aparece nesta tela.`, outraEmpresa: null };
}
