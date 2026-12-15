// Regra pura (04/11/2026): a abertura guiada é componente cliente e importa
// daqui — o `avisoAoCliente.ts` puxa e-mail e Prisma, e quebraria o build.

/** O texto do pedido de documentos que a abertura guiada propõe (a pessoa edita antes de mandar). */
export function textoDoPedidoDeDocumentos(tipoNome: string, faltam: string[]): string {
  if (faltam.length === 0) return "";
  return [`Olá! Para dar andamento ao processo de ${tipoNome}, precisamos de:`, "", ...faltam.map((f) => `- ${f}`), "", "Pode enviar por aqui mesmo, anexando os arquivos. Obrigado!"].join("\n");
}

/** O passo da abertura guiada em que a pessoa revê o pedido (0, 1 e 2). */
export const PASSO_DO_PEDIDO = 2;

/**
 * Se a abertura guiada manda o pedido ao cliente. Só depois de a pessoa chegar
 * ao passo em que ele aparece: a caixa nasce marcada, e "Abrir sem pedir nada",
 * no passo anterior, mandava o texto padrão sem ninguém ter visto (BUG-1362).
 */
export function mandaPedidoAoCliente(d: { passo: number; pedirAoCliente: boolean; faltam: number }): boolean {
  return d.passo === PASSO_DO_PEDIDO && d.pedirAoCliente && d.faltam > 0;
}
