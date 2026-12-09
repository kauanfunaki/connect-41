// Os responsáveis de um setor contratado (09/12/2026, MEL-1283): mais de uma
// pessoa por serviço da empresa. Puro, sem banco — as leituras e a gravação
// moram em `responsaveisDoServicoServidor.ts`.
//
// A ordem é a de entrada na lista, e o primeiro é o principal: ele é espelhado
// em `CompanyService.responsibleUserId`, que quem precisa de uma pessoa só (o
// analista da Carteira do BPO, a obrigação gerada) segue lendo.

/** Quantos nomes aparecem escritos antes do "e mais N". */
export const NOMES_A_VISTA = 2;

/**
 * Os nomes escritos ao lado dos avatares (escolha 1.1 A): "Bruno Lima",
 * "Bruno Lima e Carla Melo", "Bruno Lima, Carla Melo e mais 3". Com três ou
 * mais, os dois primeiros e quantos sobram — o cartão fica numa linha só.
 */
export function textoDosNomes(nomes: readonly string[]): string {
  const { aVista, resto } = nomesAVista(nomes);
  if (aVista.length === 0) return "";
  if (resto === 0) return aVista.length === 1 ? aVista[0]! : `${aVista[0]} e ${aVista[1]}`;
  return `${aVista.join(", ")} e mais ${resto}`;
}

/** Os nomes que aparecem escritos e quantos ficam no "e mais N". */
export function nomesAVista(nomes: readonly string[], quantos = NOMES_A_VISTA): { aVista: string[]; resto: number } {
  const aVista = nomes.slice(0, quantos);
  return { aVista, resto: nomes.length - aVista.length };
}

/** O principal depois de uma mudança: o primeiro da lista, ou ninguém. */
export function principalDaLista(ids: readonly string[]): string | null {
  return ids[0] ?? null;
}

/**
 * A lista depois de marcar ou desmarcar uma pessoa: quem entra vai para o fim
 * (o principal só muda quando ele mesmo sai).
 */
export function alternarResponsavel(ids: readonly string[], userId: string, marcado: boolean): string[] {
  const sem = ids.filter((id) => id !== userId);
  return marcado ? [...sem, userId] : sem;
}

/** Uma linha da tabela de responsáveis, com o serviço de onde veio. */
export type ResponsavelDoServico = {
  userId: string;
  companyId: string;
  sectorCode: string;
};

/**
 * Os responsáveis agrupados por empresa, na ordem em que vieram (a leitura já
 * vem ordenada pela entrada), sem repetir a pessoa que cuida de dois setores.
 * Com `setor`, só os do serviço daquele setor.
 */
export function responsaveisPorEmpresa(linhas: readonly ResponsavelDoServico[], setor?: string): Map<string, string[]> {
  const mapa = new Map<string, string[]>();
  for (const l of linhas) {
    if (setor && l.sectorCode !== setor) continue;
    const lista = mapa.get(l.companyId) ?? [];
    if (!lista.includes(l.userId)) lista.push(l.userId);
    mapa.set(l.companyId, lista);
  }
  return mapa;
}

/**
 * Quem recebe um aviso sobre a empresa (1.2: os avisos vão para todos os
 * responsáveis): os responsáveis dos serviços e o responsável da empresa, sem
 * repetir. Vazio quando não há ninguém — aí quem chama manda para o setor.
 */
export function destinatariosDaEmpresa(responsaveisDosServicos: readonly string[], responsavelDaEmpresa: string | null | undefined): string[] {
  const ids = [...responsaveisDosServicos];
  if (responsavelDaEmpresa && !ids.includes(responsavelDaEmpresa)) ids.push(responsavelDaEmpresa);
  return ids;
}
