import { LogIn, LogOut, TrendingDown, TrendingUp, Users } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { MovimentacaoDeClientes } from "@/components/controladoria/MovimentacaoDeClientes";
import { SaidasACompletar } from "@/components/controladoria/SaidasACompletar";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { serieDaCarteira } from "@/lib/controladoria/clientes";
import { carteiraDoEscritorio, movimentacaoDaCarteira } from "@/lib/controladoria/clientesServidor";
import { primeiroDia, ultimosMeses } from "@/lib/controladoria/datas";
import { formatarNumero } from "@/lib/format";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { moeda } from "@/lib/honorarios/rotulos";

export const dynamic = "force-dynamic";

const PERIODOS = [3, 6, 12, 24] as const;
const PADRAO = 12;
const n0 = (n: number) => formatarNumero(n, 0);

/** Quem entrou e quem saiu da carteira (17/12/2026, FUN-1429), e as saídas que faltam completar. */
export default async function EntradaESaidaPage({ searchParams }: { searchParams: Promise<{ meses?: string; tipo?: string }> }) {
  const { tenantId, poderes } = await abrirControladoria();
  const q = await searchParams;
  const meses = PERIODOS.find((p) => String(p) === q.meses) ?? PADRAO;
  const tipo = q.tipo === "entrada" || q.tipo === "saida" ? q.tipo : null;
  const hoje = hojeEmBrasilia();
  const janela = ultimosMeses(hoje.slice(0, 7), meses);
  const carteira = await carteiraDoEscritorio(tenantId);
  const { linhas, aCompletar } = await movimentacaoDaCarteira(tenantId, carteira, primeiroDia(janela[0]), hoje);
  const serie = serieDaCarteira(carteira, janela, hoje);
  const soma = (k: "entradas" | "saidas" | "honorarioQueEntrou" | "honorarioQueSaiu") => serie.reduce((s, m) => s + m[k], 0);
  const doTipo = tipo ? linhas.filter((l) => l.tipo === tipo) : linhas;
  // Sem acesso aos honorários, o valor não vai nem no que a página manda ao navegador.
  const semValor = <T extends { honorario: number | null }>(l: T[]) => (poderes.verHonorarios ? l : l.map((x) => ({ ...x, honorario: null })));

  return (
    <PageContainer>
      <CabecalhoDaControladoria ativa="clientes" verHonorarios={poderes.verHonorarios} />
      <FaixaDeTotais
        className="mb-5"
        itens={[
          { rotulo: "Clientes ativos", valor: n0(serie.at(-1)!.clientes), icone: <Users />, detalhe: "hoje" },
          { rotulo: "Entraram", valor: n0(soma("entradas")), icone: <LogIn />, detalhe: `em ${meses} meses` },
          { rotulo: "Saíram", valor: n0(soma("saidas")), icone: <LogOut />, detalhe: `em ${meses} meses` },
          ...(poderes.verHonorarios
            ? [
                { rotulo: "Honorários que entraram", valor: moeda(soma("honorarioQueEntrou")), icone: <TrendingUp />, detalhe: "por mês" },
                { rotulo: "Honorários perdidos", valor: moeda(soma("honorarioQueSaiu")), icone: <TrendingDown />, tom: soma("honorarioQueSaiu") > 0 ? "text-danger" : undefined, detalhe: "por mês" },
              ]
            : []),
        ]}
      />
      {aCompletar.length > 0 && <SaidasACompletar linhas={semValor(aCompletar)} podeAgir={poderes.agir} verHonorarios={poderes.verHonorarios} />}
      <MovimentacaoDeClientes
        linhas={semValor(doTipo)}
        podeAgir={poderes.agir}
        verHonorarios={poderes.verHonorarios}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              { chave: "meses", rotulo: "Período", padrao: String(PADRAO), sempreVisivel: true, opcoes: PERIODOS.map((p) => ({ value: String(p), label: `Últimos ${p} meses` })) },
              { chave: "tipo", rotulo: "Movimento", vazioLabel: "Entradas e saídas", opcoes: [{ value: "entrada", label: "Só entradas" }, { value: "saida", label: "Só saídas" }] },
            ]}
          />
        }
      />
    </PageContainer>
  );
}
