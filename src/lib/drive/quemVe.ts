// Quem vê uma pasta com listas de setores no caminho (MIG-1120, passo B), como
// filtro de pessoas no banco. É a mesma régua de `podeVerCaminho`
// (./regras.ts): para cada pasta com lista no caminho, a pessoa precisa ser de
// pelo menos um dos setores dela. Usado pelo aviso de vencimento dos Arquivos
// (src/lib/alerts.ts), que avisa cada pessoa que vê a pasta do arquivo.
//
// Função pura: devolve o `where` do Prisma, sem tocar no banco.

/**
 * As condições de setor de quem vê um caminho com estas listas: uma por lista.
 * Quem consulta junta o escritório e o `active: true` na própria consulta (a
 * guarda de src/lib/usuarios/integracao.test.ts confere isso em toda lista de
 * usuários).
 */
export function condicoesDeQuemVeAsListas(listas: readonly (readonly string[])[]) {
  return listas.map((lista) => ({ sectors: { some: { sectorCode: { in: [...lista] } } } }));
}
