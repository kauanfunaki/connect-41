import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { PageContainer } from "@/components/shared/PageContainer";
import { HorasExtrasDaPessoa } from "@/components/pessoas/HorasExtrasDaPessoa";
import { JanelaDeHoraExtra } from "@/components/pessoas/JanelaDeHoraExtra";
import { TIPO_DO_DIA, horasDoDP } from "@/components/pessoas/rotulosDoDP";
import { getPrisma } from "@/lib/prisma";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { formatCalendarDate } from "@/lib/format";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { mexeNaFolha, TEXTO_DA_FOLHA_SO_DO_DONO } from "@/lib/dp2/folhaPeloTambemEm";
import { percentualDaHoraExtraDaPessoa } from "@/lib/dp/percentualDaHoraExtraServidor";
import { atualizarHoraExtra, excluirHoraExtra } from "./actions";
import { lancarHorasExtrasAction } from "@/app/(app)/horas-extras/actions";

/**
 * As horas extras da pessoa (09/12/2026, MEL-1280, escolhas H2 e H3): a lista
 * no casco, com o selo da situação e Aprovar, Reprovar e Excluir no "⋯"; o
 * lançamento numa janela (`?lancar=1`), com a pessoa já escolhida e o
 * percentual da convenção da empresa dela.
 */
export default async function HorasExtrasPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ lancar?: string }> }) {
  const { id: idDaRota } = await params;
  const { lancar } = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_horas_extras");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/horas-extras");
  const canEdit = canManageSector(ctx, setor);
  // Aprovar, reprovar e excluir mexem na folha: quem entra só pelo "Também em…" vê, sem mexer (BUG-1273).
  const semFolha = canEdit && !mexeNaFolha(ctx, setor) ? TEXTO_DA_FOLHA_SO_DO_DONO : null;

  const prisma = getPrisma();
  const escopo = await scopedPersonWhere(ctx);
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...escopo },
    select: { id: true, name: true, isInternal: true, currentCompanyId: true },
  });
  if (!person) notFound();

  const overtimeEntries = await prisma.overtimeEntry.findMany({
    where: { tenantId: ctx.tenantId, personId: id },
    orderBy: { date: "desc" },
    select: { id: true, date: true, dayType: true, overtimeHours: true, justification: true, status: true },
  });
  const base = `/pessoas/${idDaRota}/horas-extras`;
  const abrir = canEdit && lancar === "1";
  const percentual = abrir ? await percentualDaHoraExtraDaPessoa(ctx.tenantId, id, escopo) : undefined;

  return (
    <PageContainer>
      <PessoaBreadcrumb
        empresaId={person.currentCompanyId}
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Horas extras"
        aba="trabalho"
      />
      <PageHeader title="Horas extras" />

      <HorasExtrasDaPessoa
        personId={id}
        podeGerir={canEdit}
        semFolha={semFolha}
        acoes={{ atualizar: atualizarHoraExtra, excluir: podeExcluir(ctx) ? excluirHoraExtra : undefined }}
        barra={
          canEdit ? (
            <Button href={`${base}?lancar=1`} size="sm" scroll={false}>
              <Plus size={14} /> Lançar horas extras
            </Button>
          ) : undefined
        }
        linhas={overtimeEntries.map((o) => ({
          id: o.id,
          data: formatCalendarDate(o.date),
          tipoDoDia: TIPO_DO_DIA[o.dayType],
          horas: o.overtimeHours ? horasDoDP(o.overtimeHours) : "—",
          justificativa: o.justification,
          status: o.status,
        }))}
      />

      {abrir && <JanelaDeHoraExtra acao={lancarHorasExtrasAction} fecharHref={base} pessoa={{ id: person.id, nome: person.name }} percentual={percentual} />}
    </PageContainer>
  );
}
