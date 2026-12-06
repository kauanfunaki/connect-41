import { Award, Download, Gift, TrendingUp, Trophy, Users } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { BotaoDaDica } from "@/components/dre/BotaoDaDica";
import { EmptyState } from "@/components/ui/EmptyState";
import { CartaoComAbas } from "@/components/ui/CartaoComAbas";
import type { AbaDeLink } from "@/components/ui/AbasDeLink";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { ColunaDoEu } from "@/components/academia/ColunaDoEu";
import { PodioDoRanking } from "@/components/academia/PodioDoRanking";
import { PreferenciaDoRanking } from "@/components/academia/PreferenciaDoRanking";
import { TabelaDoRanking } from "@/components/academia/TabelaDoRanking";
import { TabelaDaMedia, testesEmTexto } from "@/components/academia/TabelaDaMedia";
import { TabelaDaEvolucao } from "@/components/academia/TabelaDaEvolucao";
import { PlacarPorSetor } from "@/components/academia/PlacarPorSetor";
import {
  abrirAcademia, colocacaoNoMes, graficoDoMes, mediaParaTela, premiosDoMes, rankingDoMes, rankingParaTela,
} from "@/lib/academia/servidor";
import { evolucaoParaTela, parabensDeQuemOlha, placarParaTela } from "@/lib/academia/hallServidor";
import { CATEGORIA_DA_EVOLUCAO } from "@/lib/academia/hall";
import type { RecorteDaColuna } from "@/lib/academia/colocacao";
import {
  NIVEIS, RANKING_DA_MEDIA, ROTULO_CURTO_DO_TESTE, ROTULO_DA_MEDIA, ROTULO_DO_NIVEL, ROTULO_DO_TESTE, TESTES, ehMes, ehNivel, ehTeste, mesDoInstante,
  mesFechado, mesPorExtensoLongo, mesesParaEscolher,
} from "@/lib/academia/regras";
import { formatarPrecisao, mediaEmTexto, numeroEmTexto, resultadoEmTexto, temCertificado } from "@/lib/academia/ranking";
import { getSectorMaps } from "@/lib/sectors";

/**
 * O ranking do mês (10/11/2026, pedido do Kauan): um teste por aba, com mês,
 * nível e setor; o top 10 e a linha de quem olha — nunca o fim da lista. O
 * pódio de um mês encerrado baixa o certificado de destaque.
 *
 * Melhoria-823 (25/11/2026): a aba "Média geral" (a média de todos os testes,
 * um pódio só no mês), o top 3 num pódio acima da tabela e os filtros no
 * painel do botão Filtros.
 *
 * Ajustes Gerais 7A (MEL-970, 02/12/2026 — alternativa C "Eu × todos"): a
 * coluna da esquerda é só de quem olha (posição, quanto falta para o de cima,
 * a colocação em cada teste e a evolução em 30 dias); à direita, o pódio em
 * três cartões e a tabela a partir do 4º, sem a coluna Nível.
 *
 * Os filtros recolhidos (05/12/2026, MEL-1123, pedido do Kauan): Teste, Mês,
 * Nível e Setor voltam para o painel do botão Filtros (`FiltrosDaTela`), com o
 * teste e o mês sempre à vista nas etiquetas. A faixa de 04/12 (MEL-1073)
 * ocupava uma linha inteira acima do ranking.
 *
 * O que ver em abas no topo do cartão (06/12/2026, MEL-1143, escolha A do
 * Kauan): "Ranking do mês / Evolução / Por setor" saiu do seletor de segmentos
 * solto no alto, que se lia como mais um filtro, e virou as abas do cartão do
 * pódio (`CartaoComAbas`). Na Média geral só há o ranking do mês: Evolução e
 * Por setor ficam apagadas, com o motivo na dica.
 */
type Visao = "mes" | "evolucao" | "setores";
const VISOES: { key: Visao; label: string; icone: React.ReactNode }[] = [
  { key: "mes", label: "Ranking do mês", icone: <Trophy /> },
  { key: "evolucao", label: "Evolução", icone: <TrendingUp /> },
  { key: "setores", label: "Por setor", icone: <Users /> },
];

export default async function RankingDaAcademiaPage({
  searchParams,
}: {
  searchParams: Promise<{ teste?: string; mes?: string; nivel?: string; setor?: string; visao?: string }>;
}) {
  const sp = await searchParams;
  const { ctx, podeAdministrar } = await abrirAcademia();
  const atual = mesDoInstante();
  // A média não é um teste: `teste` segue valendo (para as abas e o certificado), e `media` liga a outra vista.
  const media = sp.teste === RANKING_DA_MEDIA;
  const teste = ehTeste(sp.teste) ? sp.teste : "digitacao";
  const mes = ehMes(sp.mes) && sp.mes <= atual ? sp.mes : atual;
  // Fase 2 (11/11/2026): a evolução e o placar por setor são outras visões do mesmo mês. A média só tem a do mês.
  const visao: Visao = !media && (sp.visao === "evolucao" || sp.visao === "setores") ? sp.visao : "mes";
  const nivel = visao === "mes" && !media && ehNivel(sp.nivel) ? sp.nivel : null;
  const { options: setores } = await getSectorMaps(ctx.tenantId);
  const setor = visao === "mes" && !media && sp.setor && setores.some((s) => s.value === sp.setor) ? sp.setor : null;
  const encerrado = mesFechado(mes);

  const [ranking, daMedia, premios, geral, evolucao, placar, parabens, colocacao, grafico] = await Promise.all([
    media ? Promise.resolve(null) : rankingParaTela(ctx, { teste, mes, nivel, setor }),
    media ? mediaParaTela(ctx, mes) : Promise.resolve(null),
    premiosDoMes(ctx.tenantId, mes),
    // O certificado é do pódio do ranking geral do mês (todos os níveis, todos os setores).
    encerrado && visao === "mes" && !media ? rankingDoMes(ctx.tenantId, { teste, mes, nivel: null, setor: null }) : Promise.resolve(null),
    visao === "evolucao" ? evolucaoParaTela(ctx, teste, mes) : Promise.resolve(null),
    visao === "setores" ? placarParaTela(ctx, teste, mes) : Promise.resolve(null),
    parabensDeQuemOlha(ctx, [mes]),
    // A coluna "Eu" (7A): a colocação nos quatro testes e na média, e o gráfico dos 30 dias.
    colocacaoNoMes(ctx, mes),
    media ? Promise.resolve(null) : graficoDoMes(ctx, teste, mes, nivel),
  ]);
  const foraDoRanking = (daMedia ?? ranking)?.foraDoRanking ?? false;
  const premio = premios.podio;
  const meuPodio = geral && !foraDoRanking ? temCertificado(geral.ranking, ctx.userId, encerrado) : null;
  const meses = mesesParaEscolher(atual, 12);
  if (!meses.includes(mes)) meses.push(mes);
  const busca = (t: string, v: Visao = visao) => {
    const p = new URLSearchParams({ teste: t, mes });
    const daMediaAgora = t === RANKING_DA_MEDIA;
    if (v !== "mes" && !daMediaAgora) p.set("visao", v);
    if (nivel && v === "mes" && !daMediaAgora) p.set("nivel", nivel);
    if (setor && v === "mes" && !daMediaAgora) p.set("setor", setor);
    return `/academia/ranking?${p.toString()}`;
  };
  const rotuloDoRecorte = `Ranking de ${ROTULO_DO_TESTE[teste]} em ${mesPorExtensoLongo(mes)}${nivel ? `, nível ${ROTULO_DO_NIVEL[nivel]}` : ""}`;
  const tituloDoPodio = (de: string) => `${encerrado ? "Pódio" : "Pódio até agora"} · ${de} · ${mesPorExtensoLongo(mes)}`;
  // O "Parabéns" vale no ranking geral do mês (sem nível nem setor) e na evolução.
  const parabensDo = (tipo: string) => ({ mes, tipo, podeMandar: parabens.podeMandar, enviados: parabens.enviados[`${mes}:${tipo}`] ?? [] });

  const foraDoRankingAviso = (numeros: string | null) => (
    <section aria-labelledby="meus-numeros-titulo" className="rounded-lg border border-border bg-surface p-4 shadow-xs">
      <h2 id="meus-numeros-titulo" className="text-body font-semibold text-fg">Seus números</h2>
      <p className="mt-1 text-ui text-fg-secondary">{numeros ?? "Você ainda não tem resultado valendo neste recorte."}</p>
      <p className="mt-2 text-helper text-fg-muted">
        Você escolheu não aparecer no ranking, e por isso também não vê o dos colegas. Ligue “Aparecer no ranking” para participar.
      </p>
    </section>
  );
  const hrefDoValendo = media ? "/academia/testes" : `/academia/testes/${teste}?modo=valendo`;
  const fazerValendo = (href: string) =>
    mes === atual ? (
      <Button href={href} className="min-h-11 sm:min-h-0">
        Fazer valendo
      </Button>
    ) : undefined;

  const vistaDoMes = ranking && (
    <>
      {meuPodio && (
        // A faixa do certificado alinhada (04/12/2026, MEL-1073): as classes de
        // flex iam para a caixa de fora do Aviso, separando o ícone do texto e
        // prendendo o botão na linha de base do texto. Agora o texto e o botão
        // ficam num bloco próprio, dentro do conteúdo do Aviso.
        <Aviso tom="sucesso" icone={<Award size={16} />} className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="font-semibold text-fg">
                Você ficou em {meuPodio.posicao}º lugar em {ROTULO_DO_TESTE[teste]} em {mesPorExtensoLongo(mes)}
              </p>
              <p className="text-fg-secondary">O certificado de destaque está pronto.</p>
            </div>
            <Button href={`/api/academia/certificado?${new URLSearchParams({ teste, mes }).toString()}`} nativo download size="sm" variant="secondary" className="min-h-11 sm:min-h-0">
              <Download size={14} aria-hidden /> Baixar o certificado
            </Button>
          </div>
        </Aviso>
      )}

      {ranking.foraDoRanking ? (
        foraDoRankingAviso(ranking.meusNumeros ? `Seu melhor neste recorte: ${resultadoEmTexto(teste, ranking.meusNumeros)}.` : null)
      ) : ranking.topo.length === 0 ? (
        // O vazio na moldura da lista (MEL-1073): desde 06/12 (MEL-1143), o cartão das abas.
        <EmptyState
          icon={<Trophy />}
          title="Ninguém no ranking ainda"
          description={`Ninguém fez ${ROTULO_DO_TESTE[teste].toLowerCase()} valendo neste recorte. Os resultados de treino livre não entram.`}
          action={fazerValendo(hrefDoValendo)}
        />
      ) : (
        <>
          <PodioDoRanking
            titulo={tituloDoPodio(`${ROTULO_DO_TESTE[teste]}${nivel ? `, ${ROTULO_DO_NIVEL[nivel]}` : ""}`)}
            lugares={ranking.topo.slice(0, 3).map((l) => ({ ...l, valor: numeroEmTexto(teste, l), detalhe: `${formatarPrecisao(l.precisao)}% de precisão` }))}
            parabens={!nivel && !setor ? parabensDo(teste) : undefined}
          />
          <p className="mb-2 text-ui text-fg-secondary">
            <span className="font-semibold text-fg">{ranking.participantes}</span> {ranking.participantes === 1 ? "pessoa" : "pessoas"} no ranking ·{" "}
            {teste === "logica"
              ? nivel ? "ordem pela precisão, depois menos tentativas e menor tempo" : "ordem pela soma ponderada dos níveis (fácil 1, médio 2, difícil 3)"
              : teste === "atalhos"
                ? nivel ? "ordem pelos acertos em 60 segundos, depois a precisão" : "ordem pela média dos acertos ponderada pelo nível"
                : nivel ? "ordem pelo PPM líquido (PPM × precisão)" : "ordem pela média do PPM ponderada pelo nível"}
          </p>
          {/* O 1º, o 2º e o 3º estão nos cartões do pódio: a tabela começa no 4º (7A). */}
          {(ranking.topo.length > 3 || ranking.eu) && (
            <TabelaDoRanking
              teste={teste}
              topo={ranking.topo.slice(3)}
              eu={ranking.eu}
              rotulo={rotuloDoRecorte}
              parabens={!nivel && !setor ? parabensDo(teste) : undefined}
            />
          )}
        </>
      )}
    </>
  );

  // A média de todos os testes (melhoria-823): sem nível, setor nem certificado próprio.
  const vistaDaMedia = daMedia && (
    daMedia.foraDoRanking ? (
      foraDoRankingAviso(daMedia.meusNumeros ? `Sua média em ${mesPorExtensoLongo(mes)}: ${mediaEmTexto(daMedia.meusNumeros.media)} (${testesEmTexto(daMedia.meusNumeros)}).` : null)
    ) : daMedia.topo.length === 0 ? (
      <EmptyState
        icon={<Trophy />}
        title="Ninguém no ranking ainda"
        description={`Ninguém fez teste valendo em ${mesPorExtensoLongo(mes)}. Os resultados de treino livre não entram.`}
        action={fazerValendo(hrefDoValendo)}
      />
    ) : (
      <>
        <PodioDoRanking
          titulo={tituloDoPodio(ROTULO_DA_MEDIA)}
          lugares={daMedia.topo.slice(0, 3).map((l) => ({ ...l, valor: mediaEmTexto(l.media), detalhe: testesEmTexto(l) }))}
        />
        {/* Menos texto (MEL-979): como a média é calculada foi para o "?". */}
        <p className="mb-2 flex items-center gap-1 text-ui text-fg-secondary">
          <span>
            <span className="font-semibold text-fg">{daMedia.participantes}</span> {daMedia.participantes === 1 ? "pessoa" : "pessoas"} no ranking
          </span>
          <BotaoDaDica rotulo="a média" dica="Em cada teste, o quanto a pessoa chegou do 1º lugar do mês (100% é empatar com ele); o teste que ela não fez vale 0." />
        </p>
        {(daMedia.topo.length > 3 || daMedia.eu) && (
          <TabelaDaMedia topo={daMedia.topo.slice(3)} eu={daMedia.eu} rotulo={`${ROTULO_DA_MEDIA} em ${mesPorExtensoLongo(mes)}`} />
        )}
      </>
    )
  );

  // A coluna "Eu" (7A): o recorte da tabela — o teste com o nível e o setor filtrados, ou a média.
  const recorte: RecorteDaColuna = media ? "media" : teste;
  const rotuloDoSetor = setor ? setores.find((s) => s.value === setor)?.label ?? null : null;
  const rotuloDaColuna = media
    ? "Média geral"
    : [ROTULO_CURTO_DO_TESTE[teste], nivel ? ROTULO_DO_NIVEL[nivel] : null, rotuloDoSetor].filter(Boolean).join(", ");
  const meuNumero = media
    ? daMedia?.meusNumeros ? mediaEmTexto(daMedia.meusNumeros.media) : null
    : ranking?.meusNumeros ? resultadoEmTexto(teste, ranking.meusNumeros) : null;
  const links = {
    ...Object.fromEntries(TESTES.map((t) => [t, busca(t)])),
    media: busca(RANKING_DA_MEDIA, "mes"),
  } as Record<RecorteDaColuna, string>;

  // Nível e Setor só valem no ranking do mês de um teste: na Média geral, na
  // Evolução e no Por setor o recorte é o ranking geral, e eles saem do painel.
  const soMes = media || visao !== "mes";
  const camposDoRanking: CampoDeFiltro[] = [
    {
      chave: "teste",
      rotulo: "Teste",
      padrao: "digitacao",
      sempreVisivel: true,
      opcoes: [...TESTES.map((t) => ({ value: t as string, label: ROTULO_CURTO_DO_TESTE[t] })), { value: RANKING_DA_MEDIA, label: "Média geral" }],
    },
    {
      chave: "mes",
      rotulo: "Mês",
      padrao: atual,
      sempreVisivel: true,
      opcoes: meses.map((m) => ({ value: m, label: mesPorExtensoLongo(m).replace(/^./, (l) => l.toUpperCase()) })),
    },
    ...(soMes
      ? []
      : [
          { chave: "nivel", rotulo: "Nível", vazioLabel: "Todos os níveis", opcoes: NIVEIS.map((n) => ({ value: n as string, label: ROTULO_DO_NIVEL[n] })) },
          { chave: "setor", rotulo: "Setor", vazioLabel: "Todos os setores", opcoes: setores },
        ]),
  ];

  // As abas do cartão do pódio (MEL-1143). A média de todos os testes só tem o
  // ranking do mês: as outras duas ficam apagadas, com o motivo na dica.
  const abasDoQueVer: AbaDeLink[] = VISOES.map((v) => ({
    chave: v.key,
    rotulo: v.label,
    icone: v.icone,
    href: busca(teste, v.key),
    ...(media && v.key !== "mes" ? { desabilitada: true, dica: `${v.label} é de um teste por vez: escolha o teste no Filtros.` } : {}),
  }));

  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="ranking" podeAdministrar={podeAdministrar} />

      {/* Uma linha (05/12/2026, MEL-1123): o botão Filtros com as etiquetas do
          recorte (o teste e o mês sempre à vista) e "Aparecer no ranking". Os
          filtros começam recolhidos no painel do Filtros. O que ver foi para as
          abas do cartão do pódio (06/12/2026, MEL-1143). */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <FiltrosDaTela campos={camposDoRanking} />
        </div>
        <PreferenciaDoRanking aparece={!foraDoRanking} />
      </div>

      {/* A chave é o recorte: o filtro troca a página sem remontar, e o
          "Parabéns enviado" de uma linha não pode passar para o mês seguinte. */}
      <div key={`${media ? RANKING_DA_MEDIA : teste}-${mes}-${visao}-${nivel ?? ""}-${setor ?? ""}`} className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
        <ColunaDoEu
          recorte={recorte}
          nivel={nivel}
          rotulo={rotuloDaColuna}
          proximo={(media ? daMedia?.proximo : ranking?.proximo) ?? null}
          foraDoRanking={foraDoRanking}
          meuNumero={meuNumero}
          fazerValendo={mes === atual ? hrefDoValendo : null}
          colocacao={colocacao}
          links={links}
          grafico={grafico}
          mesCorrente={mes === atual}
        />

        <div className="min-w-0">
          {(premio || premios.evolucao) && (
            <Aviso tom="marca" icone={<Gift size={16} />} className="mb-4">
              {premio && (
                <span className="block">
                  <span className="font-medium">Prêmio de {mesPorExtensoLongo(mes)}:</span> {premio}
                </span>
              )}
              {premios.evolucao && (
                <span className="block">
                  <span className="font-medium">Maior evolução:</span> {premios.evolucao}
                </span>
              )}
            </Aviso>
          )}

          <CartaoComAbas aria-label="O que ver no ranking" ativa={visao} abas={abasDoQueVer}>
            {evolucao ? (
              <TabelaDaEvolucao evolucao={evolucao} parabens={parabensDo(CATEGORIA_DA_EVOLUCAO)} />
            ) : placar ? (
              <PlacarPorSetor placar={placar} />
            ) : media ? (
              vistaDaMedia
            ) : (
              vistaDoMes
            )}
          </CartaoComAbas>
        </div>
      </div>
    </PageContainer>
  );
}
