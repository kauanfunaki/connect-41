import { CheckCheck, Clock, Hourglass, Plus, XCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { FilaDeHorasExtras, type LinhaDaFila } from "@/components/pessoas/FilaDeHorasExtras";
import { JanelaDeHoraExtra } from "@/components/pessoas/JanelaDeHoraExtra";
import { TIPO_DO_DIA, horasDoDP } from "@/components/pessoas/rotulosDoDP";
import { canManageSector } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { enderecoDe } from "@/lib/enderecoCurto";
import { lerIso } from "@/lib/datas/calendario";
import { mesDaHoraExtra, textoDaEspera } from "@/lib/dp/horasExtras";
import { motivosDaEspera } from "@/lib/dp/horasExtrasServidor";
import { ABAS_DA_FILA, abaDaFila, PERCENTUAL_PADRAO, type AbaDaFila } from "@/lib/dp/filaDeHorasExtras";
import { campoDaEmpresa, empresaDaFila, empresaDaPessoa, focoDaFila, nomesDasEmpresas, ondeAPessoaEstaNaEmpresa } from "@/lib/dp/filaDoEscritorioServidor";
import { mexeNaFolha, TEXTO_DA_FOLHA_SO_DO_DONO } from "@/lib/dp2/folhaPeloTambemEm";
import { buscarColaboradoresParaHoraExtra, decidirHorasExtrasAction, lancarHorasExtrasAction, percentualDaHoraExtraAction } from "./actions";

/** Quantas linhas a aba mostra de uma vez (a contagem da aba conta todas). */
const TETO = 300;

const ICONE_DA_ABA: Record<AbaDaFila, React.ReactNode> = {
  pendentes: <Hourglass />,
  fora: <Clock />,
  folha: <CheckCheck />,
  reprovadas: <XCircle />,
};

const VAZIO_DA_ABA: Record<AbaDaFila, { titulo: string; texto: string }> = {
  pendentes: { titulo: "Nenhuma hora extra pendente", texto: "As horas extras lançadas aqui ou na ficha da pessoa esperam a aprovação nesta aba." },
  fora: { titulo: "Nenhuma aprovada fora da folha", texto: "Toda hora extra aprovada já entrou na competência do mês." },
  folha: { titulo: "Nenhuma hora extra na folha", texto: "As aprovadas entram na competência mensal da empresa, pela rubrica de hora extra." },
  reprovadas: { titulo: "Nenhuma hora extra reprovada", texto: "As reprovadas ficam aqui, fora da folha." },
};

/**
 * Horas extras: a aprovação (07/12/2026, MIG-1173, etapa 3 do DP único,
 * decisão 3). A hora extra aprovada vira lançamento da rubrica de hora extra
 * na competência mensal do DP, com o percentual da convenção da empresa; a que
 * ainda não pôde entrar fica em "Aprovadas fora da folha", com o motivo, e
 * entra sozinha quando a competência do mês for aberta ou a empresa ganhar a
 * convenção.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas H1, H2 e X13): abas da fila com a
 * contagem (o aviso com teto de 10 virou a aba "Aprovadas fora da folha"),
 * todas as empresas do alcance de quem abre com a coluna Empresa, Período,
 * Empresa (começando pela empresa em foco) e Colaborador no Filtros, aprovar e
 * reprovar em lote, e "+ Lançar horas extras" numa janela.
 */
export default async function HorasExtrasPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; empresa?: string; pessoa?: string; de?: string; ate?: string; lancar?: string }>;
}) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_horas_extras");
  const podeGerir = canManageSector(ctx, setor);
  // Aprovar e reprovar mexem na folha: quem entra só pelo "Também em…" vê os
  // botões desabilitados, com o motivo (08/12/2026, BUG-1273).
  const semFolha = podeGerir && !mexeNaFolha(ctx, setor) ? TEXTO_DA_FOLHA_SO_DO_DONO : null;
  const prisma = getPrisma();

  const aba = abaDaFila(params.aba);
  const foco = await focoDaFila(ctx);
  const empresa = empresaDaFila(params.empresa, foco);
  const de = lerIso(params.de) ? params.de! : "";
  const ate = lerIso(params.ate) ? params.ate! : "";
  const escopo = await scopedPersonWhere(ctx);
  const periodo = de || ate ? { date: { ...(de ? { gte: new Date(`${de}T00:00:00.000Z`) } : {}), ...(ate ? { lte: new Date(`${ate}T00:00:00.000Z`) } : {}) } } : {};
  const naEmpresa = { tenantId: ctx.tenantId, ...periodo, person: { ...escopo, ...(empresa ? ondeAPessoaEstaNaEmpresa(empresa) : {}) } };
  const pessoa = typeof params.pessoa === "string" && params.pessoa ? params.pessoa : null;
  const base = { ...naEmpresa, ...(pessoa ? { personId: pessoa } : {}) };
  const situacoes = ABAS_DA_FILA.find((a) => a.chave === aba)!.situacoes;

  const [porSituacao, entradas, pessoasDaFila] = await Promise.all([
    prisma.overtimeEntry.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
    prisma.overtimeEntry.findMany({
      where: { ...base, status: { in: [...situacoes] } },
      orderBy: [{ date: aba === "pendentes" ? "asc" : "desc" }, { id: "asc" }],
      take: TETO + 1,
      select: {
        id: true,
        date: true,
        dayType: true,
        overtimeHours: true,
        justification: true,
        personId: true,
        person: { select: { id: true, number: true, name: true, currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } } },
      },
    }),
    // As pessoas e as empresas do Filtros: as que têm hora extra no período, no alcance de quem abre.
    // groupBy, não `distinct`: o distinct do Prisma lê todas as horas extras do
    // período para tirar as repetidas na memória (18/12/2026, MEL-1480).
    prisma.overtimeEntry
      .groupBy({ by: ["personId"], where: { tenantId: ctx.tenantId, ...periodo, person: escopo } })
      .then((g) => (g.length === 0 ? [] : prisma.person.findMany({ where: { tenantId: ctx.tenantId, id: { in: g.map((x) => x.personId) } }, select: { id: true, name: true, currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } } })))
      .then((pessoas) => pessoas.map((person) => ({ person }))),
  ]);
  const limitada = entradas.length > TETO;
  const linhasDoBanco = entradas.slice(0, TETO);
  const contagem = (a: AbaDaFila) =>
    porSituacao.filter((s) => ABAS_DA_FILA.find((x) => x.chave === a)!.situacoes.includes(s.status)).reduce((n, s) => n + s._count._all, 0);

  const empresasDasPessoas = pessoasDaFila.map((p) => empresaDaPessoa(p.person)).filter((v): v is string => !!v);
  const empresasDasLinhas = linhasDoBanco.map((e) => empresaDaPessoa(e.person)).filter((v): v is string => !!v);
  const nomes = await nomesDasEmpresas(ctx.tenantId, [...empresasDasPessoas, ...empresasDasLinhas, ...(foco ? [foco.companyId] : [])]);
  const nomesDoFiltro = new Map([...nomes].filter(([id]) => empresasDasPessoas.includes(id)));
  const pessoasDoFiltro = pessoasDaFila
    .filter((p) => !empresa || empresaDaPessoa(p.person) === empresa)
    .map((p) => ({ value: p.person.id, label: p.person.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  const motivos = aba === "fora" ? await motivosDaEspera(ctx.tenantId, linhasDoBanco) : new Map();
  const linhas: LinhaDaFila[] = linhasDoBanco.map((e) => {
    const idDaEmpresa = empresaDaPessoa(e.person);
    const daEmpresa = idDaEmpresa ? nomes.get(idDaEmpresa) : undefined;
    const motivo = motivos.get(e.id);
    const { ano, mes } = mesDaHoraExtra(e.date);
    return {
      id: e.id,
      personId: e.personId,
      nome: e.person.name,
      href: `${enderecoDe("pessoa", e.person)}/horas-extras`,
      empresa: idDaEmpresa && daEmpresa ? { nome: daEmpresa.nome, logoUrl: daEmpresa.logoUrl, href: enderecoDe("empresa", { id: idDaEmpresa, number: daEmpresa.number }) } : null,
      data: formatCalendarDate(e.date),
      tipoDoDia: TIPO_DO_DIA[e.dayType],
      horas: e.overtimeHours ? horasDoDP(e.overtimeHours) : "—",
      justificativa: e.justification,
      motivo: aba === "fora" ? (motivo && motivo !== "JA_LANCADA" ? textoDaEspera(motivo, ano, mes) : "Entra na folha na próxima abertura ou recálculo da competência.") : undefined,
    };
  });

  // O endereço com os filtros da tela, trocando o que for pedido.
  const endereco = (troca: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const atual: Record<string, string | undefined> = { aba: aba === "pendentes" ? undefined : aba, empresa: params.empresa, pessoa: pessoa ?? undefined, de: de || undefined, ate: ate || undefined };
    for (const [k, v] of Object.entries({ ...atual, ...troca })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/horas-extras?${s}` : "/horas-extras";
  };

  return (
    <PageContainer>
      <PageHeader
        title="Horas extras"
        action={
          podeGerir ? (
            <Button href={endereco({ lancar: "1" })} scroll={false}>
              <Plus size={14} /> Lançar horas extras
            </Button>
          ) : undefined
        }
      />
      <AbasDeLink
        aria-label="Situação das horas extras"
        ativa={aba}
        abas={ABAS_DA_FILA.map((a) => ({
          chave: a.chave,
          rotulo: a.rotulo,
          href: endereco({ aba: a.chave === "pendentes" ? null : a.chave }),
          icone: ICONE_DA_ABA[a.chave],
          contagem: contagem(a.chave),
          dica: a.dica,
        }))}
      />
      <FilaDeHorasExtras
        key={`${aba}:${empresa ?? ""}:${pessoa ?? ""}:${de}:${ate}`}
        linhas={linhas}
        limitada={limitada}
        vazio={VAZIO_DA_ABA[aba]}
        podeDecidir={podeGerir}
        semFolha={semFolha}
        decidir={aba === "pendentes" ? decidirHorasExtrasAction : undefined}
        filtros={
          <>
            <FiltrosDaTela
              naBarra
              campos={[
                campoDaEmpresa(nomesDoFiltro, foco),
                { chave: "pessoa", rotulo: "Colaborador", vazioLabel: "Todos", opcoes: pessoasDoFiltro },
              ]}
            />
            <PilulaDePeriodo de={de} ate={ate} vazio="Qualquer data" />
          </>
        }
      />
      {podeGerir && params.lancar === "1" && (
        <JanelaDeHoraExtra
          acao={lancarHorasExtrasAction}
          fecharHref={endereco({ lancar: null })}
          percentual={PERCENTUAL_PADRAO}
          buscar={buscarColaboradoresParaHoraExtra}
          percentualDaPessoa={percentualDaHoraExtraAction}
        />
      )}
    </PageContainer>
  );
}
