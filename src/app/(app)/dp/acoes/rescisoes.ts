"use server";

// As ações novas da rescisão (17/12/2026, FUN-1277): os documentos nos
// Arquivos, a conferência da multa do FGTS e a rescisão em grupo. Gravar,
// excluir e gerar o S-2299 de uma pessoa continuam em actions.ts. Nada daqui
// gera evento nem transmite ao eSocial.

import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { logAudit } from "@/lib/audit";
import { acesso, empresaDoEscritorio, erro, marcado, revalidarCompetencia, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { ehDomestico } from "@/lib/dp2/categorias";
import { conferirMultaDoFgts, recusaDaConferencia } from "@/lib/dp2/conferenciaDoFgts";
import { documentoDaRescisao, guardarDocumentos, type DocumentoDaRescisao } from "@/lib/dp2/documentosDeFeriasERescisao";
import { lerNumero } from "@/lib/dp2/entrada";
import { reais } from "@/lib/dp2/formato";
import { recusaDoAvisoPrevio, recusaDoSeguro } from "@/lib/dp2/rescisaoDocumentos";
import { gravarRescisaoDaPessoa } from "@/lib/dp2/rescisaoGravacaoServidor";
import type { AvisoDaRescisao } from "@/lib/dp2/rescisaoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";
import { getPrisma } from "@/lib/prisma";
import { MOTIVO_LABEL, type MotivoCanonico } from "@/lib/rescisao/motivos";
import { deduzidosDaRescisao } from "../ferias/deduzidos";

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const LIMITE_DO_GRUPO = 100;

/** A rescisão gravada, com a permissão, a empresa em foco e o salário restrito conferidos. */
async function rescisaoDaAcao(id: string) {
  const a = await acesso("dp2_rescisoes", "agir");
  if (!a) return { ok: false, recusa: await semAcesso("dp2_rescisoes", "agir") } as const;
  const r = await getPrisma().dp2Rescisao.findFirst({ where: { id, tenantId: a.tenantId }, include: { person: { select: { name: true, dp2Vinculo: { select: { categoria: true } } } } } });
  if (!r) return { ok: false, recusa: erro("Rescisão não encontrada.") } as const;
  const recusa = await empresaDoEscritorio(a, r.companyId);
  if (recusa) return { ok: false, recusa: erro(recusa) } as const;
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_rescisoes", r.companyId);
  if (restrito) return { ok: false, recusa: erro(TEXTO_DO_SALARIO_RESTRITO[restrito]) } as const;
  return { ok: true, a, r } as const;
}

/** Guarda o TRCT com a quitação e, quando o motivo tem, a carta do aviso e os dados do seguro-desemprego. */
export async function guardarDocumentosDaRescisaoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const x = await rescisaoDaAcao(texto(fd, "rescisaoId"));
  if (!x.ok) return x.recusa;
  const { a, r } = x;
  const motivo = r.motivo as MotivoCanonico;
  const tipos: DocumentoDaRescisao[] = ["TRCT", ...(recusaDoAvisoPrevio(motivo) ? [] : (["AVISO_PREVIO"] as const)), ...(recusaDoSeguro(motivo) ? [] : (["SEGURO"] as const))];
  const prontos = [];
  for (const tipo of tipos) {
    const d = await documentoDaRescisao(a.tenantId, r.id, tipo);
    if (!d.ok) return erro(d.erro);
    prontos.push(d);
  }
  const g = await guardarDocumentos(a, r.companyId, prontos);
  if (!g.ok) return erro(g.erro);
  for (const f of g.arquivos) await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.documento_guardado", entityType: "Company", entityId: r.companyId, metadata: { tipo: "RESCISAO", arquivo: f.id, nome: f.nome } });
  revalidatePath("/arquivos");
  // O que falta no termo e na carta; a folha do seguro já diz "conferir" no lugar do dado.
  const faltas = [...new Set(prontos.filter((_d, i) => tipos[i] !== "SEGURO").flatMap((d) => d.faltas))];
  return { ok: true, texto: `${g.arquivos.length === 1 ? "1 documento guardado" : `${g.arquivos.length} documentos guardados`} em Arquivos › Departamento Pessoal.${faltas.length ? ` Confira: ${faltas.join("; ")}.` : ""}` };
}

/** Confere a multa da guia do FGTS Digital com a conta do portal. Só guarda a conferência: não muda o cálculo. */
export async function conferirMultaDoFgtsAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const x = await rescisaoDaAcao(texto(fd, "rescisaoId"));
  if (!x.ok) return x.recusa;
  const { a, r } = x;
  const motivo = r.motivo as MotivoCanonico;
  const semMulta = recusaDaConferencia(motivo, ehDomestico(r.person.dp2Vinculo?.categoria));
  if (semMulta) return erro(semMulta);
  const base = lerNumero(texto(fd, "base"));
  if (base === null || base <= 0) return erro("Informe o valor da base para fins rescisórios, do extrato da Caixa.");
  const multaNaGuia = lerNumero(texto(fd, "multaNaGuia"));
  if (multaNaGuia === null || multaNaGuia <= 0) return erro("Informe a indenização compensatória que está na guia do FGTS Digital.");
  const c = conferirMultaDoFgts({ motivo, base, fgtsDasVerbas: Number(r.fgts), incluiVerbas: marcado(fd, "incluiVerbas"), mesAnterior: Math.max(0, lerNumero(texto(fd, "mesAnterior")) ?? 0), multaNaGuia });
  await getPrisma().dp2Rescisao.update({ where: { id: r.id }, data: { conferenciaFgts: c as unknown as Prisma.InputJsonValue } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.multa_do_fgts_conferida", entityType: "Dp2Rescisao", entityId: r.id, metadata: { pessoa: r.person.name, esperada: c.esperada, naGuia: c.multaNaGuia, bate: c.bate } });
  revalidatePath("/dp/rescisoes");
  return { ok: true, texto: c.bate ? `A multa da guia confere: ${reais(c.multaNaGuia)}.` : `A guia tem ${reais(c.multaNaGuia)} e o esperado é ${reais(c.esperada)}: diferença de ${reais(c.diferenca)}. Confira a base no FGTS Digital antes de pagar.` };
}

const avisoDe = (v: string): AvisoDaRescisao => (v === "TRABALHADO" || v === "DISPENSADO" ? v : "INDENIZADO");

/**
 * A rescisão de vários colaboradores com a mesma data, o mesmo motivo e o mesmo
 * aviso. Cada um leva as férias vencidas, as faltas e o 13º adiantado dele, e o
 * saldo do FGTS informado na Implantação. Sem ele, o saldo fica em branco:
 * informa-se depois, na conferência da multa.
 */
export async function gravarRescisoesEmGrupoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rescisoes", "agir");
  if (!a) return semAcesso("dp2_rescisoes", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const restrito = await salarioRestritoNoModulo(a.ctx, "dp2_rescisoes", companyId);
  if (restrito) return erro(TEXTO_DO_SALARIO_RESTRITO[restrito]);
  const desligamento = texto(fd, "desligamento");
  if (!DATA_ISO.test(desligamento)) return erro("Informe o último dia trabalhado.");
  const motivo = texto(fd, "motivo") as MotivoCanonico;
  if (!(motivo in MOTIVO_LABEL)) return erro("Escolha o motivo do desligamento.");
  const ids = new Set(fd.getAll("pessoas").map(String));
  if (ids.size === 0) return erro("Escolha os colaboradores.");
  if (ids.size > LIMITE_DO_GRUPO) return erro(`Até ${LIMITE_DO_GRUPO} colaboradores por vez.`);
  const dataAviso = DATA_ISO.test(texto(fd, "dataAviso")) ? texto(fd, "dataAviso") : null;
  const pessoas = (await colaboradoresDaEmpresa(a.tenantId, companyId)).filter((p) => ids.has(p.id));
  let gravadas = 0;
  const fora: string[] = [];
  const folhas = new Set<string>();
  for (const p of pessoas) {
    const d = await deduzidosDaRescisao(a.tenantId, companyId, p, desligamento);
    const r = await gravarRescisaoDaPessoa(a, companyId, p, { desligamento, motivo, aviso: avisoDe(texto(fd, "aviso")), vencidos: d.vencidos, faltas: d.faltas, saldoFgts: d.saldoFgts?.valor ?? null, adiantado: d.adiantado?.valor ?? 0, dataAviso });
    if (!r.ok) {
      fora.push(`${p.name} (${r.erro})`);
      continue;
    }
    gravadas++;
    if (r.folhaId) folhas.add(r.folhaId);
    revalidatePath(`/pessoas/${p.id}`);
  }
  for (const id of folhas) revalidarCompetencia(id);
  revalidatePath("/dp/rescisoes");
  revalidatePath("/dp/colaboradores");
  if (gravadas === 0) return erro(`Nenhuma rescisão gravada. ${fora.join("; ")}.`);
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.rescisoes_em_grupo", entityType: "Company", entityId: companyId, metadata: { desligamento, motivo, gravadas, fora: fora.length } });
  return { ok: true, texto: `${gravadas === 1 ? "1 rescisão gravada" : `${gravadas} rescisões gravadas`}, com o desligamento na ficha.${fora.length ? ` Ficaram de fora: ${fora.join("; ")}.` : ""}` };
}
