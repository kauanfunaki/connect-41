"use client";

// "Gerar boleto das marcadas" em Contas a receber (08/12/2026, FUN-1263): a
// prévia de cada título que pode ter boleto pelo Omie, e os que ficam de fora
// com o motivo (já têm boleto, sem conta corrente com cobrança, não vêm do
// Omie…). Confirmar gera um a um; o recusado não para o resto.

import { useEffect, useState, useTransition } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { SlideOver } from "@/components/ui/SlideOver";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { confirmarLoteDeBoletos, previaDoLoteDeBoletos } from "@/lib/financeiro/acoesDoBoleto";
import type { FicouDeFora, PreviaDoLoteDeBoletos } from "@/lib/integracoes/omie/boletosNoOmieFluxo";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

function ListaDeFora({ fora, titulo }: { fora: FicouDeFora[]; titulo: string }) {
  if (fora.length === 0) return null;
  return (
    <BlocoRecolhivel titulo={titulo} resumo={fora.length === 1 ? "1 conta" : `${fora.length} contas`}>
      <ul className="divide-y divide-border-soft">
        {fora.map((f) => (
          <li key={f.id} className="py-2 text-ui">
            <span className="font-medium">{f.contraparte}</span>
            {f.numero && <span className="text-fg-muted"> · nº {f.numero}</span>}
            <p className="text-helper text-fg-muted">{f.motivo}</p>
          </li>
        ))}
      </ul>
    </BlocoRecolhivel>
  );
}

export function JanelaDosBoletosEmLote({ ids, onFechar, onGerados }: { ids: string[]; onFechar: () => void; onGerados: (resumo: string) => void }) {
  const [previa, setPrevia] = useState<PreviaDoLoteDeBoletos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recusados, setRecusados] = useState<FicouDeFora[] | null>(null);
  const [pendente, startTransition] = useTransition();
  useEffect(() => {
    let vivo = true;
    void previaDoLoteDeBoletos(ids).then((p) => vivo && setPrevia(p));
    return () => {
      vivo = false;
    };
  }, [ids]);

  return (
    <SlideOver open onClose={() => !pendente && onFechar()} title="Gerar boleto das marcadas" width="max-w-lg">
      {previa === null ? (
        <p className="py-6 text-center text-ui text-fg-muted">Montando a prévia…</p>
      ) : !previa.ok ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao">{previa.erro}</Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : recusados ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao">Alguns boletos não foram gerados. Os outros estão no Omie, esperando a remessa.</Aviso>
          <ListaDeFora fora={recusados} titulo="Não foram gerados" />
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ListaDeFora fora={previa.fora} titulo="Ficam de fora" />
          <PreviaNoOmie
            empresa={previa.empresa}
            previas={previa.previas}
            pendente={pendente}
            erro={erro}
            rodape="lateral"
            rotuloDoConfirmar={previa.previas.length === 1 ? "Gerar 1 boleto no Omie" : `Gerar ${previa.previas.length} boletos no Omie`}
            onVoltar={onFechar}
            onConfirmar={() => {
              setErro(null);
              startTransition(async () => {
                const r = await confirmarLoteDeBoletos(previa.versao);
                if (!r.ok) return setErro(r.erro);
                const feitos = r.gerados === 1 ? "1 boleto gerado no Omie" : `${r.gerados} boletos gerados no Omie`;
                if (r.recusados.length === 0) return onGerados(`${feitos}. Gere a remessa no Omie para o banco registrar.`);
                setRecusados(r.recusados);
              });
            }}
          />
        </div>
      )}
    </SlideOver>
  );
}
