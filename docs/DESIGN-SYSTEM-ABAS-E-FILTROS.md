# Design system — abas e filtros

Regras de 02/12/2026 (melhoria-994), de 04/12/2026 (MEL-1069) e de 06/12/2026 (MEL-1143; D8 da varredura, MEL-1083; MEL-1144). Complementam `docs/PLANO-CORRECAO-DESIGN.md`.

O recorte da lista pelo `FiltrosDaTela` (as etiquetas do filtro ligado, o que não é recorte e o que ainda usa o `FilterButton`) está em [DESIGN-SYSTEM-FILTROS-DA-LISTA.md](./DESIGN-SYSTEM-FILTROS-DA-LISTA.md).

## Aba desabilitada e dica por aba

- `Tabs` (`disabled`, `dica`) e `AbasDeLink` (`desabilitada`, `dica`): a aba que existe mas não abre agora fica apagada, sem link, e as setas do teclado a pulam. Diga o motivo na `dica`.
- A `dica` usa a dica do app (`data-dica`: mouse, foco e toque). Serve também para dizer o que a aba mostra, quando o rótulo não basta (as abas das Notificações).
- O nome da fileira para o leitor de tela: `aria-label` na `Tabs` (03/12/2026, melhoria-995) e na `AbasDeLink`. Use quando não há um título logo acima dizendo o que as abas escolhem ("Tipo de mensagem" na caixa de escrever do Atendimento).
- Não monte uma fileira de abas com as peças do `desenhoDaAba` só para ter uma aba desabilitada: use o componente.
- A etapa do `Stepper` segue a mesma regra (09/12/2026, MEL-1287): a que ainda não abre fica à vista, desabilitada, com o motivo na `dica` do `StepDef` — o Importar do Omie por empresa até a prévia. Ver [formulários](./DESIGN-SYSTEM-FORMULARIOS.md).

## Aba no celular

Regra de 04/12/2026 (BUG-1075). A aba não encolhe; a fileira que não cabe rola de lado, com a borda esmaecida do lado em que há mais aba e a aba ativa à vista (`FileiraDeAbas`, nas duas). Detalhes em [responsivo](./DESIGN-SYSTEM-RESPONSIVO.md).

## Recorte de fila é aba, não segmento na barra

Regra de 04/12/2026 (Ajustes Gerais 2, ponto 12, MEL-1069).

- O recorte que troca o que a fila mostra, com a contagem de cada um ("Para o meu setor", "Comigo", "Enviadas"), é aba de fila: `AbasDeLink` com `contagem`, logo abaixo do título, como nos Chamados. A barra da tabela (`CascoDaTabela`) fica com a busca, o Filtros e a contagem.
- Não ponha esses recortes num `SegmentedControl` dentro da barra da tabela (`recortes` do `CascoDaTabela`): ao lado da busca e do Filtros, eles se leem como mais um filtro. As Transferências fizeram isso de 02/12 a 04/12/2026 (melhoria-958) e voltaram às abas.
- O histórico ("Finalizadas", "Histórico") é a última aba. Pode ficar sem contador quando o número só cresce e não diz o que espera alguém.
- Vale também para as pílulas com contagem ao lado da busca ou da lista: viraram abas em 06/12/2026 (D8, MEL-1083) em Configurações › Assinaturas (`?situacao=`) e nas Certidões (`?recorte=`). Cada aba tem o seu ícone e a contagem; a aba vai no endereço.

## Recorte pela faixa de totais quando a tela já tem abas

Regra de 06/12/2026 (D8 da varredura de design, MEL-1083; tema 12 do Ajustes Connect, MEL-1144), nascida no Orquestrador.

- Quando as abas da tela já escolhem outra coisa (no Orquestrador, Robôs, Sites e Apps), o recorte da fila não vira uma segunda fileira de abas nem um segmento na barra: os cartões de situação da `FaixaDeTotais` são o recorte. Clicar em "Offline" mostra só os offline.
- Na `FaixaDeTotais`, o item que recorta leva `href` (o endereço com o recorte, como `?situacao=offline`) e `ativo` (é o recorte de agora). O ligado ganha a borda da marca e `aria-current`, e navega sem recarregar (`LinkSemRecarregar`). Com algum `ativo` na faixa, nenhum cartão sai cheio de cor.
- Volta a todos: o `href` do cartão ligado é o endereço sem o recorte (clicar de novo desliga), o `detalhe` dele diz isso, e a barra mostra "Ver todos" ao lado da contagem.
- Os números que não recortam (no Orquestrador, "Com erro hoje" e "Processados hoje") ficam na mesma faixa, sem `href` nem `ativo`.
- Tela cliente que guarda estado (lista carregada, busca digitada) não remonta por causa do recorte: a `key` da página ignora o parâmetro do recorte (`chaveDaTelaDoOps`), e a tela lê o recorte do endereço a cada navegação.
- A contagem fica à vista nos próprios cartões, que é o que a regra da aba de fila pede.

### Resumo acima das abas, com alertas que filtram (08/12/2026, BUG-1200)

Escolha E1 = A do Kauan na página de opções do estoque, nascida no Estoque do cliente (`/estoque-do-omie`, `components/omie/estoque/ResumoDoEstoque.tsx`).

- Quando os números valem para a tela inteira, e não para uma aba, a `FaixaDeTotais` fica **acima das abas**, e não dentro da primeira: antes ela sumia ao trocar de aba. Os números são do todo (no estoque, de todos os locais), mesmo com um filtro ligado embaixo.
- O cartão de alerta ("Abaixo do mínimo", "Saldo negativo") é atalho para o filtro da aba que lista (`href` + `ativo`, a regra acima), com o `detalhe` "Ver os 12 ›"; ligado, "mostrando só estes · clique para ver todos". Com zero, sem `href` e sem cor.
- Logo abaixo, a faixa **"Pedem atenção"**: o rótulo em caixa alta (`c41-rotulo`) e um link por alerta com produto, no desenho do `Selo` do tom ("12 abaixo do mínimo ›"), que vai para o mesmo filtro. Entra ali o alerta que não tem cartão (o pedido de venda maior que o saldo). Sem alerta, a faixa não aparece.
- A tabela da aba mostra o mesmo alerta numa coluna **Situação**, em selos (Negativo em vermelho, Abaixo do mínimo e Pedido maior que o saldo em âmbar, Ok em verde só ali), e o filtro é campo do painel do `FiltrosDaTela` (Situação, Saldo), com a contagem de cada opção — não um "Recorte" solto.
- A aba que começa por uma escolha (Movimentos: qual produto) abre com a busca à vista ("Qual produto?") e os itens de alerta como atalho embaixo dela.
- A Produção (`/producao`, `components/omie/producao/ResumoDaProducao.tsx`, 08/12/2026, FUN-1227) segue o mesmo desenho: os cartões são as etapas do quadro do Omie (Abertas, Em produção, Concluídas) e o "Falta comprar", cada um atalho para o recorte da aba que lista; a faixa "Pedem atenção" leva às ordens atrasadas, à matéria-prima faltando, às ordens sem estrutura e à matéria-prima fora do estoque lido, mesmo quando o recorte é de outra aba.
- As Notas a receber (`/notas-a-receber`, `components/omie/compras/ResumoDasNotas.tsx`, 08/12/2026, módulo 5 do plano do BPO) também: um cartão por etapa da fila a conferir (as colunas do Recebimento de NF-e do Omie, "Etapa 40", com quantas notas e quanto somam) e o das concluídas dos últimos 30 dias; a faixa "Pedem atenção" leva à conta em dobro (em vermelho, com a situação "Todas", porque a nota concluída também pode estar em dobro), ao item sem produto do Omie e à nota parada na fila. Sem abas: a situação (A conferir, o padrão; Concluídas; Devolvidas; Canceladas; Todas) fica nas abas do topo do painel do Filtros, e a etapa e o alerta são campos do painel.

## Seletor da lista é aba no topo do cartão

Regra de 06/12/2026 (Ajustes Connect, ponto 10, alternativa A, MEL-1143), nascida no Ranking e no Feed da Academia.

- O seletor que troca o que uma lista ou um painel mostra, quando a tela já tem a fileira de abas da página em cima ("Ranking do mês / Evolução / Por setor"; "Todos / Conquistas / Metas batidas / Recordes"), vai em abas no topo do cartão da lista: `ui/CartaoComAbas` (as `AbasDeLink` dentro do `Card`, com o conteúdo embaixo).
- Não ponha esse seletor num `SegmentedControl` solto entre as abas da página e a lista: ali ele se lê como mais um filtro ou como uma segunda fileira de abas de página. O topo fica com o botão Filtros e o que configura a tela.
- Toda aba com ícone, como nas `AbasDeLink`. Recorte com número leva a `contagem` (a dos 30 dias, no Feed), como os recortes de fila.
- A aba que não vale no recorte de agora fica desabilitada, com o motivo na `dica` (no Ranking, Evolução e Por setor na Média geral), em vez de sumir.
- O que vai dentro não leva outro `Card` em volta: o vazio é o `EmptyState` direto, porque o cartão das abas já é a moldura da lista.
- Recorte de fila com contagem logo abaixo do título da página continua sendo a regra acima (`AbasDeLink` na página, como nos Chamados). O `CartaoComAbas` é para o seletor de uma parte da tela, quando a página já tem as suas abas.
- Quando os painéis já vêm prontos do servidor e trocar não deve refazer a página, o seletor é a `Tabs` (no cliente) no topo do `Card`, com `aria-label` na fileira e o `tabpanel` embaixo. O `CartaoComAbas` navega e fica para o recorte que vai no endereço.
- Partes de um cadastro na ficha não são abas dentro do cartão: a segunda fileira de abas mudava a altura do cartão a cada troca e parecia outra navegação da página. O cadastro da empresa na Visão geral (Cadastro, Contato, Fiscal e CRM) foi da `Tabs` (07/12/2026) para blocos recolhíveis com o resumo na linha (09/12/2026, MEL-1283) — ver [recolhível](./DESIGN-SYSTEM-RECOLHIVEL.md).

## Filtro com valor padrão

- `FiltrosDaTela`, campo com `padrao: "<valor>"`: a opção com esse valor é o "sem filtro". A lista fica na ordem natural das opções ("Dia, Semana, Mês, Ano"), e não com o vazio primeiro; escolher o padrão tira o parâmetro da URL.
- O padrão escrito à mão na URL (`?dias=30`, quando 30 é o padrão) não conta como filtro ligado: sem etiqueta com "×" e sem número no botão "Filtros".
- Sem `padrao`, vale o de sempre: o `vazioLabel` ("Todos", "Em aberto") vem primeiro.

## Etiquetas com teto e a pílula do filtro salvo

Regra de 04/12/2026 (MEL-1050, alternativa C dos Ajustes Gerais 2), nascida na lista do Controle interno.

- `FiltrosDaTela` com `maximoDeEtiquetas`: as primeiras etiquetas ficam à vista e o resto vai num "+N" (borda tracejada), que abre a lista delas, cada uma com o "×". A barra passa a ter tamanho máximo, com qualquer número de filtros. Sem a prop, todas à vista, como antes.
- A lista do "+N" e da pílula é a `LinhasDosFiltros`: rótulo em caixa alta, o valor e o "×"; o padrão à vista (`sempreVisivel`) aparece como "Padrão", sem "×".
- `aoLado` pode ser função: recebe o recorte de agora (`RecorteDaBarra`: etiquetas, query visível, `tirar`, `tirarTodos`). Com `recolherEtiquetas(query)`, as etiquetas saem da barra quando o botão ao lado já as mostra.
- Filtro salvo aplicado (`FiltrosSalvos` com o recorte): vira uma pílula com o nome dele, "· N filtros" e o "×" que tira todos; aberta, lista os filtros do salvo, cada um com o "×", e leva à lista dos salvos. O nome que a pessoa deu diz mais que três etiquetas.
- Funções não passam do servidor para o cliente: a tela monta um componente cliente que liga as props (`FiltrosDosItens` no Controle interno).

## O botão "Configurar"

Regra de 04/12/2026 (MEL-1050), no desenho do Configurar do Meu dia (`ConfigurarTarefasButton`, que saiu em 09/12/2026, MEL-1282: o Meu dia ficou só com o "Personalizar"). Vale para o Controle interno (`ConfigurarControle`, hoje o modelo do desenho) e para o Configurar do Kanban das tarefas.

- O que configura a tela e não filtra a lista (a visão Lista/Kanban, a ligação com a IA, editar estágios) fica num botão "Configurar" no topo, e não na barra da lista. A barra fica com a busca, os filtros, o Exportar e a contagem.
- Gatilho: `Button` secundário, ícone `SlidersHorizontal` e o texto "Configurar", com `aria-expanded`. Painel: `Popover` (`align="right"`, 300 px, `folhaNoCelular`).
- No painel, uma seção por assunto, com o rótulo em caixa alta (`c41-rotulo`), como o painel do Filtros; da segunda em diante, uma linha em cima.
- Exceção (06/12/2026, MEL-1136): quando o que se configura é uma tela inteira, o "Configurar" é um link para uma tela de configurações com abas, e não o `Popover`. É o caso do topo do Quadro de tarefas do setor ([DESIGN-SYSTEM-QUADRO.md](./DESIGN-SYSTEM-QUADRO.md), "Configurações do Quadro").
- Escolha de visão: `SegmentedControl` com `href`, que fecha o painel ao navegar. Ação que abre outra coisa (janela, painel): `ItemDoMenu` com ícone e `descricao`; o painel fecha antes de abrir.

## Configuração com várias seções é aba, não bloco empilhado

Regra de 07/12/2026 (Notion 07/12, pontos 33, 4 e 3; escolha A do tema 12, MEL-1210), nascida em Setores e módulos.

- A configuração de um registro com várias seções (o setor: módulos, menu, regras, agenda) vai em `AbasDeLink` com `&aba=` no endereço, logo abaixo do cartão do registro. Só a aba aberta é montada. Eram seis blocos empilhados, uns recolhíveis, que empurravam os outros e deixavam espaço em branco no fim da página.
- A aba conta o que importa (`contagem`: "Módulos" com os ligados), e a primeira é o padrão, sem `&aba=` no endereço. Trocar de registro na lista ao lado mantém a aba.
- O que é do registro inteiro sobe para o cartão dele: em Setores, as pessoas viraram avatares ao lado do nome e do "Editar setor" (até 5 e o "+N"), com os nomes na dica e o link para Usuários.
- Dentro da aba, a seção é cartão aberto, não recolhível. Duas seções independentes (a Agenda do setor e o Horário da Agenda) ficam lado a lado a partir de `xl`, com `items-start`.
- Lista de regras curta: uma linha por regra (ícone num quadrado de tinta, título, "?" com a explicação, controle à direita) e, embaixo do título, o que a regra lista. A explicação que ficava à vista vai para o "?".
- Link para dentro de uma aba leva a aba no endereço (`/admin/setores?aba=agenda#horario-da-agenda`).

## A mesma configuração para mais de um escopo: seletor no cabeçalho

Regra de 08/12/2026 (decisão 2.4 do Kauan, MEL-1211), nascida em Configurações › Atendimento, que tem um número do escritório e um do Recrutamento com configurações separadas.

- Quando as mesmas abas valem para escopos diferentes (o canal), o escopo é um `SegmentedControl` com `href` e `tone="brand"` no `action` do `PageHeader` ("Escritório | Recrutamento", com ícone), e vai no endereço (`?canal=recrutamento`); o padrão não leva o parâmetro. Trocar de escopo mantém a aba; trocar de aba mantém o escopo.
- As abas são as mesmas nos dois escopos, no mesmo desenho. A aba que não vale num escopo muda de nome para o que ela é lá, em vez de sumir (no Recrutamento, "Equipe e setores" vira "Transbordo", leitura de para quem a conversa vai). O que é igual para os dois (a aba Canais, com os dois números) não muda com o seletor.
- Não ponha esse seletor entre as abas e o conteúdo, nem como segunda fileira de abas: ele escolhe de quem é a tela inteira, não um recorte da lista.

## Perguntas diferentes da mesma lista são abas, com a contagem no lugar dos cartões

Regra de 08/12/2026 (Notion 07/12, pontos 13 e 24, escolha A do tema 3, MEL-1112), nascida na Auditoria.

- Quando uma lista responde a perguntas diferentes ("o que foi feito?" e "quem entrou e de onde?"), cada pergunta é uma aba (`AbasDeLink` com `?aba=`), e cada aba tem as colunas que importam para ela. Na Auditoria: Atividade (Quando, Pessoa com o avatar, "O que fez" com o selo do tipo), Acessos (Quando, Pessoa, Entrou/Saiu/Recusada, IP, Navegador) e Exclusões, um recorte da Atividade.
- Os cartões de número do topo que só contavam essas partes viram a `contagem` das abas. A contagem é o que a aba mostra ao abrir: o período, a pessoa e a busca de agora, sem os filtros de cada aba. O número que não é de aba vai para o filtro que o mostra ("Só recusadas · 6" nos Acessos).
- Trocar de aba leva o que vale para todas (pessoa, período, busca) e deixa os filtros que são de uma aba só (tipo, resultado, área). O painel de Filtros de cada aba só tem os seletores que fazem sentido nela; o tipo que virou aba sai do filtro "Tipo de evento".
- O detalhe técnico (IP, navegador, origem, o registro completo) sai das colunas da aba que não é técnica e fica no painel ao lado, que a linha inteira abre.
- Link antigo para o recorte (`?tipo=acesso`) abre a aba dele.

## Tela que todos do módulo veem e só quem pode ajusta

Regra de 08/12/2026 (Notion 07/12, ponto 17, escolha B do tema 18, MEL-1194), nascida na Ceci, que juntou o acompanhamento da IA e a antiga Configurações › Inteligência artificial em abas.

- Quem abre a tela é o módulo do setor. Os ajustes seguem com o papel que já tinham (a action confere; a tela só esconde): para quem não ajusta, o interruptor fica travado na situação de agora, o "Configurar" vira "Ver" e abre o painel sem o formulário, e a caixa de marcar fica travada com a frase de quem muda ("Só o Administrador ou o Super Admin…").
- O que sai das Configurações deixa lá só o que é configuração rara (a chave, em Integrações), com o atalho para a tela nova ("Abrir a Ceci"), e o endereço antigo redireciona para a aba correspondente.

## O segmento não é aba (18/12/2026, decisão 4, MEL-1473)

Na auditoria dos componentes de 18/12/2026 o Kauan escolheu a opção A: **aba
é `AbasDeLink`** (por endereço) **ou `Tabs`** (no lugar), as duas desenhadas
pela `FileiraDeAbas`; no cartão da lista, o `CartaoComAbas`. O
`SegmentedControl` fica para o que não é aba:

- trocar a **visão** do mesmo conteúdo (Lista/Quadro, Dia/Semana/Mês);
- o **escopo** da mesma configuração no cabeçalho (seção "A mesma configuração
  para mais de um escopo");
- gravar um valor num formulário (o destino de um documento, a prioridade).

Não é segmento: o recorte de fila (seção "Recorte de fila é aba") e as partes
de uma tela que mostram conteúdo diferente cada uma (um `role="tabpanel"`).
A guarda (`segmento-como-aba`) pega o que dá para afirmar pelo texto: o
`SegmentedControl` nos `recortes` do `CascoDaTabela` e o segmento num arquivo
com `role="tabpanel"` e nenhuma aba. O legado de 18/12 ficou congelado (3, os
recortes do Contábil Core e da classificação do SPED). O segmento por
endereço (`href`) não conta: é como o escopo e a visão se escrevem.

## Menu e painel suspenso são o Popover: o Dropdown saiu (18/12/2026, decisão 2, MEL-1473)

Na auditoria dos componentes de 18/12/2026 o Kauan escolheu a opção A: fica
só o `Popover`. As duas peças abriam o mesmo painel suspenso, com o mesmo
fechar por fora e por Esc.

- Menu de ações: `Popover` com `ItemDoMenu` (ícone, `descricao`, `danger`).
- O "⋯" da linha ou da ficha: `MenuDeMaisAcoes`.
- Painel novo parte do painel do `FilterButton`: rótulo em caixa alta e um
  seletor por filtro.

O `ui/Dropdown` fica marcado `@deprecated`. A guarda (`dropdown-obsoleto`)
conta cada `<Dropdown>` fora de `ui/` e `shared/`: o legado de 18/12 ficou
congelado (28 em 14 arquivos) e só baixa. As peças de `ui/` e `shared/` que o
usam por dentro (`FilterButton`, `BotaoDeExportar`, `PilulasDeData`,
`QuickCreateMenu`) trocam pelo `Popover` em PR próprio, sem mudar quem as usa.
