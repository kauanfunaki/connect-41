import { Fragment } from "react";
import { Selo } from "@/components/ui/Selo";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { CAPACIDADES, matrizDosPapeis, ROTULO_DO_ALCANCE, type AlcanceDoPapel } from "@/lib/permissoes/matrizDosPapeis";

function Alcance({ alcance }: { alcance: AlcanceDoPapel }) {
  if (alcance === "nenhum") return <span className="text-fg-muted">{ROTULO_DO_ALCANCE.nenhum}</span>;
  return <Selo tom={alcance === "todos" ? "marca" : "neutro"}>{ROTULO_DO_ALCANCE[alcance]}</Selo>;
}

/**
 * Papéis × capacidades, só leitura (6C-2, 02/12/2026). A matriz sai das regras
 * de `src/lib/auth/papeis.ts` (`matrizDosPapeis`), não de um texto escrito à mão.
 */
export function AbaDosPapeis() {
  const linhas = matrizDosPapeis();
  return (
    <>
      <CartoesNoCelular>
        {linhas.map((l) => (
          <Cartao key={l.role}>
            <TopoDoCartao nome={l.rotulo} />
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-ui">
              {CAPACIDADES.map((c, i) => (
                <Fragment key={c.chave}>
                  <span className="text-fg-secondary">{c.rotulo}</span>
                  <Alcance alcance={l.celulas[i]!.alcance} />
                </Fragment>
              ))}
            </div>
          </Cartao>
        ))}
      </CartoesNoCelular>

      <TabelaNoDesktop padrao>
        <table className="w-full min-w-[760px]">
          <thead>
            <tr className="border-b border-border">
              <th className="px-4 py-3">Papel</th>
              {CAPACIDADES.map((c) => (
                <th key={c.chave} className="px-4 py-3 text-center">
                  {c.rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.role} className="border-b border-border">
                <td className="px-4 py-3 text-fs-3 font-medium text-fg">{l.rotulo}</td>
                {l.celulas.map((c) => (
                  <td key={c.chave} className="px-4 py-3 text-center">
                    <Alcance alcance={c.alcance} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
    </>
  );
}
