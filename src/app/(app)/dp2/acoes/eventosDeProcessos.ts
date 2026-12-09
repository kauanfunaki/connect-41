"use server";

// Processos, registro preliminar e cessão no eSocial (01/12/2026,
// funcionalidade-756): S-1070, S-2190, S-2231, S-2500 e S-2501. Os eventos
// estão em src/lib/dp2/esocial/processosECessao.ts.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, type Acesso, empresaDoEscritorio, erro, marcado, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { lerNumero } from "@/lib/dp2/entrada";
import { lerCalculos, lerPeriodos, lerSuspensoes } from "@/lib/dp2/esocial/processosECessao";
import { gerarS1070, gerarS2190, gerarS2231, gerarS2500, gerarS2501 } from "@/lib/dp2/esocial/processosServidor";

const ehData = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");

/** A pessoa do evento, numa empresa do escritório e na faixa da empresa em foco. */
async function pessoa(a: Acesso, personId: string): Promise<{ id: string; name: string; companyId: string } | string> {
  const p = await getPrisma().person.findFirst({ where: { id: personId, tenantId: a.tenantId }, select: { id: true, name: true, currentCompanyId: true } });
  if (!p?.currentCompanyId) return "Escolha o colaborador.";
  const recusa = await empresaDoEscritorio(a, p.currentCompanyId);
  return recusa ?? { id: p.id, name: p.name, companyId: p.currentCompanyId };
}

function resposta(evento: string, quem: string, r: { ok: true; prontos: number; retificacao?: boolean } | { ok: false; erro: string }): EstadoDoDp2 {
  if (!r.ok) return erro(r.erro);
  revalidatePath("/dp2/esocial");
  const ret = r.retificacao ? " como retificação do aceito" : "";
  return r.prontos > 0
    ? { ok: true, texto: `${evento} ${quem} gerado${ret}, pronto na fila.` }
    : { ok: true, texto: `${evento} ${quem} gerado${ret}, com pendência: veja a fila abaixo.` };
}


/** S-1070: processo administrativo ou judicial da empresa. */
export async function gerarProcessoS1070Action(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const susp = lerSuspensoes(texto(fd, "suspensoes"));
  if (!susp.ok) return erro(susp.erro);
  const operacao = texto(fd, "operacao") === "ALTERACAO" ? "ALTERACAO" : texto(fd, "operacao") === "EXCLUSAO" ? "EXCLUSAO" : "INCLUSAO";
  const nrProc = texto(fd, "nrProc").replace(/\D/g, "");
  if (!nrProc) return erro("Informe o número do processo.");
  const uf = texto(fd, "ufVara").toUpperCase();
  const r = await gerarS1070(
    a.tenantId,
    companyId,
    {
      operacao,
      tpProc: texto(fd, "tpProc"),
      nrProc,
      iniValid: texto(fd, "iniValid"),
      fimValid: texto(fd, "fimValid") || null,
      indAutoria: texto(fd, "indAutoria") || null,
      indMatProc: texto(fd, "indMatProc"),
      observacao: texto(fd, "observacao") || null,
      vara: uf || texto(fd, "codMunic") ? { uf, codMunic: texto(fd, "codMunic").replace(/\D/g, ""), idVara: texto(fd, "idVara").replace(/\D/g, "") } : null,
      suspensoes: susp.suspensoes,
    },
    a.userId
  );
  if (r.ok) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_processo", entityType: "Company", entityId: companyId, metadata: { operacao, nrProc, tpProc: texto(fd, "tpProc") } });
  return resposta("S-1070", `do processo ${nrProc}`, r);
}

/** S-2190: registro preliminar, antes do S-2200. */
export async function gerarRegistroPreliminarAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoa(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const r = await gerarS2190(a.tenantId, p.id, a.userId);
  if (r.ok) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_registro_preliminar", entityType: "Person", entityId: p.id, metadata: { nome: p.name } });
  return resposta("S-2190", `de ${p.name}`, r);
}

/** S-2231: início ou fim da cessão. */
export async function gerarCessaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoa(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const data = ehData(texto(fd, "data"));
  if (!data) return erro("Informe a data.");
  const fim = texto(fd, "momento") === "FIM";
  const r = await gerarS2231(
    a.tenantId,
    p.id,
    fim ? { inicio: null, fim: { data } } : { inicio: { data, cnpjCess: texto(fd, "cnpjCess").replace(/\D/g, ""), respRemun: marcado(fd, "respRemun") ? "S" : "N" }, fim: null },
    a.userId
  );
  if (r.ok) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_cessao", entityType: "Person", entityId: p.id, metadata: { nome: p.name, momento: fim ? "fim" : "inicio", data } });
  return resposta(`S-2231 (${fim ? "fim" : "início"} da cessão)`, `de ${p.name}`, r);
}

/** S-2500: processo trabalhista do trabalhador (vínculo no eSocial, sem mudar as datas). */
export async function gerarProcessoTrabalhistaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoa(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const per = lerPeriodos(texto(fd, "periodos"));
  if (!per.ok) return erro(per.erro);
  const origem = texto(fd, "origem");
  const nrProcTrab = texto(fd, "nrProcTrab").replace(/\D/g, "");
  if (!nrProcTrab) return erro("Informe o número do processo.");
  const r = await gerarS2500(
    a.tenantId,
    p.id,
    {
      origem,
      nrProcTrab,
      observacao: texto(fd, "observacao") || null,
      judicial: origem === "2" ? null : { dtSent: ehData(texto(fd, "dtSent")), uf: texto(fd, "ufVara").toUpperCase(), codMunic: texto(fd, "codMunic").replace(/\D/g, ""), idVara: texto(fd, "idVara").replace(/\D/g, "") },
      ccp: origem === "2" ? { dtCCP: ehData(texto(fd, "dtCCP")), tpCCP: texto(fd, "tpCCP"), cnpjCCP: texto(fd, "cnpjCCP").replace(/\D/g, "") || null } : null,
      reintegracao: marcado(fd, "reintegracao"),
      compIni: texto(fd, "compIni"),
      compFim: texto(fd, "compFim"),
      indReperc: texto(fd, "indReperc"),
      periodos: per.periodos,
    },
    a.userId
  );
  if (r.ok) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_processo_trabalhista", entityType: "Person", entityId: p.id, metadata: { nome: p.name, nrProcTrab, origem, meses: per.periodos.length } });
  return resposta("S-2500", `de ${p.name}`, r);
}

/** S-2501: os tributos do processo trabalhista no mês do pagamento. */
export async function gerarTributosDoProcessoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const p = await pessoa(a, texto(fd, "personId"));
  if (typeof p === "string") return erro(p);
  const calc = lerCalculos(texto(fd, "calculos"));
  if (!calc.ok) return erro(calc.erro);
  const vrCR = lerNumero(texto(fd, "irrfValor"));
  const vrCR13 = lerNumero(texto(fd, "irrfValor13"));
  const nrProcTrab = texto(fd, "nrProcTrab").replace(/\D/g, "");
  const r = await gerarS2501(
    a.tenantId,
    p.id,
    {
      nrProcTrab,
      perApurPgto: texto(fd, "perApurPgto"),
      observacao: texto(fd, "observacao") || null,
      calculos: calc.calculos,
      irrf: vrCR !== null && vrCR >= 0 && texto(fd, "irrfCR") ? { tpCR: texto(fd, "irrfCR"), vrCR, vrCR13: vrCR13 && vrCR13 > 0 ? vrCR13 : null } : null,
    },
    a.userId
  );
  if (r.ok) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_tributos_processo", entityType: "Person", entityId: p.id, metadata: { nome: p.name, nrProcTrab, perApurPgto: texto(fd, "perApurPgto") } });
  return resposta("S-2501", `de ${p.name}`, r);
}
