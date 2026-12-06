// Os formatos que o servidor da Academia entrega às telas (10/11/2026). Só
// tipos, sem banco: os componentes de cliente importam daqui, nunca de
// `servidor.ts` (que puxa o Prisma e quebraria o `next build`).

import type { Alternativa } from "./logica";
import type { CorrecaoDoPedido, OndeDoAtalho } from "./atalhos";
import type { LinhaDaEvolucao, LinhaDoPlacar } from "./evolucao";
import type { CategoriaDoHall } from "./hall";
import type { FaltaParaOProximo, JanelaDoGrafico, SerieDoGrafico } from "./colocacao";
import type { ProgressoDaMeta } from "./metas";
import type { PosicaoNaMedia, PosicaoNoRanking } from "./ranking";
import type { Nivel, Teste } from "./regras";
import type { Sequencia } from "./sequencia";
import type { Raridade } from "./conquistas";
import type { DiaDoFeed, TipoDoFeed } from "./feed";

/** Uma linha do ranking na tela: a posição com o nome e o setor. */
export type LinhaDaTela = PosicaoNoRanking & { nome: string; fotoUrl: string | null; setor: string | null; eu: boolean };

export type RankingNaTela = {
  teste: Teste;
  mes: string;
  nivel: Nivel | null;
  setor: string | null;
  /** A pessoa desligou "Aparecer no ranking": vê só os próprios números. */
  foraDoRanking: boolean;
  topo: LinhaDaTela[];
  /** A linha de quem olha, quando está abaixo do topo. */
  eu: LinhaDaTela | null;
  participantes: number;
  /** Os números de quem olha neste recorte — também para quem está fora do ranking. */
  meusNumeros: PosicaoNoRanking | null;
  /** Onde quem olha está e quanto falta para o de cima (7A); nulo sem resultado ou fora do ranking. */
  proximo: FaltaParaOProximo | null;
};

/** Uma linha da "Média de todos os testes" na tela (melhoria-823). */
export type LinhaDaMediaNaTela = PosicaoNaMedia & ComNome;

export type MediaNaTela = {
  mes: string;
  foraDoRanking: boolean;
  topo: LinhaDaMediaNaTela[];
  eu: LinhaDaMediaNaTela | null;
  participantes: number;
  /** A média de quem olha — também para quem está fora do ranking. */
  meusNumeros: PosicaoNaMedia | null;
  /** Quantos testes contaram na média do mês (os que alguém fez). */
  testesNoMes: number;
  /** Onde quem olha está na média e quanto falta para o de cima (7A). */
  proximo: FaltaParaOProximo | null;
};

/**
 * A colocação de quem olha no mês (a coluna "Eu" do ranking, 7A): em cada
 * teste, a posição no ranking geral e o número; e a posição na média. Fora do
 * ranking, só o número.
 */
export type ColocacaoNoMes = {
  aparece: boolean;
  testes: Record<Teste, { posicao: number | null; participantes: number; numero: string | null }>;
  media: { posicao: number; media: number } | null;
};

/** A evolução de quem olha nos 30 dias do gráfico (7A). */
export type GraficoDoMes = JanelaDoGrafico & SerieDoGrafico;

export type MelhorDoMes ={ nivel: Nivel; ppm: number | null; acertos: number | null; total: number | null; precisao: number };

export type ResumoDoTeste = {
  teste: Teste;
  melhor: MelhorDoMes | null;
  /** Posição no ranking geral do mês (todos os níveis), ou nulo. */
  posicao: number | null;
  participantes: number;
  /** Os níveis em que a tentativa valendo de hoje já foi usada. */
  usadosHoje: Nivel[];
  /** O topo do ranking geral (só no Início), e a linha de quem olha abaixo dele. */
  topo: LinhaDaTela[];
  eu: LinhaDaTela | null;
};

/** A meta pessoal na tela (Fase 2): o que a pessoa quer, até quando, e o quanto já chegou. */
export type MetaNaTela = {
  teste: Teste;
  nivel: Nivel | null;
  alvo: number;
  prazo: string;
  /** "60 PPM em Digitação, nível Médio". */
  texto: string;
  progresso: ProgressoDaMeta;
};

/** O desafio do dia de quem olha (Fase 2). */
export type DesafioDeHoje = {
  /** Há texto no banco para o desafio de hoje? */
  disponivel: boolean;
  feitoHoje: boolean;
  /** A tentativa de hoje já foi gasta (começou), feita ou não. */
  usadoHoje: boolean;
  /** O resultado de hoje, quando feito. */
  resultado: { ppm: number; precisao: number } | null;
  sequencia: Sequencia;
};

export type ResumoDaAcademia = {
  mes: string;
  aparece: boolean;
  premio: string | null;
  /** O prêmio da maior evolução do mês (Fase 2). */
  premioDaEvolucao: string | null;
  testes: Record<Teste, ResumoDoTeste>;
  /** A melhor colocação entre os testes ("Posição em novembro"). */
  melhorPosicao: { teste: Teste; posicao: number; participantes: number } | null;
  /** Há o que servir em cada nível (textos e questões ativos)? Números e atalhos sempre. */
  disponivel: Record<Teste, Record<Nivel, boolean>>;
  desafio: DesafioDeHoje;
  meta: MetaNaTela | null;
};

export type RodadaServida =
  | {
      teste: "digitacao" | "numeros";
      sessaoId: string;
      nonce: string;
      nivel: Nivel;
      valendo: boolean;
      texto: string;
      expiraEm: string;
      /** O desafio do dia (Fase 2): digitação, com o texto do dia. */
      desafio?: boolean;
    }
  | {
      teste: "logica";
      sessaoId: string;
      nonce: string;
      nivel: Nivel;
      valendo: boolean;
      questoes: { id: string; enunciado: string; imagemUrl: string | null; alternativas: Alternativa[] }[];
      expiraEm: string;
    }
  | {
      /** Atalhos (Fase 2): os pedidos, sem as teclas — a correção é do servidor. */
      teste: "atalhos";
      sessaoId: string;
      nonce: string;
      nivel: Nivel;
      valendo: boolean;
      pedidos: { id: string; acao: string; onde: OndeDoAtalho }[];
      expiraEm: string;
    };

export type ResultadoDoEnvio =
  | {
      ok: true;
      teste: Teste;
      nivel: Nivel;
      valendo: boolean;
      ppm: number | null;
      acertos: number | null;
      total: number | null;
      precisao: number;
      duracaoMs: number;
      /** Atalhos: cada pedido respondido, com o certo. */
      correcao?: CorrecaoDoPedido[];
      /** O desafio do dia: a sequência depois dele. */
      desafio?: { sequencia: Sequencia };
      /** O resultado gravado: o Feed (7C) confere o recorde sem contar ele mesmo. */
      resultadoId?: string;
    }
  | { ok: false; erro: string };

// ─── Fase 2 (11/11/2026): evolução, placar, Hall e parabéns ──────────────────

type ComNome = { nome: string; fotoUrl: string | null; setor: string | null; eu: boolean };
export type LinhaDaEvolucaoNaTela = LinhaDaEvolucao & ComNome;

export type EvolucaoNaTela = {
  teste: Teste;
  mes: string;
  foraDoRanking: boolean;
  topo: LinhaDaEvolucaoNaTela[];
  eu: LinhaDaEvolucaoNaTela | null;
  participantes: number;
  /** A evolução de quem olha, mesmo sem ter melhorado (ou fora do ranking). */
  minha: Omit<LinhaDaEvolucao, "posicao"> | null;
};

export type PlacarNaTela = {
  teste: Teste;
  mes: string;
  foraDoRanking: boolean;
  linhas: (LinhaDoPlacar & { setor: string; meu: boolean })[];
  /** Setores com resultado no mês que ficaram de fora por ter menos pessoas que o mínimo. */
  setoresDeFora: number;
};

export type CampeaoNaTela = {
  categoria: CategoriaDoHall;
  posicao: number;
  userId: string;
  nome: string;
  fotoUrl: string | null;
  teste: Teste;
  valor: string;
  premio: string | null;
  eu: boolean;
};
export type MesDoHall = { mes: string; campeoes: CampeaoNaTela[] };

/**
 * Os "Parabéns" que quem olha já mandou num mês, por tipo (o teste ou
 * "evolucao"): a lista dos ids de quem recebeu. `podeMandar` falso esconde o
 * botão (somente leitura, fora do ranking, visitando outro escritório).
 */
export type ParabensDeQuemOlha = { podeMandar: boolean; enviados: Record<string, string[]> };

// ─── Feed (Ajustes Gerais 7C, FUN-972) ───────────────────────────────────────

/** Um item do Feed na tela: quem, o que aconteceu, e os parabéns do item. */
export type ItemDoFeed = {
  id: string;
  userId: string;
  nome: string;
  fotoUrl: string | null;
  eu: boolean;
  tipo: TipoDoFeed;
  /** "ganhou a conquista", "bateu a meta"… */
  acao: string;
  /** "Velocista", "60 PPM em Digitação"… */
  destaque: string;
  /** A raridade, nas conquistas novas. */
  raridade: Raridade | null;
  dia: string;
  /** "14:32", em São Paulo. */
  hora: string;
  parabens: number;
  /** Quem olha já deu parabéns neste item. */
  dei: boolean;
  /** A linha de baixo do título do cartão (04/12/2026, MEL-1073): o que a conquista pede, ou o que foi batido. */
  descricao: string | null;
  /** Os últimos que deram parabéns (até 3), para as fotos no pé do cartão. */
  quemDeu: { id: string; nome: string; fotoUrl: string | null; eu: boolean }[];
};

/** Um parabéns que quem olha recebeu, na coluna "Para você" do Feed (04/12/2026, MEL-1073). */
export type ParabensParaVoce = {
  id: string;
  /** "Paulo Lima e Ana Ribeiro", "Paulo Lima, Ana Ribeiro e mais 2". */
  quem: string;
  verbo: "te deu" | "te deram";
  /** "pela meta 50 PPM em Números", "pelo ranking de Digitação de outubro". */
  peloQue: string;
  /** "Hoje, 10:15", "Ontem, 18:02", "29 de novembro". */
  quando: string;
};

export type FeedNaTela = {
  dias: DiaDoFeed<ItemDoFeed>[];
  /** Quem olha pode dar parabéns (faz teste no escritório e aparece no ranking). */
  podeMandar: boolean;
  /** Quem olha saiu do ranking: vê só os próprios itens. */
  foraDoRanking: boolean;
  /** A migration do Feed ainda não rodou: a tela mostra o vazio, sem cair. */
  indisponivel: boolean;
  /**
   * Quantos itens de cada tipo nos 30 dias, para as abas do Feed (06/12/2026,
   * MEL-1143). Não dependem do tipo escolhido: a aba "Conquistas" diz 9 mesmo
   * com "Recordes" aberta.
   */
  contagens: Record<TipoDoFeed, number>;
  /** Os parabéns que quem olha recebeu nos últimos 30 dias, do mais novo para o mais antigo (até 5). */
  paraVoce: ParabensParaVoce[];
  /** Os parabéns recebidos no mês (do Feed e do ranking). */
  parabensNoMes: number;
  /** Os dias seguidos no desafio do dia de quem olha. */
  sequencia: number;
};

export type TextoNaTela = {
  id: string;
  nivel: Nivel;
  conteudo: string;
  ativo: boolean;
  doHub: boolean;
  criadoEm: string;
  /** Quantas vezes saiu nas rodadas (7B). */
  sorteado: number;
  /** O PPM médio de quem terminou a rodada com ele, ou nulo (7B). */
  mediaPpm: number | null;
};
export type QuestaoNaTela = {
  id: string;
  nivel: Nivel;
  enunciado: string;
  imagemUrl: string | null;
  alternativas: Alternativa[];
  correta: number;
  ativo: boolean;
  doHub: boolean;
  /** Quando foi cadastrada (a ordem do banco, 04/12/2026). */
  criadoEm: string;
  /** Quantas rodadas de lógica a serviram (7B). */
  sorteado: number;
};

/** Os prêmios de um mês na administração: o texto guardado e o interruptor de cada um (06/12/2026, MEL-1143). */
export type PremiosDoMesNaAdministracao = { podio: string; evolucao: string; podioLigado: boolean; evolucaoLigada: boolean };
