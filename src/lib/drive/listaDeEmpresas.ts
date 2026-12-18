// A lista de empresas da tela inicial dos Arquivos — regras puras.
//
// Pedido do Kauan (10/2026): a lista é para escolher a empresa, então cabe na
// tela (uma página curta, sem rolar) e cada linha diz quantos documentos a
// empresa tem; quando o cliente mandou algo que a equipe ainda não abriu, a
// etiqueta vira "!" com o número de novos.

/** Linhas por página, com a lista na largura da tela (17/12/2026, MEL-1418; eram 12 em meia tela). */
export const EMPRESAS_POR_PAGINA = 25;

/**
 * Pasta de envios que ninguém abriu desde que o "visto" existe: só conta como
 * novo o que chegou nos últimos 30 dias — a mesma janela do "Chegou do
 * cliente". Sem isso, todo envio antigo, já tratado antes, viraria "!".
 */
export const DIAS_SEM_VISTA = 30;

export type EnvioDoCliente = { folderId: string; criadoEm: Date };

/** Quantos envios cada pasta tem depois do último "visto" da equipe, e o mais novo. */
export function novosPorPasta(
  envios: EnvioDoCliente[],
  vistas: ReadonlyMap<string, Date>,
  agora: Date
): Map<string, { novos: number; ultimo: Date }> {
  const semVista = new Date(agora.getTime() - DIAS_SEM_VISTA * 86_400_000);
  const saida = new Map<string, { novos: number; ultimo: Date }>();
  for (const e of envios) {
    const desde = vistas.get(e.folderId) ?? semVista;
    if (e.criadoEm <= desde) continue;
    const atual = saida.get(e.folderId);
    if (!atual) saida.set(e.folderId, { novos: 1, ultimo: e.criadoEm });
    else {
      atual.novos++;
      if (e.criadoEm > atual.ultimo) atual.ultimo = e.criadoEm;
    }
  }
  return saida;
}

export type EmpresaNaLista = {
  id: string;
  nome: string;
  cnpj: string | null;
  /** Arquivos nas pastas que quem pede vê. "Do Connect" entra depois, só na página. */
  arquivos: number;
  novos: number;
  ultimoNovo: Date | null;
  ultimoMovimento: Date | null;
};

const tempo = (d: Date | null) => (d ? d.getTime() : 0);
const peloNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base", numeric: true });

/**
 * Sem coluna escolhida: quem tem novidade do cliente primeiro (a mais recente
 * em cima), depois o nome, como no Explorador (17/12/2026, MEL-1418; antes era
 * o movimento mais recente, que a carga da pasta de rede igualou em todas).
 */
export function ordenarEmpresas<T extends Pick<EmpresaNaLista, "nome" | "novos" | "ultimoNovo">>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => Number(b.novos > 0) - Number(a.novos > 0) || tempo(b.ultimoNovo) - tempo(a.ultimoNovo) || peloNome(a, b));
}

/** As colunas que ordenam a lista de empresas (o CNPJ desde 18/12/2026, MEL-1476, C1). */
export const COLUNAS_DAS_EMPRESAS = ["nome", "cnpj", "data", "arquivos"] as const;
export type ColunaDasEmpresas = (typeof COLUNAS_DAS_EMPRESAS)[number];

/** As colunas que pedem a conta dos arquivos de todas as empresas antes de paginar. */
export const precisaDaConta = (coluna: ColunaDasEmpresas) => coluna === "data" || coluna === "arquivos";

/** Pela coluna que a pessoa clicou; o nome desempata. A empresa sem CNPJ (pessoa física) fica no fim. */
export function ordenarPelaColuna<T extends Pick<EmpresaNaLista, "nome" | "cnpj"> & Partial<EmpresaNaLista>>(lista: readonly T[], coluna: ColunaDasEmpresas, sentido: "asc" | "desc"): T[] {
  const sinal = sentido === "asc" ? 1 : -1;
  if (coluna === "nome") return [...lista].sort((a, b) => sinal * peloNome(a, b));
  if (coluna === "cnpj") return [...lista].sort((a, b) => (!a.cnpj || !b.cnpj ? Number(!a.cnpj) - Number(!b.cnpj) : sinal * a.cnpj.localeCompare(b.cnpj)) || peloNome(a, b));
  const valor = (e: T) => (coluna === "arquivos" ? (e.arquivos ?? 0) : tempo(e.ultimoMovimento ?? null));
  return [...lista].sort((a, b) => sinal * (valor(a) - valor(b)) || peloNome(a, b));
}

export function paginar<T>(lista: T[], pagina: number, porPagina = EMPRESAS_POR_PAGINA): { itens: T[]; pagina: number; paginas: number; total: number } {
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const p = Math.min(Math.max(1, Math.floor(pagina) || 1), paginas);
  return { itens: lista.slice((p - 1) * porPagina, p * porPagina), pagina: p, paginas, total: lista.length };
}
