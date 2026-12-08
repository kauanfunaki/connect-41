// O setor que outro incorporou (07/12/2026, MIG-1173, etapa 1 do DP único).
//
// O DP 2 passou a ser o DP: as telas dele mudaram para o setor `dp` no
// catálogo (decisão 5 do Kauan), e o código `dp2` fica no banco até a etapa 5
// (docs/DP-UNICO.md). A migration 20261207180000_dp_unico_etapa_1 deu o DP a
// quem era do DP 2, mas sobram três brechas que ela não fecha:
//
// - o token de acesso guarda os setores do login e vale 15 minutos: quem
//   estava dentro na hora do deploy chega só com o `dp2` até renovar;
// - Configurações › Usuários ainda oferece o setor "DP 2" enquanto ele
//   existir, e quem for posto só nele depois da migration ficaria sem as telas;
// - o cookie e o endereço `dp2.` apontam para um setor que ficou sem menu.
//
// A regra aqui é uma só: quem é do setor incorporado é também do setor que o
// incorporou. Nunca o contrário — quem é só do DP não ganha o `dp2`. Puro, sem
// banco: o contexto de autenticação, o setor ativo e o escopo de leitura usam.

/** O setor que incorporou cada setor aposentado. */
export const SETOR_INCORPORADO_EM: Readonly<Record<string, string>> = {
  dp2: "dp",
};

/** O setor que vale para um código: o que incorporou, se o código foi aposentado; senão ele mesmo. */
export function setorQueVale(codigo: string): string {
  return ehSetorIncorporado(codigo) ? SETOR_INCORPORADO_EM[codigo]! : codigo;
}

/** Se o código é de um setor aposentado (que outro incorporou). Só as chaves do mapa: "constructor" não conta. */
export function ehSetorIncorporado(codigo: string): boolean {
  return Object.hasOwn(SETOR_INCORPORADO_EM, codigo);
}

/**
 * Os setores de uma pessoa com o que incorporou cada setor aposentado dela, na
 * ordem em que vieram e sem repetir: `["dp2"]` vira `["dp2", "dp"]`. O
 * aposentado continua na lista — o que ainda é dele no banco (carteira,
 * quadros, gatilhos) segue alcançável até a etapa 5.
 */
export function comOsSetoresQueIncorporam(setores: readonly string[]): string[] {
  const lista = [...new Set(setores)];
  for (const s of setores) {
    const novo = setorQueVale(s);
    if (!lista.includes(novo)) lista.push(novo);
  }
  return lista;
}

/** Os setores aposentados que um setor incorporou: o DP incorporou o DP 2. */
export function incorporadosPor(codigo: string): string[] {
  return Object.entries(SETOR_INCORPORADO_EM)
    .filter(([, novo]) => novo === codigo)
    .map(([antigo]) => antigo);
}
