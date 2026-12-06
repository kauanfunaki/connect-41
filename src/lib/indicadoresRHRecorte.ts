// O recorte de empresas dos Indicadores de RH (06/12/2026, MEL-1142, escolha A
// do ponto 3 do "Ajustes Connect"): até aqui a tela somava os colaboradores de
// todas as empresas clientes com as fichas internas da equipe, sem filtro. Os
// indicadores ganham o filtro de empresa; o cálculo de cada número não muda,
// só quem entra nele.
//
// Puro, sem banco: a tela, a exportação e os testes usam a mesma regra. As
// consultas ficam em `indicadoresRH.ts`.

/**
 * As empresas que entram na conta: `null` = todas (o de antes do filtro);
 * `{ in }` = só estas.
 */
export type RecorteDeEmpresas = { in: string[] } | null;

/**
 * O recorte pedido na URL (`?empresa=<id>`). Só vale empresa da lista que a
 * tela oferece: id de fora (de outro escritório, apagada, digitada à mão) cai
 * em "todas", e a tela não diz o nome dela.
 */
export function recorteDaEmpresaPedida(pedida: string | string[] | undefined, disponiveis: readonly string[]): { empresaId: string | null; recorte: RecorteDeEmpresas } {
  const valor = (Array.isArray(pedida) ? pedida[0] : pedida)?.trim() ?? "";
  if (!valor || !disponiveis.includes(valor)) return { empresaId: null, recorte: null };
  return { empresaId: valor, recorte: { in: [valor] } };
}

/**
 * Os pedaços de `where` de cada consulta dos indicadores. Os registros do DP de
 * sempre chegam à empresa pela ficha da pessoa (`currentCompanyId`); a vaga tem
 * a empresa dela. A folha vai pela empresa da competência, junto do mês, na
 * própria consulta. Sem recorte, nenhum pedaço muda a consulta (objeto vazio).
 */
export function filtrosDoRecorte(recorte: RecorteDeEmpresas) {
  if (!recorte) return { pessoa: {}, daPessoa: {}, vaga: {}, candidatura: {} };
  const empresa = { in: recorte.in };
  return {
    /** Em `person`. */
    pessoa: { currentCompanyId: empresa },
    /** Em ausência, hora extra, férias e benefício: a empresa da ficha. */
    daPessoa: { person: { currentCompanyId: empresa } },
    /** Em `vaga`. */
    vaga: { companyId: empresa },
    /** Em `candidatura`: a empresa da vaga. */
    candidatura: { vaga: { companyId: empresa } },
  };
}
