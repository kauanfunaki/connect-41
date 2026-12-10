// As tabelas oficiais do DP numa implementação só (09/12/2026, MEL-1280,
// escolhas X2, CA1 e TAB1 da página de opções do DP). Eram duas: a aba Tabelas
// dos Cálculos (`TabelasVigentes`) e a tela Tabelas oficiais (`Conteudo`), com
// o mesmo dado escrito duas vezes. Agora moram na aba Tabelas dos Cálculos, e o
// endereço antigo leva para lá. Cada cartão mostra a vigente em tabela e as
// versões anteriores num recolhível fechado.

import { Secao, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Selo } from "@/components/ui/Selo";
import { NOME_DA_TABELA, TABELAS_DA_LEI, TIPOS_DE_TABELA, tabelaVigente, type DadosDaTabela, type TipoDeTabela, type VersaoDaTabela } from "@/lib/dp2/tabelas";
import { brl } from "@/lib/dp2/tela";
import { num } from "@/lib/dp2/formato";

const pct = (v: number) => `${num(v)}%`;
const mesDe = (v: string) => `${v.slice(5, 7)}/${v.slice(0, 4)}`;

function Origem({ versao }: { versao: VersaoDaTabela }) {
  return <Selo tom={versao.origem === "ESCRITORIO" ? "marca" : "neutro"}>{versao.origem === "ESCRITORIO" ? "do escritório" : "da lei"}</Selo>;
}

/** O conteúdo de uma versão: as faixas em tabela (Até · Alíquota · Dedução) ou o valor. */
export function ConteudoDaTabela({ versao }: { versao: VersaoDaTabela }) {
  if (versao.tipo === "INSS") {
    const d = versao.dados as DadosDaTabela["INSS"];
    return (
      <TabelaPadrao>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>De</th>
              <th className={TH}>Até</th>
              <th className={TH_NUM}>Alíquota</th>
            </tr>
          </thead>
          <tbody>
            {d.faixas.map((f, i) => (
              <tr key={f.ate} className={TR}>
                <td className={TD_NUM}>{brl(i === 0 ? 0 : d.faixas[i - 1].ate + 0.01)}</td>
                <td className={TD_NUM}>{brl(f.ate)}</td>
                <td className={TD_NUM}>{pct(f.aliquota)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
    );
  }
  if (versao.tipo === "IRRF") {
    const d = versao.dados as DadosDaTabela["IRRF"];
    return (
      <>
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>Até</th>
                <th className={TH_NUM}>Alíquota</th>
                <th className={TH_NUM}>Dedução</th>
              </tr>
            </thead>
            <tbody>
              {d.faixas.map((f, i) => (
                <tr key={i} className={TR}>
                  <td className={TD_NUM}>{f.ate === null ? "acima" : brl(f.ate)}</td>
                  <td className={TD_NUM}>{f.aliquota === 0 ? "isento" : pct(f.aliquota)}</td>
                  <td className={TD_NUM}>{f.aliquota === 0 ? "—" : brl(f.deducao)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
        <p className="text-helper text-fg-muted tabular-nums mt-2">
          Dependente {brl(d.deducaoDependente)} · simplificado {brl(d.descontoSimplificado)} · retém a partir de {brl(d.minimoRetencao)}
        </p>
        {d.reducao && (
          <p className="text-helper text-fg-muted tabular-nums">
            Redução: zera até {brl(d.reducao.isentoAte)}; parcial até {brl(d.reducao.ate)} ({brl(d.reducao.constante)} − {num(d.reducao.fator)} × rendimentos)
            {d.reducao.noDecimo ? "; vale no 13º" : "; não vale no 13º"}
          </p>
        )}
      </>
    );
  }
  if (versao.tipo === "SALARIO_MINIMO") return <p className="text-body tabular-nums">{brl((versao.dados as DadosDaTabela["SALARIO_MINIMO"]).valor)}</p>;
  const d = versao.dados as DadosDaTabela["SALARIO_FAMILIA"];
  return (
    <p className="text-body tabular-nums">
      {brl(d.cota)} por filho, para remuneração até {brl(d.limite)}
    </p>
  );
}

function Versoes({ titulo, versoes }: { titulo: string; versoes: VersaoDaTabela[] }) {
  if (versoes.length === 0) return null;
  return (
    <BlocoRecolhivel className="mt-4" titulo={titulo} resumo={versoes.map((v) => mesDe(v.vigencia)).join(" · ")}>
      <ul className="flex flex-col gap-4">
        {versoes.map((v) => (
          <li key={`${v.origem}-${v.vigencia}`} className="border-t border-border pt-3 first:border-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="text-label font-medium">A partir de {mesDe(v.vigencia)}</span>
              <Origem versao={v} />
            </div>
            <ConteudoDaTabela versao={v} />
            <p className="text-helper text-fg-muted mt-1">{v.fundamento}</p>
          </li>
        ))}
      </ul>
    </BlocoRecolhivel>
  );
}

/**
 * Os quatro cartões (INSS, IRRF, salário mínimo, salário-família) na
 * competência da tela: a vigente aberta, as anteriores recolhidas e, se o
 * escritório gravou uma que ainda vai valer, as próximas.
 */
export function TabelasOficiais({ competencia, doEscritorio }: { competencia: string; doEscritorio: readonly VersaoDaTabela[] }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {TIPOS_DE_TABELA.map((tipo: TipoDeTabela) => {
        const vigente = tabelaVigente(tipo, competencia, doEscritorio);
        const outras = [...TABELAS_DA_LEI, ...doEscritorio].filter((v) => v.tipo === tipo && v !== vigente).sort((a, b) => (a.vigencia < b.vigencia ? 1 : -1));
        const proximas = outras.filter((v) => v.vigencia > (vigente?.vigencia ?? competencia));
        const anteriores = outras.filter((v) => !proximas.includes(v));
        return (
          <Secao key={tipo} titulo={NOME_DA_TABELA[tipo]} detalhe={vigente ? `Vale desde ${mesDe(vigente.vigencia)}` : "Nenhuma vale nesta competência"} acao={vigente ? <Origem versao={vigente} /> : undefined}>
            {vigente && (
              <>
                <ConteudoDaTabela versao={vigente} />
                <p className="text-helper text-fg-muted mt-2">{vigente.fundamento}</p>
              </>
            )}
            <Versoes titulo={`${anteriores.length} ${anteriores.length === 1 ? "versão anterior" : "versões anteriores"}`} versoes={anteriores} />
            <Versoes titulo={proximas.length === 1 ? "Próxima versão" : "Próximas versões"} versoes={proximas} />
          </Secao>
        );
      })}
    </div>
  );
}
