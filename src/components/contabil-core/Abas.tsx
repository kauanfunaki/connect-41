import Link from "next/link";
import { Selo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { formatCalendarDate, formatCnpj, formatCpf, formatInstantDateTime } from "@/lib/format";
import { listarAgencias, listarContas, listarContrapartes, listarFaixas, listarRegras } from "@/lib/contabil-core/servidor/cadastros";
import { listarImportacoes } from "@/lib/contabil-core/servidor/importacao";
import { listarPendencias, PENDENCIAS_POR_PAGINA } from "@/lib/contabil-core/servidor/neo";
import { filaAgrupada } from "@/lib/contabil-core/servidor/neoAvancado";
import { texto as textoDec } from "@/lib/contabil-core/motor/decimal";
import { listarExtrato, listarRegistros, POR_PAGINA, TAMANHOS_DE_PAGINA_DO_EXTRATO, ultimoMesComLancamento } from "@/lib/contabil-core/servidor/consultas";
import { moeda, moedaComSinal, rotuloDaAgencia, motivoParaATela, rotuloDaConta } from "@/lib/contabil-core/tela";
import { paramsDoFiltro, type FiltroDaTransacao } from "@/lib/contabil-core/filtroDaTransacao";
import { contagensDoNeo, DECISOES_POR_PAGINA, listarDecisoes, listarDesfeitas } from "@/lib/contabil-core/servidor/historicoDoNeo";
import { AlternarAgencia, AlternarIaParaDocumentos, AlternarRegra, CancelarClassificacao, DesfazerImportacao, ExcluirRegra } from "./Botoes";
import { CorrigirContaDoRazao } from "./CorrigirContaDoRazao";
import { EnvioDeExtrato } from "./EnvioDeExtrato";
import { ExtratosDoClienteParaImportar, ImportarDosArquivos } from "./ExtratoDosArquivos";
import { extratosDoClienteParaImportar } from "@/lib/contabil-core/servidor/extratoDosArquivos";
import { getAuthContext } from "@/lib/auth/context";
import { AplicarAosAnteriores, PedidosRetroativos } from "./RegraRetroativa";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { listarPedidosRetroativos } from "@/lib/contabil-core/servidor/regraRetroativa";
import { PlanilhaManual } from "./PlanilhaManual";
import { ExtratoSispag } from "./ExtratoSispag";
import { ImportarCadastro } from "./ImportarCadastro";
import { Exportar, ExportarExtrato } from "./Exportar";
import { Conciliacao } from "./Conciliacao";
import { ConciliacaoFinanceiro } from "./ConciliacaoFinanceiro";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { AcaoNoAlto } from "@/components/shared/AcaoNoAlto";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { ArrowLeftRight, BookOpen, ChartColumn, CircleCheck, ListChecks, ListTodo, Scale, Shuffle, TriangleAlert, Truck, Undo2, Wallet } from "lucide-react";
import { Filtros } from "./Filtros";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { CABECALHO, LINHA, SemLinhas, TH } from "./Tabela";
import { FormularioDaAgencia, FormularioDaContraparte, FormularioDaRegra } from "./Formularios";
import { PlanoDeContas } from "./PlanoDeContas";
import { FilaDoNeo, ProcessarNeo } from "./Neo";
import { Compor, Reclassificar } from "./Lancamento";
import { Notas } from "./Notas";
import { Comprovantes } from "./Comprovantes";
import { Cartoes } from "./Cartoes";
import { ConcilPro } from "./ConcilPro";
import { iaLiberadaParaDocumentos } from "@/lib/contabil-core/servidor/notas";
import { carteiraDoEscritorio, consultarDivergencias, estatisticasDaEmpresa } from "@/lib/contabil-core/servidor/painel";
import { ConflitosQualidade } from "./ConflitosQualidade";
import { CarteiraDoEscritorio, NumerosDaEmpresa } from "./Painel";
import { empresaDoTenant } from "@/lib/contabil-core/servidor/base";
import { relatorioDaEmpresa } from "@/lib/contabil-core/servidor/relatorios";
import { RELATORIOS, rotuloDoPeriodo, TITULO_DO_RELATORIO, type QualRelatorio } from "@/lib/contabil-core/relatorios/planilha";
import type { Balancete, Dre, LivroCaixa } from "@/lib/contabil-core/relatorios/relatorios";
import { BalanceteDaEmpresa, DreDaEmpresa, LivroCaixaDaEmpresa } from "./Relatorios";
import { ImprimirRelatorio } from "./ImprimirRelatorio";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// As abas do Contábil Core (Fase 2, 09/11/2026). Componentes de servidor: leem pelo serviço (que
// confere tenant e empresa) e passam para o navegador só o que a tela mostra.

export type ContextoDaAba = {
  tenantId: string;
  /** Quem está na tela: o pedido de aplicar a regra aos anteriores não é decidido por quem o fez (09/12/2026). */
  userId: string;
  empresaId: string;
  podeAgir: boolean;
  podeGerir: boolean;
  /** Quem vê exporta (02/12/2026, FUN-962): os downloads e a conciliação Razão × extrato, que não grava nada. */
  podeExportar: boolean;
  mes: string | null;
  agenciaId: string | null;
  busca: string | null;
  pagina: number;
  status: string | null;
  mesAtual: string;
  /** Dentro da aba Conciliação: "financeiro" abre a conferência do financeiro (Fase B4); na aba NEO, "conflitos" abre "Conflitos e qualidade" (Fase D1). */
  vista: string | null;
  /** O período dos relatórios (Fase D2), em datas "AAAA-MM-DD" já conferidas; nula é "sem limite". */
  de: string | null;
  ate: string | null;
  /** D/C, período e faixa de valor do Extrato e do NEO (01/12/2026). `recorteErro`: período ou faixa invertidos. */
  recorte: FiltroDaTransacao;
  recorteErro: string | null;
  /** Linhas por página do Extrato; nula é o padrão. */
  porPagina: number | null;
};

async function opcoes(c: ContextoDaAba) {
  const [contas, agencias] = await Promise.all([listarContas(c.tenantId, c.empresaId), listarAgencias(c.tenantId, c.empresaId)]);
  return {
    contas,
    agencias,
    opcoesDeConta: contas.filter((x) => x.tipoSa === "A").map((x) => ({ value: x.id, label: rotuloDaConta(x) })),
    todasAsContas: contas.map((x) => ({ value: x.id, label: rotuloDaConta(x) })),
    opcoesDeAgencia: agencias.filter((a) => a.ativa).map((a) => ({ value: a.id, label: rotuloDaAgencia(a) })),
  };
}

/**
 * `pagina` é a que o servidor mostrou (a pedida, ou a última quando a pedida passou do fim); sem ela, a da
 * URL. `porPagina` muda na fila do NEO (melhoria-571).
 */
function Paginacao({ c, aba, total, pagina = c.pagina, porPagina = POR_PAGINA }: { c: ContextoDaAba; aba: string; total: number; pagina?: number; porPagina?: number }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (paginas === 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams({ empresa: c.empresaId, aba, pagina: String(p) });
    if (c.mes) q.set("mes", c.mes);
    if (c.agenciaId) q.set("agencia", c.agenciaId);
    if (c.busca) q.set("busca", c.busca);
    if (c.status) q.set("status", c.status);
    if (c.vista) q.set("vista", c.vista);
    // Os recortes só existem no Extrato e no NEO; nas outras abas a página nem os lê.
    if (aba === "extrato" || aba === "neo") for (const [k, v] of Object.entries(paramsDoFiltro(c.recorte))) q.set(k, v);
    if (aba === "extrato" && c.porPagina) q.set("por", String(c.porPagina));
    return `/contabil-core?${q}`;
  };
  return (
    <nav className="mt-3 flex items-center gap-3 text-ui" aria-label="Páginas">
      {pagina > 1 && <Link href={href(pagina - 1)} className="text-brand hover:underline">Anterior</Link>}
      <span className="text-fg-muted">
        Página {pagina} de {paginas} · {total} itens
      </span>
      {pagina < paginas && <Link href={href(pagina + 1)} className="text-brand hover:underline">Próxima</Link>}
    </nav>
  );
}

// ─── Painel ───────────────────────────────────────────────────────────────

// Bloco D, Fase D1 (26/11/2026): o `Dashboard` do original. A carteira do escritório na competência (todas as
// empresas do Contábil Core, como o seletor de empresa) e os números da empresa aberta. Só lê: aparece para quem
// vê o módulo (o `stats.read` do original).
export async function AbaPainel({ c }: { c: ContextoDaAba }) {
  const competencia = c.mes ?? c.mesAtual;
  const [carteira, estatisticas] = await Promise.all([carteiraDoEscritorio(c.tenantId, competencia), estatisticasDaEmpresa(c.tenantId, c.empresaId)]);
  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className="mb-3 text-section font-semibold">Carteira do escritório</h2>
        <Filtros empresaId={c.empresaId} aba="painel" mes={competencia} mesPadrao={c.mesAtual} />
        <CarteiraDoEscritorio mes={competencia} itens={carteira.itens} atual={c.empresaId} />
      </section>
      <section>
        <h2 className="mb-3 text-section font-semibold">Esta empresa</h2>
        {estatisticas.ok ? <NumerosDaEmpresa e={estatisticas.valor} /> : <Aviso tom="atencao">{estatisticas.erro}</Aviso>}
      </section>
    </div>
  );
}

// ─── Importações ──────────────────────────────────────────────────────────

export async function AbaImportacoes({ c }: { c: ContextoDaAba }) {
  const [{ opcoesDeAgencia }, lotes, doCliente] = await Promise.all([
    opcoes(c),
    listarImportacoes(c.tenantId, c.empresaId),
    // O extrato que o cliente mandou pelo portal (18/12/2026, FUN-1462), com a régua dos Arquivos de quem está na tela.
    c.podeAgir ? getAuthContext().then((ctx) => extratosDoClienteParaImportar(ctx, c.empresaId)) : { itens: [], total: 0 },
  ]);
  return (
    <div className="flex flex-col gap-4">
      {c.podeAgir &&
        (opcoesDeAgencia.length ? (
          <>
            <EnvioDeExtrato empresaId={c.empresaId} agencias={opcoesDeAgencia} extra={<ImportarDosArquivos empresaId={c.empresaId} agencias={opcoesDeAgencia} />} />
            <ExtratosDoClienteParaImportar empresaId={c.empresaId} agencias={opcoesDeAgencia} itens={doCliente.itens} total={doCliente.total} />
            {/* A planilha digitada pelo escritório no lugar do extrato (09/12/2026): fechada, porque é a exceção. */}
            <BlocoRecolhivel titulo="Planilha manual (no lugar do extrato do banco)">
              <PlanilhaManual empresaId={c.empresaId} agencias={opcoesDeAgencia} />
            </BlocoRecolhivel>
          </>
        ) : (
          <Aviso tom="atencao">Cadastre uma conta bancária em Configurações antes de importar extratos.</Aviso>
        ))}
      {lotes.length === 0 ? (
        <VazioDeSecao>Nenhum extrato importado ainda.</VazioDeSecao>
      ) : (
        <CascoDaTabela contagem={contarItens(lotes.length, "arquivo", "arquivos")}>
        <TabelaPadrao>
          <table className="w-full min-w-[860px]">
            <thead>
              <tr className={CABECALHO}>
                <th className={TH}>Arquivo</th>
                <th className={TH}>Conta</th>
                <th className={TH}>Enviado em</th>
                <th className={`${TH} text-right`}>Importadas</th>
                <th className={`${TH} text-right`}>Duplicadas</th>
                <th className={`${TH} text-right`}>Recusadas</th>
                <th className={TH}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {lotes.map((l) => (
                <tr key={l.id} className={LINHA}>
                  <td className="py-2 pr-3">
                    {l.nomeArquivo}
                    {l.driveFileId && (
                      <span className="ml-2">
                        <Selo tom="neutro">Dos Arquivos</Selo>
                      </span>
                    )}
                    {l.origem === "planilha_manual" && (
                      <span className="ml-2">
                        <Selo tom="atencao">Planilha manual</Selo>
                      </span>
                    )}
                    {l.alertaSaldo && <span className="mt-1 block text-micro text-warning-fg">{l.alertaSaldo}</span>}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">{rotuloDaAgencia(l.agencia)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatInstantDateTime(l.createdAt)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.importadas}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.duplicadas}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{l.rejeitadas}</td>
                  <td className="py-2">
                    {l.canceladaEm ? (
                      <span className="flex flex-col">
                        <Selo tom="neutro">Desfeita</Selo>
                        <span className="text-micro text-fg-muted">{l.motivoCancelamento}</span>
                      </span>
                    ) : l._count.transacoes === 0 ? (
                      <Selo tom="neutro">Sem transações</Selo>
                    ) : (
                      <span className="flex items-center gap-2">
                        <Selo tom="sucesso">{l._count.transacoes} no sistema</Selo>
                        {c.podeGerir && <DesfazerImportacao empresaId={c.empresaId} importacaoId={l.id} nome={l.nomeArquivo} />}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
        </CascoDaTabela>
      )}
    </div>
  );
}

// ─── Extrato ──────────────────────────────────────────────────────────────

const ROTULO_STATUS: Record<string, { texto: string; tom: "neutro" | "sucesso" | "atencao" | "perigo" }> = {
  pendente: { texto: "Pendente", tom: "atencao" },
  processada: { texto: "Classificada", tom: "sucesso" },
  erro: { texto: "Erro", tom: "perigo" },
};

export async function AbaExtrato({ c }: { c: ContextoDaAba }) {
  const [{ opcoesDeAgencia, opcoesDeConta }, { itens, total, porPagina, pagina }] = await Promise.all([
    opcoes(c),
    c.recorteErro
      ? { itens: [], total: 0, porPagina: POR_PAGINA, pagina: 1 }
      : listarExtrato(c.tenantId, c.empresaId, { agenciaId: c.agenciaId, mes: c.mes, busca: c.busca, status: c.status, pagina: c.pagina, recorte: c.recorte, porPagina: c.porPagina ?? undefined }),
  ]);
  return (
    <div className="flex flex-col gap-3">
      {c.recorteErro && <Aviso tom="atencao">{c.recorteErro}</Aviso>}
      <CascoDaTabela
        contagem={c.recorteErro ? undefined : contarItens(total, "transação", "transações")}
        filtros={
          <Filtros
            naBarra
            empresaId={c.empresaId}
            aba="extrato"
            mes={c.mes}
            agenciaId={c.agenciaId}
            agencias={opcoesDeAgencia}
            busca={c.busca}
            status={c.status}
            recorte={c.recorte}
            porPagina={{ valor: porPagina, opcoes: TAMANHOS_DE_PAGINA_DO_EXTRATO }}
          />
        }
        acoes={
          <>
            {c.podeAgir && (
              <Button href={`/contabil-core?${new URLSearchParams({ empresa: c.empresaId, aba: "importacoes" })}`} size="sm" variant="secondary">
                Importar extrato
              </Button>
            )}
            {/* Fase D1: o arquivo traz as MESMAS linhas da tela (os filtros vão junto), sem a paginação. */}
            {c.podeExportar && total > 0 && (
              <ExportarExtrato empresaId={c.empresaId} mes={c.mes} agenciaId={c.agenciaId} busca={c.busca} status={c.status} recorte={c.recorte} />
            )}
          </>
        }
      >
      {itens.length === 0 ? (
        !c.recorteErro && <SemLinhas>Nenhuma transação nesta seleção.</SemLinhas>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[960px]">
            <thead>
              <tr className={CABECALHO}>
                <th className={TH}>Data</th>
                <th className={TH}>Conta</th>
                <th className={TH}>Histórico</th>
                <th className={`${TH} text-right`}>Valor</th>
                <th className={`${TH} text-right`} title="O saldo depois da linha, como o banco informou no arquivo">Saldo</th>
                <th className={TH}>Situação</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((t) => (
                <tr key={t.id} className={LINHA}>
                  <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatCalendarDate(t.data)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{rotuloDaAgencia(t.agencia)}</td>
                  <td className="py-2 pr-3">{t.historico}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums whitespace-nowrap ${t.dc === "D" ? "text-danger" : "text-success-fg"}`}>{moedaComSinal(t.valor, t.dc)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums whitespace-nowrap text-fg-muted">{t.saldoApos === null ? "—" : moeda(t.saldoApos)}</td>
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <Selo tom={ROTULO_STATUS[t.status]?.tom ?? "neutro"}>{ROTULO_STATUS[t.status]?.texto ?? t.status}</Selo>
                      {t.status === "processada" && c.podeAgir && (
                        <>
                          <Reclassificar empresaId={c.empresaId} transacaoId={t.id} contas={opcoesDeConta} />
                          <Compor empresaId={c.empresaId} transacaoId={t.id} contas={opcoesDeConta} />
                          <CancelarClassificacao empresaId={c.empresaId} transacaoId={t.id} />
                        </>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
      </CascoDaTabela>
      <Paginacao c={c} aba="extrato" total={total} pagina={pagina} porPagina={porPagina} />
    </div>
  );
}

// ─── NEO ──────────────────────────────────────────────────────────────────

const VISTAS_DO_NEO = ["pendencias", "classificadas", "erros", "desfeitas", "conflitos"] as const;
type VistaDoNeo = (typeof VISTAS_DO_NEO)[number];

const ROTULO_DA_ESTRATEGIA: Record<string, string> = {
  exato: "Regra (exata)",
  substring: "Regra (trecho)",
  todas_palavras: "Regra (palavras)",
  contraparte: "Contraparte",
  manual: "Manual",
  valor_suspeito: "Valor suspeito",
};

export async function AbaNeo({ c }: { c: ContextoDaAba }) {
  // As vistas da aba NEO: a fila (Pendências) e o que o NEO já decidiu (Classificadas, Erros, Desfeitas:
  // as abas da página NEO do original, 01/12/2026), mais "Conflitos e qualidade" (Fase D1), que era a terceira
  // aba da página Classificação. Na URL, para voltar. A contagem usa os mesmos filtros da lista.
  const vista: VistaDoNeo = (VISTAS_DO_NEO as readonly string[]).includes(c.vista ?? "") ? (c.vista as VistaDoNeo) : "pendencias";
  const filtroDoHistorico = { agenciaId: c.agenciaId, mes: c.mes, busca: c.busca, recorte: c.recorte };
  const contagens = c.recorteErro ? null : await contagensDoNeo(c.tenantId, c.empresaId, filtroDoHistorico);
  const href = (v: VistaDoNeo) =>
    `/contabil-core?${new URLSearchParams({
      empresa: c.empresaId,
      aba: "neo",
      ...(v === "pendencias" ? {} : { vista: v }),
      ...(c.mes ? { mes: c.mes } : {}),
      ...(c.agenciaId ? { agencia: c.agenciaId } : {}),
      ...(c.busca && v !== "conflitos" ? { busca: c.busca } : {}),
      ...(v !== "conflitos" ? paramsDoFiltro(c.recorte) : {}),
    })}`;
  // Sub-abas (02/12/2026, MEL-978): cada vista é uma lista própria, com as suas colunas, então é navegação e
  // ganha o desenho de aba do Connect. A contagem vai no contador da aba; o resumo em frase que repetia os
  // mesmos quatro números saiu.
  const vistas = (
    <AbasDeLink
      aria-label="O que ver no NEO"
      ativa={vista}
      className="mb-0"
      abas={[
        { chave: "pendencias", rotulo: "Pendências", icone: <ListTodo aria-hidden />, href: href("pendencias"), contagem: contagens?.pendencias },
        { chave: "classificadas", rotulo: "Classificadas", icone: <CircleCheck aria-hidden />, href: href("classificadas"), contagem: contagens?.classificadas },
        { chave: "erros", rotulo: "Erros", icone: <TriangleAlert aria-hidden />, href: href("erros"), contagem: contagens?.erros },
        { chave: "desfeitas", rotulo: "Desfeitas", icone: <Undo2 aria-hidden />, href: href("desfeitas"), contagem: contagens?.desfeitas },
        { chave: "conflitos", rotulo: "Conflitos e qualidade", icone: <Shuffle aria-hidden />, href: href("conflitos") },
      ]}
    />
  );
  if (vista === "conflitos") {
    const [{ opcoesDeAgencia }, divergencias] = await Promise.all([opcoes(c), consultarDivergencias(c.tenantId, c.empresaId, { mes: c.mes, agenciaId: c.agenciaId })]);
    return (
      <div className="flex flex-col gap-4">
        {vistas}
        <div>
          <Filtros empresaId={c.empresaId} aba="neo" vista="conflitos" mes={c.mes} agenciaId={c.agenciaId} agencias={opcoesDeAgencia} />
          {divergencias.ok ? <ConflitosQualidade d={divergencias.valor} /> : <Aviso tom="atencao">{divergencias.erro}</Aviso>}
        </div>
      </div>
    );
  }
  if (vista === "pendencias") return <PendenciasDoNeo c={c} vistas={vistas} />;
  const { opcoesDeAgencia, opcoesDeConta } = await opcoes(c);
  const filtros = (
    <Filtros naBarra empresaId={c.empresaId} aba="neo" vista={vista} mes={c.mes} agenciaId={c.agenciaId} agencias={opcoesDeAgencia} busca={c.busca} recorte={c.recorte} />
  );
  if (c.recorteErro) {
    return (
      <div className="flex flex-col gap-4">
        {vistas}
        {/* O erro do filtro dentro do casco: a barra com o Filtros fica à vista para corrigir. */}
        <CascoDaTabela filtros={filtros}>
          <div className="c41-sem-linhas">
            <Aviso tom="atencao">{c.recorteErro}</Aviso>
          </div>
        </CascoDaTabela>
      </div>
    );
  }
  if (vista === "desfeitas") {
    const { itens, total, pagina } = await listarDesfeitas(c.tenantId, c.empresaId, { ...filtroDoHistorico, pagina: c.pagina });
    return (
      <div className="flex flex-col gap-4">
        {vistas}
        <CascoDaTabela contagem={contarItens(total, "classificação desfeita", "classificações desfeitas")} filtros={filtros}>
        {itens.length === 0 ? (
          <SemLinhas>Nenhuma classificação desfeita nesta seleção.</SemLinhas>
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-[960px]">
              <thead>
                <tr className={CABECALHO}>
                  <th className={TH}>Desfeita em</th>
                  <th className={TH}>Data</th>
                  <th className={TH}>Histórico</th>
                  <th className={`${TH} text-right`}>Valor</th>
                  <th className={TH}>Conta que tinha</th>
                  <th className={TH}>Motivo</th>
                  <th className={TH}>Agora</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((d) => (
                  <tr key={d.lancamentoId} className={LINHA}>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                      {formatInstantDateTime(d.canceladoEm)}
                      {d.por && <span className="block text-helper text-fg-muted">{d.por}</span>}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatCalendarDate(d.transacao.data)}</td>
                    <td className="py-2 pr-3">
                      {d.transacao.historico}
                      {d.transacao.arquivo && <span className="block text-helper text-fg-muted">{d.transacao.arquivo}</span>}
                    </td>
                    <td className={`py-2 pr-3 text-right tabular-nums whitespace-nowrap ${d.transacao.dc === "D" ? "text-danger" : "text-success-fg"}`}>{moedaComSinal(d.transacao.valor, d.transacao.dc)}</td>
                    <td className="py-2 pr-3">{d.contas.map((x) => rotuloDaConta(x)).join("; ") || "—"}</td>
                    <td className="py-2 pr-3">{motivoParaATela(d.motivo) ?? "—"}</td>
                    <td className="py-2">
                      {d.transacao.status === "excluida" ? (
                        <Selo tom="neutro">Importação desfeita</Selo>
                      ) : (
                        <Selo tom={ROTULO_STATUS[d.transacao.status]?.tom ?? "neutro"}>{d.transacao.status === "pendente" ? "Na fila" : (ROTULO_STATUS[d.transacao.status]?.texto ?? d.transacao.status)}</Selo>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        </CascoDaTabela>
        <Paginacao c={c} aba="neo" total={total} pagina={pagina} porPagina={DECISOES_POR_PAGINA} />
      </div>
    );
  }
  const resultado = vista === "classificadas" ? "associada" : "erro";
  const { itens, total, pagina } = await listarDecisoes(c.tenantId, c.empresaId, resultado, { ...filtroDoHistorico, pagina: c.pagina });
  return (
    <div className="flex flex-col gap-4">
      {vistas}
      <CascoDaTabela contagem={vista === "classificadas" ? contarItens(total, "classificação", "classificações") : contarItens(total, "erro", "erros")} filtros={filtros}>
      {itens.length === 0 ? (
        <SemLinhas>{vista === "classificadas" ? "Nenhuma classificação nesta seleção." : "Nenhum erro nesta seleção."}</SemLinhas>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[960px]">
            <thead>
              <tr className={CABECALHO}>
                <th className={TH}>Data</th>
                <th className={TH}>Conta bancária</th>
                <th className={TH}>Histórico</th>
                <th className={`${TH} text-right`}>Valor</th>
                {vista === "classificadas" ? (
                  <>
                    <th className={TH}>Conta</th>
                    <th className={TH}>Como</th>
                  </>
                ) : (
                  <th className={TH}>Motivo</th>
                )}
                <th className={TH}>Decidido em</th>
                {vista === "classificadas" && <th className="py-2 font-medium" />}
              </tr>
            </thead>
            <tbody>
              {itens.map((d) => (
                <tr key={d.id} className={`${LINHA} ${vista === "classificadas" && !d.vigente ? "opacity-60" : ""}`}>
                  <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatCalendarDate(d.transacao.data)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{rotuloDaAgencia(d.transacao.agencia)}</td>
                  <td className="py-2 pr-3">{d.transacao.historico}</td>
                  <td className={`py-2 pr-3 text-right tabular-nums whitespace-nowrap ${d.transacao.dc === "D" ? "text-danger" : "text-success-fg"}`}>{moedaComSinal(d.transacao.valor, d.transacao.dc)}</td>
                  {vista === "classificadas" ? (
                    <>
                      <td className="py-2 pr-3">
                        {d.contaAplicada ? rotuloDaConta(d.contaAplicada) : d.lancamentosDaComposicao ? `Composição (${d.lancamentosDaComposicao} lançamentos)` : "—"}
                      </td>
                      <td className="py-2 pr-3">
                        {ROTULO_DA_ESTRATEGIA[d.estrategia ?? ""] ?? d.estrategia ?? "—"}
                        {d.regra && <span className="block text-helper text-fg-muted">{d.regra.descricao}</span>}
                        {d.contraparte && <span className="block text-helper text-fg-muted">{d.contraparte.nomeFantasia || d.contraparte.razaoSocial}</span>}
                      </td>
                    </>
                  ) : (
                    <td className="py-2 pr-3">{motivoParaATela(d.motivo) ?? "—"}</td>
                  )}
                  <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatInstantDateTime(d.processadoEm)}</td>
                  {vista === "classificadas" && (
                    <td className="py-2 whitespace-nowrap">
                      {d.vigente ? (
                        c.podeAgir && (
                          <span className="flex items-center gap-1">
                            <Reclassificar empresaId={c.empresaId} transacaoId={d.transacaoId} contas={opcoesDeConta} />
                            <Compor empresaId={c.empresaId} transacaoId={d.transacaoId} contas={opcoesDeConta} />
                            <CancelarClassificacao empresaId={c.empresaId} transacaoId={d.transacaoId} />
                          </span>
                        )
                      ) : (
                        <Selo tom="neutro">Substituída</Selo>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
      </CascoDaTabela>
      <Paginacao c={c} aba="neo" total={total} pagina={pagina} porPagina={DECISOES_POR_PAGINA} />
    </div>
  );
}

async function PendenciasDoNeo({ c, vistas }: { c: ContextoDaAba; vistas: React.ReactNode }) {
  const [{ opcoesDeAgencia, opcoesDeConta }, { itens: pendencias, total, pagina }, fila] = await Promise.all([
    opcoes(c),
    c.recorteErro
      ? { itens: [], total: 0, pagina: 1 }
      : listarPendencias(c.tenantId, c.empresaId, { agenciaId: c.agenciaId, mes: c.mes, busca: c.busca, pagina: c.pagina, recorte: c.recorte }),
    filaAgrupada(c.tenantId, c.empresaId, { agenciaId: c.agenciaId, mes: c.mes }),
  ]);
  // Os grupos marcam só o que está na tela (as pendências da página aberta).
  const naTela = new Set(pendencias.map((p) => p.id));
  return (
    <div className="flex flex-col gap-4">
      {vistas}
      <Filtros empresaId={c.empresaId} aba="neo" mes={c.mes} agenciaId={c.agenciaId} agencias={opcoesDeAgencia} busca={c.busca} recorte={c.recorte} />
      {c.recorteErro && <Aviso tom="atencao">{c.recorteErro}</Aviso>}
      {c.podeAgir && <ProcessarNeo empresaId={c.empresaId} agenciaId={c.agenciaId} mes={c.mes} />}
      <FilaDoNeo
        // A chave zera as marcadas ao trocar de página: a marca de uma página não vale na outra.
        key={pagina}
        empresaId={c.empresaId}
        contas={opcoesDeConta}
        agencias={opcoesDeAgencia}
        parcial={fila.parcial}
        grupos={fila.grupos
          .filter((g) => g.quantidade > 1)
          .map((g) => ({
            chave: `${g.padrao}|${g.dc}`,
            rotulo: g.rotulo,
            dc: g.dc,
            quantidade: g.quantidade,
            total: moeda(textoDec(g.valorTotal)),
            contas: g.agenciaIds.length,
            transacaoIds: g.transacaoIds.filter((id) => naTela.has(id)),
          }))
          .filter((g) => g.transacaoIds.length > 0)}
        pendencias={pendencias.map((p) => ({
          id: p.id,
          data: formatCalendarDate(p.data),
          historico: p.historico,
          dc: p.dc,
          valor: moedaComSinal(p.valor, p.dc),
          motivo: motivoParaATela(p.decisoes[0]?.motivo ?? null),
          estrategia: p.decisoes[0]?.estrategia ?? null,
          recusadaPorPessoa: !!p.autoRecusadoEm,
        }))}
      />
      <Paginacao c={c} aba="neo" total={total} pagina={pagina} porPagina={PENDENCIAS_POR_PAGINA} />
    </div>
  );
}

// ─── Regras ───────────────────────────────────────────────────────────────

export async function AbaRegras({ c }: { c: ContextoDaAba }) {
  const [{ opcoesDeAgencia, opcoesDeConta }, { itens: regras, total, pagina }, pedidos] = await Promise.all([
    opcoes(c),
    listarRegras(c.tenantId, c.empresaId, { busca: c.busca ?? undefined, agenciaId: c.agenciaId, pagina: c.pagina }),
    listarPedidosRetroativos(c.tenantId, c.empresaId),
  ]);
  const pendentes = pedidos.filter((p) => p.status === "pendente").length;
  return (
    <div className="flex flex-col gap-3">
      {/* Os pedidos de aplicar a regra aos lançamentos já classificados (09/12/2026, ADR-021): os pendentes abertos. */}
      {pedidos.length > 0 && (
        <BlocoRecolhivel
          titulo={`Pedidos para aplicar regras aos lançamentos anteriores${pendentes ? ` (${pendentes} pendente${pendentes > 1 ? "s" : ""})` : ""}`}
          abertoInicial={pendentes > 0}
        >
          <PedidosRetroativos
            empresaId={c.empresaId}
            podeDecidir={c.podeGerir}
            pedidos={pedidos.map((p) => ({
              id: p.id, status: p.status, dataDe: p.dataDe, dataAte: p.dataAte, motivo: p.motivo,
              regra: { historico: p.regra.historico, descricao: p.regra.descricao, dc: p.regra.dc }, previa: p.previa,
              solicitadoPor: p.solicitadoPor, doUsuario: p.solicitadoPorId === c.userId, decididoPor: p.decididoPor, decididoEm: p.decididoEm,
              decisaoObservacao: p.decisaoObservacao, lancamentosAlterados: p.lancamentosAlterados,
            }))}
          />
        </BlocoRecolhivel>
      )}
      <CascoDaTabela
        contagem={contarItens(total, "regra", "regras")}
        filtros={<Filtros naBarra empresaId={c.empresaId} aba="regras" agenciaId={c.agenciaId} agencias={opcoesDeAgencia} busca={c.busca} />}
        acoes={
          c.podeAgir && (
            <AcaoNoAlto>
              <ImportarCadastro tipo="regras" empresaId={c.empresaId} agencias={opcoesDeAgencia} />
              <FormularioDaRegra empresaId={c.empresaId} contas={opcoesDeConta} agencias={opcoesDeAgencia} />
            </AcaoNoAlto>
          )
        }
      >
      {regras.length === 0 ? (
        <SemLinhas>Nenhuma regra cadastrada.</SemLinhas>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[860px]">
            <thead>
              <tr className={CABECALHO}>
                <th className={TH}>Texto do extrato</th>
                <th className={TH}>Lado</th>
                <th className={TH}>Conta contábil</th>
                <th className={TH}>Histórico do lançamento</th>
                <th className={TH}>Banco</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {regras.map((r) => (
                <tr key={r.id} className={`${LINHA} ${r.ativa ? "" : "opacity-60"}`}>
                  <td className="py-2 pr-3 font-medium">{r.historico}</td>
                  <td className="py-2 pr-3">{r.dc === "D" ? "Débito" : "Crédito"}</td>
                  <td className="py-2 pr-3">{rotuloDaConta(r.conta)}</td>
                  <td className="py-2 pr-3">{r.manterHistorico ? <span className="text-fg-muted">Usa o histórico do banco</span> : r.descricao}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{r.agencia ? rotuloDaAgencia(r.agencia) : "Todos"}</td>
                  <td className="py-2 whitespace-nowrap">
                    {!r.ativa && <Selo tom="neutro">Inativa</Selo>}
                    {r.conta.deletedAt && <Selo tom="atencao">Conta excluída</Selo>}
                    {c.podeAgir && (
                      <span className="flex items-center gap-1">
                        {r.ativa && <FormularioDaRegra empresaId={c.empresaId} contas={opcoesDeConta} agencias={opcoesDeAgencia} regra={{ ...r }} />}
                        {/* Reativar com a conta excluída faria o NEO lançar nela: o servidor recusa, e a tela nem oferece. */}
                        {(r.ativa || !r.conta.deletedAt) && <AlternarRegra empresaId={c.empresaId} regraId={r.id} ativa={r.ativa} />}
                        {r.ativa && r.tipo === "automatica" && <AplicarAosAnteriores empresaId={c.empresaId} regraId={r.id} texto={r.historico} />}
                        <ExcluirRegra empresaId={c.empresaId} regraId={r.id} texto={r.historico} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
      </CascoDaTabela>
      <Paginacao c={c} aba="regras" total={total} pagina={pagina} />
    </div>
  );
}

// ─── Contrapartes ─────────────────────────────────────────────────────────

const ROTULO_TIPO_CP: Record<string, string> = { fornecedor: "Fornecedor", cliente: "Cliente", ambos: "Fornecedor e cliente" };

export async function AbaContrapartes({ c }: { c: ContextoDaAba }) {
  const [{ opcoesDeConta }, { itens: contrapartes, total, pagina }] = await Promise.all([
    opcoes(c),
    listarContrapartes(c.tenantId, c.empresaId, { busca: c.busca ?? undefined, pagina: c.pagina }),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <CascoDaTabela
        contagem={contarItens(total, "contraparte", "contrapartes")}
        filtros={<Filtros naBarra empresaId={c.empresaId} aba="contrapartes" busca={c.busca} />}
        acoes={
          c.podeAgir && (
            <AcaoNoAlto>
              <ImportarCadastro tipo="contrapartes" empresaId={c.empresaId} />
              <FormularioDaContraparte empresaId={c.empresaId} contas={opcoesDeConta} />
            </AcaoNoAlto>
          )
        }
      >
      {contrapartes.length === 0 ? (
        <SemLinhas>Nenhuma contraparte cadastrada.</SemLinhas>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[760px]">
            <thead>
              <tr className={CABECALHO}>
                <th className={TH}>Razão social</th>
                <th className={TH}>Documento</th>
                <th className={TH}>Tipo</th>
                <th className={TH}>Conta contábil</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {contrapartes.map((p) => (
                <tr key={p.id} className={`${LINHA} ${p.ativa ? "" : "opacity-60"}`}>
                  <td className="py-2 pr-3">
                    {p.razaoSocial}
                    {p.nomeFantasia && <span className="block text-micro text-fg-muted">{p.nomeFantasia}</span>}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{p.documento.length === 11 ? formatCpf(p.documento) : formatCnpj(p.documento)}</td>
                  <td className="py-2 pr-3">{ROTULO_TIPO_CP[p.tipo] ?? p.tipo}</td>
                  <td className="py-2 pr-3">{rotuloDaConta(p.contaContabil)}</td>
                  <td className="py-2">
                    {!p.ativa && <Selo tom="neutro">Inativa</Selo>}
                    {c.podeAgir && <FormularioDaContraparte empresaId={c.empresaId} contas={opcoesDeConta} contraparte={{ ...p }} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
      </CascoDaTabela>
      <Paginacao c={c} aba="contrapartes" total={total} pagina={pagina} />
    </div>
  );
}

// ─── Registros e exportação ───────────────────────────────────────────────

const ORIGEM: Record<string, string> = { automatica: "Regra", contraparte: "Contraparte", manual: "Manual" };

export async function AbaRegistros({ c }: { c: ContextoDaAba }) {
  const [{ opcoesDeAgencia }, { itens, total, pagina }, ultimoMes] = await Promise.all([
    opcoes(c),
    listarRegistros(c.tenantId, c.empresaId, { mes: c.mes, agenciaId: c.agenciaId, pagina: c.pagina }),
    ultimoMesComLancamento(c.tenantId, c.empresaId),
  ]);
  return (
    <div className="flex flex-col gap-4">
      {c.podeExportar && <Exportar empresaId={c.empresaId} agencias={opcoesDeAgencia} mes={c.mes ?? ultimoMes ?? c.mesAtual} />}
      <div className="flex flex-col gap-3">
        <CascoDaTabela
          contagem={contarItens(total, "lançamento", "lançamentos")}
          filtros={<Filtros naBarra empresaId={c.empresaId} aba="registros" mes={c.mes} agenciaId={c.agenciaId} agencias={opcoesDeAgencia} />}
        >
        {itens.length === 0 ? (
          <SemLinhas>Nenhum lançamento nesta seleção.</SemLinhas>
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-[860px]">
              <thead>
                <tr className={CABECALHO}>
                  <th className={TH}>Data</th>
                  <th className={TH}>Conta</th>
                  <th className={TH}>D/C</th>
                  <th className={`${TH} text-right`}>Valor</th>
                  <th className={TH}>Histórico</th>
                  <th className={TH}>Origem</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((r) => (
                  <tr key={r.id} className={LINHA}>
                    <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{formatCalendarDate(r.dataLancamento)}</td>
                    <td className="py-2 pr-3">{rotuloDaConta(r.conta)}</td>
                    <td className="py-2 pr-3">{r.dc}</td>
                    <td className="py-2 pr-3 text-right tabular-nums whitespace-nowrap">{moeda(r.valor)}</td>
                    <td className="py-2 pr-3">
                      {r.historico}
                      {r.historicoExtrato !== r.historico && <span className="block text-micro text-fg-muted">{r.historicoExtrato}</span>}
                    </td>
                    <td className="py-2 text-micro text-fg-muted">{ORIGEM[r.tipoRegra] ?? r.tipoRegra}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
        </CascoDaTabela>
        <Paginacao c={c} aba="registros" total={total} pagina={pagina} />
      </div>
    </div>
  );
}

// ─── Notas fiscais ────────────────────────────────────────────────────────

// Bloco C, Fase C1 (18/11/2026): a aba "Notas" do original. A lista, os filtros e as ações vão pela API
// (`/api/contabil-core/notas`), que confere tenant, empresa e permissão; quem só lê o módulo vê a lista.
export function AbaNotas({ c }: { c: ContextoDaAba }) {
  // A chave zera a tela (filtros, resultado da importação) ao trocar de empresa.
  return <Notas key={c.empresaId} empresaId={c.empresaId} podeAgir={c.podeAgir} />;
}

// ─── Comprovantes de pagamento ────────────────────────────────────────────

// Bloco C, Fase C2 (19/11/2026): a página "Comprovantes" do original. A lista e as ações vão pela API
// (`/api/contabil-core/comprovantes`), que confere tenant, empresa e permissão; quem só lê vê a lista.
export function AbaComprovantes({ c }: { c: ContextoDaAba }) {
  // A chave zera a tela (fila de arquivos, filtro) ao trocar de empresa.
  return <Comprovantes key={c.empresaId} empresaId={c.empresaId} podeAgir={c.podeAgir} />;
}

// ─── Cartões de crédito ──────────────────────────────────────────────────

// Bloco C, Fase C3 (23/11/2026): a página "Cartão de Crédito" do original. Os cartões, as faturas, os gastos,
// o pagamento, os documentos e a distribuição vão pela API (`/api/contabil-core/cartoes`), que confere tenant,
// empresa e permissão; quem só lê vê tudo, sem os botões. As contas analíticas vêm daqui, como no NEO.
export async function AbaCartoes({ c }: { c: ContextoDaAba }) {
  const { opcoesDeConta } = await opcoes(c);
  // A chave zera a tela (o cartão e a fatura abertos) ao trocar de empresa.
  return <Cartoes key={c.empresaId} empresaId={c.empresaId} podeAgir={c.podeAgir} contas={opcoesDeConta} />;
}

// ─── Conciliação ──────────────────────────────────────────────────────────

// Razão × extrato (Bloco B, Fase B2, 12/11/2026) e conferência do financeiro (Fase B4, 12/11/2026). Conciliar só envia arquivo e mostra o relatório, que
// não é gravado. A revisão manual (Fase B3) grava: quem só lê o módulo consulta as revisões salvas e as
// conferências (o `concilpro.read` do original); conciliar e alterar pede "agir" (as rotas recusam igual).
export async function AbaConciliacao({ c }: { c: ContextoDaAba }) {
  // As três vistas da Conciliação Bancária do original, na URL para dar para voltar a elas: o Razão × extrato
  // (abre), a conferência do financeiro (Fase B4) e o Razão de fornecedores (o ConcilPro, Fase D3b, que até
  // 01/12/2026 tinha aba própria).
  const vista: "razao" | "financeiro" | "fornecedores" | "sispag" =
    c.vista === "financeiro" || c.vista === "fornecedores" || c.vista === "sispag" ? c.vista : "razao";
  const href = (v: string | null) => `/contabil-core?${new URLSearchParams({ empresa: c.empresaId, aba: "conciliacao", ...(v ? { vista: v } : {}) })}`;
  // Três ferramentas, cada uma com a sua tela: é navegação, no desenho de aba do Connect (02/12/2026, MEL-978).
  const vistas = (
    <AbasDeLink
      aria-label="O que conciliar"
      ativa={vista}
      className="mb-0"
      abas={[
        { chave: "razao", rotulo: "Razão × extrato", icone: <ArrowLeftRight aria-hidden />, href: href(null) },
        { chave: "financeiro", rotulo: "Conciliação do financeiro", icone: <Wallet aria-hidden />, href: href("financeiro") },
        { chave: "fornecedores", rotulo: "Razão de fornecedores", icone: <Truck aria-hidden />, href: href("fornecedores") },
        // A conferência do SISPAG do Itaú (09/12/2026, ferramenta do Concilia BPO trazida pelo contabil-core).
        { chave: "sispag", rotulo: "Extrato × SISPAG", icone: <ListChecks aria-hidden />, href: href("sispag") },
      ]}
    />
  );
  // O Razão de fornecedores não usa conta bancária: abre mesmo sem conta cadastrada.
  if (vista === "fornecedores") {
    return (
      <div className="flex flex-col gap-4">
        {vistas}
        {/* A chave zera a tela (o arquivo escolhido, o fornecedor aberto) ao trocar de empresa. */}
        <ConcilPro key={c.empresaId} empresaId={c.empresaId} podeAgir={c.podeAgir} />
      </div>
    );
  }
  const agencias = await listarAgencias(c.tenantId, c.empresaId);
  // Inclui as inativas, como o original: o Razão de uma conta encerrada continua conciliável.
  const opcoesDeConta = agencias.map((a) => ({ value: a.id, label: `${rotuloDaAgencia(a)}${a.ativa ? "" : " (inativa)"}` }));
  return (
    <div className="flex flex-col gap-4">
      {vistas}
      {opcoesDeConta.length === 0 ? (
        <Aviso tom="atencao">Cadastre uma conta bancária em Configurações e importe o extrato dela antes de conciliar.</Aviso>
      ) : vista === "sispag" ? (
        <ExtratoSispag key={c.empresaId} empresaId={c.empresaId} agencias={opcoesDeConta} />
      ) : vista === "financeiro" ? (
        /* A chave zera a tela ao trocar de empresa, como o `useEffect` do original. */
        <ConciliacaoFinanceiro key={c.empresaId} empresaId={c.empresaId} agencias={opcoesDeConta} podeAgir={c.podeAgir} />
      ) : (
        <Conciliacao key={c.empresaId} empresaId={c.empresaId} agencias={opcoesDeConta} podeAgir={c.podeAgir} podeConciliar={c.podeExportar} />
      )}
    </div>
  );
}

// ─── Relatórios ───────────────────────────────────────────────────────────

const ICONE_DO_RELATORIO: Record<QualRelatorio, React.ReactNode> = {
  dre: <ChartColumn aria-hidden />,
  balancete: <Scale aria-hidden />,
  "livro-caixa": <BookOpen aria-hidden />,
};

// Bloco D, Fase D2 (26/11/2026): a página Relatórios do original, com os três relatórios como vistas da aba (a
// DRE abre) e o período em datas, na URL. Só lê: aparece para quem vê o módulo (o `relatorios.read`).
export async function AbaRelatorios({ c }: { c: ContextoDaAba }) {
  const qual: QualRelatorio = c.vista === "balancete" || c.vista === "livro-caixa" ? c.vista : "dre";
  const periodo = { de: c.de, ate: c.ate };
  const href = (vista: QualRelatorio) =>
    `/contabil-core?${new URLSearchParams({ empresa: c.empresaId, aba: "relatorios", ...(vista === "dre" ? {} : { vista }), ...(c.de ? { de: c.de } : {}), ...(c.ate ? { ate: c.ate } : {}) })}`;
  const [empresa, r] = await Promise.all([empresaDoTenant(c.tenantId, c.empresaId), relatorioDaEmpresa(qual, c.tenantId, c.empresaId, periodo)]);
  const planilha = `/api/contabil-core/relatorios/${qual}?${new URLSearchParams({ empresa: c.empresaId, formato: "xlsx", ...(c.de ? { de: c.de } : {}), ...(c.ate ? { ate: c.ate } : {}) })}`;
  return (
    <div className="flex flex-col gap-4">
      {/* Cada relatório é uma tela: aba do Connect (02/12/2026, MEL-978). O que o relatório soma, que era
          um parágrafo embaixo do filtro, virou a dica do "?" no fim da fileira. */}
      <AbasDeLink
        aria-label="Qual relatório"
        ativa={qual}
        className="mb-0"
        abas={RELATORIOS.map((k) => ({ chave: k, rotulo: TITULO_DO_RELATORIO[k], icone: ICONE_DO_RELATORIO[k], href: href(k) }))}
        aoLado={
          <BotaoDaDica
            rotulo="este relatório"
            dica={
              qual === "livro-caixa"
                ? "As transações do extrato de cada conta bancária, classificadas ou não, com o saldo acumulado. O saldo inicial é o que veio antes do período."
                : "As partidas vivas do razão no período (a classificação desfeita não entra), por conta. A conta sintética mostra só o próprio movimento: não soma as analíticas."
            }
          />
        }
      />
      <div>
        <Filtros empresaId={c.empresaId} aba="relatorios" vista={qual === "dre" ? null : qual} periodo={periodo} />
        {!r.ok || !empresa ? (
          <Aviso tom="atencao">{r.ok ? "Empresa não encontrada no Contábil Core." : r.erro}</Aviso>
        ) : (
          <ImprimirRelatorio titulo={TITULO_DO_RELATORIO[qual]} empresa={`${empresa.razaoSocial} · ${formatCnpj(empresa.cnpj)}`} periodo={rotuloDoPeriodo(periodo)} planilha={planilha}>
            {qual === "dre" && <DreDaEmpresa r={r.valor as Dre} />}
            {qual === "balancete" && <BalanceteDaEmpresa r={r.valor as Balancete} />}
            {qual === "livro-caixa" && <LivroCaixaDaEmpresa r={r.valor as LivroCaixa} />}
          </ImprimirRelatorio>
        )}
      </div>
    </div>
  );
}

// ─── Configurações ────────────────────────────────────────────────────────

export async function AbaConfiguracoes({ c }: { c: ContextoDaAba }) {
  const [{ contas, agencias, todasAsContas, opcoesDeConta }, iaLigada, faixas] = await Promise.all([
    opcoes(c),
    iaLiberadaParaDocumentos(c.tenantId),
    listarFaixas(c.tenantId, c.empresaId),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-section font-semibold">Leitura de documentos por IA</h2>
          {c.podeGerir && <AlternarIaParaDocumentos ligada={iaLigada} />}
        </div>
        {/* Menos texto (02/12/2026, MEL-978): a situação numa frase curta; o que vai ou não à IA, na dica. */}
        <p className="flex items-center gap-1 text-ui text-fg-muted">
          {iaLigada ? "Ligada para o escritório." : "Desligada: nenhum documento financeiro vai à IA."}
          <BotaoDaDica
            rotulo="a leitura por IA"
            dica={
              iaLigada
                ? "A nota fiscal e o comprovante de pagamento em PDF ou imagem, e os blocos do Razão de fornecedores em PDF (Conciliação › Razão de fornecedores) que a leitura pelas colunas não fecha, vão ao provedor de IA configurado em Integrações › Inteligência artificial."
                : "A nota em PDF ou imagem é recusada na importação (o XML não usa IA), o comprovante só é lido pelos rótulos do texto do PDF, e no Razão de fornecedores em PDF (Conciliação › Razão de fornecedores) ficam de fora os blocos que a leitura pelas colunas não fecha (a planilha não usa IA); o resto se preenche à mão."
            }
          />
        </p>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-section font-semibold">Contas bancárias</h2>
          {c.podeGerir && (
            <div className="flex flex-wrap gap-2">
              {agencias.length > 0 && <CorrigirContaDoRazao empresaId={c.empresaId} />}
              <FormularioDaAgencia empresaId={c.empresaId} contas={opcoesDeConta} />
            </div>
          )}
        </div>
        {agencias.length === 0 ? (
          <VazioDeSecao>Nenhuma conta bancária cadastrada.</VazioDeSecao>
        ) : (
          <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr className={CABECALHO}>
                <th className={TH}>Conta</th>
                <th className={TH}>Conta contábil</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {agencias.map((a) => (
                <tr key={a.id} className={`${LINHA} ${a.ativa ? "" : "opacity-60"}`}>
                  <td className="py-2 pr-3 whitespace-nowrap">{rotuloDaAgencia(a)}</td>
                  <td className="py-2 pr-3">
                    {a.contaContabil ? rotuloDaConta(a.contaContabil) : <span className="text-warning-fg">Sem conta: o NEO cria uma sintética, que o Domínio não importa</span>}
                  </td>
                  <td className="py-2 whitespace-nowrap">
                    {!a.ativa && <Selo tom="neutro">Inativa</Selo>}
                    {c.podeGerir && (
                      <span className="flex items-center gap-1">
                        <FormularioDaAgencia empresaId={c.empresaId} contas={opcoesDeConta} agencia={{ ...a }} />
                        <AlternarAgencia empresaId={c.empresaId} agenciaId={a.id} ativa={a.ativa} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </TabelaPadrao>
        )}
      </section>

      <PlanoDeContas empresaId={c.empresaId} podeGerir={c.podeGerir} contas={contas} todasAsContas={todasAsContas} faixas={faixas} />
    </div>
  );
}
