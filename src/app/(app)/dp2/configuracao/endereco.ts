// As abas da Configuração da empresa do DP e os endereços dela (09/12/2026,
// MEL-1280, escolha CFG1): cada aba no `?aba=`, só a aberta montada, e as
// janelas de cadastro no endereço (`?novo=horario`, `?horario=<id>`), para a
// linha e o "+ Novo" abrirem a mesma janela e o recarregar não a perder.
//
// Puro, sem banco.

export const ABAS = ["folha", "pagamento", "cadastros", "sst", "sindical"] as const;
export type Aba = (typeof ABAS)[number];

export const lerAba = (v: string | undefined): Aba => (ABAS as readonly string[]).includes(v ?? "") ? (v as Aba) : "folha";

/** O contexto que toda aba recebe da página. */
export type ContextoDaAba = {
  tenantId: string;
  empresaId: string;
  empresaNome: string;
  /** O `?empresa=` do endereço, para os links da aba manterem a empresa. */
  empresaDoEndereco: string | undefined;
  /** O motivo de a pessoa ver sem poder salvar (sem nível de agir, ou só pelo "Também em…"). */
  somenteLeitura: string | null;
};

/** O endereço da tela com a empresa do endereço, a aba e o resto (vazio sai). */
export function enderecoDaConfiguracao(empresa: string | undefined, campos: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  if (empresa) q.set("empresa", empresa);
  for (const [k, v] of Object.entries(campos)) if (v) q.set(k, v);
  const s = q.toString();
  return `/dp2/configuracao${s ? `?${s}` : ""}`;
}

/** Normaliza para a busca da lista: sem acento, minúsculas. Sem regex (o termo vem do usuário). */
export function paraBusca(t: string): string {
  return t
    .normalize("NFD")
    .split("")
    .filter((c) => c.charCodeAt(0) < 0x300 || c.charCodeAt(0) > 0x36f)
    .join("")
    .toLowerCase()
    .trim();
}

/** O item passa na busca da lista? Busca vazia passa tudo. */
export const casaComABusca = (busca: string, ...textos: (string | null | undefined)[]) => {
  const q = paraBusca(busca);
  return !q || textos.some((t) => t && paraBusca(t).includes(q));
};
