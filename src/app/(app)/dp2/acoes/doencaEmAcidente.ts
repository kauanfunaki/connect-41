"use server";

// Conversão de doença em acidente do trabalho (01/12/2026, funcionalidade-864).
// As regras estão em src/lib/dp2/doencaEmAcidente.ts; o S-2230, em
// src/lib/dp2/esocial/servidor.ts (gerarConversaoEmAcidente).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, empresaDoEscritorio, erro, revalidarCompetencia, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { dataBr, lerConversao, mesesDoAfastamento, observacaoDaConversao } from "@/lib/dp2/doencaEmAcidente";
import { gerarConversaoEmAcidente } from "@/lib/dp2/esocial/servidor";

/**
 * Converte o afastamento por doença (03) em acidente do trabalho (01): o S-2230
 * retificado (ou trocado, se não foi enviado), as folhas calculadas dos meses
 * do afastamento voltam a abertas para o FGTS entrar, e as fechadas ficam
 * listadas para reabrir.
 */
export async function converterDoencaEmAcidenteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return semAcesso("dp2_esocial", "agir");
  const prisma = getPrisma();
  const ev = await prisma.dp2EventoEsocial.findFirst({ where: { id: texto(fd, "eventoId"), tenantId: a.tenantId, tipo: "S-2230" }, select: { companyId: true, person: { select: { name: true } } } });
  if (!ev) return erro("Afastamento não encontrado.");
  const recusa = await empresaDoEscritorio(a, ev.companyId);
  if (recusa) return erro(recusa);
  const lido = lerConversao({ motivo: texto(fd, "motivo"), cat: texto(fd, "cat") });
  if (!lido.ok) return erro(lido.erro);
  const r = await gerarConversaoEmAcidente(a.tenantId, texto(fd, "eventoId"), observacaoDaConversao(lido.motivo, lido.cat), a.userId);
  if (!r.ok) return erro(r.erro);

  // As folhas mensais dos meses do afastamento: a calculada volta a aberta (recalcular põe a base do FGTS); a fechada pede reabertura.
  const meses = mesesDoAfastamento(r.afastamento, new Date().toISOString().slice(0, 10));
  const folhas = await prisma.dp2Competencia.findMany({
    where: { tenantId: a.tenantId, companyId: r.companyId, tipo: "MENSAL", OR: meses.map((m) => ({ ano: m.ano, mes: m.mes })) },
    select: { id: true, ano: true, mes: true, situacao: true },
  });
  const reabertas = folhas.filter((f) => f.situacao === "CALCULADA");
  const fechadas = folhas.filter((f) => f.situacao === "FECHADA");
  if (reabertas.length) await prisma.dp2Competencia.updateMany({ where: { id: { in: reabertas.map((f) => f.id) } }, data: { situacao: "ABERTA" } });
  const rotulo = (f: { ano: number; mes: number }) => String(f.mes).padStart(2, "0") + "/" + f.ano;

  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.afastamento_convertido",
    entityType: "Person",
    entityId: r.personId,
    metadata: {
      nome: ev.person?.name ?? null,
      inicio: r.afastamento.inicio,
      fim: r.afastamento.fim,
      retificacao: r.retificacao,
      motivo: lido.motivo,
      cat: lido.cat,
      folhasParaRecalcular: reabertas.map(rotulo),
      folhasFechadas: fechadas.map(rotulo),
    },
  });
  revalidatePath("/dp2/esocial");
  revalidatePath("/dp2/rescisoes");
  for (const f of folhas) revalidarCompetencia(f.id);

  const partes = [
    `Afastamento de ${ev.person?.name ?? "colaborador"} desde ${dataBr(r.afastamento.inicio)} convertido em acidente do trabalho: ${r.retificacao ? "o S-2230 de retificação" : "o S-2230 com o motivo 01"} está na fila.`,
  ];
  if (reabertas.length) partes.push(`Recalcule ${reabertas.map(rotulo).join(", ")} para o FGTS do afastamento entrar.`);
  if (fechadas.length) partes.push(`${fechadas.map(rotulo).join(", ")} já está(ão) fechada(s): reabra e recalcule para recolher o FGTS dos meses afastados.`);
  return { ok: true, texto: partes.join(" ") };
}
