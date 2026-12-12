// Quem vê uma pasta com listas de setores no caminho (MIG-1120, passo B), como
// filtro de pessoas no banco. É a mesma régua de `podeVerCaminho`
// (./regras.ts): para cada pasta com lista no caminho, a pessoa precisa ser de
// pelo menos um dos setores dela. Usado pelo aviso de vencimento dos Arquivos
// (src/lib/alerts.ts), que avisa cada pessoa que vê a pasta do arquivo.
//
// Função pura: devolve o `where` do Prisma, sem tocar no banco.

/** O filtro das pessoas ativas do escritório que veem um caminho com estas listas. */
export function filtroDeQuemVeAsListas(tenantId: string, listas: readonly (readonly string[])[]) {
  return {
    tenantId,
    active: true,
    AND: listas.map((lista) => ({ sectors: { some: { sectorCode: { in: [...lista] } } } })),
  };
}
