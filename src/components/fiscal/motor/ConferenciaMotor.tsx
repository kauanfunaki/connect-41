import { Calculator, FileSignature, TrendingDown, TrendingUp } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CascoDaTabela } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { BlocoFiscal, TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { Leitura } from "@/lib/fiscal/motor/leitura";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { data, dataHora, percentualDoMotor, reaisDoMotor } from "@/lib/fiscal/motor/formato";
import { seloDoConfronto } from "@/lib/fiscal/previa/doMotor";
import { carregarDocumentosDoOmie, carregarPagamentos, carregarPrestadores } from "@/lib/fiscal/motor/telas/conferencia";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import type { PreviaFinanceira } from "@/lib/sped/telasDoMotor";
import { CAMINHO_DA_PREVIA, FILTRO_DA_DECISAO, linhasPorGrupo, MODULO_DA_PREVIA, saldoDaPrevia } from "@/lib/financeiro/previaDeFechamento";
import { BlocoLivre, ErroDaLeitura, PaginacaoDoMotor } from "./LeituraDoMotor";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { LINHAS_SIMULAVEIS, pendenciasDaPrevia, ROTULO_DA_LINHA_SIMULAVEL } from "@/lib/sped/escritasDoMotor";
import { ApurarCte } from "./EscritasFechamento";
import { ApurarCombustivel, CorrigirRegime, EnvioNaJanela, OrigemDoRegimeSelo, SimularLinha } from "./EscritasConferencia";
import { ConferenciaDoOmie, type DocumentoDoOmieNaTela } from "./ConferenciaDoOmie";

// A Prévia de fechamento do BPO (05/12/2026, MIG-1084): era a Conferência
// fiscal, com as abas Prévia financeira e Confronto de documentos. Agora o
// saldo fica numa faixa sempre à vista e cada parte tem a sua aba: Prévia,
// Conferência do Omie e Pagamentos sem nota. Os números são todos do motor.

const din = (v: string | null) => <span className="tabular-nums">{reaisDoMotor(v)}</span>;
const ROTULO_PADRAO: Record<string, string> = { sem_nota: "Sem nota", achado: "Nota achada", com_nota: "Com nota", possivel_duplicidade: "Possível duplicidade" };

/**
 * A faixa do saldo, no alto de todas as abas: débito, crédito, valor a pagar e
 * o contrato a emitir para zerar — "o número que a tela existe para dar", no
 * SPED Generator. Parcial nunca aparece como fechado.
 */
export function FaixaDoSaldo({ previa }: { previa: PreviaFinanceira }) {
  const s = saldoDaPrevia(previa);
  const aPagar = Number(s.aPagar ?? 0) > 0;
  // Sem o azul cheio no primeiro cartão: o número que importa é o valor a pagar, e não o débito.
  return <FaixaDeTotais destaque={false} itens={[
    { rotulo: "Débito", valor: reaisDoMotor(s.debito), icone: <TrendingUp /> },
    { rotulo: "Crédito", valor: reaisDoMotor(s.credito), icone: <TrendingDown />, tom: "text-success-fg" },
    s.credor
      ? { rotulo: s.parcial ? "Saldo credor (parcial)" : "Saldo credor", valor: reaisDoMotor(s.aPagar), icone: <Calculator />, tom: s.parcial ? "text-fg-muted" : "text-success-fg", detalhe: s.parcial ? "não é o total fechado" : undefined }
      : { rotulo: s.parcial ? "Valor a pagar (parcial)" : "Valor a pagar", valor: reaisDoMotor(s.aPagar), icone: <Calculator />, tom: s.parcial ? "text-fg-muted" : aPagar ? "text-danger" : undefined, detalhe: s.parcial ? "não é o total fechado" : undefined },
    // Só com valor a pagar: com saldo credor seria zero, e o zero se leria como "não precisa de contrato".
    ...(s.contrato ? [{ rotulo: "Contrato a emitir para zerar", valor: reaisDoMotor(s.contrato), icone: <FileSignature />, tom: "text-warning-fg", detalhe: `base de contrato ou RPA a ${percentualDoMotor(s.aliquotaDoContrato)}${s.parcial ? " · parcial" : ""}` }] : []),
  ]} />;
}

type Linha = PreviaFinanceira["linhas"][number];

function TabelaDoGrupo({ linhas, total, rotuloDoTotal }: { linhas: Linha[]; total: string | null; rotuloDoTotal: string }) {
  return <TabelaFiscal vazio="Sem linhas neste grupo." descricaoVazio="" colunas={["Linha", "Base", "Alíquota", "Imposto", "De onde vem"]} linhas={[
    ...linhas.map((l) => ({ id: l.chave, celulas: [
      <span key="r">{l.rotulo}{(l.simulada || l.pendente) && <span className="mt-1 flex flex-wrap justify-center gap-1">{l.simulada && <Selo tom="marca">Simulada</Selo>}{l.pendente && <Selo tom="atencao">Sem levantar</Selo>}</span>}</span>,
      din(l.base), percentualDoMotor(l.aliquota), din(l.imposto), <span key="f" className="block max-w-56 break-words text-helper">{l.fonte || "—"}</span>,
    ] })),
    ...(total !== null ? [{ id: "total", celulas: [<strong key="r">{rotuloDoTotal}</strong>, "", "", <strong key="t" className="tabular-nums">{reaisDoMotor(total)}</strong>, ""] }] : []),
  ]} />;
}

/**
 * Aba Prévia (§11.4.2 e 11.4.3): o aviso da prévia parcial com o que falta
 * levantar e as ações de levantar, as tabelas Faturamento e Entradas e, recolhidos,
 * os prestadores de NFS-e, a simulação de linhas e os detalhes do motor.
 */
export async function AbaPrevia({ tela, previa, params }: { tela: TelaDoMotor; previa: PreviaFinanceira; params: Params }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const [prestadores, escrita] = await Promise.all([carregarPrestadores(tela), escritaNaTela(tela.ctx, tela.motor, MODULO_DA_PREVIA)]);
  const aqui = hrefComParams(CAMINHO_DA_PREVIA, params);
  const p = previa;
  const pend = pendenciasDaPrevia(p);
  const comPendencia = tela.mapa.visiveis.filter((e) => pend.combustivel.includes(e.cnpj));
  // Sem pendência, reapurar todas as filiais ativas que a pessoa vê (é idempotente).
  const filiais = (comPendencia.length ? comPendencia : tela.mapa.visiveis.filter((e) => e.ativo)).map((e) => ({ id: e.id, rotulo: `${e.companyNome} · ${e.uf}` }));
  const linhasSimulaveis = LINHAS_SIMULAVEIS.map((k) => ({ chave: k, rotulo: p.linhas.find((l) => l.chave === k)?.rotulo ?? ROTULO_DA_LINHA_SIMULAVEL[k] }));
  const grupos = linhasPorGrupo(p.linhas);
  const levantar = escrita.visivel && <div className="space-y-4">
    {pend.cte.length > 0 && <ApurarCte raiz={contexto.raiz} ids={pend.cte} tela="conferencia" permissao={escrita} />}
    <ApurarCombustivel raiz={contexto.raiz} competencia={p.competencia} filiais={filiais} permissao={escrita} />
  </div>;
  return <div className="space-y-5">
    {p.totais.parcial
      ? <Aviso tom="atencao"><div className="space-y-3">
          <p><strong>Prévia parcial.</strong> Falta levantar {p.totais.pendentes.join(", ") || "parte das bases"}. O saldo acima é um piso e pode andar para os dois lados.</p>
          {levantar}
        </div></Aviso>
      : levantar && <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Levantar de novo (CT-e e combustível)" abertoInicial={false}>{levantar}</BlocoRecolhivel>}
    <BlocoFiscal titulo="Faturamento" descricao={`PIS e COFINS a ${percentualDoMotor(p.aliquotas.cheia)} sobre o que saiu.`}>
      <TabelaDoGrupo linhas={grupos.faturamento} total={p.totais.debito} rotuloDoTotal="Débito" />
    </BlocoFiscal>
    <BlocoFiscal titulo="Entradas" descricao={`O crédito do que entrou; contratos e RPA a ${percentualDoMotor(p.aliquotas.presumida)}.`}>
      <TabelaDoGrupo linhas={grupos.entradas} total={p.totais.credito} rotuloDoTotal="Crédito" />
    </BlocoFiscal>
    {grupos.outras.length > 0 && <BlocoFiscal titulo="Outras linhas"><TabelaDoGrupo linhas={grupos.outras} total={null} rotuloDoTotal="" /></BlocoFiscal>}
    {escrita.visivel && <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Simular uma linha" abertoInicial={false}>
      <div><SimularLinha raiz={contexto.raiz} competencia={p.competencia} linhas={linhasSimulaveis} gravadas={pend.simulacoes} permissao={escrita} /></div>
    </BlocoRecolhivel>}
    <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Prestadores de NFS-e tomada (MEI e normal)" abertoInicial={false}>
      <div className="space-y-3">
        {!prestadores ? null : prestadores.erro !== null ? <ErroDaLeitura falha={prestadores} hrefDeNovo={aqui} /> : <div className="grid gap-5 xl:grid-cols-2">
        {([["MEI", prestadores.dados.mei, prestadores.dados.prestadores_mei], ["Normal", prestadores.dados.normal, prestadores.dados.prestadores_normal]] as const).map(([lado, total, lista]) => <section key={lado} aria-label={lado}>
          <h4 className="mb-2 text-label font-semibold text-fg">{lado} · {reaisDoMotor(total)}</h4>
          <TabelaFiscal vazio="Nenhum prestador." descricaoVazio="" colunas={["Prestador", "Documentos", "Valor", "Origem", ...(escrita.visivel ? ["Corrigir"] : [])]} linhas={lista.map((x, i) => ({ id: `${x.cnpj}-${i}`, celulas: [
            <span key="n" className="block max-w-56 break-words">{x.nome || "—"}<span className="block text-helper text-fg-muted">{x.cnpj}</span></span>, String(x.documentos ?? "—"), din(x.valor),
            <OrigemDoRegimeSelo key="o" regime={x.regime} origem={x.origem} porCadastro={x.por_cadastro} />,
            ...(escrita.visivel ? [<CorrigirRegime key="c" raiz={contexto.raiz} competencia={p.competencia} cnpj={x.cnpj} nome={x.nome} regime={x.regime || (lado === "MEI" ? "mei" : "normal")} origem={x.origem} permissao={escrita} />] : []),
          ] }))} />
        </section>)}
      </div>}</div>
    </BlocoRecolhivel>
    {([["Simulações gravadas", p.simulacoes], ["CT-e quebrado", p.cte], ["Combustível", p.combustivel]] as const).map(([titulo, valor]) =>
      <BlocoRecolhivel className="bg-surface shadow-xs" key={titulo} titulo={titulo} abertoInicial={false}><div><BlocoLivre valor={valor} /></div></BlocoRecolhivel>)}
  </div>;
}

/** Aba Conferência do Omie (§11.4.5 e §13.10): a decisão na linha e em lote; "Só sem decisão" é o padrão. */
export async function AbaConferenciaDoOmie({ tela, params }: { tela: TelaDoMotor; params: Params }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const [d, escrita] = await Promise.all([carregarDocumentosDoOmie(tela, params), escritaNaTela(tela.ctx, tela.motor, MODULO_DA_PREVIA)]);
  if (!d) return null;
  const aqui = (m: Record<string, string | null> = {}) => hrefComParams(CAMINHO_DA_PREVIA, params, m);
  const rotulos = d.documentos.dados?.rotulos ?? null;
  const filtros: CampoDeFiltro[] = [
    { chave: FILTRO_DA_DECISAO, rotulo: "Decisão", padrao: "sem", sempreVisivel: true, opcoes: [{ value: "sem", label: "Só sem decisão" }, { value: "todas", label: "Todas" }] },
    { chave: "situacao_doc", rotulo: "Por quê", vazioLabel: "Todas", opcoes: Object.entries(rotulos ?? {}).map(([value, label]) => ({ value, label })) },
  ];
  const enviar = <EnvioNaJanela destino="omie" rotulo="Enviar o relatório do Omie" titulo="Enviar o relatório do Omie (CSV, até 20 MB)" raiz={contexto.raiz} competencia={contexto.competencia} permissao={escrita} />;
  if (d.documentos.erro !== null) return <div className="space-y-3"><div className="flex justify-end">{enviar}</div><ErroDaLeitura falha={d.documentos} hrefDeNovo={aqui()} /></div>;
  const docs = d.documentos.dados;
  const documentos: DocumentoDoOmieNaTela[] = docs.itens.map((x) => ({
    id: x.id, numero: x.numero || "", fornecedor: x.fornecedor || "", valor: reaisDoMotor(x.valor), valorDaNota: reaisDoMotor(x.valor_nota),
    situacao: rotulos?.[x.situacao] ?? x.situacao, notaAchada: x.chave ? x.nome_emit || x.cnpj_emit || x.chave : "", chaveDaNota: x.chave ?? "",
    decisao: x.decisao ?? "", observacao: x.observacao ?? "", decididoPor: x.decidido_por ?? "", decididoEm: x.decidido_em ? dataHora(x.decidido_em) : "",
  }));
  return <div className="space-y-3">
    {docs.resumo !== null && <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Resumo da conferência" abertoInicial={false}><div><BlocoLivre valor={docs.resumo} /></div></BlocoRecolhivel>}
    <CascoDaTabela contagem={`${docs.itens.length} documento(s) nesta página`} filtros={<FiltrosDaTela naBarra campos={filtros} />} acoes={enviar}>
      <ConferenciaDoOmie key={JSON.stringify(params)} raiz={contexto.raiz} documentos={documentos} permissao={escrita} />
    </CascoDaTabela>
    <PaginacaoDoMotor temCursor={!!d.cursor} proximo={docs.proximo_cursor} hrefInicio={aqui({ c_doc: null })} hrefProxima={(c) => aqui({ c_doc: c })} />
  </div>;
}

/** Aba Pagamentos sem nota (§11.4.4 e §13.11): a planilha de pagamentos do BPO contra as notas. */
export async function AbaPagamentosSemNota({ tela, params }: { tela: TelaDoMotor; params: Params }) {
  const { contexto } = tela;
  if (!contexto) return null;
  const [d, escrita] = await Promise.all([carregarPagamentos(tela, params), escritaNaTela(tela.ctx, tela.motor, MODULO_DA_PREVIA)]);
  if (!d) return null;
  const aqui = (m: Record<string, string | null> = {}) => hrefComParams(CAMINHO_DA_PREVIA, params, m);
  const rotulos = d.confronto.dados?.rotulos ?? null;
  const filtros: CampoDeFiltro[] = [{ chave: "situacao", rotulo: "Situação", vazioLabel: rotulos?.sem_nota ?? "Sem nota", sempreVisivel: true, opcoes: [
    { value: "todas", label: "Todas" },
    ...["achado", "com_nota", "possivel_duplicidade"].map((s) => ({ value: s, label: rotulos?.[s] ?? ROTULO_PADRAO[s] })),
  ] }];
  const enviar = <EnvioNaJanela destino="confronto" rotulo="Enviar a planilha de pagamentos" titulo="Enviar a planilha de pagamentos (.xlsx, até 20 MB)" raiz={contexto.raiz} competencia={contexto.competencia} permissao={escrita} />;
  if (d.confronto.erro !== null) return <div className="space-y-3"><div className="flex justify-end">{enviar}</div><ErroDaLeitura falha={d.confronto} hrefDeNovo={aqui()} /></div>;
  const c = d.confronto.dados;
  return <div className="space-y-3">
    {c.resumo !== null && <BlocoRecolhivel className="bg-surface shadow-xs" titulo="Resumo do confronto" abertoInicial={false}><div><BlocoLivre valor={c.resumo} /></div></BlocoRecolhivel>}
    <CascoDaTabela contagem={`${c.itens.length} pagamento(s) nesta página`} filtros={<FiltrosDaTela naBarra campos={filtros} />} acoes={enviar}>
      <TabelaFiscal vazio="Nenhum pagamento nesta situação." descricaoVazio="Troque a situação no filtro." colunas={["Fornecedor", "Documento", "Nota", "Pagamento", "Valor", "Categoria", "Situação", "Evidência", "Planilha"]} linhas={c.itens.map((x) => {
        const selo = seloDoConfronto(x.situacao, rotulos);
        return { id: String(x.id), celulas: [
          <span key="f" className="block max-w-56 break-words">{x.fornecedor || "—"}</span>, x.documento || "—", x.numero_nota ?? "—", data(x.data_pagamento), din(x.valor), x.categoria || "—",
          <Selo key="s" tom={selo.tom}>{selo.rotulo}</Selo>,
          x.evidencia ? <span key="e" className="block max-w-56 break-words text-helper">{x.evidencia}</span> : "—",
          <span key="p" className="text-helper">{x.planilha || "—"}{x.posicao ? ` · linha ${x.posicao}` : ""}</span>,
        ] };
      })} />
    </CascoDaTabela>
    <PaginacaoDoMotor temCursor={!!d.cursor} proximo={c.proximo_cursor} hrefInicio={aqui({ c_conf: null })} hrefProxima={(cur) => aqui({ c_conf: cur })} />
  </div>;
}

/** A prévia que a faixa e a aba Prévia usam: lida uma vez na página. */
export type PreviaLida = Leitura<PreviaFinanceira>;
