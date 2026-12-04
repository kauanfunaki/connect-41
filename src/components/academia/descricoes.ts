import type { Teste } from "@/lib/academia/regras";

/** Uma frase de cada teste da Academia (10/11/2026), no cartão e na tela da rodada. */
export const DESCRICAO_DO_TESTE: Record<Teste, string> = {
  digitacao: "Um texto para digitar em 60 segundos. Conta a velocidade (palavras por minuto) e a precisão.",
  numeros: "Valores, CNPJs, datas e códigos como os de um extrato, em 60 segundos.",
  logica: "10 questões em 3 minutos, algumas com imagem. Conta os acertos.",
  atalhos: "A tela pede uma ação do Excel ou do Connect e você aperta o atalho. Conta os acertos em 60 segundos.",
};

/**
 * A largura do teste em andamento (04/12/2026, Ajustes Gerais 2, MEL-1073): a
 * mesma na escolha de modo e nível, na rodada e no resultado, nos quatro
 * testes. Eram 896 px na escolha, 1152 na digitação e na lógica e 672 nos
 * atalhos e no resultado: a área alargava ao começar e encolhia ao terminar.
 * 1152 px é a da lógica, que precisa dela para a imagem ao lado das
 * alternativas (MEL-943).
 */
export const LARGURA_DA_RODADA = "mx-auto w-full max-w-6xl";
