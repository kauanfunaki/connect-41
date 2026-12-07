// Gravação dos totalizadores do eSocial (S-5001, S-5002, S-5003, S-5011,
// S-5013): a importação dos XML (funcionalidade-755) e, desde 07/12/2026, os
// que voltam na consulta do lote enviado pelo Assinador.

import { getPrisma } from "@/lib/prisma";
import { lerTotalizadores, type TotalizadorLido } from "./totalizadores";

/** Troca os totalizadores da competência pelos lidos (um por tipo, período e CPF). */
export async function gravarTotalizadores(tenantId: string, companyId: string, competenciaId: string, userId: string, validos: readonly TotalizadorLido[]) {
  const prisma = getPrisma();
  const cpfs = [...new Set(validos.map((v) => v.cpf).filter((c): c is string => !!c))];
  const recibos = [...new Set(validos.map((v) => v.reciboBase).filter((r): r is string => !!r))];
  const [pessoas, eventos] = await Promise.all([
    cpfs.length ? prisma.person.findMany({ where: { tenantId, currentCompanyId: companyId }, select: { id: true, cpf: true } }) : [],
    recibos.length ? prisma.dp2EventoEsocial.findMany({ where: { tenantId, companyId, recibo: { in: recibos } }, select: { id: true, recibo: true } }) : [],
  ]);
  const pessoaDoCpf = new Map(pessoas.map((p) => [(p.cpf ?? "").replace(/\D/g, ""), p.id]));
  const eventoDoRecibo = new Map(eventos.map((e) => [e.recibo, e.id]));
  await prisma.$transaction([
    ...validos.map((v) => prisma.dp2TotalizadorEsocial.deleteMany({ where: { tenantId, companyId, tipo: v.tipo, perApur: v.perApur, cpf: v.cpf } })),
    prisma.dp2TotalizadorEsocial.createMany({
      data: validos.map((v) => ({
        tenantId,
        companyId,
        competenciaId,
        personId: v.cpf ? (pessoaDoCpf.get(v.cpf) ?? null) : null,
        tipo: v.tipo,
        perApur: v.perApur,
        cpf: v.cpf,
        reciboBase: v.reciboBase,
        eventoId: v.reciboBase ? (eventoDoRecibo.get(v.reciboBase) ?? null) : null,
        valores: v.valores,
        arquivo: v.arquivo.slice(0, 255),
        importadoPorId: userId,
      })),
    }),
  ]);
}

/**
 * Os totalizadores que vieram no retorno do lote: cada um vai para a
 * competência do período dele (mensal ou, no "AAAA", a 2ª parcela do 13º).
 * Os de outro empregador e os sem competência no Connect ficam de fora.
 */
export async function gravarTotalizadoresDoRetorno(tenantId: string, companyId: string, userId: string, xmls: readonly string[]): Promise<number> {
  if (xmls.length === 0) return 0;
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { cnpj: true } });
  const raiz = (empresa?.cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  const { lidos } = lerTotalizadores(xmls.map((conteudo, i) => ({ nome: `retorno-do-lote-${i + 1}.xml`, conteudo })));
  const daEmpresa = lidos.filter((l) => !raiz || l.empregador.slice(0, 8) === raiz);
  let gravados = 0;
  for (const perApur of new Set(daEmpresa.map((l) => l.perApur))) {
    const [ano, mes] = perApur.split("-").map(Number);
    const comp = await prisma.dp2Competencia.findFirst({
      where: mes ? { tenantId, companyId, ano, mes, tipo: "MENSAL" } : { tenantId, companyId, ano, tipo: "DECIMO_2" },
      select: { id: true },
    });
    if (!comp) continue;
    const doPeriodo = daEmpresa.filter((l) => l.perApur === perApur);
    await gravarTotalizadores(tenantId, companyId, comp.id, userId, doPeriodo);
    gravados += doPeriodo.length;
  }
  return gravados;
}
