import Link from "next/link";
import { CalendarClock, CirclePause, FilePen, Repeat } from "lucide-react";
import type { FiltroDosContratos, ResumoDosContratos as Resumo } from "@/lib/integracoes/omie/contratos";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { COR_DO_TOM, type TomDoSelo } from "@/components/ui/Selo";
import { hrefDosContratos, reais, type ParametrosDosContratos } from "./formato";


const MOSTRANDO = "mostrando só estes · clique para ver todos";

/**
 * O resumo acima da lista dos Contratos de serviço (08/12/2026, FUN-1262), no
 * modelo do Estoque e da Produção: os cartões são atalhos para o recorte e
 * ficam marcados quando é ele que a lista mostra.
 *
 * - Ativos, com o valor que somam por faturamento;
 * - A faturar neste mês: os ativos com o próximo faturamento até o fim do mês;
 * - Em preparação e Suspensos.
 *
 * A faixa "Pedem atenção" leva aos ativos com o dia do faturamento já passado
 * sem o Omie ter faturado e aos que terminam a vigência nos próximos 60 dias.
 */
export function ResumoDosContratos({ resumo, params, filtro }: { resumo: Resumo; params: ParametrosDosContratos; filtro: FiltroDosContratos }) {
  const empresa = { empresa: params.empresa };
  const cartao = (rotulo: string, n: number, mudar: { situacao?: string; prazo?: string }, icone: React.ReactNode, detalhe?: string, tom?: string): ItemDeTotal => {
    const ligado = (mudar.situacao ?? null) === filtro.situacao && (mudar.prazo ?? null) === filtro.prazo;
    return {
      rotulo,
      valor: String(n),
      icone,
      tom,
      detalhe: ligado ? MOSTRANDO : detalhe,
      href: ligado ? hrefDosContratos(empresa) : n > 0 ? hrefDosContratos(empresa, mudar) : undefined,
      ativo: ligado,
    };
  };
  const alertas = [
    {
      chave: "atrasados",
      frase: resumo.atrasados === 1 ? "1 contrato com o dia do faturamento passado" : `${resumo.atrasados} contratos com o dia do faturamento passado`,
      tom: "atencao" as TomDoSelo,
      href: hrefDosContratos(empresa, { prazo: "atrasados" }),
      ligado: filtro.prazo === "atrasados",
      n: resumo.atrasados,
    },
    {
      chave: "vence-em-breve",
      frase: resumo.venceEmBreve === 1 ? "1 contrato termina a vigência em 60 dias" : `${resumo.venceEmBreve} contratos terminam a vigência em 60 dias`,
      tom: "neutro" as TomDoSelo,
      href: hrefDosContratos(empresa, { prazo: "vence-em-breve" }),
      ligado: filtro.prazo === "vence-em-breve",
      n: resumo.venceEmBreve,
    },
  ].filter((a) => a.n > 0);

  return (
    <section aria-label="Resumo dos contratos" className="mb-4">
      <FaixaDeTotais
        className="mb-3"
        itens={[
          cartao("Ativos", resumo.porSituacao.ativo, { situacao: "ativo" }, <Repeat aria-hidden />, resumo.ativosCentavos > 0 ? `${reais(resumo.ativosCentavos)} por faturamento` : undefined),
          cartao("A faturar neste mês", resumo.aFaturarNoMes, { prazo: "a-faturar" }, <CalendarClock aria-hidden />, resumo.aFaturarNoMes > 0 ? reais(resumo.aFaturarNoMesCentavos) : "nenhum até o fim do mês"),
          cartao("Em preparação", resumo.porSituacao.preparacao, { situacao: "preparacao" }, <FilePen aria-hidden />, "o Omie só fatura depois de ativado"),
          cartao("Suspensos", resumo.porSituacao.suspenso, { situacao: "suspenso" }, <CirclePause aria-hidden />, undefined, resumo.porSituacao.suspenso > 0 ? "text-warning-fg" : undefined),
        ]}
      />
      {alertas.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="c41-rotulo">Pedem atenção</span>
          <ul className="flex flex-wrap items-center gap-2">
            {alertas.map((a) => (
              <li key={a.chave}>
                <Link
                  href={a.href}
                  scroll={false}
                  aria-current={a.ligado ? "true" : undefined}
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-helper font-medium hover:underline ${COR_DO_TOM[a.tom]}`}
                >
                  {a.frase} ›
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
