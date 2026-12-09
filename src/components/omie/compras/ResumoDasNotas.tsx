import Link from "next/link";
import { CheckCircle2, Inbox } from "lucide-react";
import { DIAS_DAS_CONCLUIDAS, DIAS_PARA_NOTA_PARADA, rotuloDaEtapa, type RecorteDasNotas, type ResumoDasNotas as Resumo } from "@/lib/integracoes/omie/recebimentos";
import { moeda } from "@/lib/financeiro/formato";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { COR_DO_TOM, type TomDoSelo } from "@/components/ui/Selo";
import { hrefDasNotas, qtd, type ParametrosDasNotas } from "./formato";

type Alerta = { chave: string; n: number; frase: string; tom: TomDoSelo; href: string; ligado: boolean };

const notas = (n: number) => (n === 1 ? "1 nota" : `${qtd(n)} notas`);

/** Os alertas da faixa "Pedem atenção", na ordem de gravidade; só os que têm alguma coisa. */
export function alertasDasNotas(r: Resumo, params: ParametrosDasNotas, recorte: RecorteDasNotas): Alerta[] {
  const empresa = { empresa: params.empresa };
  const todos: Alerta[] = [
    {
      chave: "dobro",
      n: r.alertas.dobro,
      frase: r.alertas.dobro === 1 ? "1 nota com conta em dobro" : `${qtd(r.alertas.dobro)} notas com conta em dobro`,
      tom: "perigo",
      // A conta em dobro também aparece na nota concluída: o atalho leva a todas as situações.
      href: hrefDasNotas(empresa, { situacao: "todas", alerta: "dobro" }),
      ligado: recorte.alerta === "dobro",
    },
    {
      chave: "sem-produto",
      n: r.alertas["sem-produto"],
      frase: `${notas(r.alertas["sem-produto"])} com item sem produto do Omie`,
      tom: "atencao",
      href: hrefDasNotas(empresa, { alerta: "sem-produto" }),
      ligado: recorte.alerta === "sem-produto",
    },
    {
      chave: "parada",
      n: r.alertas.parada,
      frase: `${notas(r.alertas.parada)} a conferir há mais de ${DIAS_PARA_NOTA_PARADA} dias`,
      tom: "atencao",
      href: hrefDasNotas(empresa, { alerta: "parada" }),
      ligado: recorte.alerta === "parada",
    },
  ];
  return todos.filter((a) => a.n > 0);
}

/**
 * O resumo acima da lista das Notas a receber (08/12/2026, módulo 5 do plano do
 * BPO), no modelo do Estoque do cliente (escolha E1 = A do Kauan):
 *
 * - um cartão por etapa da fila a conferir, como as colunas do Recebimento de
 *   NF-e do Omie ("Etapa 40", com quantas notas e quanto somam), que leva à
 *   lista só daquela etapa e fica marcado quando é ela que a lista mostra; sem
 *   nota a conferir, um cartão "A conferir" com zero;
 * - o cartão "Concluídas", as recebidas nos últimos 30 dias;
 * - a faixa "Pedem atenção": conta em dobro com a nota do SPED, item sem
 *   produto do Omie e nota parada na fila.
 */
export function ResumoDasNotas({ resumo, params, recorte }: { resumo: Resumo; params: ParametrosDasNotas; recorte: RecorteDasNotas }) {
  const empresa = { empresa: params.empresa };
  const cartoesDasEtapas: ItemDeTotal[] =
    resumo.porEtapa.length === 0
      ? [{ rotulo: "A conferir", valor: "0", icone: <Inbox aria-hidden />, detalhe: "nenhuma nota na fila" }]
      : resumo.porEtapa.map((e) => {
          const ligado = recorte.situacao === "a-conferir" && !!e.etapa && recorte.etapa === e.etapa;
          return {
            rotulo: rotuloDaEtapa(e.etapa),
            valor: qtd(e.n),
            icone: <Inbox aria-hidden />,
            detalhe: ligado ? "mostrando só estas · clique para ver todas" : `a conferir · ${moeda(e.centavos)}`,
            href: ligado ? hrefDasNotas(empresa) : e.etapa ? hrefDasNotas(empresa, { etapa: e.etapa }) : undefined,
            ativo: ligado,
          };
        });
  const concluidasLigado = recorte.situacao === "concluido" && !recorte.etapa && !recorte.alerta;
  const alertas = alertasDasNotas(resumo, params, recorte);

  return (
    <section aria-label="Resumo das notas a receber" className="mb-4">
      <FaixaDeTotais
        className="mb-3"
        itens={[
          ...cartoesDasEtapas,
          {
            rotulo: "Concluídas",
            valor: qtd(resumo.concluidas.n),
            tom: resumo.concluidas.n > 0 ? "text-success-fg" : undefined,
            icone: <CheckCircle2 aria-hidden />,
            detalhe: concluidasLigado ? "mostrando todas as concluídas · clique para voltar" : `últimos ${DIAS_DAS_CONCLUIDAS} dias · ${moeda(resumo.concluidas.centavos)}`,
            href: concluidasLigado ? hrefDasNotas(empresa) : hrefDasNotas(empresa, { situacao: "concluido" }),
            ativo: concluidasLigado,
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
