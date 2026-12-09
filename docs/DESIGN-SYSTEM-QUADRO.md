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
  (`ConfigurarQuadro`), no desenho comum do Configurar (o do Controle
  interno; o do Meu dia saiu em 09/12/2026, MEL-1282): `Button` secundário com `SlidersHorizontal`, `Popover` de
  300px que vira folha no celular, a seção "Quadro" com o rótulo em caixa alta
  e `ItemDoMenu` de duas linhas (ícone, título e uma linha de apoio). Aqui o
  botão é `sm`, a altura da busca na mesma linha.
- Cada item abre a sua janela (`Modal`), montada fora do menu.
- A primária da tela continua sozinha à direita: "Nova tarefa".

## Coluna e cartão compactos

- O pé da coluna é fixo (`ColunaDoQuadro`, prop `rodape`): "Adicionar
  atividade" e "Modelo" ficam à vista mesmo com a lista rolando. "Modelo" abre a
  janela da Nova tarefa já na coluna, com os modelos do setor.
- "+ Adicionar atividade" fica **à esquerda** do pé e abre a **mesma janela do
  "+ Nova tarefa"** do topo, já com a situação da coluna
  (`BotaoNovaTarefaNaColuna`, 07/12/2026, Notion 07/12, ponto 1). O "Modelo"
  vai na ponta direita. O campo em linha (`NovaTarefaEmLinha`) ficou para a
  visão Lista e para o quadro sem o contexto da Nova tarefa.
- "Adicionar estágio" é a última coluna, clara e tracejada, como no Trello; o
  nome se escreve ali e grava com Enter.
- Cartão em duas partes: o título (até duas linhas) e **uma** linha com prazo,
  prioridade, etiquetas e fotos. Sem a linha da última atividade embaixo (ela
  continua no detalhe da tarefa).
- Só o que pede atenção (06/12/2026, MEL-1134, alternativa B do cartão,
  escolhida pelo Kauan): o "1/2" das subatividades e o "57d" sem rótulo saíram
  da linha, porque ninguém sabia o que eram.
  - As subatividades viram uma barra fina no pé do cartão (`BarraDeProgresso`,
    `espessura="fina"`), com "1 de 2 subatividades concluídas" na dica e no
    leitor de tela. Sem subatividade, sem barra.
  - Os dias na coluna só aparecem a partir de **14 dias**
    (`DIAS_PARA_CARTAO_PARADO`, `lib/kanban/cartaoParado.ts`). Abaixo de
    14 dias, nada. Na coluna de conclusão o cartão está pronto, não parado: o
    aviso nunca aparece lá.
  - **Tempo parado é texto, não selo** (08/12/2026, Notion 07/12, ponto 31,
    tema 10A, MEL-1208): "53 dias parada", com o relógio (`Clock`) antes, **sem fundo nem
    borda**, na **última linha** do cartão (antes da barra das
    subatividades), em `text-kanban-meta` e na cor de atenção
    (`text-warning-fg`). Alerta é texto com ícone; pílula colorida é
    etiqueta. Antes era um `Selo` (âmbar e, por um dia, cinza) logo abaixo do
    título, e uma etiqueta mostarda ("Fase 6 - Validação") ficava igual a ele.
    As etiquetas seguem com a cor delas.
  - O selo "Automático · Processo nº" fica sozinho na linha embaixo do título.
- **Uma letra só nos detalhes do cartão** (07/12/2026, Notion 07/12, ponto
  31): prazo, prioridade, etiquetas, "+N", o selo "Automático · Processo nº"
  e o tempo parado em `text-kanban-meta` (12px) e peso médio, pílulas na
  mesma altura. Eram 11, 12 e 13px, em três pesos. Nos componentes, pelo
  `tamanho="cartao"` de `Selo`, `EtiquetaColorida`, `Prioridade` e
  `SeloAutomatico`; a ênfase fica na cor (prazo vencido em vermelho, Alta e
  Urgente na cor do nível), não no negrito. Fora do cartão, os tamanhos de
  sempre.
- O prazo do cartão vai em "19/10" (dia e mês em número), e não "19 de out."
  (05/12/2026, MEL-1121): é mais curto e sobra lugar para as etiquetas.
- O "Modelo" do pé da coluna é só o ícone (`IconButton` `sm`), com o nome no
  `aria-label` e na dica (05/12/2026, MEL-1121): o "Adicionar atividade" é a
  ação principal do pé.
- Etiquetas no cartão: no máximo **duas, inteiras**, no espaço que sobra na
  linha (`etiquetasDoCartao`); as outras viram "+N", com os nomes na dica.
  Etiqueta nunca é cortada no meio nem quebra o cartão: se a primeira não cabe
  inteira, só o "+N" aparece; se nem o "+N" cabe (prazo vencido e prioridade
  na mesma linha), ele também sai — os nomes seguem no detalhe da tarefa
  (05/12/2026, BUG-1122). A conta desconta a bandeira da prioridade, o "⚠" do
  prazo vencido e o respiro entre as peças. Desde 06/12 (MEL-1134) as
  subatividades não contam: estão na barra do pé.

## Campos do detalhe da tarefa

Regra de 07/12/2026 (Notion 07/12, ponto 12): os Campos voltam ao desenho de
antes da faixa horizontal do MEL-1049 (04/12). Substitui a regra de 06/12
(MEL-1135, Campos sem moldura acima das duas colunas), que o Kauan não quis.

- Os Campos ficam na **vertical**: uma linha por campo, nome à esquerda e valor
  à direita (`TaskFieldsPanel`, que tem só esse desenho).
- A seção Campos é a **primeira caixa da coluna da esquerda**, na caixa branca
  das outras seções (`DetailSection` → `BlocoRecolhivel`), logo acima da
  Descrição. Não há mais seção sem moldura (a `variante="solta"` saiu).
- Continua recolhível; fechada, diz situação, prazo, responsáveis e prioridade
  na linha (o resumo que entrou com o MEL-1049 ficou). Como as outras seções
  com conteúdo, abre aberta (02/12/2026, melhoria-988), e o navegador lembra a
  escolha por tarefa.

## Disposição do detalhe da tarefa

Regra de 07/12/2026 (Notion 07/12, ponto 2).

- O título fica **perto** dos Campos: o `PageHeader` do detalhe é `colado`
  (16px até o conteúdo, e não 28px) e a linha de meta só existe quando tem
  ficha, solicitação, processo ou capa para mostrar.
- "Comentários e atividade" fica **parada** enquanto a coluna da esquerda rola
  ou abre seções. Os Campos estão dentro da coluna da esquerda: abrir não
  empurra mais os comentários para baixo.
  - Na janela da tarefa (`KanbanItemModal`), cada coluna rola por dentro, como
    antes.
  - Na página da tarefa, no computador, a caixa acompanha a rolagem
    (`sticky`), com teto na altura da tela (`--c41-teto-dos-comentarios`); o
    feed rola por dentro. A altura das duas colunas é a da coluna da esquerda
    (a caixa dos comentários tem `contain-size` e no mínimo 400px): um feed
    comprido não estica a página.
- No celular nada muda: as seções e, embaixo delas, os comentários.

## Configurações do Quadro

Regra de 06/12/2026 (MEL-1136, alternativa A, escolhida pelo Kauan).

- O topo do Quadro de tarefas do setor tem três botões: "+ Criar",
  "Configurar" e "+ Novo espaço". "Visão dos quadros", "Abertura automática" e
  "Tags" deixaram de ser botões soltos.
- Aqui o "Configurar" é um **link** (`Button` secundário com
  `SlidersHorizontal`) para a tela "Configurações do Quadro", e não o `Popover`
  do Configurar de dentro do quadro: a Abertura automática já era uma página
  inteira e não cabe num painel de 300px. Só quem coordena o setor vê o botão.
- A tela tem a trilha "Quadro de tarefas · Setor / Configurações", o título e
  as abas por link (`CabecalhoDasConfiguracoesDoQuadro`, sobre o
  `AbasDeLink`): **Visão** (`/setor/[code]/configuracoes`), **Abertura
  automática** e **Tags**, estas duas no endereço que já tinham. Abertura
  automática e Tags trazem o número no contador da aba (gatilhos e tags do
  setor).
- A Visão (Lista ou Kanban para todos os quadros do setor) fica à vista na aba,
  no desenho do painel do Filtros: rótulo em caixa alta e o `SegmentedControl`,
  gravando na hora.
- Quem só vê o setor ainda abre a Abertura automática; para essa pessoa, Visão
  e Tags ficam apagadas, com "Só quem coordena o setor muda." na dica.

## Abertura automática

Regra de 06/12/2026 (MEL-1137, alternativa A, escolhida pelo Kauan, com a
observação dele sobre a Ceci).

- O quadro se escolhe num seletor com busca no alto (`SearchableSelect`, que
  troca o `?quadro=`), com o selo de quantos gatilhos ele tem e "Abrir quadro".
  Não há mais lista de quadros à esquerda: com muitos quadros, ela empurrava os
  gatilhos para baixo. Os gatilhos ocupam a largura toda.
- As colunas do quadro ficam numa faixa logo abaixo do seletor, cada uma com a
  bolinha da cor dela. "Editar colunas" abre o `EditPipelineStagesModal`, a
  mesma janela do "Editar estágios" do quadro.
- "A Ceci sugere" é um `BlocoRecolhivel` **fechado**, com "N sugestões" na
  linha. Aberto, cada sugestão diz por que foi sugerida e tem "Criar gatilho",
  que preenche o formulário do novo gatilho. **Não há campo de conversa na
  seção**: "Conversar com a Ceci" abre o chat do canto inferior direito
  (`pedirParaAbrirCeci`) e só aparece para quem tem o chat. A sugestão é uma
  regra sobre o que o quadro abre à mão (`lib/kanban/sugestoesDeGatilho.ts`),
  sem chamada à IA.
- "Novo gatilho" abre **dentro da seção** (era um painel de 300px), com
  `SegmentedControl` "Quando algo acontece" ou "Numa data" e os campos em grade
  pelo `CampoForm`. "Numa data" mostra as próximas datas ("Próximas: 10/12
  (qui), 11/01 (seg)") antes de gravar. O ajuste de fim de semana fica travado
  (com o motivo no cadeado) quando a regra já é um dia útil.
- O gatilho por data aparece na lista com o calendário: "Todo dia 10 ·
  Conciliação bancária — {mês}" e, embaixo, o ajuste, a coluna, o responsável e
  quantas tarefas abriu.
- As outras origens viram uma linha cada: `BlocoRecolhivel` fechado (fundo
  `bg-surface shadow-xs`, como cartão na página), com o ícone, o nome, a
  situação no `Selo` e o caminho ("Configurar os assuntos →") à direita. O que a
  origem faz e o detalhe ficam dentro do bloco.
