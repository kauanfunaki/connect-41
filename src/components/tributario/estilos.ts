// Classes comuns das telas do Planejamento tributário (05/11/2026), para as
// tabelas e os painéis portados do Connect Tributário saírem iguais entre si e
// iguais ao resto do Connect (tokens de app/globals.css).

import { COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";

/** Painel/cartão de seção. */
export const PAINEL = "space-y-3 rounded-lg border border-border bg-surface p-4";
/** Título de seção dentro da tela. */
export const TITULO_DA_SECAO = "text-section font-semibold text-fg";
/** Título dentro de um painel. */
export const TITULO_DO_PAINEL = "text-card-title font-semibold text-fg";
/** Rótulo pequeno em caixa alta (o "eyebrow" do original). */
export const ROTULO = "c41-rotulo";
/** Texto de apoio. */
export const TEXTO_DE_APOIO = "text-helper text-fg-secondary";
/** Nota informativa (o `study-info` do original). */
export const NOTA = "rounded-md border border-border bg-surface-2 px-3 py-2 text-ui text-fg-secondary";

// As tabelas (05/12/2026, MEL-1067): no casco do Connect, o `TabelaPadrao`
// (`shared/ListaResponsiva`), que rola de lado no celular e desenha o
// cabeçalho — caixa alta, 11px, fundo e fio — e o tamanho do texto. Por isso
// as constantes abaixo só levam o espaço entre colunas, a largura pelo
// conteúdo nas colunas de valor e o fio de cada linha (no `<tr>`, para o casco
// tirar o da última). Tudo centralizado, como o resto do app (30/09).
// Era `ROLAGEM_DA_TABELA` + cabeçalho à esquerda e valor à direita, à mão.
export const TABELA = "w-full";
export const CABECALHO = "px-3";
export const CABECALHO_NUMERO = `${CABECALHO} ${COLUNA_PELO_CONTEUDO}`;
/** O fio entre as linhas do corpo, no `<tr>`. */
export const LINHA = "border-b border-border";
export const CELULA = "px-3 text-fg";
export const CELULA_NUMERO = `${CELULA} ${COLUNA_PELO_CONTEUDO}`;
