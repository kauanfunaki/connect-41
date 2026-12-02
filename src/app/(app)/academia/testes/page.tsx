import { PageContainer } from "@/components/shared/PageContainer";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Selo } from "@/components/ui/Selo";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { CartaoDoTeste } from "@/components/academia/CartaoDoTeste";
import { abrirAcademia, resumoDaAcademia } from "@/lib/academia/servidor";
import { TESTES, motivoSemTeste } from "@/lib/academia/regras";

/**
 * Os testes da Academia (10/11/2026): cada um valendo (uma tentativa por dia
 * em cada nível) ou em treino livre (sem limite, fora do ranking).
 *
 * Ajustes Gerais 7B (MEL-971, 02/12/2026 — alternativa A "Painel pessoal +
 * catálogo"): esta aba é o catálogo, só os quatro cartões com o estado de cada
 * nível e os dois botões. O desafio do dia e o progresso foram para o Início.
 */
export default async function TestesDaAcademiaPage() {
  const { ctx, podeAdministrar, podeFazer } = await abrirAcademia();
  const resumo = await resumoDaAcademia(ctx);
  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="testes" podeAdministrar={podeAdministrar} />
      {!podeFazer && <Aviso tom="info" className="mb-4">{motivoSemTeste(ctx)}</Aviso>}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-body font-semibold text-fg">{TESTES.length} testes</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ui text-fg-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Selo tom="marca">Valendo</Selo> 1 por dia em cada nível
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Selo tom="neutro">Treino livre</Selo> sem limite
          </span>
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {TESTES.map((t) => (
          <CartaoDoTeste key={t} resumo={resumo.testes[t]} disponivel={resumo.disponivel[t]} podeFazer={podeFazer} />
        ))}
      </div>
      {/* As regras num bloco que começa fechado (17/11/2026, melhoria-707): o
          cartão aberto tomava a tela, e o "nada entra em avaliação" que
          repetia o cabeçalho foi para o artigo de ajuda. Na melhoria-823
          (25/11/2026) ele ganhou a largura da grade e o mesmo vão de 16 px dos
          cartões: com o `max-w-3xl` ele terminava no meio da tela, e o vão
          de 24 px o soltava do resto. */}
      <BlocoRecolhivel titulo="Como funciona" resumo="Valendo, treino livre, desafio e ranking" className="mt-4 bg-surface shadow-xs">
        {/* Em duas colunas na tela larga: a linha da largura toda ficaria longa demais para ler. */}
        <ul className="grid list-disc gap-x-10 gap-y-1.5 pl-5 text-ui text-fg-secondary lg:grid-cols-2">
          <li>Valendo: uma tentativa por dia em cada nível (Fácil, Médio e Difícil) de cada teste. Ela conta quando você termina. Se cancelar ou sair no meio, a tentativa volta, com o mesmo texto ou as mesmas questões e o tempo zerado.</li>
          <li>Treino livre: os mesmos testes, quantas vezes quiser. Nada vai para o ranking.</li>
          <li>Na digitação, o relógio de 60 segundos começa na primeira tecla. Colar não vale, e o texto que ficar sem digitar desconta da precisão.</li>
          <li>Nos atalhos, a tela pede uma ação e você aperta o atalho de Windows. Vale quantos acertos você faz em 60 segundos; no fim, aparece o atalho certo de cada erro.</li>
          <li>O desafio do dia é 1 minuto de digitação, o mesmo texto para todo mundo no dia. Ele conta a sequência de dias, e não o ranking.</li>
          <li>O ranking do mês fica com o melhor resultado de cada pessoa. O pódio de um mês encerrado baixa o certificado de destaque na aba Ranking e vai para o Hall dos campeões.</li>
        </ul>
      </BlocoRecolhivel>
    </PageContainer>
  );
}
