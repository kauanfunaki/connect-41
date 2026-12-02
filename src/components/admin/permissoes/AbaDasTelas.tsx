import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { SectorChip } from "@/components/ui/SectorChip";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao } from "@/components/shared/ListaResponsiva";
import { getTenantModuleStates } from "@/lib/modules";
import { lerOcultasDoGeral } from "@/lib/menuGeralDb";
import { getSectorMaps } from "@/lib/sectors";
import { ROTULO_DE_COMO_CHEGA, telasPorSetor, type ComoATelaChega } from "@/lib/permissoes/telasPorSetor";

const COR_PADRAO = "#586577";

function Celula({ como }: { como: ComoATelaChega }) {
  if (como === "dono") return <Selo tom="marca">{ROTULO_DE_COMO_CHEGA.dono}</Selo>;
  if (como === "compartilhada") return <Selo tom="neutro">{ROTULO_DE_COMO_CHEGA.compartilhada}</Selo>;
  if (como === "geral") return <span className="text-fs-2 text-fg-secondary">{ROTULO_DE_COMO_CHEGA.geral}</span>;
  return <span className="text-fg-muted">{ROTULO_DE_COMO_CHEGA.nenhum}</span>;
}

/**
 * As telas ligadas × os setores ativos (6C-2, 02/12/2026). Só leitura: quem
 * muda é Setores e módulos — aqui seria uma segunda porta para a mesma regra.
 */
export async function AbaDasTelas({ tenantId }: { tenantId: string }) {
  const [modulos, ocultas, { options: setores }] = await Promise.all([
    getTenantModuleStates(tenantId),
    lerOcultasDoGeral(tenantId),
    getSectorMaps(tenantId),
  ]);
  const linhas = telasPorSetor(
    modulos,
    setores.map((s) => s.value),
    ocultas.porSetor,
    ocultas.visiveisPorSetor,
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-fs-3 tabular-nums text-fg-secondary">
          {linhas.length} {linhas.length === 1 ? "tela ligada" : "telas ligadas"} · {setores.length}{" "}
          {setores.length === 1 ? "setor" : "setores"}
        </p>
        <Button href="/admin/setores" variant="secondary" size="sm">
          <Settings2 size={14} aria-hidden /> Mudar em Setores e módulos
        </Button>
      </div>

      <CartoesNoCelular>
        {linhas.map((l) => {
          const comATela = setores.filter((s) => l.celulas[s.value] !== "nenhum");
          return (
            <Cartao key={l.code}>
              <TopoDoCartao nome={l.label} />
              {comATela.length === 0 ? (
                <InfoDoCartao>Em nenhum setor</InfoDoCartao>
              ) : (
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 text-ui">
                  {comATela.map((s) => (
                    <div key={s.value} className="contents">
                      <span className="min-w-0">
                        <SectorChip label={s.label} color={s.color ?? COR_PADRAO} />
                      </span>
                      <Celula como={l.celulas[s.value]!} />
                    </div>
                  ))}
                </div>
              )}
            </Cartao>
          );
        })}
      </CartoesNoCelular>

      <TabelaNoDesktop padrao>
        <table className="w-full" style={{ minWidth: `${240 + setores.length * 130}px` }}>
          <thead>
            <tr className="border-b border-border">
              <th className="sticky left-0 z-[1] bg-surface px-4 py-3">Tela</th>
              {setores.map((s) => (
                <th key={s.value} className="px-3 py-3 text-center">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-[7px] shrink-0 rounded-full" style={{ background: s.color ?? COR_PADRAO }} />
                    {s.label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.code} className="border-b border-border">
                <td className="sticky left-0 z-[1] bg-surface px-4 py-3 text-fs-3 font-medium text-fg">{l.label}</td>
                {setores.map((s) => (
                  <td key={s.value} className="px-3 py-3 text-center">
                    <Celula como={l.celulas[s.value]!} />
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
