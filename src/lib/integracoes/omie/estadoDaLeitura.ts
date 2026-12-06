// O estado do Omie da empresa em foco, na faixa "Trabalhando em" das telas do
// BPO (06/12/2026, MEL-1150, seção 10, alternativa B, e "Ler do Omie agora" da
// seção 2): a equipe do BPO não sabia de quando era o dado que via. As contas
// do Omie são lidas a cada 6 h pelo cron; aqui aparece a hora da última leitura
// e o botão para ler agora.
//
// Cálculo puro: o servidor (`estadoDaLeituraServidor.ts`) lê o banco, e isto
// diz o que mostrar.

import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDate, formatInstantTime } from "@/lib/format";

/** As telas do BPO que mostram o estado do Omie na faixa: as que leem o espelho das contas. */
export const TELAS_COM_O_OMIE_NA_FAIXA = [
  "/pagar",
  "/receber",
  "/lancamentos",
  "/conciliacao",
  "/cobranca",
  "/fluxo-de-caixa",
  "/tabela-dinamica",
  "/dre",
  "/fornecedores-e-sacados",
] as const;

export function telaComOOmieNaFaixa(caminho: string): boolean {
  return TELAS_COM_O_OMIE_NA_FAIXA.some((t) => caminho === t || caminho.startsWith(`${t}/`));
}

export type EstadoDoOmie =
  /** A empresa não tem conta do Omie: a faixa não diz nada. */
  | { tipo: "sem_conta" }
  /** Virou para o Connect: as contas não são mais lidas. */
  | { tipo: "virada"; em: Date }
  /** Tem conta, mas as contas nunca foram importadas (a primeira é em Integrações). */
  | { tipo: "nunca_lida" }
  | {
      tipo: "lida";
      /** Quando foi a última leitura (a que deu certo ou a que falhou); `null` enquanto a primeira não terminou. */
      em: Date | null;
      /** A mensagem da última leitura que falhou; `null` quando deu certo. */
      erro: string | null;
      /** A leitura parou no meio e continua na próxima rodada. */
      incompleta: boolean;
      /** Há uma leitura andando agora. */
      lendo: boolean;
    };

/** O que a faixa recebe do layout: o estado e a hora em que foi lido (o relógio da faixa parte dela). */
export type OmieDaFaixa = { estado: EstadoDoOmie; consultadoEm: string };

export type TomDoEstado = "ok" | "atencao" | "erro" | "neutro";

/** O dia e a hora, curtos: "às 09:12" hoje, "ontem às 18:40", "em 03/12 às 07:00". */
export function quandoFoi(em: Date, agora: Date): string {
  const hora = formatInstantTime(em, { hour: "2-digit", minute: "2-digit" });
  const dia = saoPauloParts(em).dateKey;
  if (dia === saoPauloParts(agora).dateKey) return `às ${hora}`;
  if (dia === saoPauloParts(new Date(agora.getTime() - 24 * 60 * 60 * 1000)).dateKey) return `ontem às ${hora}`;
  const [, mes, d] = dia.split("-");
  return `em ${d}/${mes} às ${hora}`;
}

/** Leitura mais velha que isto já passou de uma rodada do cron (6 h) sem atualizar. */
const ATRASADA_MS = 12 * 60 * 60 * 1000;

/**
 * O que a faixa mostra: o texto da etiqueta, o tom do ponto e se o "Ler agora"
 * aparece. `null` = nada (empresa sem Omie).
 */
export function estadoNaFaixa(
  estado: EstadoDoOmie,
  agora: Date
): { texto: string; tom: TomDoEstado; dica: string; podeLer: boolean } | null {
  switch (estado.tipo) {
    case "sem_conta":
      return null;
    case "virada":
      return {
        texto: "Virou para o Connect",
        tom: "neutro",
        dica: `As contas desta empresa são do Connect desde ${formatInstantDate(estado.em)}; o Omie não é mais lido.`,
        podeLer: false,
      };
    case "nunca_lida":
      return {
        texto: "Omie · contas não importadas",
        tom: "atencao",
        dica: "A conta do Omie está ligada, mas as contas a pagar e a receber ainda não foram importadas. A primeira importação é em Configurações › Integrações.",
        podeLer: false,
      };
    case "lida": {
      if (estado.lendo) return { texto: "Omie · lendo…", tom: "neutro", dica: "Lendo as contas no Omie. A tela se atualiza sozinha quando terminar.", podeLer: false };
      if (estado.erro) {
        const quando = estado.em ? `, ${quandoFoi(estado.em, agora)},` : "";
        return {
          texto: "Omie · a leitura falhou",
          tom: "erro",
          dica: `A última leitura das contas${quando} falhou: ${estado.erro.replace(/\.$/, "")}. A tela mostra o que foi lido antes.`,
          podeLer: true,
        };
      }
      if (!estado.em) return { texto: "Omie · primeira leitura em andamento", tom: "neutro", dica: "A primeira leitura das contas ainda não terminou.", podeLer: true };
      const atrasada = agora.getTime() - estado.em.getTime() > ATRASADA_MS;
      return {
        texto: `Omie · lido ${quandoFoi(estado.em, agora)}`,
        tom: atrasada || estado.incompleta ? "atencao" : "ok",
        dica: estado.incompleta
          ? "A última leitura parou no meio (muitas páginas) e continua sozinha na próxima rodada."
          : "As contas do Omie são lidas sozinhas a cada 6 horas. Para ver agora o que mudou no Omie, use \"Ler agora\".",
        podeLer: true,
      };
    }
  }
}
