// Meses e dias de calendário da área da Controladoria (17/12/2026). Tudo em
// texto: "AAAA-MM" e "AAAA-MM-DD", sem fuso no meio da conta.

const dois = (n: number) => String(n).padStart(2, "0");
const indice = (mes: string) => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1;

export const ehMes = (v: unknown): v is string => typeof v === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
export const ehDia = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

export function somarMeses(mes: string, n: number): string {
  const i = indice(mes) + n;
  return `${Math.floor(i / 12)}-${dois((i % 12) + 1)}`;
}

/** Os `n` meses que terminam em `ate`, do mais antigo para o mais novo. */
export const ultimosMeses = (ate: string, n: number): string[] => Array.from({ length: n }, (_, i) => somarMeses(ate, i - n + 1));

export const mesesEntre = (de: string, ate: string): number => indice(ate) - indice(de);

export const primeiroDia = (mes: string) => `${mes}-01`;

export function ultimoDia(mes: string): string {
  const [a, m] = [Number(mes.slice(0, 4)), Number(mes.slice(5, 7))];
  return `${mes}-${dois(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
}

export function somarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export const diasEntre = (de: string, ate: string): number => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

const CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "dez/26" */
export const mesCurto = (mes: string) => `${CURTOS[Number(mes.slice(5, 7)) - 1]}/${mes.slice(2, 4)}`;
/** "dezembro de 2026" */
export const mesLongo = (mes: string) => `${LONGOS[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
/** "17/12/2026" */
export const diaBR = (dia: string) => dia.split("-").reverse().join("/");
