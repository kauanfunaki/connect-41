# Design system — lista vazia

Regra de 04/12/2026 (Ajustes Gerais 2, ponto 15, MEL-1073). Complementa os
estados de tela de `docs/PLANO-CORRECAO-DESIGN.md`.

## O vazio fica na moldura da lista

- Lista vazia usa o `EmptyState` (`src/components/ui/EmptyState`) **dentro da
  moldura onde a lista estaria**: o `Card` da lista, ou o `CascoDaTabela` quando
  a lista é tabela. Nunca solto na página, sem borda.
- O modelo é o dos Chamados (`src/app/(app)/chamados/page.tsx`):
  `<Card><EmptyState … /></Card>`. Com o `CascoDaTabela`, o vazio vai como filho
  do casco (a barra continua à vista, e é nela que se tira o filtro que
  esvaziou a lista). No celular, o casco com o vazio desenha o cartão em volta
  da barra e dele, como no computador (04/12/2026, BUG-1075: o vazio ficava
  solto embaixo do cartão da barra). O `EmptyState` tem de ser filho direto do
  casco para isso valer.
- O texto diz o que entra na lista e, quando há, o caminho para começar no
  `action` do `EmptyState` (um botão secundário: "Fazer um teste", "Nova
  questão").
- Lista com coluna ao lado (o Feed da Academia, com "Para você"): o vazio fica
  na coluna da lista; a coluna ao lado continua.

## Onde já vale

Chamados, Transferências (no casco) e, na Academia, o Feed e o Hall dos
campeões. O Ranking (média, teste, Evolução e Por setor) e a Administração
(textos e questões) entram no PR do ranking e da administração (MEL-1073).

Em 05/12/2026 (MEL-1083, 2ª rodada do pente fino, com os módulos ligados no
escritório de teste) entraram no cartão os vazios que estavam soltos: Contábil
Core, Painel do DP 2, Emitir NFS-e, Revisão do fechamento e as quatro telas dos
Honorários (`SemVarredura`). O botão do vazio do DP 2 passou a secundário, como
manda o texto acima.
