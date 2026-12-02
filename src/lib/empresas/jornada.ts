// A jornada da empresa: os dias da semana em que ela trabalha (02/12/2026,
// FUN-968). Puro, sem banco — o formulário da empresa (componente cliente)
// importa daqui.
//
// Gravada em `Company.diasDeTrabalho` no formato do Atendimento
// (`AtendimentoConfig.diasDaSemana`): os dias, 0 = domingo, separados por
// vírgula ("1,2,3,4"). Texto, e não sete colunas ou uma tabela: é uma lista
// pequena que só se lê inteira, e quem olha o banco entende sem decodificar.
// Nulo é o padrão, segunda a sexta — e a escolha de segunda a sexta grava nulo,
// para "padrão" ter um jeito só de estar no banco.
//
// Onde vale (decisão do Kauan, 02/12/2026):
// - no prazo interno das obrigações por regime ("N dias úteis antes da data
//   legal"): o dia em que a empresa não trabalha deixa de ser útil
//   (`trabalhaNoDia`). A jornada só tira dias: sábado e domingo seguem fora,
//   porque o escritório não trabalha neles;
// - no DSR do DP: o dia de segunda a sexta em que a empresa não trabalha entra
//   como descanso (`descansoDaJornada`); o sábado continua com o parâmetro
//   "sábado é descanso" do DP, e domingo e feriado continuam descanso.
// A data legal de obrigações e guias não muda, nem o vencimento das
// obrigações recorrentes (src/lib/recurringObligations.ts, que é o vencimento
// legal prorrogado): é o dia útil bancário, por lei.

/** Os dias da semana, 0 = domingo, como `Date.getUTCDay()`. */
export const DIAS_DA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

const POR_EXTENSO = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"] as const;

/** Segunda a sexta: a jornada de quem não escolheu nada. */
export const JORNADA_PADRAO: readonly number[] = [1, 2, 3, 4, 5];

/** Os dias válidos, sem repetição e em ordem. */
function normalizar(dias: Iterable<number>): number[] {
  return [...new Set([...dias].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
}

/** Os dias de um texto gravado ("1,2,3"), na ordem; vazio para texto vazio ou inválido. */
function diasDoTexto(texto: string | null | undefined): number[] {
  if (!texto) return [];
  return normalizar(texto.split(",").map((d) => (d.trim() === "" ? NaN : Number(d.trim()))));
}

function ehPadrao(dias: readonly number[]): boolean {
  return dias.length === JORNADA_PADRAO.length && dias.every((d, i) => d === JORNADA_PADRAO[i]);
}

/** Os dias de trabalho da empresa; sem configuração (ou com lixo gravado), segunda a sexta. */
export function lerJornada(texto: string | null | undefined): number[] {
  const dias = diasDoTexto(texto);
  return dias.length > 0 ? dias : [...JORNADA_PADRAO];
}

/**
 * A jornada que muda alguma conta: os dias, se a empresa escolheu algo diferente
 * de segunda a sexta; `null` se é o padrão — quem recebe `null` faz a conta de
 * sempre.
 */
export function jornadaPersonalizada(texto: string | null | undefined): ReadonlySet<number> | null {
  const dias = lerJornada(texto);
  return ehPadrao(dias) ? null : new Set(dias);
}

/**
 * A jornada para o prazo interno das obrigações por regime: só tira
 * dias de segunda a sexta. A empresa que não trabalha em nenhum deles (só no
 * fim de semana) não tira nada — senão não sobraria dia útil para o prazo.
 */
export function jornadaDosPrazos(texto: string | null | undefined): ReadonlySet<number> | null {
  const jornada = jornadaPersonalizada(texto);
  if (!jornada || !JORNADA_PADRAO.some((d) => jornada.has(d))) return null;
  return JORNADA_PADRAO.every((d) => jornada.has(d)) ? null : jornada;
}

/** O que gravar: `null` para segunda a sexta, senão "1,2,3,4". Sem dia nenhum, `null` também. */
export function textoDaJornada(dias: Iterable<number>): string | null {
  const lista = normalizar(dias);
  if (lista.length === 0 || ehPadrao(lista)) return null;
  return lista.join(",");
}

/** O dia da semana de "AAAA-MM-DD" (0 = domingo). */
export function diaDaSemana(iso: string): number {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).getUTCDay();
}

/** A empresa trabalha neste dia da semana? Sem jornada (`null`), segunda a sexta como sempre: não tira nada. */
export function trabalhaNoDia(iso: string, jornada: ReadonlySet<number> | null | undefined): boolean {
  return !jornada || jornada.has(diaDaSemana(iso));
}

/**
 * Os dias de segunda a sexta em que a empresa não trabalha — o que o DSR do DP
 * passa a contar como descanso. Sábado e domingo não entram: o domingo já é
 * descanso, e o sábado é do parâmetro "sábado é descanso" do DP.
 */
export function descansoDaJornada(texto: string | null | undefined): number[] {
  const jornada = jornadaPersonalizada(texto);
  if (!jornada) return [];
  return JORNADA_PADRAO.filter((d) => !jornada.has(d));
}

/**
 * A jornada em poucas palavras, para a ficha e a revisão: "Segunda a sexta",
 * "Segunda a quinta", "Terça a sábado", "Segunda, quarta e sexta".
 */
export function descreverJornada(texto: string | null | undefined): string {
  const dias = lerJornada(texto);
  const nomes = dias.map((d) => POR_EXTENSO[d]);
  const seguidos = dias.length >= 3 && dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
  const comMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (dias.length === 7) return "Todos os dias";
  if (seguidos) return comMaiuscula(`${nomes[0]} a ${nomes[nomes.length - 1]}`);
  if (nomes.length === 1) return comMaiuscula(nomes[0]);
  return comMaiuscula(`${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`);
}

/**
 * O campo do formulário: `undefined` quando o formulário não traz o campo
 * (outra tela, o importador) — aí a gravação não mexe na jornada —, o texto a
 * gravar, ou o erro.
 */
export function jornadaDoFormulario(form: FormData): { diasDeTrabalho?: string | null; erro?: string } {
  if (!form.has("diasDeTrabalho")) return {};
  const bruto = form.get("diasDeTrabalho");
  const dias = diasDoTexto(typeof bruto === "string" ? bruto : "");
  if (dias.length === 0) return { erro: "Escolha pelo menos um dia de trabalho." };
  return { diasDeTrabalho: textoDaJornada(dias) };
}
