// Processos, registro preliminar e cessão no banco (01/12/2026,
// funcionalidade-756): monta os eventos com o cadastro e guarda na fila do
// eSocial. Os eventos estão em processosECessao.ts.

import { getPrisma } from "@/lib/prisma";
import { hojeIso } from "@/lib/datas/calendario";
import { doVinculo, empregadorDaEmpresa, guardar } from "./servidor";
import { estabDoEmpregador, geradorDeIdAgora } from "./eventos";
import {
  eventoS1070,
  eventoS2190,
  eventoS2231,
  eventoS2500,
  eventoS2501,
  periodosDoXmlDoS2500,
  type Cessao,
  type ProcessoDaEmpresa,
  type ProcessoTrabalhista,
  type TributosDoProcesso,
} from "./processosECessao";

type Resultado = { ok: true; total: number; prontos: number; comPendencia: number; retificacao?: boolean } | { ok: false; erro: string };
const SEM_CONTRATO = "Colaborador sem contrato no DP (crie em DP › Colaboradores).";

/** O recibo do evento aceito com a mesma referência, para a retificação. */
async function aceitoDe(tenantId: string, companyId: string, tipo: string, referencia: string) {
  return getPrisma().dp2EventoEsocial.findFirst({
    where: { tenantId, companyId, tipo, referencia, situacao: "ACEITO", recibo: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { id: true, recibo: true },
  });
}

export async function gerarS1070(tenantId: string, companyId: string, p: ProcessoDaEmpresa, userId: string): Promise<Resultado> {
  const empregador = await empregadorDaEmpresa(tenantId, companyId, p.iniValid || hojeIso().slice(0, 7));
  if (!empregador) return { ok: false, erro: "Empresa não encontrada." };
  const ev = eventoS1070(empregador, p, geradorDeIdAgora(empregador.cnpj || "0"));
  return { ok: true, ...(await guardar(tenantId, companyId, null, userId, [ev])) };
}

export async function gerarS2190(tenantId: string, personId: string, userId: string): Promise<Resultado> {
  const v = await doVinculo(tenantId, personId, hojeIso().slice(0, 7));
  if (!v) return { ok: false, erro: SEM_CONTRATO };
  const t = v.t;
  const registro = {
    personId: t.personId,
    nome: t.nome,
    cpf: t.cpf,
    nascimento: t.nascimento,
    admissao: t.admissao,
    matricula: t.matricula,
    categoria: t.categoria,
    natAtividade: "1",
    ctps: { cbo: t.dados.cbo, salario: t.salario, undSalFixo: t.tipoSalario === "HORISTA" ? "1" : "5", tpContr: t.dados.tipoContrato ?? "1", dtTerm: t.dados.dataTermino },
  };
  const previa = eventoS2190(v.empregador, registro, v.novoId);
  const aceito = await aceitoDe(tenantId, v.companyId, "S-2190", previa.referencia);
  const ev = aceito ? { ...eventoS2190(v.empregador, registro, v.novoId, aceito.recibo), alvoId: aceito.id } : previa;
  return { ok: true, retificacao: !!aceito, ...(await guardar(tenantId, v.companyId, null, userId, [ev])) };
}

export async function gerarS2231(tenantId: string, personId: string, c: Cessao, userId: string): Promise<Resultado> {
  const v = await doVinculo(tenantId, personId, (c.inicio?.data ?? c.fim?.data ?? hojeIso()).slice(0, 7));
  if (!v) return { ok: false, erro: SEM_CONTRATO };
  const ev = eventoS2231(v.empregador, v.t, c, v.novoId, hojeIso());
  return { ok: true, ...(await guardar(tenantId, v.companyId, null, userId, [ev])) };
}

export async function gerarS2500(
  tenantId: string,
  personId: string,
  p: Omit<ProcessoTrabalhista, "trabalhador" | "estabelecimento">,
  userId: string
): Promise<Resultado> {
  const v = await doVinculo(tenantId, personId, hojeIso().slice(0, 7));
  if (!v) return { ok: false, erro: SEM_CONTRATO };
  const vinculo = await getPrisma().dp2Vinculo.findFirst({ where: { personId }, select: { grauExposicao: true } });
  const processo: ProcessoTrabalhista = {
    ...p,
    trabalhador: { personId, nome: v.t.nome, cpf: v.t.cpf, matricula: v.t.matricula, categoria: v.t.categoria, grauExp: vinculo?.grauExposicao ?? null },
    estabelecimento: estabDoEmpregador(v.empregador).nrInsc,
    estabelecimentoTpInsc: estabDoEmpregador(v.empregador).tpInsc,
  };
  const previa = eventoS2500(v.empregador, processo, v.novoId, hojeIso());
  const aceito = await aceitoDe(tenantId, v.companyId, "S-2500", previa.referencia);
  const ev = aceito ? { ...eventoS2500(v.empregador, processo, v.novoId, hojeIso(), aceito.recibo), alvoId: aceito.id } : previa;
  return { ok: true, retificacao: !!aceito, ...(await guardar(tenantId, v.companyId, null, userId, [ev])) };
}

export async function gerarS2501(tenantId: string, personId: string, t: Omit<TributosDoProcesso, "trabalhador">, userId: string): Promise<Resultado> {
  const v = await doVinculo(tenantId, personId, t.perApurPgto || hojeIso().slice(0, 7));
  if (!v) return { ok: false, erro: SEM_CONTRATO };
  // Os meses do S-2500 do mesmo processo e trabalhador (o mais recente que não foi rejeitado).
  const nr = t.nrProcTrab.replace(/\D/g, "");
  const s2500 = await getPrisma().dp2EventoEsocial.findFirst({
    where: { tenantId, companyId: v.companyId, personId, tipo: "S-2500", referencia: { startsWith: `${nr} · ` }, situacao: { notIn: ["REJEITADO", "EXCLUIDO", "TESTE"] } },
    orderBy: { createdAt: "desc" },
    select: { xml: true },
  });
  const tributos: TributosDoProcesso = { ...t, trabalhador: { personId, nome: v.t.nome, cpf: v.t.cpf } };
  const previa = eventoS2501(v.empregador, tributos, s2500 ? periodosDoXmlDoS2500(s2500.xml) : null, v.novoId);
  const aceito = await aceitoDe(tenantId, v.companyId, "S-2501", previa.referencia);
  const ev = aceito ? { ...eventoS2501(v.empregador, tributos, s2500 ? periodosDoXmlDoS2500(s2500.xml) : null, v.novoId, aceito.recibo), alvoId: aceito.id } : previa;
  return { ok: true, retificacao: !!aceito, ...(await guardar(tenantId, v.companyId, null, userId, [ev])) };
}
