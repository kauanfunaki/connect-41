import Link from "next/link";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import type { TotaisPorProjeto as Totais } from "@/lib/financeiro/totaisPorProjeto";

/**
 * O total por projeto da lista de contas (08/12/2026, MEL-1150 fase 1, módulo
 * 2): no Omie o BPO confere o total de um projeto no período; aqui ele soma o
 * filtro inteiro da tela (empresa, competência, situação e colunas), não a
 * página. Bloco recolhível fechado, com o resumo na linha (regra de 08/10);
 * o nome do projeto filtra a lista por ele.
 */
export function TotaisPorProjeto({
  totais,
  aPagar,
  hrefDoProjeto,
}: {
  totais: Totais;
  aPagar: boolean;
  /** A lista filtrada por este projeto (`null`: as sem projeto). */
  hrefDoProjeto: (projetoId: string | null) => string;
}) {
  const resumo = `${formatarNumero(totais.projetos, 0)} ${totais.projetos === 1 ? "projeto" : "projetos"} · ${formatarReaisDeCentavos(totais.totalCentavos)}`;
  return (
    <BlocoRecolhivel titulo="Por projeto" resumo={resumo} className="mb-4 bg-surface shadow-xs">
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Projeto</th>
              <th className={COLUNA_PELO_CONTEUDO}>Contas</th>
              <th className={COLUNA_PELO_CONTEUDO}>Total</th>
              <th className={COLUNA_PELO_CONTEUDO}>{aPagar ? "Pago" : "Recebido"}</th>
              <th className={COLUNA_PELO_CONTEUDO}>Em aberto</th>
            </tr>
          </thead>
          <tbody>
            {totais.linhas.map((l) => (
              <tr key={l.projetoId ?? "sem"}>
                <td>
                  <TextoDaCelula>
                    <Link
                      href={hrefDoProjeto(l.projetoId)}
                      scroll={false}
                      className={`hover:text-brand hover:underline ${l.projetoId === null ? "text-fg-muted" : "font-medium text-fg"}`}
                    >
                      {l.nome}
                    </Link>
                  </TextoDaCelula>
                </td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{formatarNumero(l.contas, 0)}</td>
                <td className={`tabular-nums font-semibold ${COLUNA_PELO_CONTEUDO}`}>{formatarReaisDeCentavos(l.totalCentavos)}</td>
                <td className={`tabular-nums text-fg-muted ${COLUNA_PELO_CONTEUDO}`}>{formatarReaisDeCentavos(l.pagoCentavos)}</td>
                <td className={`tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{formatarReaisDeCentavos(l.emAbertoCentavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
      <p className="mt-2 text-helper text-fg-muted">
        Soma o filtro inteiro da tela, não só a página, sem as contas canceladas. O projeto das contas que vêm do Omie é o do
        título lá.
      </p>
    </BlocoRecolhivel>
  );
}
