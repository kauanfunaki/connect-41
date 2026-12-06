// A sugestão que a leitura do e-mail da Junta dá ao aviso (ver ./avisos.ts),
// como a tela mostra: o rótulo do aviso aberto e o curto da lista da tela
// Avisos da Junta (06/12/2026, MEL-1148). Puro, para o servidor e o cliente.

import type { TomDoSelo } from "@/components/ui/Selo";

export type SugestaoDoAviso = "EXIGENCIA" | "DEFERIDO" | "CANCELADO" | "REVISAR";

export const SUGESTAO_DO_AVISO: Record<SugestaoDoAviso, { rotulo: string; curto: string; tom: TomDoSelo }> = {
  DEFERIDO: { rotulo: "Parece deferido", curto: "Deferido", tom: "sucesso" },
  EXIGENCIA: { rotulo: "Parece exigência", curto: "Exigência", tom: "atencao" },
  CANCELADO: { rotulo: "Parece cancelado", curto: "Cancelado", tom: "neutro" },
  REVISAR: { rotulo: "Conferir", curto: "Conferir", tom: "marca" },
};
