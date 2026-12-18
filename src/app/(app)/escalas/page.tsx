import { Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { TabelaDaEscala, type DiaDaEscala } from "@/components/pessoas/TabelaDaEscala";
import { JanelaDeMontarEscala } from "@/components/pessoas/JanelaDeMontarEscala";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { enderecoDe } from "@/lib/enderecoCurto";
import { hojeIso, lerIso } from "@/lib/datas/calendario";
import { atalhosDaEscala, horarioDoDia, periodoPadraoDaEscala } from "@/lib/dp/montarEscala";
import { horariosDasEmpresas } from "@/lib/dp/escalaServidor";
import { campoDaEmpresa, empresaDaFila, empresaDaPessoa, focoDaFila, nomesDasEmpresas, ondeAPessoaEstaNaEmpresa } from "@/lib/dp/filaDoEscritorioServidor";
import { atualizarEscala, excluirEscala } from "@/app/(app)/pessoas/[id]/escala/actions";
import { dadosParaMontarEscalaAction, montarEscalaAction } from "./actions";

/** Quantos dias a lista mostra de uma vez. */
const TETO = 1000;

/**
 * Escalas (09/12/2026, MEL-1280, escolhas S1, S2 e X13): a escala de todas as
 * empresas do alcance de quem abre, no casco, com a pílula de período (padrão
 * "Próximos 30 dias"), a Empresa (começando pela empresa em foco) e o
 * Colaborador no Filtros, e "+ Montar escala" numa janela — que monta de uma
 * vez, para vários colaboradores, com o Horário de trabalho da Configuração da
 * empresa. Antes era só leitura dos próximos 30 dias, e montar a escala exigia
 * entrar na ficha de cada pessoa, um dia por vez.
 */
export default async function EscalasPage({
  searchParams,
}: {
  searchParams: Promise<{ empresa?: string; pessoa?: string; de?: string; ate?: string; montar?: string }>;
}) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_escalas");
  const podeGerir = canManageSector(ctx, setor);
  const prisma = getPrisma();

  const hoje = hojeIso();
  const padrao = periodoPadraoDaEscala(hoje);
  const pedido = Boolean(lerIso(params.de) && lerIso(params.ate) && params.de! <= params.ate!);
  const de = pedido ? params.de! : padrao.de;
  const ate = pedido ? params.ate! : padrao.ate;
  const foco = await focoDaFila(ctx);
  const empresa = empresaDaFila(params.empresa, foco);
  const pessoa = typeof params.pessoa === "string" && params.pessoa ? params.pessoa : null;
  const escopo = await scopedPersonWhere(ctx);
  const noPeriodo = { tenantId: ctx.tenantId, status: { not: "CANCELADA" as const }, date: { gte: new Date(`${de}T00:00:00.000Z`), lte: new Date(`${ate}T00:00:00.000Z`) } };

  const [entradas, pessoasDoPeriodo] = await Promise.all([
    prisma.scheduleEntry.findMany({
      where: { ...noPeriodo, ...(pessoa ? { personId: pessoa } : {}), person: { ...escopo, ...(empresa ? ondeAPessoaEstaNaEmpresa(empresa) : {}) } },
      orderBy: [{ date: "asc" }, { id: "asc" }],
      take: TETO + 1,
      select: {
        id: true,
        date: true,
        dayOff: true,
        isHoliday: true,
        status: true,
        notes: true,
        startTime: true,
        endTime: true,
        personId: true,
        shift: { select: { name: true } },
        person: { select: { id: true, number: true, name: true, currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } } },
      },
    }),
    // groupBy, não `distinct`: o distinct do Prisma lê todas as entradas do
    // período para tirar as repetidas na memória (18/12/2026, MEL-1480).
    prisma.scheduleEntry
      .groupBy({ by: ["personId"], where: { ...noPeriodo, person: escopo } })
      .then((g) => (g.length === 0 ? [] : prisma.person.findMany({ where: { tenantId: ctx.tenantId, id: { in: g.map((x) => x.personId) } }, select: { id: true, name: true, currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } } })))
      .then((pessoas) => pessoas.map((person) => ({ person }))),
  ]);
  const limitada = entradas.length > TETO;
  const doBanco = entradas.slice(0, TETO);

  const empresasDoFiltro = pessoasDoPeriodo.map((p) => empresaDaPessoa(p.person)).filter((v): v is string => !!v);
  const empresasDasLinhas = doBanco.map((e) => empresaDaPessoa(e.person)).filter((v): v is string => !!v);
  const [nomes, horarios] = await Promise.all([
    nomesDasEmpresas(ctx.tenantId, [...empresasDoFiltro, ...empresasDasLinhas, ...(foco ? [foco.companyId] : [])]),
    horariosDasEmpresas(ctx.tenantId, empresasDasLinhas),
  ]);
  const nomesDoFiltro = new Map([...nomes].filter(([id]) => empresasDoFiltro.includes(id)));
  const pessoasDoFiltro = pessoasDoPeriodo
    .filter((p) => !empresa || empresaDaPessoa(p.person) === empresa)
    .map((p) => ({ value: p.person.id, label: p.person.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  const linhas: DiaDaEscala[] = doBanco.map((e) => {
    const idDaEmpresa = empresaDaPessoa(e.person);
    const daEmpresa = idDaEmpresa ? nomes.get(idDaEmpresa) : undefined;
    return {
      id: e.id,
      personId: e.personId,
      data: formatCalendarDate(e.date),
      pessoa: { nome: e.person.name, href: `${enderecoDe("pessoa", e.person)}/escala` },
      empresa: idDaEmpresa && daEmpresa ? { nome: daEmpresa.nome, logoUrl: daEmpresa.logoUrl, href: enderecoDe("empresa", { id: idDaEmpresa, number: daEmpresa.number }) } : null,
      horario: horarioDoDia(e, horarios.get(idDaEmpresa ?? "") ?? []),
      feriado: e.isHoliday,
      status: e.status,
      notas: e.notes,
    };
  });

  const endereco = (troca: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const atual: Record<string, string | undefined> = { empresa: params.empresa, pessoa: pessoa ?? undefined, de: pedido ? de : undefined, ate: pedido ? ate : undefined };
    for (const [k, v] of Object.entries({ ...atual, ...troca })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/escalas?${s}` : "/escalas";
  };

  // A janela de montar: as empresas com colaboradores no alcance de quem monta.
  const abrir = podeGerir && params.montar === "1";
  const empresasDaJanela = abrir ? await empresasComColaboradores(ctx.tenantId, escopo) : [];

  return (
    <PageContainer>
      <PageHeader
        title="Escalas"
        action={
          podeGerir ? (
            <Button href={endereco({ montar: "1" })} scroll={false}>
              <Plus size={14} /> Montar escala
            </Button>
          ) : undefined
        }
      />
      <TabelaDaEscala
        linhas={linhas}
        limitada={limitada}
        podeGerir={podeGerir}
        atualizar={atualizarEscala}
        excluir={podeExcluir(ctx) ? excluirEscala : undefined}
        vazio={{ titulo: "Nenhuma escala no período", texto: podeGerir ? "Monte a escala de vários colaboradores de uma vez em “+ Montar escala”." : "A escala montada pelo DP aparece aqui." }}
        filtros={
          <>
            <FiltrosDaTela
              naBarra
              campos={[campoDaEmpresa(nomesDoFiltro, foco), { chave: "pessoa", rotulo: "Colaborador", vazioLabel: "Todos", opcoes: pessoasDoFiltro }]}
            />
            <PilulaDePeriodo de={de} ate={ate} atalhos={atalhosDaEscala(hoje)} ligada={pedido} />
          </>
        }
      />
      {abrir && (
        <JanelaDeMontarEscala
          acao={montarEscalaAction}
          fecharHref={endereco({ montar: null })}
          empresas={empresasDaJanela}
          empresaInicial={empresa}
          periodoInicial={padrao}
          carregar={dadosParaMontarEscalaAction}
        />
      )}
    </PageContainer>
  );
}

async function empresasComColaboradores(tenantId: string, escopo: Awaited<ReturnType<typeof scopedPersonWhere>>) {
  // groupBy, não `distinct` (que lê todas as pessoas para tirar as repetidas na memória).
  const pessoas = await getPrisma().person.groupBy({
    by: ["currentCompanyId"],
    where: { ...escopo, type: "COLABORADOR", employmentStatus: { not: "DESLIGADO" }, currentCompanyId: { not: null } },
  });
  const nomes = await nomesDasEmpresas(tenantId, pessoas.map((p) => p.currentCompanyId!));
  return [...nomes.entries()].map(([id, e]) => ({ value: id, label: e.nome, imagem: e.logoUrl })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
