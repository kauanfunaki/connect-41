// O canal do Recrutamento em Configurações › Atendimento (08/12/2026,
// MEL-1211, decisão 2.4 do Kauan): o número do Recrutamento é atendido pelo
// assistente, com horário e mensagens próprios, separados do escritório. Puro,
// sem banco: o assistente (`atendimento.ts`) lê a linha do canal e passa aqui.
//
// O que a configuração do canal muda no assistente:
//
// - **Horário**: o assistente responde a qualquer hora, como antes. O horário é
//   o da equipe: quando o assistente passa a conversa para uma pessoa fora
//   dele, o candidato lê o aviso de fora do horário no lugar do aviso de
//   transferência de sempre (que diz "assim que puderem, te respondem").
// - **Apresentação** (o campo `boasVindas`): a primeira mensagem de cada
//   atendimento. Vazio = o `avisoDeRobo` de sempre.
// - **Fora do horário** (o campo `foraDoHorario`): vazio = o aviso de sempre,
//   a qualquer hora.
//
// Sem linha do canal, ou com os campos vazios, nada muda: é o comportamento de
// antes da configuração por canal.

import { dentroDoHorario, type Horario } from "@/lib/atendimento/regras";
import { avisoDeRobo } from "./decisao";

/** O que o assistente lê da configuração do canal do Recrutamento. */
export type ConfigDoRecrutamento = Horario & { boasVindas: string | null; foraDoHorario: string | null };

/** Na apresentação editada, vira o nome do escritório. */
export const CAMPO_DO_ESCRITORIO = "{escritorio}";

/**
 * O que o candidato lê quando o robô passa a conversa sem ter respondido.
 *
 * Sem isto, para quem está do outro lado o robô simplesmente parou — visto em
 * 25/09: a resposta saiu vazia, a conversa foi para uma pessoa, e o candidato
 * mandou mais duas mensagens sem retorno. Não promete prazo: quem assume pode
 * demorar, e prometer e não cumprir é pior.
 */
export const AVISO_DE_TRANSFERENCIA =
  "Vou chamar alguém da equipe de Recrutamento para continuar com você por aqui. Assim que puderem, te respondem. 🙂";

/** A apresentação do assistente: a editada no canal, com o nome do escritório, ou a de sempre. */
export function apresentacaoDoAssistente(config: Pick<ConfigDoRecrutamento, "boasVindas"> | null, nomeDoEscritorio: string): string {
  const editada = config?.boasVindas?.trim();
  if (!editada) return avisoDeRobo(nomeDoEscritorio);
  return editada.split(CAMPO_DO_ESCRITORIO).join(nomeDoEscritorio);
}

/**
 * O aviso de transferência agora: fora do horário do canal, e com o texto de
 * fora do horário preenchido, é ele; senão, o aviso de sempre.
 */
export function avisoDeTransferencia(config: ConfigDoRecrutamento | null, agora: Date): string {
  const fora = config?.foraDoHorario?.trim();
  if (!config || !fora) return AVISO_DE_TRANSFERENCIA;
  return dentroDoHorario(config, agora) ? AVISO_DE_TRANSFERENCIA : fora;
}
