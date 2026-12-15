"use server";

// O envio ao eSocial pelo Assinador do Connect (07/12/2026,
// funcionalidade-668): o navegador pede o lote, o Assinador assina e envia
// no ambiente da empresa (FUN-1353), e o protocolo e o retorno voltam por
// aqui. A lógica está em src/lib/dp2/esocial/envio.ts.

import { revalidatePath } from "next/cache";
import { gravarTotalizadoresDoRetorno } from "@/lib/dp2/esocial/totalizadoresServidor";
import { logAudit } from "@/lib/audit";
import { acesso, empresaDoEscritorio, type Acesso } from "@/lib/dp2/acoesComuns";
import { NOME_DO_AMBIENTE } from "@/lib/dp2/esocial/ambiente";
import { ambienteDaEmpresa } from "@/lib/dp2/esocial/ambienteServidor";
import { textoDaSaida } from "@/lib/dp2/esocial/saidaSemVinculo";
import { auditarSaidas } from "@/lib/dp2/esocial/saidaSemVinculoServidor";
import { aplicarRetorno, prepararLote, registrarEnvio, registrarRecusaDoEnvio, type Grupo, type Ocorrencia, type RetornoDoEvento } from "@/lib/dp2/esocial/envio";

type Falha = { ok: false; erro: string };

const grupoValido = (g: string): g is Grupo => g === "1" || g === "2" || g === "3";

/** Quem pode enviar nesta empresa; o texto da recusa, se não. */
async function quemPode(companyId: string): Promise<Acesso | string> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return "Sem permissão para enviar o eSocial no DP.";
  return (await empresaDoEscritorio(a, companyId)) ?? a;
}

/** Os XML do próximo lote do grupo, para o Assinador assinar e enviar. */
export async function prepararEnvioEsocialAction(companyId: string, grupo: string) {
  const a = await quemPode(companyId);
  if (typeof a === "string") return { ok: false, erro: a } as Falha;
  if (!grupoValido(grupo)) return { ok: false, erro: "Grupo inválido." } as Falha;
  return prepararLote(a.tenantId, companyId, grupo);
}

/** O que o eSocial respondeu ao receber o lote. */
export async function registrarEnvioEsocialAction(
  companyId: string,
  idsEvento: string[],
  resposta: { cdResposta: number; descResposta: string; protocolo: string | null; ocorrencias: Ocorrencia[]; certificado: string }
): Promise<{ ok: true; texto: string } | Falha> {
  const a = await quemPode(companyId);
  if (typeof a === "string") return { ok: false, erro: a };
  const ids = idsEvento.filter((i) => typeof i === "string" && i.length <= 36).slice(0, 50);
  if (resposta.cdResposta !== 201 || !resposta.protocolo) {
    await registrarRecusaDoEnvio(a.tenantId, companyId, ids, resposta.cdResposta, resposta.descResposta, resposta.ocorrencias ?? []);
    revalidatePath("/dp/esocial");
    const motivo = (resposta.ocorrencias ?? []).map((o) => o.descricao).filter(Boolean).join(" ");
    return { ok: false, erro: `O eSocial não recebeu o lote (${resposta.cdResposta} ${resposta.descResposta}).${motivo ? ` ${motivo}` : ""}` };
  }
  const protocolo = resposta.protocolo.slice(0, 40);
  const n = await registrarEnvio(a.tenantId, companyId, ids, protocolo);
  const ambiente = await ambienteDaEmpresa(a.tenantId, companyId);
  const nomeDoAmbiente = ambiente ? NOME_DO_AMBIENTE[ambiente] : "ambiente não escolhido";
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_envio",
    entityType: "Company",
    entityId: companyId,
    metadata: { protocolo, eventos: n, certificado: resposta.certificado, ambiente: nomeDoAmbiente },
  });
  revalidatePath("/dp/esocial");
  return { ok: true, texto: `Lote enviado à ${nomeDoAmbiente}: ${n} evento(s), protocolo ${protocolo}. Consulte o retorno em alguns minutos.` };
}

/** O retorno do processamento do lote, consultado pelo Assinador. */
export async function aplicarRetornoEsocialAction(
  companyId: string,
  protocolo: string,
  lote: { cdResposta: number; descResposta: string; ocorrencias: Ocorrencia[]; eventos: RetornoDoEvento[] }
): Promise<{ ok: true; texto: string } | Falha> {
  const a = await quemPode(companyId);
  if (typeof a === "string") return { ok: false, erro: a };
  const r = await aplicarRetorno(a.tenantId, companyId, protocolo, { ...lote, ocorrencias: lote.ocorrencias ?? [], eventos: lote.eventos ?? [] });
  if (!r.ok) return { ok: false, erro: r.erro };
  revalidatePath("/dp/esocial");
  if (r.situacao === "AGUARDANDO") return { ok: true, texto: "O eSocial ainda está processando o lote. Consulte de novo em alguns minutos." };
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.esocial_retorno", entityType: "Company", entityId: companyId, metadata: { protocolo, ...r } });
  if (r.situacao === "LOTE_RECUSADO") return { ok: false, erro: `O eSocial recusou o lote inteiro (${r.motivo}). Os ${r.devolvidos} evento(s) voltaram a "Pronto".` };
  // O S-2399 aceito grava a saída na ficha, e o S-3000 dele a desfaz (BUG-1364).
  if (r.saidas.length) {
    await auditarSaidas(a, r.saidas);
    revalidatePath("/dp/colaboradores");
    revalidatePath("/dp/competencia", "layout");
    for (const s of r.saidas) revalidatePath(`/pessoas/${s.personId}`);
  }
  const partes = [`${r.aceitos} aceito(s)`, `${r.rejeitados} rejeitado(s)`];
  if (r.semRetorno) partes.push(`${r.semRetorno} sem retorno ainda`);
  // Os totalizadores (S-5001 a S-5013) que vieram junto vão para a conferência da competência (funcionalidade-755).
  const xmls = (lote.eventos ?? []).flatMap((e) => (Array.isArray(e.totalizadores) ? e.totalizadores.filter((x): x is string => typeof x === "string") : []));
  const totalizadores = await gravarTotalizadoresDoRetorno(a.tenantId, companyId, a.userId, xmls);
  if (totalizadores) partes.push(`${totalizadores} totalizador(es) guardado(s) na competência`);
  return { ok: true, texto: `Retorno do lote ${protocolo}: ${partes.join(", ")}.${r.rejeitados ? " Veja o motivo na fila." : ""}${r.saidas.map((s) => ` ${textoDaSaida(s)}`).join("")}` };
}
