# Design system — quadro de tarefas (Kanban)

Regras de 04/12/2026 (MEL-1048, "Ajustes Gerais (2)", alternativa A do quadro
compacto, escolhida pelo Kauan). Complementam `docs/PLANO-CORRECAO-DESIGN.md`.

## Exceção: cabeçalho numa linha só (só nesta tela)

Vale **só** para a tela do quadro (`/kanban/[id]`, Lista e Kanban). Nenhuma
outra tela segue: o resto do app continua com o `PageHeader` de sempre
(título, subtítulo e as ações; a busca e a contagem na barra da lista).

- Título, busca, Filtros e ações na **mesma linha**, ainda pelo `PageHeader`
  (o título desce para a linha das ações; as ações vêm no `action`).
- Sem subtítulo: sai o rótulo do espaço ("BPO · Empresas") embaixo do título.
  O selo "Automático" da lista criada pelo sistema vai ao lado do título.
- Sem a contagem de atividades ("12 atividades"): a coluna já tem a pílula com
  o número dela. Com filtro ligado, o "Limpar filtros" diz que há filtro.
- Um traço vertical (`border-l border-border`) separa busca e Filtros do grupo
  Configurar / Nova tarefa.
- A linha toda tem 32px: busca compacta, Filtros, Configurar e Nova tarefa em
  `size="sm"`, sem um botão um degrau acima do outro.
- Quando não cabe (tela estreita), as ações descem para a linha de baixo, como
  em qualquer `PageHeader`, e o traço some no celular.
- Por quê: o quadro é a tela de trabalho que mais precisa de altura (as
  colunas rolam por dentro), e o cabeçalho de três linhas comia uma coluna
  inteira de cartões. Nas outras telas, o subtítulo e a contagem ajudam a ler a
  lista; aqui, a coluna já mostra tudo isso.

## "Configurar" no lugar de botões de ajuste soltos

- "Editar estágios" e "Duplicar" ficam num botão só, **Configurar**
  (`ConfigurarQuadro`), no desenho comum do Configurar (o do Meu dia e o do
  Controle interno): `Button` secundário com `SlidersHorizontal`, `Popover` de
  300px que vira folha no celular, a seção "Quadro" com o rótulo em caixa alta
  e `ItemDoMenu` de duas linhas (ícone, título e uma linha de apoio). Aqui o
  botão é `sm`, a altura da busca na mesma linha.
- Cada item abre a sua janela (`Modal`), montada fora do menu.
- A primária da tela continua sozinha à direita: "Nova tarefa".

## Coluna e cartão compactos

- O pé da coluna é fixo (`ColunaDoQuadro`, prop `rodape`): "Adicionar
  atividade" e "Modelo" ficam à vista mesmo com a lista rolando. "Modelo" abre a
  janela da Nova tarefa já na coluna, com os modelos do setor.
- "Adicionar estágio" é a última coluna, clara e tracejada, como no Trello; o
  nome se escreve ali e grava com Enter.
- Cartão em duas partes: o título (até duas linhas) e **uma** linha com prazo,
  prioridade, subatividades, etiquetas, idade e fotos. Sem a linha da última
  atividade embaixo (ela continua no detalhe da tarefa).
- O prazo do cartão vai em "19/10" (dia e mês em número), e não "19 de out."
  (05/12/2026, MEL-1121): é mais curto e sobra lugar para as etiquetas.
- O "Modelo" do pé da coluna é só o ícone (`IconButton` `sm`), com o nome no
  `aria-label` e na dica (05/12/2026, MEL-1121): o "Adicionar atividade" é a
  ação principal do pé.
- Etiquetas no cartão: no máximo **duas, inteiras**, no espaço que sobra na
  linha (`etiquetasDoCartao`); as outras viram "+N", com os nomes na dica.
  Etiqueta nunca é cortada no meio nem quebra o cartão: se a primeira não cabe
  inteira, só o "+N" aparece; se nem o "+N" cabe (prazo vencido, prioridade e
  subatividades na mesma linha), ele também sai — os nomes seguem no detalhe da
  tarefa (05/12/2026, BUG-1122). A conta desconta a bandeira da prioridade, o
  "⚠" do prazo vencido e o respiro entre as peças.
