// O que cada colaborador traz de antes do DP (17/12/2026, FUN-1274, entrega 1.4
// do saldo inicial): as férias já gozadas, as faltas do período, o 13º
// adiantado no ano e o saldo do FGTS. Sem isso, quem foi admitido há anos
// aparece com todas as férias vencidas, e a rescisão paga a mais.
//
// Duas listas, coladas do sistema de antes ou de uma planilha:
//
//   Férias, uma linha por período aquisitivo (na Domínio, Processos › Férias ›
//   Períodos Aquisitivos):
//     CPF ; início ; fim ; dias gozados ; dias abonados ; faltas
//   Saldos, uma linha por colaborador (o campo em branco não muda):
//     CPF ; férias quitadas até ; 13º adiantado no ano ; saldo do FGTS
//
// O período do histórico manda no contado pela admissão: quando o de antes
// começa noutro dia (perdeu o direito por afastamento, CLT art. 133, ou teve
// férias coletivas, art. 140), a contagem segue dele.
//
// Puro, sem banco; a leitura está em historicoAnteriorServidor.ts.

import { r2 } from "@/lib/rescisao/constantes";
import { lerNumero } from "./entrada";
import { reais } from "./formato";
import { periodosAquisitivos } from "./periodosDeFerias";

const DIA = 86_400_000;
const soDigitos = (s: string) => s.replace(/\D/g, "");
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const isoDe = (d: Date) => d.toISOString().slice(0, 10);
const br = (iso: string) => iso.split("-").reverse().join("/");
const seguinte = (iso: string) => isoDe(new Date(dia(iso).getTime() + DIA));

export type PessoaDoHistorico = { id: string; nome: string; cpf: string | null; /** "AAAA-MM-DD". */ admissao: string | null };
export type PeriodoAnterior = { personId: string; inicio: string; fim: string; gozados: number; abonados: number; faltas: number };
export type SaldosAnteriores = { personId: string; feriasQuitadasAte: string | null; decimo: { ano: number; valor: number } | null; fgts: { saldo: number; em: string } | null };
export type Leitura<T> = { linhas: T[]; erros: string[]; avisos: string[] };

/** "31/12/2025" ou "2025-12-31" → "2025-12-31"; nulo se não for um dia. */
export function lerDia(bruto: string): string | null {
  const s = bruto.trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  if (!iso) return null;
  const d = dia(iso);
  return !Number.isNaN(d.getTime()) && isoDe(d) === iso && d.getUTCFullYear() >= 1950 && d.getUTCFullYear() <= 2100 ? iso : null;
}

const inteiro = (v: string | undefined): number | null => {
  const s = (v ?? "").trim();
  if (!s) return 0;
  const n = lerNumero(s);
  return n !== null && Number.isInteger(n) && n >= 0 ? n : null;
};

/** Um ano depois, menos um dia: o fim do período aquisitivo inteiro que começa em `inicio`. */
function fimDeUmAno(inicio: string): string {
  const [ano, mes, d] = inicio.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano + 1, mes, 0)).getUTCDate();
  return isoDe(new Date(Date.UTC(ano + 1, mes - 1, Math.min(d, ultimo)) - DIA));
}

/** O que está errado num período de antes do DP, ou nulo. */
export function erroDoPeriodo(p: Omit<PeriodoAnterior, "personId">, admissao: string | null): string | null {
  if (p.fim < p.inicio) return "o fim vem antes do início";
  if (admissao && p.inicio < admissao) return `o período começa antes da admissão (${br(admissao)})`;
  // Um dia de folga: 29/02 e a conta do outro sistema.
  if (p.fim > seguinte(fimDeUmAno(p.inicio))) return "o período aquisitivo tem no máximo 12 meses";
  if (p.gozados > 30 || p.gozados + p.abonados > 30) return "gozados e abonados somam no máximo 30 dias";
  if (p.abonados > 10) return "o abono é de até 10 dias (CLT art. 143)";
  return null;
}

/** O que conferir de um período que não casa com a contagem pela admissão, ou nulo. */
export function avisoDoPeriodo(p: { inicio: string }, admissao: string | null, finsDosOutros: readonly string[]): string | null {
  if (!admissao || p.inicio.slice(5) === admissao.slice(5) || finsDosOutros.some((f) => seguinte(f) === p.inicio)) return null;
  return `o período de ${br(p.inicio)} não começa no aniversário da admissão (${br(admissao).slice(0, 5)}): a contagem passa a seguir dele, e o trecho antes fica sem férias. É o certo depois de férias coletivas ou de afastamento de mais de 6 meses`;
}

function quebrar(texto: string, cabecalho: RegExp): { n: number; campos: string[] }[] {
  const saida: { n: number; campos: string[] }[] = [];
  texto.split(/\r?\n/).forEach((bruta, i) => {
    if (!bruta.trim()) return;
    const campos = bruta.split(/\t|;/).map((c) => c.trim());
    if (saida.length === 0 && i === texto.split(/\r?\n/).findIndex((l) => l.trim()) && cabecalho.test(campos[0] ?? "")) return;
    saida.push({ n: i + 1, campos });
  });
  return saida;
}

const porCpf = (pessoas: readonly PessoaDoHistorico[]) => {
  const mapa = new Map(pessoas.filter((p) => p.cpf).map((p) => [soDigitos(p.cpf!).padStart(11, "0"), p]));
  return (bruto: string) => (soDigitos(bruto) ? mapa.get(soDigitos(bruto).padStart(11, "0")) : undefined);
};

/** As férias de antes do DP coladas: uma linha por período aquisitivo. */
export function lerFeriasAnteriores(texto: string, pessoas: readonly PessoaDoHistorico[]): Leitura<PeriodoAnterior> {
  const achar = porCpf(pessoas);
  const linhas = new Map<string, PeriodoAnterior>();
  const erros: string[] = [];
  for (const { n, campos } of quebrar(texto, /^cpf$/i)) {
    const nao = (m: string) => void erros.push(`Linha ${n}: ${m}.`);
    if (campos.length < 4) {
      nao("são pelo menos 4 campos (CPF; início; fim; dias gozados)");
      continue;
    }
    const pessoa = achar(campos[0]);
    const inicio = lerDia(campos[1]);
    const fim = lerDia(campos[2]);
    const [gozados, abonados, faltas] = [inteiro(campos[3]), inteiro(campos[4]), inteiro(campos[5])];
    if (!pessoa) nao(`o CPF ${campos[0]} não é de nenhum colaborador desta empresa`);
    else if (!inicio || !fim) nao("o início e o fim são datas (DD/MM/AAAA)");
    else if (gozados === null || abonados === null || faltas === null) nao("os dias e as faltas são números inteiros");
    else {
      const p = { inicio, fim, gozados, abonados, faltas };
      const errado = erroDoPeriodo(p, pessoa.admissao);
      if (errado) nao(errado);
      else if (linhas.has(`${pessoa.id}|${inicio}`)) nao(`o período de ${pessoa.nome} que começa em ${br(inicio)} está repetido: some os dias numa linha só`);
      else if ([...linhas.values()].some((o) => o.personId === pessoa.id && o.inicio <= fim && inicio <= o.fim)) nao(`o período de ${br(inicio)} a ${br(fim)} de ${pessoa.nome} se sobrepõe a outro da lista`);
      else linhas.set(`${pessoa.id}|${inicio}`, { personId: pessoa.id, ...p });
    }
  }
  const lidas = [...linhas.values()];
  const avisos = lidas.flatMap((l) => {
    const p = pessoas.find((x) => x.id === l.personId)!;
    const a = avisoDoPeriodo(l, p.admissao, lidas.filter((o) => o.personId === l.personId && o !== l).map((o) => o.fim));
    return a ? [`${p.nome}: ${a}.`] : [];
  });
  return { linhas: lidas, erros, avisos };
}

/** O que está errado em "férias quitadas até", ou nulo. */
export function erroDasQuitadas(ate: string, admissao: string | null, hoje: string): string | null {
  if (ate > hoje) return "as férias só estão quitadas até um dia que já passou";
  if (admissao && ate < admissao) return `as férias quitadas vêm antes da admissão (${br(admissao)})`;
  return null;
}

/** "Férias quitadas até" no meio de um período: ele não conta como quitado. */
export function avisoDasQuitadas(ate: string, admissao: string | null, hoje: string): string | null {
  if (!admissao) return null;
  const periodos = periodosAquisitivos(dia(admissao), dia(hoje), []);
  if (periodos.some((p) => p.fim === ate)) return null;
  const ultimo = periodos.filter((p) => p.fim <= ate).at(-1);
  return ultimo ? `${br(ate)} não é o fim de um período aquisitivo: ficam quitados os que terminam até ${br(ultimo.fim)}` : `nenhum período aquisitivo termina até ${br(ate)}: nada fica quitado`;
}

/** Os saldos por colaborador. O campo em branco fica nulo: quem grava não mexe no que já estava. */
export function lerSaldosAnteriores(texto: string, pessoas: readonly PessoaDoHistorico[], e: { decimoAno: number; fgtsEm: string; hoje: string }): Leitura<SaldosAnteriores> {
  const achar = porCpf(pessoas);
  const linhas = new Map<string, SaldosAnteriores>();
  const erros: string[] = [];
  const avisos: string[] = [];
  for (const { n, campos } of quebrar(texto, /^cpf$/i)) {
    const nao = (m: string) => void erros.push(`Linha ${n}: ${m}.`);
    const [cpf, ateBruto = "", decimoBruto = "", fgtsBruto = ""] = campos;
    const pessoa = achar(cpf);
    const ate = ateBruto ? lerDia(ateBruto) : null;
    const decimo = decimoBruto ? lerNumero(decimoBruto) : null;
    const fgts = fgtsBruto ? lerNumero(fgtsBruto) : null;
    if (!pessoa) nao(`o CPF ${cpf} não é de nenhum colaborador desta empresa`);
    else if (!ateBruto && !decimoBruto && !fgtsBruto) nao("informe pelo menos um dos três: férias quitadas até, 13º adiantado ou saldo do FGTS");
    else if (ateBruto && !ate) nao(`"${ateBruto}" não é uma data (DD/MM/AAAA)`);
    else if ((decimoBruto && (decimo === null || decimo < 0)) || (fgtsBruto && (fgts === null || fgts < 0))) nao("o 13º e o saldo do FGTS são valores em reais");
    else if (ate && erroDasQuitadas(ate, pessoa.admissao, e.hoje)) nao(erroDasQuitadas(ate, pessoa.admissao, e.hoje)!);
    else if (linhas.has(pessoa.id)) nao(`${pessoa.nome} está em mais de uma linha`);
    else {
      const a = ate ? avisoDasQuitadas(ate, pessoa.admissao, e.hoje) : null;
      if (a) avisos.push(`${pessoa.nome}: ${a}.`);
      linhas.set(pessoa.id, { personId: pessoa.id, feriasQuitadasAte: ate, decimo: decimo === null ? null : { ano: e.decimoAno, valor: r2(decimo) }, fgts: fgts === null ? null : { saldo: r2(fgts), em: e.fgtsEm } });
    }
  }
  return { linhas: [...linhas.values()], erros, avisos };
}

/**
 * O saldo do FGTS no desligamento: o informado, mais o FGTS das folhas fechadas
 * no DP cujo depósito vence depois do dia do extrato (dia 20 do mês seguinte,
 * Lei 14.438/2022). Não soma juros nem correção: é ponto de partida, e a base
 * que vale é a do FGTS Digital.
 */
export function saldoDoFgtsNoDesligamento(
  informado: { saldo: number; em: string },
  folhas: readonly { ano: number; mes: number; fgts: number }[],
  desligamento: string
): { valor: number; memoria: string } {
  const depois = folhas.filter((f) => isoDe(new Date(Date.UTC(f.ano, f.mes, 20))) > informado.em && `${f.ano}-${String(f.mes).padStart(2, "0")}` <= desligamento.slice(0, 7));
  const somado = r2(depois.reduce((s, f) => s + f.fgts, 0));
  return { valor: r2(informado.saldo + somado), memoria: `saldo de ${br(informado.em)}${somado > 0 ? ` + ${reais(somado)} das folhas do DP` : ""}, sem juros` };
}
