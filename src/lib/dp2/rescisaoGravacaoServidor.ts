// A gravação da rescisão de uma pessoa (25/11/2026, funcionalidade-746), tirada
// das ações em 17/12/2026 (FUN-1277): serve à janela individual e à rescisão em
// grupo. A permissão e a empresa em foco são de quem chama.

import { logAudit } from "@/lib/audit";
import { dadosDoDesligamento } from "@/lib/dp/ciclo";
import { getPrisma } from "@/lib/prisma";
import { regimeDaCategoria } from "./categorias";
import { calcularRescisaoDaPessoa, dadosDaRescisao, feriasDepoisDoDesligamento, type EntradaDaTela } from "./rescisaoServidor";
import type { colaboradoresDaEmpresa } from "./servidor";

type Pessoa = Awaited<ReturnType<typeof colaboradoresDaEmpresa>>[number];
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const br = (iso: string) => iso.split("-").reverse().join("/");

/** A folha mensal do mês do desligamento: fechada barra; calculada volta a aberta. */
export async function folhaDoDesligamento(tenantId: string, companyId: string, data: Date) {
  return getPrisma().dp2Competencia.findFirst({
    where: { tenantId, companyId, tipo: "MENSAL", ano: data.getUTCFullYear(), mes: data.getUTCMonth() + 1 },
    select: { id: true, ano: true, mes: true, situacao: true },
  });
}

/**
 * Grava a rescisão: refaz o cálculo no servidor, grava o desligamento na ficha
 * e tira a pessoa da folha mensal do mês. Uma rescisão por pessoa, fora a de
 * quem foi reintegrado (BUG-1402).
 */
export async function gravarRescisaoDaPessoa(
  a: { tenantId: string; userId: string },
  companyId: string,
  pessoa: Pessoa,
  e: EntradaDaTela & { dataAviso: string | null }
): Promise<{ ok: true; id: string; texto: string; folhaId: string | null } | { ok: false; erro: string }> {
  const nao = (erro: string) => ({ ok: false as const, erro });
  if (!pessoa.dp2Vinculo || regimeDaCategoria(pessoa.dp2Vinculo.categoria) !== "CLT") return nao("Escolha um empregado com contrato no DP.");
  const prisma = getPrisma();
  const ja = await prisma.dp2Rescisao.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, reintegradoEm: null }, select: { desligamento: true } });
  if (ja) return nao(`${pessoa.name} já tem rescisão gravada (desligamento em ${br(ja.desligamento.toISOString().slice(0, 10))}): exclua a gravada para gravar outra.`);
  const data = dia(e.desligamento);
  const volta = await prisma.dp2Rescisao.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, reintegradoEm: { gte: data } }, select: { reintegradoEm: true } });
  if (volta) return nao(`${pessoa.name} foi reintegrado(a) em ${br(volta.reintegradoEm!.toISOString().slice(0, 10))}: o novo desligamento vem depois.`);
  if (pessoa.admissionDate && data < pessoa.admissionDate) return nao("O desligamento vem antes da admissão.");
  if (e.dataAviso && e.dataAviso > e.desligamento) return nao("O aviso prévio não pode ser dado depois do último dia trabalhado.");
  const folha = await folhaDoDesligamento(a.tenantId, companyId, data);
  if (folha?.situacao === "FECHADA") return nao(`A folha de ${String(folha.mes).padStart(2, "0")}/${folha.ano} está fechada: reabra para gravar a rescisão nesse mês.`);
  const ferias = await feriasDepoisDoDesligamento(a.tenantId, pessoa.id, e.desligamento);
  if (ferias && ferias > e.desligamento) return nao(`${pessoa.name} tem férias gravadas para ${br(ferias)}, depois do desligamento: exclua essas férias antes, para o saldo entrar na rescisão.`);
  const r = await calcularRescisaoDaPessoa(a.tenantId, pessoa, e);
  if (!r.ok) return r;
  const id = await prisma.$transaction(async (tx) => {
    const gravada = await tx.dp2Rescisao.create({
      data: {
        tenantId: a.tenantId,
        companyId,
        personId: pessoa.id,
        desligamento: data,
        motivo: e.motivo,
        aviso: e.aviso,
        dataAviso: e.dataAviso ? dia(e.dataAviso) : null,
        periodosVencidos: e.vencidos,
        faltas: e.faltas,
        saldoFgts: e.saldoFgts,
        decimoAdiantado: e.adiantado,
        ...dadosDaRescisao(r.calculo, r.media),
        criadoPorId: a.userId,
      },
      select: { id: true },
    });
    // O desligamento da pessoa (decisão 2 do DP único, MIG-1173): a data e a situação.
    await tx.person.update({ where: { id: pessoa.id }, data: dadosDoDesligamento(data) });
    // O vínculo "muda" junto: a API (/api/v1/dp/colaboradores) ordena e pagina
    // pelo updatedAt dele, e o desligamento tem de voltar no fim da lista
    // (08/12/2026, BUG-1273).
    await tx.dp2Vinculo.updateMany({ where: { personId: pessoa.id, tenantId: a.tenantId }, data: { updatedAt: new Date() } });
    if (folha?.situacao === "CALCULADA") await tx.dp2Competencia.update({ where: { id: folha.id }, data: { situacao: "ABERTA" } });
    return gravada.id;
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.rescisao_gravada",
    entityType: "Dp2Rescisao",
    entityId: id,
    metadata: { pessoa: pessoa.name, desligamento: e.desligamento, motivo: e.motivo, aviso: e.aviso, liquido: r.calculo.liquido },
  });
  return {
    ok: true,
    id,
    texto: `Rescisão de ${pessoa.name} gravada, com o desligamento em ${br(e.desligamento)} na ficha. ${pessoa.name} sai da folha mensal do mês do desligamento.`,
    folhaId: folha?.id ?? null,
  };
}
