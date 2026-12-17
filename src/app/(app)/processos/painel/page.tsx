import Link from "next/link";
import { AlertTriangle, CalendarClock, FileWarning, PauseCircle, ShieldCheck, Timer, ListChecks } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { RegistrarCobranca } from "@/components/societario/RegistrarCobranca";
import { painelDoSocietario } from "@/lib/societario/painelDoSetorServidor";
import {
  RESPONSAVEL_EU,
  RESPONSAVEL_NENHUM,
  RESPONSAVEL_TODOS,
  ROTULO_DO_TIPO,
  agruparPorTipo,
  contarPorTipo,
  filtrarItens,
  lerFiltrosDoPainel,
  lerRecorte,
  opcoesDosFiltros,
  type ItemDaFila,
  type TipoDoItem,
} from "@/lib/societario/painelDoSetor";
import { formatarNumero, formatInstantDate } from "@/lib/format";
import { Contador } from "@/components/ui/Contador";

export const dynamic = "force-dynamic";

const ICONE: Record<TipoDoItem, React.ReactNode> = {
  parado: <PauseCircle size={16} aria-hidden />,
  exigencia: <FileWarning size={16} aria-hidden />,
  estourado: <Timer size={16} aria-hidden />,
  licenca: <CalendarClock size={16} aria-hidden />,
  certidao: <ShieldCheck size={16} aria-hidden />,
};

const ICONE_DO_NUMERO: Record<TipoDoItem, React.ReactNode> = {
  parado: <PauseCircle />,
  exigencia: <AlertTriangle />,
  estourado: <Timer />,
  licenca: <CalendarClock />,
  certidao: <ShieldCheck />,
};

/** O tom do número quando há item: vermelho para o que já atrasou, âmbar para o que vence. */
const TOM_DO_NUMERO: Record<TipoDoItem, string> = {
  parado: "text-danger",
  exigencia: "text-warning-fg",
  estourado: "text-danger",
  licenca: "text-warning-fg",
  certidao: "text-danger",
};

/** Itens por grupo na lista sem recorte; "Ver todos" recorta no tipo. */
const POR_GRUPO = 5;
/** Itens no recorte; o número do alto conta todos. */
const NO_RECORTE = 100;

/**
 * O painel do Societário.
 *
 * 04/11/2026 (lote D dos ajustes de 03/11, escolha A): seis números, cada um
 * levando à lista dele, e a fila "O que fazer hoje".
 *
 * 06/12/2026 (MEL-1148, escolha A do ponto 18): mais dinâmico. Os filtros de
 * responsável, tipo, órgão e empresa (o painel do `FiltrosDaTela`) valem para
 * os números e para a lista; o número clicado vira o recorte da lista ali
 * mesmo, em vez de levar a outra tela; sem recorte, a lista vem agrupada por
 * tipo. O painel abre em "Eu e sem responsável". O robô saiu dos números: o
 * painel só avisa quando a máquina fica sem sinal.
 */
export default async function PainelDoSocietarioPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("societario_painel");
  const params = await searchParams;
  const agora = new Date();
  const [painel, podeAgir] = await Promise.all([painelDoSocietario(ctx, agora), podeNoModulo(ctx, "societario_prazos", "agir")]);

  const filtros = lerFiltrosDoPainel(params);
  const recorte = lerRecorte(params.recorte);
  const opcoes = opcoesDosFiltros(painel.itens);
  const filtrados = filtrarItens(painel.itens, filtros, ctx.userId ?? null);
  const n = contarPorTipo(filtrados);
  const tipos = (Object.keys(ROTULO_DO_TIPO) as TipoDoItem[]).filter((t) => t !== "certidao" || painel.positivasVisiveis);

  // O endereço com o recorte trocado, mantendo os filtros.
  const hrefDoRecorte = (tipo: TipoDoItem | null) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (k !== "recorte" && typeof v === "string" && v) q.set(k, v);
    if (tipo) q.set("recorte", tipo);
    const s = q.toString();
    return s ? `/processos/painel?${s}` : "/processos/painel";
  };

  const campos: CampoDeFiltro[] = [
    {
      chave: "responsavel",
      rotulo: "Responsável",
      padrao: RESPONSAVEL_EU,
      opcoes: [
        { value: RESPONSAVEL_EU, label: "Eu e sem responsável" },
        { value: RESPONSAVEL_TODOS, label: "Todos" },
        { value: RESPONSAVEL_NENHUM, label: "Sem responsável" },
        ...opcoes.responsaveis.filter((r) => r.id !== ctx.userId).map((r) => ({ value: r.id, label: r.nome })),
      ],
    },
    { chave: "tipo", rotulo: "Tipo de processo", vazioLabel: "Todos", opcoes: opcoes.tipos.map((t) => ({ value: t.id, label: t.nome })) },
    { chave: "orgao", rotulo: "Órgão", vazioLabel: "Todos", opcoes: opcoes.orgaos.map((o) => ({ value: o.id, label: o.nome })) },
    { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas", opcoes: opcoes.empresas.map((e) => ({ value: e.id, label: e.nome })) },
  ];

  const numeros: ItemDeTotal[] = tipos.map((t) => ({
    rotulo: ROTULO_DO_TIPO[t],
    valor: formatarNumero(n[t], 0),
    tom: n[t] > 0 ? TOM_DO_NUMERO[t] : undefined,
    icone: ICONE_DO_NUMERO[t],
    // O número recorta a lista; clicar de novo no escolhido volta a mostrar tudo.
    href: hrefDoRecorte(recorte === t ? null : t),
    ativo: recorte === t,
  }));

  const linha = (i: ItemDaFila) => (
    <li key={i.chave} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <span className={`shrink-0 ${i.tom === "perigo" ? "text-danger" : "text-warning-fg"}`}>{ICONE[i.tipo]}</span>
      <span className="min-w-0 flex-1">
        <Link href={i.href} className="block truncate font-semibold text-fg transition-colors hover:text-brand">
          {i.titulo}
        </Link>
        <span className="block text-fs-2 text-fg-muted break-words">
          {i.detalhe}
          {i.responsavel ? ` · com ${i.responsavel.nome}` : ""}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <Selo tom={i.tom}>{i.selo}</Selo>
        {i.protocoloId && podeAgir ? (
          <RegistrarCobranca protocoloId={i.protocoloId} />
        ) : (
          <Button href={i.href} variant="secondary" size="sm">
            Abrir
          </Button>
        )}
      </span>
    </li>
  );

  const vazio = (
    <EmptyState
      icon={<ListChecks />}
      title="Nada pedindo atenção"
      description={
        filtros.responsavel === RESPONSAVEL_EU && !filtros.tipo && !filtros.orgao && !filtros.empresa
          ? "Nada com você nem sem responsável. Para ver o setor inteiro, escolha “Todos” em Responsável."
          : "Nenhum item com estes filtros."
      }
    />
  );

  const doRecorte = recorte ? filtrados.filter((i) => i.tipo === recorte) : [];
  const grupos = recorte ? [] : agruparPorTipo(filtrados.filter((i) => tipos.includes(i.tipo)));

  return (
    <PageContainer>
      <PageHeader
        title="Painel do Societário"
        // Fica só a data; a frase da tela foi para o artigo de ajuda (17/11/2026, melhoria-707).
        subtitle={formatInstantDate(agora, { weekday: "long", day: "2-digit", month: "2-digit" })}
      />

      {painel.robo === "sem_sinal" && (
        <Aviso tom="atencao" className="mb-4">
          A máquina das tarefas automáticas está sem sinal.{" "}
          <Link href="/robo" className="font-semibold underline">
            Ver as tarefas automáticas
          </Link>
        </Aviso>
      )}

      <FiltrosDaTela className="mb-4" campos={campos} />

      <FaixaDeTotais className="mb-6" itens={numeros} />

      {recorte ? (
        <Card as="section" aria-labelledby="lista-do-painel" className="p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="lista-do-painel" className="flex items-center gap-2 text-section font-semibold text-fg">
              {ROTULO_DO_TIPO[recorte]}
              <Contador valor={doRecorte.length} teto={Number.MAX_SAFE_INTEGER} />
            </h2>
            <Button href={hrefDoRecorte(null)} variant="ghost" size="sm">
              Ver todos os tipos
            </Button>
          </div>
          {doRecorte.length === 0 ? (
            vazio
          ) : (
            <>
              <ul className="flex flex-col divide-y divide-border-soft">{doRecorte.slice(0, NO_RECORTE).map(linha)}</ul>
              {doRecorte.length > NO_RECORTE && <p className="text-fs-2 text-fg-muted">Os {NO_RECORTE} mais urgentes de {formatarNumero(doRecorte.length, 0)}.</p>}
            </>
          )}
        </Card>
      ) : grupos.length === 0 ? (
        <Card as="section" aria-label="O que fazer hoje" className="p-4">
          {vazio}
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {grupos.map((g) => (
            <Card key={g.tipo} as="section" aria-labelledby={`grupo-${g.tipo}`} className="p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`grupo-${g.tipo}`} className="flex items-center gap-2 text-section font-semibold text-fg">
                  {ROTULO_DO_TIPO[g.tipo]}
                  <Contador valor={g.itens.length} teto={Number.MAX_SAFE_INTEGER} />
                </h2>
                {g.itens.length > POR_GRUPO && (
                  <Button href={hrefDoRecorte(g.tipo)} variant="ghost" size="sm">
                    Ver todos
                  </Button>
                )}
              </div>
              <ul className="flex flex-col divide-y divide-border-soft">{g.itens.slice(0, POR_GRUPO).map(linha)}</ul>
            </Card>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
