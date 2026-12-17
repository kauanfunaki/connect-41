"use client";

import { useState } from "react";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { diaBR } from "@/lib/controladoria/datas";
import type { LinhaDaMovimentacao } from "@/lib/controladoria/clientesServidor";
import { moeda } from "@/lib/honorarios/rotulos";
import { JanelaDaSaida } from "./JanelaDaSaida";

const A_VISTA = 5;

/**
 * As saídas que faltam completar (17/12/2026, FUN-1429): as de antes do
 * registro, sem data, e as da troca em lote, sem motivo. Cinco à vista, para a
 * lista do período não descer demais.
 */
export function SaidasACompletar({ linhas, podeAgir, verHonorarios }: { linhas: LinhaDaMovimentacao[]; podeAgir: boolean; verHonorarios: boolean }) {
  const [aberta, setAberta] = useState<LinhaDaMovimentacao | null>(null);
  const [todas, setTodas] = useState(false);
  const vistas = todas ? linhas : linhas.slice(0, A_VISTA);
  return (
    <>
      <ListaComTitulo
        className="mb-5"
        titulo="Saídas a completar"
        contagem={linhas.length}
        rotuloDaContagem={`${linhas.length} ${linhas.length === 1 ? "saída" : "saídas"}`}
        dica="Empresas inativas ou canceladas sem a data ou o motivo da saída. Sem a data, elas não entram nos gráficos."
        acao={
          linhas.length > A_VISTA ? (
            <Button type="button" variant="secondary" size="xs" onClick={() => setTodas((t) => !t)}>
              {todas ? "Mostrar menos" : `Ver todas as ${linhas.length}`}
            </Button>
          ) : undefined
        }
      >
        <ul className="divide-y divide-border">
          {vistas.map((l) => (
            <li key={l.movimentoId ?? l.companyId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-body font-medium text-fg wrap-anywhere">{l.nome}</p>
                <p className="text-helper text-fg-secondary">
                  {l.data ? `Saiu em ${diaBR(l.data)}` : l.desde ? `Cliente desde ${diaBR(l.desde)}` : "Sem data de entrada"}
                  {verHonorarios && l.honorario !== null ? ` · ${moeda(l.honorario)} por mês` : ""}
                </p>
              </div>
              <Selo tom="atencao">{l.data ? "Falta o motivo" : "Falta a data"}</Selo>
              {podeAgir && (
                <Button type="button" variant="secondary" size="xs" onClick={() => setAberta(l)} aria-label={`Completar a saída de ${l.nome}`}>
                  Completar
                </Button>
              )}
            </li>
          ))}
        </ul>
      </ListaComTitulo>
      {aberta && <JanelaDaSaida linha={aberta} aoFechar={() => setAberta(null)} />}
    </>
  );
}
