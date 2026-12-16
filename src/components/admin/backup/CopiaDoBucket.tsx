// A cópia do bucket dos Arquivos numa linha (12/12/2026, MIG-1120): o selo da
// situação e a frase com os números do espelho, ou o motivo da falha. Vai no
// "O que entrou" de cada cópia e em "Como está configurado". Sem estado: serve
// à página do servidor.
//
// A do bucket dos XMLs do SPED (16/12/2026, MEL-890) é a mesma linha, só em
// "Como está configurado": ela não faz parte de uma rodada do backup.

import { Selo } from "@/components/ui/Selo";
import { situacaoDaCopiaDoBucket, situacaoDaCopiaDoSped, type SituacaoDaCopiaDoBucket } from "@/lib/backup/linhas";
import type { CopiaDoBucket as DadosDaCopiaDoBucket, CopiaDoSped as DadosDaCopiaDoSped } from "@/lib/backup/relatorio";

export function CopiaDoBucket({ arquivos, motivoDaRodada = null }: { arquivos: DadosDaCopiaDoBucket | null | undefined; motivoDaRodada?: string | null }) {
  return <LinhaDaCopia s={situacaoDaCopiaDoBucket(arquivos, motivoDaRodada)} />;
}

export function CopiaDoSped({ sped }: { sped: DadosDaCopiaDoSped | null | undefined }) {
  return <LinhaDaCopia s={situacaoDaCopiaDoSped(sped)} />;
}

function LinhaDaCopia({ s }: { s: SituacaoDaCopiaDoBucket }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <Selo tom={s.tom}>{s.rotulo}</Selo>
      <span className={s.tom === "perigo" ? "text-danger-fg" : s.tom === "sucesso" ? "tabular-nums text-fg" : "text-fg-muted"}>{s.frase}</span>
    </span>
  );
}
