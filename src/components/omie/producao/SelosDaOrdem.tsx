import type { EtapaDaOrdem } from "@/lib/integracoes/omie/producao";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";

const SELO_DA_ETAPA: Record<EtapaDaOrdem, { rotulo: string; tom: TomDoSelo }> = {
  aberta: { rotulo: "Aberta", tom: "neutro" },
  "em-producao": { rotulo: "Em produção", tom: "marca" },
  concluida: { rotulo: "Concluída", tom: "sucesso" },
};

/**
 * A etapa da ordem em selo (08/12/2026, FUN-1227), como as colunas do quadro
 * de ordens do Omie: aberta em cinza, em produção na cor da marca, concluída
 * em verde; a etapa do Omie ("etapa 20") na dica. A ordem atrasada ganha um
 * segundo selo, em âmbar, com a previsão.
 */
export function SelosDaOrdem({ etapa, etapaDoOmie, atrasada }: { etapa: EtapaDaOrdem; etapaDoOmie: string | null; atrasada: boolean }) {
  const s = SELO_DA_ETAPA[etapa];
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
      <Selo tom={s.tom} dica={etapaDoOmie ? `Etapa ${etapaDoOmie} no Omie` : undefined}>
        {s.rotulo}
      </Selo>
      {atrasada && <Selo tom="atencao">Atrasada</Selo>}
    </span>
  );
}
