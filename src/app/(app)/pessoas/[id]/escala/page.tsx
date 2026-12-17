import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { PageContainer } from "@/components/shared/PageContainer";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { TabelaDaEscala } from "@/components/pessoas/TabelaDaEscala";
import { JanelaDeMontarEscala } from "@/components/pessoas/JanelaDeMontarEscala";
import { getPrisma } from "@/lib/prisma";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { formatCalendarDate } from "@/lib/format";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { hojeIso, lerIso } from "@/lib/datas/calendario";
import { atalhosDaEscala, horarioDoDia, periodoPadraoDaEscala } from "@/lib/dp/montarEscala";
import { horariosDasEmpresas } from "@/lib/dp/escalaServidor";
import { empresaDaPessoa, nomesDasEmpresas } from "@/lib/dp/filaDoEscritorioServidor";
import { atualizarEscala, excluirEscala } from "./actions";
import { dadosParaMontarEscalaAction, montarEscalaAction } from "@/app/(app)/escalas/actions";

/**
 * A escala da pessoa (09/12/2026, MEL-1280, escolhas S1 e S2): a tabela no
 * casco, com a pílula de período, o selo da situação e a troca dela no "⋯"; e
 * "+ Montar escala" na janela da tela de Escalas, com a empresa e a pessoa já
 * escolhidas e o Horário de trabalho da Configuração da empresa. Era uma lista
 * com um seletor de situação e "Atualizar" em cada linha, e o "Novo dia na
 * escala" com o Turno do cadastro antigo, um dia por vez.
 */
export default async function EscalaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ de?: string; ate?: string; montar?: string }> }) {
  const { id: idDaRota } = await params;
  const busca = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_escalas");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/escala");
  const canEdit = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true, currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } },
  });
  if (!person) notFound();
  const empresa = empresaDaPessoa(person);

  const hoje = hojeIso();
  const pedido = lerIso(busca.de) && lerIso(busca.ate) && busca.de! <= busca.ate!;
  const de = pedido ? busca.de! : "";
  const ate = pedido ? busca.ate! : "";
  const [escala, horarios] = await Promise.all([
    prisma.scheduleEntry.findMany({
      where: { tenantId: ctx.tenantId, personId: id, ...(pedido ? { date: { gte: new Date(`${de}T00:00:00.000Z`), lte: new Date(`${ate}T00:00:00.000Z`) } } : {}) },
      orderBy: { date: pedido ? "asc" : "desc" },
      take: 1000,
      select: { id: true, date: true, dayOff: true, isHoliday: true, status: true, notes: true, startTime: true, endTime: true, shift: { select: { name: true } } },
    }),
    horariosDasEmpresas(ctx.tenantId, empresa ? [empresa] : []),
  ]);
  const doHorario = horarios.get(empresa ?? "") ?? [];

  const base = `/pessoas/${idDaRota}/escala`;
  const comPeriodo = pedido ? `?de=${de}&ate=${ate}` : "";
  const abrir = canEdit && busca.montar === "1" && !!empresa;
  const empresaDaJanela = abrir && empresa ? await nomesDasEmpresas(ctx.tenantId, [empresa]) : null;

  return (
    <PageContainer>
      <PessoaBreadcrumb
        empresaId={person.currentCompanyId}
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Escala de trabalho"
        aba="trabalho"
      />
      <PageHeader
        title="Escala de trabalho"
        action={
          canEdit &&
          empresa && (
            <Button href={`${base}${comPeriodo ? `${comPeriodo}&` : "?"}montar=1`} scroll={false}>
              <Plus size={14} /> Montar escala
            </Button>
          )
        }
      />

      <TabelaDaEscala
        linhas={escala.map((e) => ({
          id: e.id,
          personId: id,
          data: formatCalendarDate(e.date),
          horario: horarioDoDia(e, doHorario),
          feriado: e.isHoliday,
          status: e.status,
          notas: e.notes,
        }))}
        podeGerir={canEdit}
        atualizar={atualizarEscala}
        excluir={podeExcluir(ctx) ? excluirEscala : undefined}
        vazio={{ titulo: pedido ? "Nenhum dia de escala no período" : "Nenhuma escala montada ainda", texto: canEdit ? "Monte a escala da pessoa em “+ Montar escala”." : "A escala montada pelo DP aparece aqui." }}
        filtros={<PilulaDePeriodo de={de} ate={ate} atalhos={atalhosDaEscala(hoje)} vazio="Qualquer data" />}
        acoes={
          canEdit && !empresa ? (
            <span className="text-helper text-fg-muted">A pessoa não está em nenhuma empresa: escolha a empresa na ficha para montar a escala.</span>
          ) : undefined
        }
      />

      {abrir && empresa && (
        <JanelaDeMontarEscala
          acao={montarEscalaAction}
          fecharHref={`${base}${comPeriodo}`}
          empresas={empresaDaJanela ? [...empresaDaJanela.entries()].map(([value, e]) => ({ value, label: e.nome, imagem: e.logoUrl })) : []}
          empresaInicial={empresa}
          empresaFixa
          pessoaInicial={id}
          periodoInicial={periodoPadraoDaEscala(hoje)}
          carregar={dadosParaMontarEscalaAction}
        />
      )}
    </PageContainer>
  );
}
