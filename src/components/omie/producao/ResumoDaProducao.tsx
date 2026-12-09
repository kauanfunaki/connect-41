import Link from "next/link";
import { CheckCircle2, ClipboardList, Factory, ShoppingCart } from "lucide-react";
import type { ResumoDaProducao as Resumo } from "@/lib/integracoes/omie/producao";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { COR_DO_TOM, type TomDoSelo } from "@/components/ui/Selo";
import { hrefDaProducao, qtd, type ParametrosDaProducao } from "./formato";

/** O que a tela mostra agora, para o cartão ligado voltar a todos no clique. */
export type RecorteNaTela = { aba: "ordens" | "estruturas" | "falta"; etapa: string; prazo: string; situacao: string };

type Alerta = { chave: string; n: number; frase: string; tom: TomDoSelo; href: string; ligado: boolean };

/** Os alertas da faixa "Pedem atenção", na ordem de gravidade; só os que têm alguma coisa. */
export function alertasDaProducao(r: Resumo, params: ParametrosDaProducao, naTela: RecorteNaTela): Alerta[] {
  const empresa = { empresa: params.empresa };
  const todos: Alerta[] = [
    {
      chave: "atrasada",
      n: r.atrasadas,
      frase: r.atrasadas === 1 ? "1 ordem atrasada" : `${qtd(r.atrasadas)} ordens atrasadas`,
      tom: "perigo",
      href: hrefDaProducao(empresa, { prazo: "atrasada" }),
      ligado: naTela.aba === "ordens" && naTela.prazo === "atrasada",
    },
    {
      chave: "falta",
      n: r.faltando,
      frase: r.faltando === 1 ? "1 matéria-prima faltando" : `${qtd(r.faltando)} matérias-primas faltando`,
      tom: "atencao",
      href: hrefDaProducao(empresa, { aba: "falta", situacao: "falta" }),
      ligado: naTela.aba === "falta" && naTela.situacao === "falta",
    },
    {
      chave: "sem-estrutura",
      n: r.semEstrutura,
      frase: r.semEstrutura === 1 ? "1 ordem sem estrutura" : `${qtd(r.semEstrutura)} ordens sem estrutura`,
      tom: "atencao",
      href: hrefDaProducao(empresa, { prazo: "sem-estrutura" }),
      ligado: naTela.aba === "ordens" && naTela.prazo === "sem-estrutura",
    },
    {
      chave: "fora-do-estoque",
      n: r.foraDoEstoque,
      frase: r.foraDoEstoque === 1 ? "1 matéria-prima fora do estoque lido" : `${qtd(r.foraDoEstoque)} matérias-primas fora do estoque lido`,
      tom: "neutro",
      href: hrefDaProducao(empresa, { aba: "falta", situacao: "fora-do-estoque" }),
      ligado: naTela.aba === "falta" && naTela.situacao === "fora-do-estoque",
    },
  ];
  return todos.filter((a) => a.n > 0);
}

/**
 * O resumo acima das abas da Produção (08/12/2026, FUN-1227), no modelo do
 * Estoque do cliente (escolha E1 = A do Kauan): os números valem para as três
 * abas e os cartões são atalhos para o recorte.
 *
 * - Três cartões das etapas, como as colunas do quadro de ordens do Omie
 *   (Abertas, Em produção, Concluídas nos últimos 90 dias), que levam à aba
 *   Ordens só com aquela etapa e ficam marcados quando é ela que a aba mostra.
 * - O cartão "Falta comprar": quantas matérias-primas as ordens em aberto vão
 *   pedir além do saldo, que leva à aba Falta comprar.
 * - A faixa "Pedem atenção": ordens atrasadas, matéria-prima faltando, ordens
 *   sem estrutura (fora do Falta comprar) e matéria-prima que o estoque lido
 *   não tem.
 */
export function ResumoDaProducao({ resumo, params, naTela }: { resumo: Resumo; params: ParametrosDaProducao; naTela: RecorteNaTela }) {
  const empresa = { empresa: params.empresa };
  const cartaoDaEtapa = (rotulo: string, n: number, etapa: string, icone: React.ReactNode, detalhe?: string): ItemDeTotal => {
    const ligado = naTela.aba === "ordens" && naTela.etapa === etapa;
    return {
      rotulo,
      valor: qtd(n),
      icone,
      detalhe: ligado ? "mostrando só estas · clique para ver todas" : detalhe,
      href: ligado ? hrefDaProducao(empresa) : n > 0 ? hrefDaProducao(empresa, { etapa }) : undefined,
      ativo: ligado,
    };
  };
  const faltaLigado = naTela.aba === "falta" && naTela.situacao === "falta";
  const alertas = alertasDaProducao(resumo, params, naTela);

  return (
    <section aria-label="Resumo da produção" className="mb-4">
      <FaixaDeTotais
        className="mb-3"
        itens={[
          cartaoDaEtapa("Abertas", resumo.abertas, "aberta", <ClipboardList aria-hidden />),
          cartaoDaEtapa("Em produção", resumo.emProducao, "em-producao", <Factory aria-hidden />),
          cartaoDaEtapa("Concluídas", resumo.concluidas, "concluida", <CheckCircle2 aria-hidden />, "últimos 90 dias"),
          {
            rotulo: "Falta comprar",
            valor: qtd(resumo.faltando),
            tom: resumo.faltando > 0 ? "text-warning-fg" : undefined,
            icone: <ShoppingCart aria-hidden />,
            detalhe: faltaLigado
              ? "mostrando só estas · clique para ver todas"
              : resumo.materias === 0
                ? "nenhuma matéria-prima pedida"
                : `de ${qtd(resumo.materias)} ${resumo.materias === 1 ? "matéria-prima" : "matérias-primas"}`,
            href: faltaLigado ? hrefDaProducao(empresa, { aba: "falta" }) : resumo.faltando > 0 ? hrefDaProducao(empresa, { aba: "falta", situacao: "falta" }) : undefined,
            ativo: faltaLigado,
          },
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
