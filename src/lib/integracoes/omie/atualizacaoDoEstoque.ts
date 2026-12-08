// "Atualizado há X" e "Atualizar do Omie" (08/12/2026, BUG-1200, escolha E2 =
// A do Kauan). O que a tela Estoque do cliente diz da última leitura do Omie,
// ao lado do botão: quando foi, se foi automática ou pedida, se está
// atualizando agora e quando o Omie deixa pedir de novo.
//
// Só com o que o banco já guarda na linha da leitura (`OmieStockRead`): o
// início (`startedAt`), o fim (`finishedAt`), o início da última que deu certo
// (`lastSuccessAt`), a situação e como começou (`trigger`). Nada de coluna
// nova. Por isso duas coisas são aproximadas, e ditas assim:
//
// - "automática/pedida" só aparece quando a última leitura deu certo e nenhuma
//   outra começou depois: o `trigger` é o da leitura mais recente.
// - a duração da anterior, mostrada enquanto atualiza, é o fim gravado menos o
//   início da última que deu certo — só quando a conta dá até 15 minutos (a
//   leitura desiste em 10). Se a última tentativa falhou, a conta passa disso
//   quase sempre, e a frase não aparece.
//
// Puro: serve ao componente cliente e aos testes.

import { addDaysToKey, saoPauloParts } from "@/lib/agenda";
import { formatInstantTime } from "@/lib/format";

/** A mesma consulta em menos de 60 s não traz dado no Omie (ajuda do Omie). */
export const INTERVALO_DO_OMIE_MS = 60_000;
/** Mais velha que isso, a leitura fica em amarelo. */
export const LEITURA_ATRASADA_MS = 24 * 60 * 60_000;
/** Conta de duração maior que isso não é de uma leitura só (ver acima). */
const DURACAO_PLAUSIVEL_MS = 15 * 60_000;

export type ComoComecou = "tela" | "botao" | "madrugada";

/** A leitura como a tela recebe: instantes em milissegundos, para passar ao cliente. */
export type LeituraNaTela = {
  lendo: boolean;
  comecouEm: number | null;
  /** O início da última leitura que deu certo: a hora dos números na tela. */
  lidaEm: number | null;
  /** O fim da leitura mais recente que terminou, tenha dado certo ou não. */
  terminouEm: number | null;
  /** A leitura mais recente falhou. */
  falhou: boolean;
  gatilho: ComoComecou;
};

export type EstadoDaAtualizacao = "atualizando" | "em-dia" | "atrasada" | "falhou" | "nunca";

export function estadoDaAtualizacao(l: LeituraNaTela, agora: number): EstadoDaAtualizacao {
  if (l.lendo) return "atualizando";
  if (l.falhou) return "falhou";
  if (l.lidaEm === null) return "nunca";
  return agora - l.lidaEm > LEITURA_ATRASADA_MS ? "atrasada" : "em-dia";
}

const horaDe = (ms: number) => formatInstantTime(new Date(ms), { hour: "2-digit", minute: "2-digit" });

/** "hoje às 03:12", "ontem às 03:12", "05/12 às 03:12" (com o ano, se for de outro). */
export function diaEHora(ms: number, agora: number): string {
  const dia = saoPauloParts(new Date(ms)).dateKey;
  const hoje = saoPauloParts(new Date(agora)).dateKey;
  const h = horaDe(ms);
  if (dia === hoje) return `hoje às ${h}`;
  if (dia === addDaysToKey(hoje, -1)) return `ontem às ${h}`;
  const data = `${dia.slice(8, 10)}/${dia.slice(5, 7)}${dia.slice(0, 4) === hoje.slice(0, 4) ? "" : `/${dia.slice(0, 4)}`}`;
  return `${data} às ${h}`;
}

/** "agora", "há 40 s"/"há 5 min"/"há 7 h"/"há 2 dias" — `comSegundos` só para o que está contando. */
export function haQuanto(ms: number, agora: number, comSegundos = false): string {
  const segundos = Math.max(0, Math.floor((agora - ms) / 1000));
  if (segundos < 60) return comSegundos ? `há ${segundos} s` : "agora";
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}

/** "40 s", "1 min 20 s", "3 min". */
export function duracaoEmTexto(ms: number): string {
  const segundos = Math.max(1, Math.round(ms / 1000));
  if (segundos < 60) return `${segundos} s`;
  const minutos = Math.floor(segundos / 60);
  const resto = segundos % 60;
  return resto === 0 || minutos >= 5 ? `${minutos} min` : `${minutos} min ${resto} s`;
}

/** Quanto levou a última leitura que deu certo, quando a conta é confiável (ver o topo). */
export function duracaoDaAnterior(l: Pick<LeituraNaTela, "lidaEm" | "terminouEm">): number | null {
  if (l.lidaEm === null || l.terminouEm === null) return null;
  const d = l.terminouEm - l.lidaEm;
  return d > 0 && d <= DURACAO_PLAUSIVEL_MS ? d : null;
}

/**
 * Até quando o Omie ainda recusa a mesma consulta: um minuto depois do fim da
 * leitura mais recente (é a mesma conta do servidor, que recusa o botão nesse
 * minuto). `null` quando já pode.
 */
export function podeAtualizarEm(l: Pick<LeituraNaTela, "lendo" | "terminouEm">, agora: number): number | null {
  if (l.lendo || l.terminouEm === null) return null;
  const libera = l.terminouEm + INTERVALO_DO_OMIE_MS;
  return libera > agora ? libera : null;
}

/** O que a tela escreve ao lado do botão e no próprio botão. */
export type TextoDaAtualizacao = {
  estado: EstadoDaAtualizacao;
  /** A frase principal: "Atualizado há 7 h", "Atualizando do Omie". */
  frase: string;
  /** O complemento em letra apagada: "hoje às 03:12, automática". */
  detalhe: string | null;
  /** O rótulo do botão. */
  botao: string;
  /** O botão espera o minuto do Omie (ou a leitura que anda). */
  travado: boolean;
};

export function textoDaAtualizacao(l: LeituraNaTela, agora: number): TextoDaAtualizacao {
  const estado = estadoDaAtualizacao(l, agora);
  const libera = podeAtualizarEm(l, agora);
  const botaoLivre = estado === "falhou" || estado === "atrasada" ? "Tentar de novo" : "Atualizar do Omie";
  const botao = libera !== null ? `Pode atualizar às ${horaDe(libera)}` : botaoLivre;
  const travado = estado === "atualizando" || libera !== null;

  if (estado === "atualizando") {
    return {
      estado,
      frase: "Atualizando do Omie",
      detalhe: l.comecouEm !== null ? `começou ${haQuanto(l.comecouEm, agora, true)}` : null,
      botao: "Atualizando…",
      travado,
    };
  }
  if (estado === "nunca") return { estado, frase: "Ainda não atualizado", detalhe: null, botao, travado };
  if (estado === "falhou") {
    const deHoje = l.terminouEm !== null && saoPauloParts(new Date(l.terminouEm)).dateKey === saoPauloParts(new Date(agora)).dateKey;
    const qual = deHoje ? "a de hoje não deu certo" : "a última não deu certo";
    return {
      estado,
      frase: l.lidaEm !== null ? `Atualizado ${diaEHora(l.lidaEm, agora)}` : "Não deu para atualizar",
      detalhe: l.lidaEm !== null ? qual : null,
      botao,
      travado,
    };
  }
  const lidaEm = l.lidaEm as number;
  if (estado === "atrasada") return { estado, frase: `Atualizado ${diaEHora(lidaEm, agora)}`, detalhe: "faz mais de um dia", botao, travado };
  const como = l.gatilho === "botao" ? "pedida" : "automática";
  const ha = haQuanto(lidaEm, agora);
  return { estado, frase: ha === "agora" ? "Atualizado agora" : `Atualizado ${ha}`, detalhe: `${diaEHora(lidaEm, agora)}, ${como}`, botao, travado };
}

/**
 * A frase sob a barrinha enquanto atualiza: os números na tela são os de
 * antes, e quanto a anterior levou.
 */
export function fraseDeQuemEspera(l: LeituraNaTela, agora: number): string | null {
  if (!l.lendo || l.lidaEm === null) return null;
  const duracao = duracaoDaAnterior(l);
  const levou = duracao !== null ? ` A última atualização levou ${duracaoEmTexto(duracao)}.` : "";
  return `Pode continuar usando a tela: até terminar, os números são os de ${diaEHora(l.lidaEm, agora)}.${levou}`;
}
