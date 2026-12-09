import type { ReactNode } from "react";

/**
 * O par cartão/tabela das listas do financeiro.
 *
 * Abaixo de `md` a lista vira uma pilha de cartões; de `md` para cima, a tabela
 * de sempre. Os dois mostram o mesmo dado de propósito: a tabela mostra tudo, o
 * cartão escolhe o que cabe na largura de um celular.
 *
 * Quando usar: tabela com `min-w` maior que a tela do celular e uma coluna que é
 * o motivo da visita (o valor, quase sempre) — rolar de lado até ela é pior que
 * não ter as outras colunas. Quando **não** usar: grade de número que só
 * significa lado a lado (DRE, fluxo de caixa, conciliação, prévia de CSV) —
 * ali a rolagem lateral é a leitura certa, e cartão desmancha a comparação.
 */
export function CartoesNoCelular({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`md:hidden flex flex-col gap-2 ${className}`}>{children}</div>;
}

/**
 * `padrao` põe a tabela no padrão do Connect (a de Empresas): casco com borda,
 * cabeçalho com fundo e respiro nas pontas — sem mexer nas classes de cada
 * célula. As regras estão em `.c41-tabela` (globals.css) e valem só para a
 * tabela principal, não para as de dentro de uma célula.
 */
export function TabelaNoDesktop({ children, className = "", padrao = false }: { children: ReactNode; className?: string; padrao?: boolean }) {
  const casco = padrao ? "c41-tabela bg-surface border border-border rounded-lg" : "";
  // `relative` (04/12/2026, BUG-1075): o `sr-only` do cabeçalho ("Abrir",
  // "Ações") é absoluto e, sem um bloco de contenção aqui, esticava o <main>
  // em vez de rolar com a tabela — a tela inteira rolava de lado em 768 px.
  return <div className={`relative overflow-x-auto hidden md:block ${casco} ${className}`.trim()}>{children}</div>;
}

/**
 * A tabela no padrão do Connect que **não** some no celular (02/12/2026,
 * melhoria-993): no celular ela rola de lado. Para a lista que não tem o par de
 * cartões — a grade de número que só faz sentido lado a lado (Contábil Core,
 * DP 2, conciliação). Com cartões no celular, use o `TabelaNoDesktop padrao`.
 * A `<table>` precisa ser filha direta: é ela que o `.c41-tabela` pinta.
 */
export const CASCO_DA_TABELA = "c41-tabela overflow-x-auto bg-surface border border-border rounded-lg";

export function TabelaPadrao({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`${CASCO_DA_TABELA} ${className}`.trim()}>{children}</div>;
}

/**
 * Coluna curta — data, valor, selo, ações (04/12/2026, MEL-1067, escolha A
 * de "Alinhamento de tabelas"): a largura é a do conteúdo e nada quebra de
 * linha; quem cresce é a coluna do nome. No `<th>` e nos `<td>` da coluna.
 * Não use em tabela `table-fixed`: lá a largura vem do `<col>`, e `w-px`
 * deixaria a coluna com 1px.
 */
export const COLUNA_PELO_CONTEUDO = "w-px whitespace-nowrap";

/**
 * O cabeçalho da coluna de ações (MEL-1067): sem rótulo à vista, "Ações" só
 * para o leitor de tela — nem "AÇÕES" escrito, nem `<th>` vazio sem nome.
 * Largura pelo conteúdo (`COLUNA_PELO_CONTEUDO`). O fio do cabeçalho
 * (globals.css) já sabe não desenhar a divisória antes dela.
 */
export function CabecalhoDeAcoes({ className = "" }: { className?: string }) {
  return (
    <th className={`${COLUNA_PELO_CONTEUDO} ${className}`.trim()}>
      <span className="sr-only">Ações</span>
    </th>
  );
}

/**
 * Texto longo numa célula (MEL-1067): uma linha só, com reticências, e o
 * texto inteiro na dica ao passar o mouse — a `DicaFlutuante` do layout pega
 * `table .truncate` e só abre quando o texto foi mesmo cortado. Na tabela
 * centralizada, o bloco fica no centro da célula (`.c41-tabela … > .block`).
 * Era o título que, centralizado, quebrava em três linhas com a borda
 * irregular. `largura` troca o teto (padrão `max-w-64`).
 *
 * Valor longo (09/12/2026, BUG-1286): o teto de largura é a barreira — sem
 * ele, a senha de 100 caracteres, a URL ou o e-mail esticavam a coluna e a
 * tabela rolava de lado. Por tipo:
 * - **valor técnico** (senha, token, chave, URL, e-mail): o padrão, uma linha
 *   com reticências e a dica; o botão de copiar, quando a tela tem, fica ao
 *   lado;
 * - **nome e descrição**: `linhas={2}`, quebra em até duas linhas (também no
 *   meio da palavra sem espaço) e corta com reticências na segunda, com a
 *   dica.
 * O `c41-cortavel` leva a dica também ao cartão do celular, fora da tabela.
 */
export function TextoDaCelula({
  children,
  className = "",
  largura = "max-w-64",
  title,
  linhas = 1,
}: {
  children: ReactNode;
  className?: string;
  largura?: string;
  /** O texto da dica, quando o de dentro não é só texto (um link com ícone). */
  title?: string;
  /** 1 (padrão): valor técnico, numa linha. 2: nome ou descrição, em até duas linhas. */
  linhas?: 1 | 2;
}) {
  const corte = linhas === 2 ? CORTE_EM_DUAS_LINHAS : CORTE_NUMA_LINHA;
  return (
    <span className={`${corte} ${largura} ${className}`.trim()} title={title}>
      {children}
    </span>
  );
}

/** O valor técnico numa linha, com a dica (BUG-1286). */
export const CORTE_NUMA_LINHA = "block truncate c41-cortavel";

/**
 * O nome ou a descrição em até duas linhas, com a dica (BUG-1286). O
 * `wrap-anywhere` parte a palavra sem espaço; o `c41-duas-linhas` é o que a
 * dica e o casco (centralizar o bloco) procuram.
 */
export const CORTE_EM_DUAS_LINHAS = "c41-duas-linhas line-clamp-2 wrap-anywhere";

/**
 * O cartão do celular. `wrap-anywhere` (09/12/2026, BUG-1286): o valor sem
 * espaço (a senha, a URL, o e-mail) quebra dentro da largura do cartão em vez
 * de passar dela.
 */
export function Cartao({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`bg-surface border border-border rounded-lg shadow-xs px-3 py-2.5 min-w-0 wrap-anywhere ${className}`}>{children}</div>;
}

/**
 * A primeira linha do cartão: o nome à esquerda, o valor à direita. É o par
 * que se lê primeiro. O nome encolhe (`min-w-0`) e quebra a palavra longa: com
 * o `break-words` de antes, o nome sem espaço empurrava o valor para fora do
 * cartão (BUG-1286).
 */
export function TopoDoCartao({ nome, valor }: { nome: ReactNode; valor?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="min-w-0 font-medium wrap-anywhere">{nome}</span>
      {valor !== undefined && <span className="tabular-nums font-semibold whitespace-nowrap">{valor}</span>}
    </div>
  );
}

/**
 * Linha secundária do cartão — o que na tabela seria uma coluna estreita.
 *
 * Em `--fs-ui` (13px) desde 07/10/2026: era o `--fs-micro` (11px), o papel do
 * cabeçalho de tabela, e no celular o vencimento, o nº da nota e a emissão
 * saíam no menor tamanho do app justamente onde não há tabela para ler.
 */
export function InfoDoCartao({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`block text-ui text-fg-muted wrap-anywhere ${className}`}>{children}</span>;
}

/** A faixa de selos e ações no pé do cartão. */
export function PeDoCartao({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 mt-2">{children}</div>;
}
