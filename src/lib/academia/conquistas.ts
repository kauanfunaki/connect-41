// As conquistas da Academia (Fase 2, 11/11/2026 — Controle interno
// funcionalidade-594): medalhas por marcos, tiradas do que já está gravado
// (resultados, desafios e o Hall dos campeões). Puro: o servidor junta os
// fatos (`conquistasServidor.ts`) e as regras dizem o que a pessoa já tem.
//
// Ajustes Gerais 7C (FUN-972, 02/12/2026 — tema F, as 13 mantidas pelo
// Kauan): mais 13, cada uma com a raridade (Rara, Épica ou Lendária). As 12
// de antes passaram a "Comum" (resposta do Kauan às perguntas do 7C, 02/12/2026). As contas que pedem uma lista (série de
// rodadas, meses do Hall, dias de trabalho, metas) moram em `fatos.ts`.
//
// As conquistas aparecem para a própria pessoa no Início; a data em que cada
// uma saiu vai para o Feed (`AcademiaAcontecimento`).

export type FatosDasConquistas = {
  /** Algum resultado valendo, em qualquer teste. */
  temResultado: boolean;
  desafiosFeitos: number;
  /** A maior sequência de dias de trabalho no desafio do dia (`sequencia.ts`). */
  maiorSequencia: number;
  /** O maior PPM valendo na digitação (de texto). */
  maiorPpm: number | null;
  /** Alguma rodada de lógica valendo com todas certas. */
  logicaPerfeita: boolean;
  maiorAcertoNosAtalhos: number | null;
  /** Vezes no pódio (1º a 3º) de um teste num mês encerrado, no Hall. */
  podios: number;
  /** Vezes em 1º. */
  primeirosLugares: number;
  /** Vezes com a maior evolução do mês. */
  maioresEvolucoes: number;

  // ─── 7C ───
  /** Alguma digitação valendo com `VELOCISTA.ppm` PPM e `VELOCISTA.precisao`% ou mais. */
  velocista: boolean;
  /** A maior série de digitações valendo seguidas, no Médio ou no Difícil, com 100% de precisão. */
  maiorSerieDePrecisaoTotal: number;
  /** O maior número de testes diferentes em 1º lugar num mesmo mês, no Hall. */
  primeirosNoMesmoMes: number;
  /** A maior série de meses seguidos no pódio do mesmo teste, no Hall. */
  maiorSerieNoPodio: number;
  /** Alguma lógica valendo no Difícil com todas certas em menos de `LOGICA_RAPIDA_MS`. */
  logicaDificilRapida: boolean;
  /** O maior número de acertos numa rodada valendo de atalhos no Difícil. */
  maiorAcertoNosAtalhosDificil: number | null;
  /** O maior número de tentativas valendo (teste × nível) num mesmo dia. */
  maiorDiaCheio: number;
  /** Meses encerrados com tentativa valendo em todos os dias de trabalho. */
  mesesSemFalta: number;
  /** A maior evolução da pessoa sobre a própria média (%), ou nulo. */
  maiorEvolucaoPessoal: number | null;
  /** O maior número de parabéns recebidos num mesmo mês. */
  maisParabensNumMes: number;
  /** A maior série de metas pessoais batidas no prazo, uma atrás da outra. */
  maiorSerieDeMetas: number;
};

/** Ninguém fez nada ainda: a base dos testes. */
export const SEM_FATOS: FatosDasConquistas = {
  temResultado: false, desafiosFeitos: 0, maiorSequencia: 0, maiorPpm: null, logicaPerfeita: false, maiorAcertoNosAtalhos: null,
  podios: 0, primeirosLugares: 0, maioresEvolucoes: 0,
  velocista: false, maiorSerieDePrecisaoTotal: 0, primeirosNoMesmoMes: 0, maiorSerieNoPodio: 0, logicaDificilRapida: false,
  maiorAcertoNosAtalhosDificil: null, maiorDiaCheio: 0, mesesSemFalta: 0, maiorEvolucaoPessoal: null, maisParabensNumMes: 0, maiorSerieDeMetas: 0,
};

export type CodigoDaConquista =
  | "primeiro-teste" | "primeiro-desafio" | "sequencia-7" | "sequencia-30" | "ppm-40" | "ppm-60" | "ppm-80"
  | "logica-perfeita" | "atalhos-20" | "podio" | "primeiro-lugar" | "maior-evolucao"
  // 7C
  | "velocista" | "mao-cirurgica" | "trinca-de-ouro" | "dono-do-podio" | "sequencia-60" | "sequencia-200" | "logica-sem-erro"
  | "atalho-relampago" | "dia-cheio" | "mes-sem-falta" | "virada" | "querido-da-equipe" | "tres-metas";

/** A raridade (7C): as 12 de antes são "Comum"; as 13 novas, Rara, Épica ou Lendária. */
export type Raridade = "comum" | "rara" | "epica" | "lendaria";
export const ROTULO_DA_RARIDADE: Record<Raridade, string> = { comum: "Comum", rara: "Rara", epica: "Épica", lendaria: "Lendária" };

export type DefinicaoDaConquista = {
  codigo: CodigoDaConquista;
  titulo: string;
  descricao: string;
  raridade: Raridade;
  tem: (f: FatosDasConquistas) => boolean;
};

// ─── Os números das conquistas novas (7C) ────────────────────────────────────

export const VELOCISTA = { ppm: 100, precisao: 95 } as const;
export const SERIE_DE_PRECISAO_TOTAL = 3;
export const TESTES_NA_TRINCA = 3;
export const MESES_NO_PODIO = 3;
export const SEQUENCIA_DO_TRIMESTRE = 60;
export const SEQUENCIA_DO_ANO = 200;
/** "Menos de 1:30". */
export const LOGICA_RAPIDA_MS = 90_000;
export const ACERTOS_DO_RELAMPAGO = 35;
/** 4 testes × 3 níveis. */
export const TENTATIVAS_DO_DIA_CHEIO = 12;
/** % sobre a própria média dos 3 meses anteriores (a regra da evolução, `evolucao.ts`). */
export const EVOLUCAO_DA_VIRADA = 25;
export const PARABENS_DO_QUERIDO = 20;
export const METAS_SEGUIDAS = 3;

export const CONQUISTAS: readonly DefinicaoDaConquista[] = [
  { codigo: "primeiro-teste", titulo: "Primeiro passo", descricao: "Fez o primeiro teste valendo.", raridade: "comum", tem: (f) => f.temResultado },
  { codigo: "primeiro-desafio", titulo: "Desafio aceito", descricao: "Fez o primeiro desafio do dia.", raridade: "comum", tem: (f) => f.desafiosFeitos > 0 },
  { codigo: "sequencia-7", titulo: "Uma semana firme", descricao: "7 dias seguidos no desafio do dia.", raridade: "comum", tem: (f) => f.maiorSequencia >= 7 },
  { codigo: "sequencia-30", titulo: "Um mês firme", descricao: "30 dias seguidos no desafio do dia.", raridade: "comum", tem: (f) => f.maiorSequencia >= 30 },
  { codigo: "ppm-40", titulo: "40 PPM", descricao: "Chegou a 40 palavras por minuto na digitação.", raridade: "comum", tem: (f) => (f.maiorPpm ?? 0) >= 40 },
  { codigo: "ppm-60", titulo: "60 PPM", descricao: "Chegou a 60 palavras por minuto na digitação.", raridade: "comum", tem: (f) => (f.maiorPpm ?? 0) >= 60 },
  { codigo: "ppm-80", titulo: "80 PPM", descricao: "Chegou a 80 palavras por minuto na digitação.", raridade: "comum", tem: (f) => (f.maiorPpm ?? 0) >= 80 },
  { codigo: "logica-perfeita", titulo: "Todas certas", descricao: "Acertou todas as questões numa rodada de lógica.", raridade: "comum", tem: (f) => f.logicaPerfeita },
  { codigo: "atalhos-20", titulo: "Mão no teclado", descricao: "Fez 20 acertos numa rodada de atalhos.", raridade: "comum", tem: (f) => (f.maiorAcertoNosAtalhos ?? 0) >= 20 },
  { codigo: "podio", titulo: "No pódio", descricao: "Ficou entre os 3 primeiros de um teste num mês.", raridade: "comum", tem: (f) => f.podios > 0 },
  { codigo: "primeiro-lugar", titulo: "Primeiro lugar", descricao: "Ficou em 1º num teste num mês.", raridade: "comum", tem: (f) => f.primeirosLugares > 0 },
  { codigo: "maior-evolucao", titulo: "Maior evolução", descricao: "Teve a maior evolução da equipe num mês.", raridade: "comum", tem: (f) => f.maioresEvolucoes > 0 },
  // ─── 7C (FUN-972) ───
  {
    codigo: "velocista", titulo: "Velocista", raridade: "lendaria",
    descricao: `${VELOCISTA.ppm} PPM com ${VELOCISTA.precisao}% de precisão ou mais na digitação, valendo.`,
    tem: (f) => f.velocista,
  },
  {
    codigo: "mao-cirurgica", titulo: "Mão cirúrgica", raridade: "epica",
    descricao: `100% de precisão em ${SERIE_DE_PRECISAO_TOTAL} rodadas seguidas de digitação, no Médio ou no Difícil.`,
    tem: (f) => f.maiorSerieDePrecisaoTotal >= SERIE_DE_PRECISAO_TOTAL,
  },
  {
    codigo: "trinca-de-ouro", titulo: "Trinca de ouro", raridade: "lendaria",
    descricao: `1º lugar em ${TESTES_NA_TRINCA} testes diferentes no mesmo mês.`,
    tem: (f) => f.primeirosNoMesmoMes >= TESTES_NA_TRINCA,
  },
  {
    codigo: "dono-do-podio", titulo: "Dono do pódio", raridade: "epica",
    descricao: `Pódio no mesmo teste por ${MESES_NO_PODIO} meses seguidos.`,
    tem: (f) => f.maiorSerieNoPodio >= MESES_NO_PODIO,
  },
  {
    codigo: "sequencia-60", titulo: "Trimestre firme", raridade: "epica",
    descricao: `${SEQUENCIA_DO_TRIMESTRE} dias de trabalho seguidos no desafio do dia.`,
    tem: (f) => f.maiorSequencia >= SEQUENCIA_DO_TRIMESTRE,
  },
  {
    codigo: "sequencia-200", titulo: "Ano firme", raridade: "lendaria",
    descricao: `${SEQUENCIA_DO_ANO} dias de trabalho seguidos no desafio do dia.`,
    tem: (f) => f.maiorSequencia >= SEQUENCIA_DO_ANO,
  },
  {
    codigo: "logica-sem-erro", titulo: "Lógica sem erro", raridade: "epica",
    descricao: "Todas certas na lógica Difícil em menos de 1:30.",
    tem: (f) => f.logicaDificilRapida,
  },
  {
    codigo: "atalho-relampago", titulo: "Atalho relâmpago", raridade: "epica",
    descricao: `${ACERTOS_DO_RELAMPAGO} acertos numa rodada de atalhos no Difícil.`,
    tem: (f) => (f.maiorAcertoNosAtalhosDificil ?? 0) >= ACERTOS_DO_RELAMPAGO,
  },
  {
    codigo: "dia-cheio", titulo: "Dia cheio", raridade: "rara",
    descricao: `As ${TENTATIVAS_DO_DIA_CHEIO} tentativas valendo (4 testes × 3 níveis) no mesmo dia.`,
    tem: (f) => f.maiorDiaCheio >= TENTATIVAS_DO_DIA_CHEIO,
  },
  {
    codigo: "mes-sem-falta", titulo: "Mês sem falta", raridade: "epica",
    descricao: "Tentativa valendo em todos os dias de trabalho de um mês.",
    tem: (f) => f.mesesSemFalta > 0,
  },
  {
    codigo: "virada", titulo: "Virada", raridade: "rara",
    descricao: `${EVOLUCAO_DA_VIRADA}% de evolução sobre a própria média dos 3 meses anteriores.`,
    tem: (f) => (f.maiorEvolucaoPessoal ?? 0) >= EVOLUCAO_DA_VIRADA,
  },
  {
    codigo: "querido-da-equipe", titulo: "Querido da equipe", raridade: "rara",
    descricao: `${PARABENS_DO_QUERIDO} parabéns recebidos num mês.`,
    tem: (f) => f.maisParabensNumMes >= PARABENS_DO_QUERIDO,
  },
  {
    codigo: "tres-metas", titulo: "Três metas", raridade: "rara",
    descricao: `${METAS_SEGUIDAS} metas pessoais batidas no prazo, uma atrás da outra.`,
    tem: (f) => f.maiorSerieDeMetas >= METAS_SEGUIDAS,
  },
];

const POR_CODIGO = new Map(CONQUISTAS.map((c) => [c.codigo as string, c]));
/** A definição pelo código gravado (nulo para um código que saiu do catálogo). */
export const conquistaPorCodigo = (codigo: string): DefinicaoDaConquista | null => POR_CODIGO.get(codigo) ?? null;

export type ConquistaNaTela = { codigo: CodigoDaConquista; titulo: string; descricao: string; raridade: Raridade | null; tem: boolean };

/** Todas as conquistas, com as que a pessoa já tem primeiro (na ordem do catálogo). */
export function conquistasDe(f: FatosDasConquistas): ConquistaNaTela[] {
  const todas = CONQUISTAS.map((c) => ({ codigo: c.codigo, titulo: c.titulo, descricao: c.descricao, raridade: c.raridade, tem: c.tem(f) }));
  return [...todas.filter((c) => c.tem), ...todas.filter((c) => !c.tem)];
}

/** Os códigos das conquistas que a pessoa tem. */
export const codigosQueTem = (f: FatosDasConquistas): CodigoDaConquista[] => CONQUISTAS.filter((c) => c.tem(f)).map((c) => c.codigo);
