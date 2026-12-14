// A cópia do bucket dos Arquivos numa linha (12/12/2026, MIG-1120): o selo da
// situação e a frase com os números do espelho, ou o motivo da falha. Vai no
// "O que entrou" de cada cópia e em "Como está configurado". Sem estado: serve
// à página do servidor.

import { Selo } from "@/components/ui/Selo";
import { situacaoDaCopiaDoBucket } from "@/lib/backup/linhas";
import type { CopiaDoBucket as DadosDaCopiaDoBucket } from "@/lib/backup/relatorio";

export function CopiaDoBucket({ arquivos, motivoDaRodada = null }: { arquivos: DadosDaCopiaDoBucket | null | undefined; motivoDaRodada?: string | null }) {
  const s = situacaoDaCopiaDoBucket(arquivos, motivoDaRodada);
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <Selo tom={s.tom}>{s.rotulo}</Selo>
      <span className={s.tom === "perigo" ? "text-danger-fg" : s.tom === "sucesso" ? "tabular-nums text-fg" : "text-fg-muted"}>{s.frase}</span>
    </span>
  );
}
