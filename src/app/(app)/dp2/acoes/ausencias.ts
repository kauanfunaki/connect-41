"use server";

// Atestados e faltas do colaborador (08/12/2026, decisão do Kauan no DP único,
// MIG-1173): DP › Colaboradores › Atestados e faltas. As regras estão em
// src/lib/dp2/ausencias.ts; a folha e o anexo, em ausenciasServidor.ts.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, empresaDoEscritorio, erro, marcado, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { lerAusencia, periodoPorExtensoDaAusencia, rotuloDaAusencia } from "@/lib/dp2/ausencias";
import { guardarAnexoDoAtestado, lancarFaltaNaFolha, recusaDoAnexo, tirarFaltaDaFolha } from "@/lib/dp2/ausenciasServidor";

const mesAno = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

/** Lança um atestado (período, CID e arquivo opcionais) ou uma falta (dia, abonada ou não, motivo). */
export async function registrarAusenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({ where: { id: texto(fd, "personId"), tenantId: a.tenantId, currentCompanyId: companyId, dp2Vinculo: { isNot: null } }, select: { id: true, name: true } });
  if (!pessoa) return erro("Escolha um colaborador da empresa com contrato no DP.");
  const lido = lerAusencia({ tipo: texto(fd, "tipo"), inicio: texto(fd, "inicio"), fim: texto(fd, "fim"), abonada: marcado(fd, "abonada"), cid: texto(fd, "cid"), motivo: texto(fd, "motivo") });
  if (!lido.ok) return erro(lido.erro);
  const au = lido.ausencia;
  const arquivo = au.tipo === "ATESTADO" ? fd.get("arquivo") : null;
  const anexo = arquivo instanceof File && arquivo.size > 0 ? arquivo : null;
  const recusaDoArquivo = recusaDoAnexo(anexo);
  if (recusaDoArquivo) return erro(recusaDoArquivo);

  const inicio = new Date(`${au.inicio}T00:00:00Z`);
  const fim = new Date(`${au.fim}T00:00:00Z`);
  // O mesmo dia lançado duas vezes vira duas faltas na folha: recusa.
  const sobreposta = await prisma.dp2Ausencia.findFirst({
    where: { tenantId: a.tenantId, personId: pessoa.id, inicio: { lte: fim }, fim: { gte: inicio } },
    select: { tipo: true, inicio: true, fim: true },
  });
  if (sobreposta) {
    const de = sobreposta.inicio.toISOString().slice(0, 10);
    const ate = sobreposta.fim.toISOString().slice(0, 10);
    return erro(`${pessoa.name} já tem ${sobreposta.tipo === "ATESTADO" ? "atestado" : "falta"} lançado em ${periodoPorExtensoDaAusencia(de, ate)}. Exclua o lançamento antes de lançar de novo.`);
  }

  const documentoId = anexo ? await guardarAnexoDoAtestado(a.tenantId, pessoa.id, a.userId, anexo) : null;
  const criada = await prisma.dp2Ausencia.create({
    data: { tenantId: a.tenantId, companyId, personId: pessoa.id, tipo: au.tipo, inicio, fim, abonada: au.abonada, cid: au.cid, motivo: au.motivo, documentoId, criadoPorId: a.userId },
    select: { id: true },
  });
  // Sem o CID na trilha: é dado de saúde.
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.ausencia_registrada",
    entityType: "Person",
    entityId: pessoa.id,
    metadata: { ausencia: criada.id, tipo: au.tipo, inicio: au.inicio, fim: au.fim, abonada: au.abonada, comArquivo: !!documentoId },
  });

  let folha = "";
  if (au.tipo === "FALTA" && !au.abonada) {
    const r = await lancarFaltaNaFolha(a.tenantId, criada.id, a.userId);
    if (r.lancada) {
      folha = ` Entrou 1 dia na rubrica de faltas da competência de ${mesAno(inicio)}; o DSR da falta, se houver, lance na competência.`;
      revalidatePath(`/dp2/competencia/${r.competenciaId}`);
    } else if (r.motivo === "COMPETENCIA_FECHADA") folha = ` A competência de ${mesAno(inicio)} está fechada: reabra para a falta descontar.`;
    else if (r.motivo === "SEM_COMPETENCIA") folha = ` Desconta quando a competência de ${mesAno(inicio)} for aberta.`;
  }
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `${rotuloDaAusencia(au)} de ${pessoa.name} lançado em ${periodoPorExtensoDaAusencia(au.inicio, au.fim)}.${folha}` };
}

/** Exclui o atestado ou a falta; a falta injustificada sai da folha, se a competência não estiver fechada. */
export async function excluirAusenciaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const prisma = getPrisma();
  const au = await prisma.dp2Ausencia.findFirst({ where: { id: texto(fd, "ausenciaId"), tenantId: a.tenantId }, select: { id: true, companyId: true, personId: true, tipo: true, abonada: true, inicio: true, fim: true } });
  if (!au) return erro("Lançamento não encontrado.");
  const recusa = await empresaDoEscritorio(a, au.companyId);
  if (recusa) return erro(recusa);
  const { ficouNaFechada } = await tirarFaltaDaFolha(a.tenantId, au.id);
  // O arquivo do atestado fica na ficha da pessoa (Pessoas › Documentos): é o comprovante.
  await prisma.dp2Ausencia.delete({ where: { id: au.id } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.ausencia_excluida",
    entityType: "Person",
    entityId: au.personId,
    metadata: { ausencia: au.id, tipo: au.tipo, inicio: au.inicio.toISOString().slice(0, 10), fim: au.fim.toISOString().slice(0, 10), abonada: au.abonada },
  });
  revalidatePath("/dp2/colaboradores");
  return {
    ok: true,
    texto: ficouNaFechada
      ? "Lançamento excluído. A competência em que a falta descontou está fechada: o desconto fica lá até ela ser reaberta."
      : "Lançamento excluído.",
  };
}
