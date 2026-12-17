// Constantes puras (sem acesso a banco) — seguro para importar em Client Components.

// Paleta sugerida para novos setores (o admin pode escolher outra cor livremente).
export const SECTOR_COLOR_PALETTE = [
  "#2E6FB8", "#7C5CBF", "#1E8E5A", "#C8860D", "#0E9384",
  "#C5374B", "#4F46E5", "#B7791F", "#E15A2B", "#0891B2", "#586577",
];

// Setores originais do CRM (Fase 2) — usados só para semear o primeiro acesso
// de cada tenant. A partir daí o cadastro vive 100% na tabela `sectors`.
export const DEFAULT_SECTORS = [
  { code: "tech", label: "Tech", color: "#2E6FB8" },
  { code: "dp", label: "DP", color: "#7C5CBF" },
  { code: "recrutamento", label: "Recrutamento", color: "#1E8E5A" },
  { code: "societario", label: "Societário", color: "#C8860D" },
  { code: "financeiro", label: "Financeiro", color: "#0E9384" },
  { code: "fiscal", label: "Fiscal", color: "#C5374B" },
  { code: "contabil", label: "Contábil", color: "#4F46E5" },
  { code: "bpo", label: "BPO", color: "#B7791F" },
  { code: "comercial", label: "Comercial", color: "#E15A2B" },
  { code: "corretora", label: "Corretora", color: "#0891B2" },
  { code: "gestao", label: "Gestão", color: "#586577" },
  // 30/09: o atendimento do escritório (Conversas) e, depois, o que for de
  // controle interno. Tenants antigos ganham o setor pela migration
  // 20260930200000_setor_controladoria.
  { code: "controladoria", label: "Controladoria", color: "#B8327A" },
  // O "DP 2" (código `dp2`, 11/11/2026, funcionalidade-621) saiu daqui em
  // 07/12/2026 (MIG-1173, etapa 1 do DP único): as telas dele passaram ao DP,
  // e escritório novo não precisa de um setor sem tela. Os escritórios que já
  // têm o setor ficam com ele até a etapa 5 (docs/DP-UNICO.md).
];

// De onde veio a transferência trazida de outro sistema, quando quem abriu não
// tem setor no Connect (17/12/2026, MIG-1440). Não são setores: só dão nome ao
// lado de origem, e ninguém é deles.
export const ORIGENS_DE_FORA: Record<string, string> = { cliente: "Cliente", acessorias: "Acessórias" };

// Label canônico por código de setor. Serve para telas GLOBAIS (não escopadas a
// um tenant), como o editor de módulos de um plano — ali não dá pra usar
// getSectorMaps, que lê a tabela `sectors` de um tenant específico, porque o
// plano vale para todos. Em tela de tenant, continue usando getSectorMaps: o
// admin pode ter renomeado o setor, e aí o label de lá é o correto.
export const DEFAULT_SECTOR_LABELS: Record<string, string> = Object.fromEntries(
  DEFAULT_SECTORS.map((s) => [s.code, s.label])
);
