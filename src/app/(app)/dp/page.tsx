import Link from "next/link";
import { AlertTriangle, Calculator, FileSpreadsheet, FolderOpen, Landmark, Lock, ListChecks } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { PilulaDeCompetencia } from "@/components/shared/PilulasDeData";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { CadastrarParcelamento, MarcarParcelaPaga, MenuDaParcelaPaga, MenuDoParcelamento } from "@/components/dp2/ParcelamentosDoPainel";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { filtrarEmpresasDoRh } from "@/lib/setores/empresasDoRhServidor";
import { campoDaEmpresa, empresaDaFila, focoDaFila } from "@/lib/dp/filaDoEscritorioServidor";
import { enderecoNoDp } from "@/lib/dp/ciclo";
import { brl, mesAtual, nomeDaCompetencia, NOME_DA_SITUACAO, NOME_DO_TIPO_DE_COMPETENCIA, TOM_DA_SITUACAO } from "@/lib/dp2/tela";
import { avisosDasEmpresas, type TotaisDaCompetencia } from "@/lib/dp2/servidor";
import { NOME_DO_AVISO, type Aviso } from "@/lib/dp2/avisos";
import { hojeIso } from "@/lib/datas/calendario";
import { situacaoDoParcelamento, TIPOS_DE_PARCELAMENTO } from "@/lib/dp2/parcelamentos";
import { recusaDaFolha } from "@/lib/dp2/acoesComuns";
import { paginaDaUrl } from "@/lib/dp2/colaboradoresDaLista";
import { Pagination } from "@/components/shared/Pagination";

/** Avisos por página em "Pedem atenção" (18/12/2026, MEL-1480). */
const AVISOS_POR_PAGINA = 50;

/** As abas do painel (P2): cada uma com a contagem. */
type AbaDoPainel = "competencias" | "atencao" | "parcelamentos";
const SITUACOES = ["ABERTA", "CALCULADA", "FECHADA"] as const;
/** O aviso do cálculo no Tipo do Filtros de "Pedem atenção", ao lado dos de vencimento. */
const CALCULO = "CALCULO";

/**
 * Para onde leva o aviso de vencimento (09/12/2026, MEL-1280, escolha P4): a
 * tela do assunto. Férias → DP › Férias da pessoa; ASO → a janela do S-2220
 * dela no eSocial; fim do contrato, do estágio e os dependentes → o contrato;
 * documento → a aba Documentos da ficha. Antes levava sempre ao contrato.
 */
function destinoDoAviso(a: Aviso): string {
  const p = { personId: a.personId, companyId: a.companyId };
  switch (a.tipo) {
    case "FERIAS_EM_DOBRO":
    case "FERIAS_CONCESSIVO":
      return enderecoNoDp("ferias", p);
    case "ASO_PERIODICO":
      return enderecoNoDp("aso", p);
    case "DOCUMENTO":
      return `/pessoas/${a.personId}?tab=documents`;
    default:
      return enderecoNoDp("contrato", p);
  }
}

/**
 * Painel do DP (11/11/2026): as competências do mês de todas as empresas,
 * pela etapa em que estão. É a visão do escritório.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas P1 a P4 e X13 da página de opções do
 * DP): a faixa de totais no alto (Abertas · Calculadas · Fechadas · Pedem
 * atenção), em que cada cartão recorta a lista; três abas com a contagem —
 * Competências · Pedem atenção (os avisos do cálculo e os vencimentos juntos,
 * com o Tipo no Filtros) · Parcelamentos —, no lugar dos quatro blocos
 * empilhados. A empresa saiu do seletor solto para o Filtros, com a coluna
 * Empresa, e começa pela empresa em foco ("Todas as empresas" é uma opção). O
 * botão "Indicadores e relatórios" saiu do cabeçalho: a tela tem item no menu
 * do DP (grupo Relatórios).
 */
export default async function PainelDoDp2({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; empresa?: string; aba?: string; situacao?: string; tipo?: string; pagina?: string }>;
}) {
  const params = await searchParams;
  const { ctx } = await abrirTelaDoModulo("dp2_painel");
  const mes = /^\d{4}-\d{2}$/.test(params.mes ?? "") ? params.mes! : mesAtual();
  const [ano, m] = mes.split("-").map(Number);
  const prisma = getPrisma();
  const aba: AbaDoPainel = params.aba === "atencao" || params.aba === "parcelamentos" ? params.aba : "competencias";

  // As empresas do filtro: as que já usam o DP (têm alguma competência).
  // groupBy, não `distinct`: o distinct do Prisma lê todas as competências do
  // escritório para tirar as repetidas na memória (18/12/2026, MEL-1480).
  const idsComCompetencia = (await prisma.dp2Competencia.groupBy({ by: ["companyId"], where: { tenantId: ctx.tenantId } })).map((c) => c.companyId);
  const comCompetencia =
    idsComCompetencia.length === 0
      ? []
      : await prisma.company.findMany({ where: { tenantId: ctx.tenantId, id: { in: idsComCompetencia } }, select: { id: true, name: true, tradeName: true, displayName: true } });
  // Só as que o setor de quem abre vê no RH (06/12/2026, MEL-1142): com a
  // regra, as competências de "todas as empresas" são as dessas.
  const todas = comCompetencia.map((c) => ({ id: c.id, nome: nomeExibicao(c) }));
  const empresas = (await filtrarEmpresasDoRh(ctx, todas)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const recortado = empresas.length < todas.length;

  // A empresa começa pela do foco (X13), se quem abre a alcança no RH; a
  // empresa em foco sem competência ainda entra (para os avisos e os
  // parcelamentos dela).
  const focoLido = await focoDaFila(ctx);
  const foco =
    focoLido && (empresas.some((e) => e.id === focoLido.companyId) || (await filtrarEmpresasDoRh(ctx, [{ id: focoLido.companyId }])).length > 0) ? focoLido : null;
  const doFiltro = foco && !empresas.some((e) => e.id === foco.companyId) ? [...empresas, { id: foco.companyId, nome: foco.nome }] : empresas;
  const pedida = empresaDaFila(params.empresa, foco);
  const filtro = doFiltro.find((c) => c.id === pedida) ?? null;
  const idsDoRecorte = filtro ? [filtro.id] : empresas.map((e) => e.id);

  const competencias = await prisma.dp2Competencia.findMany({
    where: { tenantId: ctx.tenantId, ano, mes: m, ...(filtro ? { companyId: filtro.id } : recortado ? { companyId: { in: idsDoRecorte } } : {}) },
    include: { company: { select: { id: true, name: true, tradeName: true, displayName: true } }, _count: { select: { eventos: true } } },
    orderBy: [{ situacao: "asc" }],
  });
  const ordenadas = competencias.sort((a, b) => nomeExibicao(a.company).localeCompare(nomeExibicao(b.company), "pt-BR"));
  const porSituacao = { ABERTA: 0, CALCULADA: 0, FECHADA: 0 } as Record<string, number>;
  for (const c of ordenadas) porSituacao[c.situacao] = (porSituacao[c.situacao] ?? 0) + 1;
  const situacao = SITUACOES.find((s) => s === params.situacao) ?? null;
  const naLista = situacao ? ordenadas.filter((c) => c.situacao === situacao) : ordenadas;

  // Avisos (funcionalidade-757): os vencimentos dos colaboradores e os alertas do cálculo do mês.
  // Com todas as empresas, os vencimentos só se calculam com a aba aberta: são
  // os vínculos, as férias, os dependentes e os eventos de SST de todo o
  // escritório (18/12/2026, MEL-1480). Numa empresa só, o cálculo é leve e o
  // número aparece em todas as abas.
  const nomeDaEmpresa = new Map(doFiltro.map((e) => [e.id, e.nome]));
  const calculaAtencao = aba === "atencao" || !!filtro;
  const comAlerta = ordenadas.filter((c) => (((c.totais ?? null) as TotaisDaCompetencia | null)?.alertas ?? 0) > 0);
  const alertasDoCalculo = ordenadas.reduce((soma, c) => soma + (((c.totais ?? null) as TotaisDaCompetencia | null)?.alertas ?? 0), 0);
  const [avisos, calculosComAlerta] = await Promise.all([
    calculaAtencao ? avisosDasEmpresas(ctx.tenantId, idsDoRecorte, hojeIso()) : Promise.resolve([]),
    // Só os cálculos das competências com alerta nos totais.
    calculaAtencao && comAlerta.length > 0
      ? prisma.dp2Calculo.findMany({
          where: { tenantId: ctx.tenantId, competenciaId: { in: comAlerta.map((c) => c.id) } },
          select: { competenciaId: true, personId: true, alertas: true, person: { select: { name: true } } },
        })
      : [],
  ]);
  const competenciaPorId = new Map(ordenadas.map((c) => [c.id, c]));

  // "Pedem atenção" (P2): os avisos do cálculo e os de vencimento numa lista só.
  type Atencao = { chave: string; tipo: string; rotulo: string; nome: string; empresa: string; data: string; ordem: string; texto: string; href: string; vencido: boolean };
  const doCalculo: Atencao[] = calculosComAlerta.flatMap((c) =>
    ((c.alertas as string[] | null) ?? []).map((texto, i) => {
      const comp = competenciaPorId.get(c.competenciaId);
      return {
        chave: `${c.competenciaId}-${c.personId}-${i}`,
        tipo: CALCULO,
        rotulo: "Aviso do cálculo",
        nome: c.person.name,
        empresa: comp ? nomeExibicao(comp.company) : "",
        data: nomeDaCompetencia(ano, m),
        ordem: "",
        texto,
        href: `/dp/competencia/${c.competenciaId}?etapa=conferir&pessoa=${c.personId}`,
        vencido: false,
      };
    })
  );
  const deVencimento: Atencao[] = avisos.map((a, i) => ({
    chave: `${a.personId}-${a.tipo}-${a.ref ?? ""}-${i}`,
    tipo: a.tipo,
    rotulo: NOME_DO_AVISO[a.tipo],
    nome: a.nome,
    empresa: nomeDaEmpresa.get(a.companyId) ?? "",
    data: a.data.split("-").reverse().join("/"),
    ordem: a.data,
    texto: a.texto,
    href: destinoDoAviso(a),
    vencido: a.vencido,
  }));
  const atencao = [...doCalculo.sort((a, b) => a.empresa.localeCompare(b.empresa, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR")), ...deVencimento];
  const tiposDeAtencao = new Map<string, { rotulo: string; n: number }>();
  for (const a of atencao) tiposDeAtencao.set(a.tipo, { rotulo: a.rotulo, n: (tiposDeAtencao.get(a.tipo)?.n ?? 0) + 1 });
  const tipo = params.tipo && tiposDeAtencao.has(params.tipo) ? params.tipo : null;
  const atencaoFiltrada = tipo ? atencao.filter((a) => a.tipo === tipo) : atencao;
  // A lista de "Pedem atenção" página a página (18/12/2026, MEL-1480): os
  // vencimentos são regra sobre o cadastro e saem do cálculo inteiro; a tela
  // mostra 50 de cada vez.
  const paginasDaAtencao = Math.max(1, Math.ceil(atencaoFiltrada.length / AVISOS_POR_PAGINA));
  const paginaDaAtencao = Math.min(paginaDaUrl(params.pagina), paginasDaAtencao);
  const atencaoNaLista = atencaoFiltrada.slice((paginaDaAtencao - 1) * AVISOS_POR_PAGINA, paginaDaAtencao * AVISOS_POR_PAGINA);
  // O número de "Pedem atenção" sem a aba aberta, em todas as empresas: só os alertas do cálculo (somados nas competências).
  const nAtencao = calculaAtencao ? atencao.length : alertasDoCalculo;

  // Parcelamentos de encargos (funcionalidade-764): os das empresas do filtro, com a situação das parcelas.
  const hoje = hojeIso();
  // Quem entra só pelo "Também em…" consulta (08/12/2026, BUG-1273).
  const podeAgir = (await podeNoModulo(ctx, "dp2_competencia", "agir")) && !(await recusaDaFolha(ctx, "dp2_competencia"));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const parcelamentos = (
    await prisma.dp2Parcelamento.findMany({
      where: { tenantId: ctx.tenantId, companyId: { in: idsDoRecorte } },
      include: { parcelas: { orderBy: { numero: "asc" } } },
      orderBy: { createdAt: "asc" },
    })
  ).map((pc) => {
    const parcelas = pc.parcelas.map((x) => ({ id: x.id, numero: x.numero, vencimento: iso(x.vencimento), valor: Number(x.valor), pagaEm: x.pagaEm ? iso(x.pagaEm) : null, valorPago: x.valorPago === null ? null : Number(x.valorPago) }));
    const sit = situacaoDoParcelamento(parcelas, hoje);
    return { id: pc.id, companyId: pc.companyId, tipo: pc.tipo, numero: pc.numero, valorConsolidado: Number(pc.valorConsolidado), parcelas, situacao: { ...sit, primeiraAberta: parcelas.find((x) => !x.pagaEm)?.id ?? null } };
  });

  // O endereço com o mês e a empresa da tela, trocando o que for pedido.
  const endereco = (troca: Record<string, string | null>) => {
    const atual: Record<string, string | null | undefined> = { mes: params.mes, empresa: params.empresa, aba: aba === "competencias" ? null : aba, situacao, tipo, pagina: params.pagina };
    // Outro recorte volta à primeira página.
    if (!("pagina" in troca)) delete atual.pagina;
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...atual, ...troca })) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/dp?${s}` : "/dp";
  };
  const recorte = (s: (typeof SITUACOES)[number]) => endereco({ aba: null, tipo: null, situacao: aba === "competencias" && situacao === s ? null : s });

  const campoEmpresa = campoDaEmpresa(new Map(doFiltro.map((e) => [e.id, { nome: e.nome }])), foco);

  return (
    <PageContainer>
      <PageHeader title="Painel do DP" subtitle={`${nomeDaCompetencia(ano, m)} · ${filtro ? filtro.nome : "todas as empresas"}`} action={<PilulaDeCompetencia intervalo={false} de={mes} nomeDe="mes" ligada />} />

      <FaixaDeTotais
        itens={[
          { rotulo: "Abertas", valor: String(porSituacao.ABERTA), icone: <FolderOpen />, href: recorte("ABERTA"), ativo: aba === "competencias" && situacao === "ABERTA" },
          { rotulo: "Calculadas", valor: String(porSituacao.CALCULADA), icone: <Calculator />, tom: "text-brand", href: recorte("CALCULADA"), ativo: aba === "competencias" && situacao === "CALCULADA" },
          { rotulo: "Fechadas", valor: String(porSituacao.FECHADA), icone: <Lock />, tom: "text-success-fg", href: recorte("FECHADA"), ativo: aba === "competencias" && situacao === "FECHADA" },
          {
            rotulo: "Pedem atenção",
            valor: String(nAtencao),
            icone: <AlertTriangle />,
            tom: nAtencao ? "text-warning-fg" : "text-fg-muted",
            detalhe: !calculaAtencao ? "Do cálculo · abra para ver os vencimentos" : avisos.some((a) => a.vencido) ? `${avisos.filter((a) => a.vencido).length} vencido(s)` : undefined,
            href: endereco({ aba: "atencao", situacao: null, tipo: null }),
            ativo: aba === "atencao",
          },
        ]}
      />

      <AbasDeLink
        aria-label="Assuntos do painel"
        ativa={aba}
        abas={[
          { chave: "competencias", rotulo: "Competências", href: endereco({ aba: null, tipo: null }), icone: <ListChecks />, contagem: ordenadas.length },
          { chave: "atencao", rotulo: "Pedem atenção", href: endereco({ aba: "atencao", situacao: null }), icone: <AlertTriangle />, contagem: calculaAtencao ? atencao.length : undefined, dica: "Os avisos do cálculo do mês e os vencimentos dos colaboradores (férias, contratos, estágios, dependentes, ASO e documentos)." },
          { chave: "parcelamentos", rotulo: "Parcelamentos", href: endereco({ aba: "parcelamentos", situacao: null, tipo: null }), icone: <Landmark />, contagem: parcelamentos.length, dica: "Os parcelamentos de INSS (Receita ou PGFN) e de FGTS (Caixa)." },
        ]}
      />

      {aba === "competencias" && (
        <CascoDaTabela
          contagem={contarItens(naLista.length, "competência", "competências")}
          filtros={
            <FiltrosDaTela
              naBarra
              campos={[
                campoEmpresa,
                { chave: "situacao", rotulo: "Situação", vazioLabel: "Todas", opcoes: SITUACOES.map((s) => ({ value: s, label: NOME_DA_SITUACAO[s] ?? s, n: porSituacao[s] })) },
              ]}
            />
          }
        >
          {naLista.length === 0 ? (
            <EmptyState
              icon={<FileSpreadsheet />}
              title={ordenadas.length === 0 ? "Nenhuma competência neste mês" : "Nenhuma competência nesta situação"}
              description={ordenadas.length === 0 ? "Abra a competência da empresa em Competência do mês, ou escolha outro mês ou outra empresa no Filtros." : "Tire o filtro de situação para ver todas."}
              action={ordenadas.length === 0 ? <Button href="/dp/competencia" variant="secondary">Ir para Competência do mês</Button> : undefined}
            />
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Pessoas</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Lançamentos</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Líquido</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Alertas</th>
                  </tr>
                </thead>
                <tbody>
                  {naLista.map((c) => {
                    const t = (c.totais ?? null) as TotaisDaCompetencia | null;
                    return (
                      // A linha inteira abre a competência (X9).
                      <tr key={c.id} className="relative">
                        <td>
                          <Link href={`/dp/competencia/${c.id}`} className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                            {nomeExibicao(c.company)}
                          </Link>
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>{NOME_DO_TIPO_DE_COMPETENCIA[c.tipo] ?? c.tipo}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom={TOM_DA_SITUACAO[c.situacao] ?? "neutro"}>{NOME_DA_SITUACAO[c.situacao] ?? c.situacao}</Selo>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t?.pessoas ?? "—"}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c._count.eventos}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t ? brl(t.liquido) : "—"}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{t?.alertas ? <span className="text-warning-fg">{t.alertas}</span> : t ? 0 : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      )}

      {aba === "atencao" && (
        <CascoDaTabela
          contagem={contarItens(atencaoFiltrada.length, "aviso", "avisos")}
          filtros={
            <FiltrosDaTela
              naBarra
              campos={[
                campoEmpresa,
                {
                  chave: "tipo",
                  rotulo: "Tipo",
                  vazioLabel: "Todos",
                  opcoes: [...tiposDeAtencao.entries()].map(([value, t]) => ({ value, label: t.rotulo, n: t.n })),
                },
              ]}
            />
          }
        >
          {atencaoNaLista.length === 0 ? (
            <EmptyState icon={<AlertTriangle />} title="Nada pedindo atenção" description="Os avisos do cálculo do mês e os vencimentos dos colaboradores (férias, contratos, estágios, dependentes, ASO e documentos) aparecem aqui, e também no sino de quem cuida da empresa." />
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Colaborador</th>
                    {!filtro && <th>Empresa</th>}
                    <th className={COLUNA_PELO_CONTEUDO}>Aviso</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                    <th>O que fazer</th>
                  </tr>
                </thead>
                <tbody>
                  {atencaoNaLista.map((a) => (
                    // A linha leva à tela do assunto (P4).
                    <tr key={a.chave} className="relative">
                      <td>
                        <Link href={a.href} className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                          {a.nome}
                        </Link>
                      </td>
                      {!filtro && (
                        <td>
                          <TextoDaCelula className="text-fg-secondary">{a.empresa || "—"}</TextoDaCelula>
                        </td>
                      )}
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <Selo tom={a.vencido ? "perigo" : "atencao"}>{a.rotulo}</Selo>
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{a.data}</td>
                      <td>
                        <TextoDaCelula largura="max-w-96">{a.texto}</TextoDaCelula>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </CascoDaTabela>
      )}
      {aba === "atencao" && <Pagination page={paginaDaAtencao} totalPages={paginasDaAtencao} total={atencaoFiltrada.length} rotulo="avisos" buildHref={(n) => endereco({ pagina: n > 1 ? String(n) : null })} />}

      {aba === "parcelamentos" && (
        <ListaComTitulo
          titulo="Parcelamentos de encargos"
          contagem={parcelamentos.length}
          rotuloDaContagem={contarItens(parcelamentos.length, "parcelamento", "parcelamentos")}
          dica="Os parcelamentos de INSS (Receita ou PGFN) e de FGTS (Caixa): as parcelas, o que já foi pago e o que vence. O pedido e as guias continuam no e-CAC, no Regularize ou na Caixa; aqui o DP acompanha e marca as pagas, com o valor efetivamente pago."
          detalhe={filtro ? filtro.nome : undefined}
          acao={podeAgir && doFiltro.length > 0 ? <CadastrarParcelamento empresas={doFiltro} empresaInicial={filtro?.id ?? null} /> : undefined}
        >
          {parcelamentos.length === 0 ? (
            <VazioDeSecao className="p-4">Nenhum parcelamento{filtro ? " desta empresa" : ""}.</VazioDeSecao>
          ) : (
            <ul className="divide-y divide-border">
              {parcelamentos.map((pc) => (
                <li key={pc.id} className="p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-2">
                    <span className="text-ui font-medium text-fg">
                      {TIPOS_DE_PARCELAMENTO[pc.tipo] ?? pc.tipo} · nº {pc.numero}
                    </span>
                    {!filtro && <span className="text-helper text-fg-muted">{nomeDaEmpresa.get(pc.companyId) ?? ""}</span>}
                    <Selo tom={pc.situacao.quitado ? "sucesso" : pc.situacao.vencidas ? "perigo" : "neutro"}>
                      {pc.situacao.quitado ? "Quitado" : `${pc.situacao.pagas}/${pc.situacao.total} pagas${pc.situacao.vencidas ? ` · ${pc.situacao.vencidas} vencida(s)` : ""}`}
                    </Selo>
                    <span className="text-helper text-fg-muted tabular-nums">
                      Consolidado {brl(pc.valorConsolidado)} · pago {brl(pc.situacao.pago)} · saldo {brl(pc.situacao.saldo)}
                      {pc.situacao.proxima ? ` · próxima ${pc.situacao.proxima.vencimento.split("-").reverse().join("/")}` : ""}
                    </span>
                    {podeAgir && (
                      <span className="ml-auto">
                        <MenuDoParcelamento parcelamentoId={pc.id} numero={pc.numero} />
                      </span>
                    )}
                  </div>
                  <TabelaPadrao>
                    <table className="w-full">
                      <thead>
                        <tr>
                          <th className={COLUNA_PELO_CONTEUDO}>Parcela</th>
                          <th>Vencimento</th>
                          <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                          <th>Pagamento</th>
                          {podeAgir && <CabecalhoDeAcoes />}
                        </tr>
                      </thead>
                      <tbody>
                        {pc.parcelas.map((x) => (
                          <tr key={x.id}>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                              {x.numero}/{pc.parcelas.length}
                            </td>
                            <td className="tabular-nums">
                              {x.vencimento.split("-").reverse().join("/")}
                              {!x.pagaEm && x.vencimento < hoje && (
                                <Selo tom="perigo" className="ml-2">
                                  Vencida
                                </Selo>
                              )}
                            </td>
                            <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{brl(x.valor)}</td>
                            <td className="tabular-nums">{x.pagaEm ? `${x.pagaEm.split("-").reverse().join("/")} · ${brl(x.valorPago ?? x.valor)}` : "—"}</td>
                            {podeAgir && (
                              <td className={COLUNA_PELO_CONTEUDO}>
                                {x.pagaEm ? (
                                  <MenuDaParcelaPaga parcelaId={x.id} numero={`${x.numero}/${pc.parcelas.length}`} />
                                ) : x.id === pc.situacao.primeiraAberta ? (
                                  <MarcarParcelaPaga
                                    parcelaId={x.id}
                                    descricao={`Parcela ${x.numero}/${pc.parcelas.length} do parcelamento ${pc.numero}, de ${brl(x.valor)}, vencimento ${x.vencimento.split("-").reverse().join("/")}.`}
                                    valor={brl(x.valor).replace("R$", "").trim()}
                                    hoje={hoje}
                                  />
                                ) : null}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TabelaPadrao>
                </li>
              ))}
            </ul>
          )}
        </ListaComTitulo>
      )}
    </PageContainer>
  );
}

