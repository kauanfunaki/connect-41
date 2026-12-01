// Empréstimo consignado na folha (01/12/2026, funcionalidade-750).
//
// Como na Domínio (Processos › Empréstimo Consignado), para o Crédito do
// Trabalhador (eConsignado, Lei 10.820/2003 com a MP 1.292/2025): o contrato
// do colaborador com a instituição (código do banco, número do contrato,
// parcela, número de parcelas e o mês da 1ª) e, a cada folha:
// - a parcela do mês desconta na rubrica do papel CONSIGNADO (natureza 9253
//   no eSocial), com o grupo descFolha do S-1200 (tpDesc 1, a instituição e o
//   contrato); o valor vai junto na guia do FGTS Digital, que repassa ao banco;
// - o desconto não passa da margem consignável: 35% da remuneração
//   disponível (os proventos menos INSS, IRRF e pensão alimentícia). Passou,
//   desconta só a margem e avisa;
// - na rescisão, o saldo devedor desconta das verbas até 35% delas (e vai no
//   S-2299); o que sobrar segue com a instituição (a garantia do FGTS).
//
// Puro, sem banco.

import { reais } from "./formato";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** A margem consignável do Crédito do Trabalhador: 35% da remuneração disponível. */
export const MARGEM_CONSIGNAVEL = 35;

export type ContratoConsignado = {
  id: string;
  /** Código do banco (COMPE), 3 dígitos: vai no instFinanc do descFolha. */
  instituicao: string;
  nomeDaInstituicao: string;
  contrato: string;
  valorParcela: number;
  parcelas: number;
  /** "AAAA-MM": o mês da 1ª parcela. */
  primeira: string;
  /** Encerrado (quitado antes, cancelado): não desconta mais. */
  encerrado: boolean;
};

/** A parcela do contrato no mês (o número e o valor), ou nula fora do prazo. */
export function parcelaNoMes(c: ContratoConsignado, ano: number, mes: number): { numero: number; valor: number } | null {
  if (c.encerrado) return null;
  const [a, m] = c.primeira.split("-").map(Number);
  const numero = (ano - a) * 12 + (mes - m) + 1;
  if (numero < 1 || numero > c.parcelas) return null;
  return { numero, valor: c.valorParcela };
}

/** O saldo devedor a partir do mês (inclusive): as parcelas que faltam × o valor. */
export function saldoDevedor(c: ContratoConsignado, ano: number, mes: number): { parcelas: number; valor: number } {
  if (c.encerrado) return { parcelas: 0, valor: 0 };
  const [a, m] = c.primeira.split("-").map(Number);
  const jaPassaram = Math.max(0, (ano - a) * 12 + (mes - m));
  const faltam = Math.max(0, c.parcelas - jaPassaram);
  return { parcelas: faltam, valor: r2(faltam * c.valorParcela) };
}

export type ParcelaDoMes = { contratoId: string; instituicao: string; nomeDaInstituicao: string; contrato: string; numero: number; parcelas: number; valor: number };

/** As parcelas do mês de todos os contratos da pessoa. */
export function parcelasDoMes(contratos: readonly ContratoConsignado[], ano: number, mes: number): ParcelaDoMes[] {
  const saida: ParcelaDoMes[] = [];
  for (const c of contratos) {
    const p = parcelaNoMes(c, ano, mes);
    if (p) saida.push({ contratoId: c.id, instituicao: c.instituicao, nomeDaInstituicao: c.nomeDaInstituicao, contrato: c.contrato, numero: p.numero, parcelas: c.parcelas, valor: p.valor });
  }
  return saida;
}

/**
 * O desconto de cada parcela dentro da margem: a margem é 35% da remuneração
 * disponível; as parcelas descontam na ordem até ela acabar.
 */
export function descontosDentroDaMargem(parcelas: readonly ParcelaDoMes[], remuneracaoDisponivel: number): { parcela: ParcelaDoMes; descontado: number; memoria: string }[] {
  const margem = r2((Math.max(0, remuneracaoDisponivel) * MARGEM_CONSIGNAVEL) / 100);
  let resta = margem;
  return parcelas.map((p) => {
    const descontado = r2(Math.min(p.valor, Math.max(0, resta)));
    resta = r2(resta - descontado);
    const base = `${p.nomeDaInstituicao} (banco ${p.instituicao}), contrato ${p.contrato}: parcela ${p.numero} de ${p.parcelas}`;
    const memoria =
      descontado < p.valor
        ? `${base}, ${reais(p.valor)}; descontado só ${reais(descontado)}: a margem de ${MARGEM_CONSIGNAVEL}% da remuneração disponível (${reais(remuneracaoDisponivel)}) é ${reais(margem)}`
        : `${base}, ${reais(p.valor)} (margem de ${MARGEM_CONSIGNAVEL}%: ${reais(margem)})`;
    return { parcela: p, descontado, memoria };
  });
}

/** A remuneração disponível: os proventos menos INSS, IRRF e pensão alimentícia (Lei 10.820, art. 2º, § 1º). */
export function remuneracaoDisponivel(itens: readonly { tipo: string; papel: string | null; valor: number }[]): number {
  const proventos = itens.filter((i) => i.tipo === "PROVENTO").reduce((s, i) => s + i.valor, 0);
  const obrigatorios = itens.filter((i) => i.tipo === "DESCONTO" && (i.papel === "INSS" || i.papel === "IRRF" || i.papel === "PENSAO")).reduce((s, i) => s + i.valor, 0);
  return r2(proventos - obrigatorios);
}

export type SaldoNaRescisao = { instituicao: string; nomeDaInstituicao: string; contrato: string; saldo: number; parcelas: number };

/**
 * Na rescisão: o saldo devedor de cada contrato desconta das verbas até 35% do
 * líquido delas (proventos menos INSS e IRRF); o que sobrar fica com a
 * instituição, que cobra pela garantia do FGTS ou direto do trabalhador.
 */
export function descontosNaRescisao(saldos: readonly SaldoNaRescisao[], liquidoDasVerbas: number): { saldo: SaldoNaRescisao; descontado: number; resta: number; memoria: string }[] {
  const margem = r2((Math.max(0, liquidoDasVerbas) * MARGEM_CONSIGNAVEL) / 100);
  let resta = margem;
  return saldos
    .filter((s) => s.saldo > 0)
    .map((s) => {
      const descontado = r2(Math.min(s.saldo, Math.max(0, resta)));
      resta = r2(resta - descontado);
      return {
        saldo: s,
        descontado,
        resta: r2(s.saldo - descontado),
        memoria: `${s.nomeDaInstituicao} (banco ${s.instituicao}), contrato ${s.contrato}: saldo de ${s.parcelas} parcela(s), ${reais(s.saldo)}; até ${MARGEM_CONSIGNAVEL}% do líquido das verbas (${reais(margem)})`,
      };
    });
}

/** Lê o cadastro do contrato. */
export function lerContrato(e: { instituicao: string; nomeDaInstituicao: string; contrato: string; valorParcela: number | null; parcelas: number | null; primeira: string }):
  | { ok: true; contrato: Omit<ContratoConsignado, "id" | "encerrado"> }
  | { ok: false; erro: string } {
  const instituicao = e.instituicao.replace(/\D/g, "").padStart(3, "0");
  if (instituicao.length !== 3 || instituicao === "000") return { ok: false, erro: "O código do banco tem 3 dígitos (ex.: 001, 104, 341)." };
  const nomeDaInstituicao = e.nomeDaInstituicao.trim().slice(0, 80);
  if (nomeDaInstituicao.length < 2) return { ok: false, erro: "Informe o nome da instituição." };
  const contrato = e.contrato.trim().replace(/\s+/g, "").slice(0, 40);
  if (contrato.length < 1) return { ok: false, erro: "Informe o número do contrato." };
  if (e.valorParcela === null || e.valorParcela <= 0) return { ok: false, erro: "Informe o valor da parcela." };
  if (e.parcelas === null || !Number.isInteger(e.parcelas) || e.parcelas < 1 || e.parcelas > 120) return { ok: false, erro: "Número de parcelas entre 1 e 120." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(e.primeira)) return { ok: false, erro: "Informe o mês da 1ª parcela." };
  return { ok: true, contrato: { instituicao, nomeDaInstituicao, contrato, valorParcela: r2(e.valorParcela), parcelas: e.parcelas, primeira: e.primeira } };
}
