// O consignado no banco (01/12/2026, funcionalidade-750): os contratos das
// pessoas, as parcelas do mês para a folha e os saldos para a rescisão.

import { getPrisma } from "@/lib/prisma";
import { parcelasDoMes, saldoDevedor, type ContratoConsignado, type ParcelaDoMes, type SaldoNaRescisao } from "./consignado";

const contrato = (c: { id: string; instituicao: string; nomeDaInstituicao: string; contrato: string; valorParcela: unknown; parcelas: number; primeira: string; encerrado: boolean }): ContratoConsignado => ({
  id: c.id,
  instituicao: c.instituicao,
  nomeDaInstituicao: c.nomeDaInstituicao,
  contrato: c.contrato,
  valorParcela: Number(c.valorParcela),
  parcelas: c.parcelas,
  primeira: c.primeira,
  encerrado: c.encerrado,
});

/** As parcelas do mês de cada pessoa. */
export async function consignadosDoMes(tenantId: string, personIds: string[], ano: number, mes: number): Promise<Map<string, ParcelaDoMes[]>> {
  const porPessoa = new Map<string, ParcelaDoMes[]>();
  if (personIds.length === 0) return porPessoa;
  const linhas = await getPrisma().dp2Consignado.findMany({ where: { tenantId, personId: { in: personIds }, encerrado: false }, orderBy: { createdAt: "asc" } });
  for (const l of linhas) {
    const p = parcelasDoMes([contrato(l)], ano, mes);
    if (p.length) porPessoa.set(l.personId, [...(porPessoa.get(l.personId) ?? []), ...p]);
  }
  return porPessoa;
}

/** Os saldos devedores da pessoa no mês do desligamento ("AAAA-MM-DD"). */
export async function consignadosNaRescisao(tenantId: string, personId: string, desligamento: string): Promise<SaldoNaRescisao[]> {
  const ano = Number(desligamento.slice(0, 4));
  const mes = Number(desligamento.slice(5, 7));
  const linhas = await getPrisma().dp2Consignado.findMany({ where: { tenantId, personId, encerrado: false }, orderBy: { createdAt: "asc" } });
  return linhas
    .map((l) => {
      const s = saldoDevedor(contrato(l), ano, mes);
      return { instituicao: l.instituicao, nomeDaInstituicao: l.nomeDaInstituicao, contrato: l.contrato, saldo: s.valor, parcelas: s.parcelas };
    })
    .filter((s) => s.saldo > 0);
}
