import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { formatCpf, formatDocumento } from "@/lib/format";
import { competenciaParaBaixar } from "@/lib/dp2/saidas";
import { configDaEmpresa } from "@/lib/dp2/servidor";
import { pdfDosRecibosDeAdiantamento } from "@/lib/dp2/reciboAdiantamento";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

// Os recibos do adiantamento salarial lançado na competência, para assinatura (30/11/2026, funcionalidade-758).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acesso = await competenciaParaBaixar(id);
  if ("erro" in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  const { comp } = acesso;
  const tenantId = acesso.ctx.tenantId;
  const prisma = getPrisma();
  const [eventos, empresa, cfg] = await Promise.all([
    prisma.dp2Evento.findMany({
      where: { tenantId, competenciaId: id, rubrica: { papel: "ADIANTAMENTO" } },
      include: { person: { select: { name: true, cpf: true } } },
    }),
    prisma.company.findFirst({ where: { id: comp.companyId, tenantId }, select: { name: true, tradeName: true, displayName: true, kind: true, cnpj: true, cpf: true } }),
    configDaEmpresa(tenantId, comp.companyId),
  ]);
  if (eventos.length === 0) return NextResponse.json({ error: "Lance o adiantamento na competência antes de emitir os recibos." }, { status: 404 });
  // Um recibo por pessoa, somando os lançamentos de adiantamento do mês.
  const porPessoa = new Map<string, { colaborador: string; cpf: string | null; valor: number }>();
  for (const e of eventos) {
    const atual = porPessoa.get(e.personId) ?? { colaborador: e.person.name, cpf: e.person.cpf ? formatCpf(e.person.cpf) : null, valor: 0 };
    atual.valor = Math.round((atual.valor + Number(e.valor ?? 0)) * 100) / 100;
    porPessoa.set(e.personId, atual);
  }
  const competencia = `${String(comp.mes).padStart(2, "0")}/${comp.ano}`;
  const dia = cfg.adiantamento?.dia;
  const pdf = await pdfDosRecibosDeAdiantamento({
    empresa: empresa ? nomeExibicao(empresa) : "",
    documentoDaEmpresa: empresa ? formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null : null,
    competencia,
    dataDoPagamento: dia ? `${String(dia).padStart(2, "0")}/${competencia}` : null,
    recibos: [...porPessoa.values()].filter((r) => r.valor > 0).sort((a, b) => a.colaborador.localeCompare(b.colaborador, "pt-BR")),
  });
  const nome = `Recibos do adiantamento ${competencia.replace("/", "-")}.pdf`;
  await logAudit({
    tenantId,
    userId: acesso.ctx.userId,
    action: "folha.download.recibos_adiantamento",
    metadata: { competenciaId: id, companyId: comp.companyId, competencia: `${comp.ano}-${String(comp.mes).padStart(2, "0")}`, arquivo: nome },
  });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`, "Cache-Control": "no-store" },
  });
}
