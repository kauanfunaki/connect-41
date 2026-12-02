import { PageContainer } from "@/components/shared/PageContainer";
import { Aviso } from "@/components/ui/Aviso";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { ConquistasDaPessoa } from "@/components/academia/ConquistasDaPessoa";
import { ConquistasPerto } from "@/components/academia/ConquistasPerto";
import { MetaPessoal } from "@/components/academia/MetaPessoal";
import { PosicoesDoMes } from "@/components/academia/PosicoesDoMes";
import { ProximoPassoDoInicio } from "@/components/academia/ProximoPassoDoInicio";
import { QuadroDaSequencia } from "@/components/academia/QuadroDaSequencia";
import { abrirAcademia, quadroDaSequenciaDaPessoa, resumoDaAcademia } from "@/lib/academia/servidor";
import { conquistasDaPessoa } from "@/lib/academia/conquistasServidor";
import { proximoPasso } from "@/lib/academia/inicio";
import { diaDoInstante, motivoSemTeste } from "@/lib/academia/regras";

export const metadata = { title: "Academia" };

/**
 * O Início da Academia: o progresso de quem olha. Desde os Ajustes Gerais 7B
 * (MEL-971, 02/12/2026 — alternativa A "Painel pessoal + catálogo"): a
 * sequência por dias de trabalho com as últimas três semanas e o próximo passo
 * sugerido; embaixo, a meta, as posições do mês (resumo do Ranking, com link)
 * e as conquistas perto de sair; no fim, todas as conquistas, recolhidas. Os
 * quatro cartões dos testes e o top 5 do ranking saíram daqui: o catálogo é a
 * aba Testes, e o ranking, a aba Ranking.
 */
export default async function AcademiaPage() {
  const { ctx, podeAdministrar, podeFazer } = await abrirAcademia();
  const [resumo, conquistas, quadro] = await Promise.all([resumoDaAcademia(ctx), conquistasDaPessoa(ctx), quadroDaSequenciaDaPessoa(ctx)]);
  const passo = proximoPasso({
    podeFazer,
    desafio: { ...resumo.desafio, contaHoje: quadro.hojeConta },
    testes: resumo.testes,
    disponivel: resumo.disponivel,
    meta: resumo.meta && { teste: resumo.meta.teste, nivel: resumo.meta.nivel, situacao: resumo.meta.progresso.situacao },
  });

  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="inicio" podeAdministrar={podeAdministrar} />
      {!podeFazer && <Aviso tom="info" className="mb-4">{motivoSemTeste(ctx)}</Aviso>}

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <QuadroDaSequencia
          desafio={resumo.desafio}
          semanas={quadro.semanas}
          hojeConta={quadro.hojeConta}
          podeFazer={podeFazer}
          className={passo ? "lg:col-span-2" : "lg:col-span-3"}
        />
        <ProximoPassoDoInicio passo={passo} mes={resumo.mes} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <MetaPessoal
          key={resumo.meta ? `${resumo.meta.teste}-${resumo.meta.nivel}-${resumo.meta.alvo}-${resumo.meta.prazo}` : "sem-meta"}
          meta={resumo.meta}
          hoje={diaDoInstante()}
          podeGravar={!ctx.subscriptionReadOnly}
        />
        <PosicoesDoMes resumo={resumo} />
        <ConquistasPerto perto={conquistas.perto} className="md:col-span-2 xl:col-span-1" />
      </div>

      {/* Todas as conquistas, num bloco recolhível que começa fechado, com "4 de 12" na linha (melhoria-823). */}
      <ConquistasDaPessoa conquistas={conquistas.conquistas} parabensNoMes={conquistas.parabensNoMes} mes={resumo.mes} className="mt-4" />
    </PageContainer>
  );
}
