import { notFound } from "next/navigation";
import { Ban, ScrollText, Trash2, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { CascoDaTabela } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { Pagination } from "@/components/shared/Pagination";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { BuscaDaAuditoria, ChipDePeriodo, type ChipDoPeriodo } from "@/components/auditoria/BarraDaAuditoria";
import { TabelaDoLog } from "@/components/auditoria/TabelaDoLog";
import { getAuthContext } from "@/lib/auth/context";
import { hojeIso } from "@/lib/datas/calendario";
import { OPCOES_DE_PERIODO, periodoCurto, rotuloDaFaixaDoDia } from "@/lib/auditoria/dias";
import { POR_PAGINA, TETO_DE_PAGINAS, hrefDaExportacao, hrefDaPagina, hrefDoPeriodo, lerFiltros, temFiltro } from "@/lib/auditoria/filtros";
import { buscarLinhas, contarLinhas, montarConsulta, numerosEOpcoes } from "@/lib/auditoria/consultaDoLog";
import { NOME_DO_SISTEMA, PESSOA_DO_SISTEMA } from "@/lib/auditoria/rotinas";

const NUMERO = new Intl.NumberFormat("pt-BR");

function plural(n: number, um: string, varios: string): string {
  return `${NUMERO.format(n)} ${n === 1 ? um : varios}`;
}

// Só SUPER_ADMIN acessa — a trilha é informação sensível de todos os setores.
//
// Em formato de log desde 06/12/2026 (MEL-1112, escolha A da página "Auditoria
// como log"): uma linha por evento, com resultado, IP e navegador, o detalhe no
// painel ao lado e as chamadas de IA (`AgentRun`) no mesmo log. Era a linha do
// tempo por dia de frases longas (escolha "Auditoria · B", 14/10/2026).
export default async function AuditoriaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") notFound();

  const hoje = hojeIso(new Date());
  const f = lerFiltros(await searchParams, hoje);
  const consulta = await montarConsulta(ctx.tenantId, f);
  const contagem = await contarLinhas(consulta);
  const total = contagem.auditoria + contagem.ia + contagem.api;
  const totalDePaginas = Math.max(1, Math.min(TETO_DE_PAGINAS, Math.ceil(total / POR_PAGINA)));
  const pagina = Math.min(f.pagina, totalDePaginas);
  const [linhas, { numeros, opcoes }] = await Promise.all([
    buscarLinhas(consulta, (pagina - 1) * POR_PAGINA, POR_PAGINA),
    numerosEOpcoes(consulta, total, f.pessoa),
  ]);
  const rotuloDoDia = Object.fromEntries([...new Set(linhas.map((l) => l.dia))].map((d) => [d, rotuloDaFaixaDoDia(d, hoje)]));

  // ── Os filtros: pessoa, tipo de evento, resultado e área no `FiltrosDaTela` ──
  const pessoaEscolhida = opcoes.pessoas.find((p) => p.valor === f.pessoa);
  const campos: CampoDeFiltro[] = [
    {
      chave: "pessoa",
      rotulo: "Pessoa",
      vazioLabel: "Todas",
      opcoes: [
        ...opcoes.pessoas.map((p) => ({
          value: p.valor,
          label: `${p.rotulo}${p.excluido ? " (excluído)" : p.rotina ? " (rotina)" : ""} · ${NUMERO.format(p.total)}`,
        })),
        // A pessoa do link ("Ver acessos") sem evento no recorte continua escolhida.
        ...(f.pessoa && !pessoaEscolhida ? [{ value: f.pessoa, label: f.pessoa === PESSOA_DO_SISTEMA ? NOME_DO_SISTEMA : "A pessoa escolhida" }] : []),
      ],
    },
    {
      chave: "tipo",
      rotulo: "Tipo de evento",
      vazioLabel: "Todos",
      opcoes: [
        ...opcoes.tipos.map((t) => ({ value: t.chave, label: `${t.rotulo} · ${NUMERO.format(t.total)}` })),
        ...(f.tipo && !opcoes.tipos.some((t) => t.chave === f.tipo) ? [{ value: f.tipo, label: f.tipo }] : []),
      ],
    },
    {
      chave: "resultado",
      rotulo: "Resultado",
      vazioLabel: "Todos",
      opcoes: [
        { value: "certo", label: "Deu certo" },
        { value: "recusado", label: "Recusada" },
      ],
    },
    {
      chave: "area",
      rotulo: "Área",
      vazioLabel: "Todas",
      opcoes: opcoes.areas.map((a) => ({ value: a.chave, label: `${a.rotulo} · ${NUMERO.format(a.total)}` })),
    },
  ];

  const periodo: ChipDoPeriodo = {
    rotulo: f.periodo.rotulo,
    ativo: f.periodo.chave !== "7d",
    opcoes: OPCOES_DE_PERIODO.map((o) => ({ valor: o.chave, rotulo: o.rotulo, href: hrefDoPeriodo(f, o.chave), escolhida: f.periodo.chave === o.chave })),
    de: f.periodo.chave === "datas" ? f.periodo.de : "",
    ate: f.periodo.chave === "datas" ? f.periodo.ate : "",
    baseSemPeriodo: hrefDoPeriodo(f, "7d"),
  };

  const filtrado = temFiltro(f);

  return (
    <PageContainer>
      <PageHeader
        title="Auditoria"
        action={
          <BotaoDeExportar
            href={hrefDaExportacao(f)}
            dica="Sai o recorte da tela, com os filtros e o período, até 10 mil eventos."
            descricoes={{ xlsx: "Numa Tabela do Excel, com os filtros numa aba à parte.", csv: "Texto separado por ponto e vírgula, para outros sistemas." }}
          />
        }
      />

      <FaixaDeTotais
        itens={[
          { rotulo: "Eventos", valor: NUMERO.format(numeros.eventos), icone: <ScrollText />, detalhe: periodoCurto(f.periodo) },
          {
            rotulo: "Recusadas",
            valor: NUMERO.format(numeros.recusadas),
            icone: <Ban />,
            tom: numeros.recusadas > 0 ? "text-danger" : undefined,
            detalhe: "senha errada, bloqueio, IA ou API com erro",
          },
          { rotulo: "Exclusões", valor: NUMERO.format(numeros.exclusoes), icone: <Trash2 />, detalhe: "no recorte" },
          { rotulo: "Pessoas", valor: NUMERO.format(numeros.pessoas), icone: <Users />, detalhe: "que agiram" },
        ]}
      />

      <CascoDaTabela
        buscaAEsquerda
        busca={<BuscaDaAuditoria />}
        filtros={<FiltrosDaTela naBarra campos={campos} maximoDeEtiquetas={3} />}
        acoes={<ChipDePeriodo chip={periodo} />}
        contagem={plural(total, "evento", "eventos")}
      >
        {linhas.length === 0 ? (
          <div className="bg-surface border border-border rounded-lg shadow-xs">
            <EmptyState
              icon={<ScrollText />}
              title={filtrado ? "Nenhum evento com esses filtros." : "Nenhum evento nos últimos 7 dias."}
              description={filtrado ? "Tire um filtro ou aumente o período." : "Escolha um período maior no botão “Últimos 7 dias”."}
              action={
                filtrado ? (
                  <Button href="/admin/auditoria" variant="secondary" size="sm">
                    Limpar filtros
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <TabelaDoLog linhas={linhas} rotuloDoDia={rotuloDoDia} />
        )}
      </CascoDaTabela>

      {totalDePaginas > 1 && (
        <Pagination page={pagina} totalPages={totalDePaginas} buildHref={(p) => hrefDaPagina(f, p)} total={total} rotulo="eventos" />
      )}
      {Math.ceil(total / POR_PAGINA) > TETO_DE_PAGINAS && (
        <p className="mt-3 text-center text-fs-2 text-fg-muted">
          A tela mostra os {NUMERO.format(TETO_DE_PAGINAS * POR_PAGINA)} eventos mais recentes do recorte. Para ver os mais antigos, escolha um período menor ou um filtro.
        </p>
      )}
    </PageContainer>
  );
}
