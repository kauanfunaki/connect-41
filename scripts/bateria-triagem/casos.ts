// Os casos da bateria da triagem (02/12/2026, TES-982). Desde 04/12/2026 eles
// moram em src/lib/ia/bateria/casosDaTriagem.ts, junto dos casos de fronteira
// da bateria da Ceci (scripts/bateria-ceci.ts), que mede também a revisão, o
// chat e a criação de fluxo. Este arquivo só mantém o formato antigo, pelo
// nome da categoria folha, para o roteiro scripts/bateria-triagem.ts.

import { CASOS_DO_CATALOGO } from "../../src/lib/ia/bateria/casosDaTriagem";

export const CASOS_DA_TRIAGEM: Record<string, string[]> = Object.fromEntries(Object.entries(CASOS_DO_CATALOGO).map(([nome, textos]) => [nome, [...textos]]));
