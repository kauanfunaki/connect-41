# Design system do Connect — por onde começar

Índice do padrão visual do Connect e o procedimento para mantê-lo. Escrito em
03/12/2026, depois da Fase 8 dos Ajustes Gerais (varredura de padrão).

**A regra de ouro: o código manda.** O padrão é o que está nos componentes de
`src/components/ui` e `src/components/shared` e nos tokens de
`src/app/globals.css`. Os documentos abaixo explicam as decisões. O design
system no Claude espelha o código, não o contrário. Tela nova usa o componente
e não redesenha a peça.

## 1. Onde está o padrão

### Tokens (`src/app/globals.css`)

| O quê | Tokens | Observação |
|---|---|---|
| Texto | `text-micro` … `text-display` (`text-ui`, `text-body`, `text-label`, `text-input`, `text-section`, `text-title`, `text-metric`…) | Use o papel, nunca `text-[13px]` nem `text-sm` solto. Escala da Etapa 1 do plano de correção. |
| Cor | `--color-fg`, `-fg-secondary`, `-fg-muted`, `-surface`, `-border`, `-success`, `-warning`, `-danger` (com `-bg`, `-fg`, `-solid`) | Cor funcional sempre por token, e nunca como a única informação. |
| Letra vermelha sobre a tinta vermelha | `--color-danger-fg` (`text-danger-fg`) | Como o `text-success-fg` e o `text-warning-fg`: o texto sobre `bg-danger/NN` ou `bg-danger-bg` (05/12/2026, MEL-1083). Fundo, borda e ponto seguem no `--color-danger`. No escuro, o `text-danger` sobre a superfície também usa o tom de letra (`--text-color-danger`, 07/12/2026, BUG-1113). Ver [acessibilidade](./DESIGN-SYSTEM-ACESSIBILIDADE.md). |
| Letra azul sobre a tinta da marca | `--color-brand-fg` (`text-brand-fg`) | As iniciais do avatar sobre o `brand-subtle` (04/12/2026, MEL-1068): brand-700 no claro, brand-200 no escuro, AA também sobre o `surface-hover`. |
| Cor do setor | `--c41-setor` | Posta pelo `AppShell`; fora de setor e no portal é o azul 41. |
| Cor da área de uso | `--c41-grupo-<área>` (com `-fg`, `-solid`, `-solid-fim`), lida pelo `data-grupo="<área>"` | Oito áreas, como os módulos do Omie: Finanças, Notas e impostos, Compras e estoque, Pessoas, Recrutamento, Processos e licenças, Clientes e atendimento e Escritório. A área marca o lugar (item do menu, aba, título e a página `/area/<área>`). A lista e as cores de fábrica moram em `lib/aparencia/cores.ts`, e o `globals.css` repete os valores (o teste confere); a tela entra na área por `GRUPO_DO_MODULO`. Compras e estoque é de 06/12/2026 (MEL-1150), com o violeta provisório. |
| Tela em teste | `--color-teste` (`text-teste`, `bg-teste/10`), `--color-teste-bg` | Só para "em teste" (04/12/2026, FUN-1038): a faixa no alto da tela (`Aviso tom="teste"`), o selo (`Selo tom="teste"`) e o frasco do menu. Não é cor de setor nem de situação. |
| Folhinha | `--c41-folhinha-papel` (`bg-folhinha-papel`), `--c41-folhinha-tinta` (`text-folhinha-tinta`) | Papel branco e número escuro **nos dois temas** (04/12/2026, FUN-1066). Só a folhinha e o símbolo na abertura do dia. |
| Ilustrações do dia | `--c41-ilustracao-amarelo`, `-laranja`, `-vermelho`, `-verde`, `-rosa`, `-gelo` | Só as cenas SVG da abertura do dia, iguais nos dois temas; decorativas, nunca cor de situação. |
| Camada da abertura | `--c41-z-abertura` (60) | A abertura do dia, acima da lateral e do topo (z-50). |
| Texto miúdo de apoio | `text-meta` (12px sobre 16px de linha) | A data, o autor, a meta da linha (18/12/2026, MEL-1473, lote 3). O único papel com altura de linha própria; o `text-fs-2` que já existe troca por tela no lote 7. Selo segue em `text-badge`. Ver [plano de correção](./PLANO-CORRECAO-DESIGN.md), Etapa 1. |
| Raio | `--radius-sm` (6px), `-md` (10px), `-lg` (16px) | |
| Sombra | `--c41-shadow-xs`, `-sm`, `-md`, `-lg` | Cartão e tabela usam `xs`; painel usa `lg`. |
| Anel de foco | `shadow-foco` (`--shadow-foco`) | O estado Focus do campo (`focus-within:shadow-foco`), no lugar do `shadow-[0_0_0_3px_var(--c41-focus-ring)]` (18/12/2026, MEL-1473, lote 3). Não é degrau de elevação. |
| Sobre imagem e véu | `--color-sobre-midia` (`text-sobre-midia`), `--color-veu` (`bg-veu/80`) | Texto e ícone sobre foto, vídeo ou véu, e o fundo escuro do visualizador e da sobreposição; iguais nos dois temas (18/12/2026, MEL-1473, lote 3). Os `text-white` e `bg-black/…` que já existem trocam no lote 7. |

Identidade: Perímetro polido (decisão de 30/09) — azul 41, IBM Plex e Space
Grotesk, logo e cores de setor. Sem identidade nova.

### Componentes

- **`src/components/ui/`** — as peças: `Button`, `IconButton`, `Card`,
  `PageHeader`, `CampoForm`, `Input`, `Select`, `Textarea`, `CampoData`,
  `CampoDeBusca`, `CampoTelefone`, `FormFooter`, `RodapeDaJanela` (o rodapé da janela que não é formulário, 17/12/2026, MEL-1404), `FormSection`, `Modal`, `SlideOver`,
  `PainelFlutuante`, `Tabs`, `AbasDeLink` (as duas na `FileiraDeAbas`),
  `CartaoComAbas` (as `AbasDeLink` no topo do cartão da lista),
  `FilterButton`, `SegmentedControl`,
  `EmptyState`, `VazioDeSecao`, `Carregando` (a frase "Carregando…" com `role="status"`, na linha ou em bloco com o giro, 18/12/2026, MEL-1473), `Selo` (situação com `tom`, categoria com
  `ponto`; o `Badge` saiu em 18/12/2026), `Toast`, `ConfirmDialog`, `BlocoRecolhivel`,
  `FaixaDeTotais`, `MetricCard`, `TiraDeDias` (os últimos dias de uma rotina
  diária, 09/12/2026, FUN-1296; na tela, a `FaixaDaTira` centralizada,
  10/12/2026, BUG-1321), `PassosNumerados` (o roteiro que a pessoa segue fora
  da tela, 10/12/2026, BUG-1321), `SecaoDaTela` (a seção com título da tela
  de detalhe ou de configuração; com o "?" em `ajuda` e sem a moldura em
  `semCartao`, 18/12/2026, MEL-1473) e `ParesRotuloValor` (os dados de um registro
  em pares, ao lado ou em grade), 10/12/2026, MEL-1322 — desde 18/12/2026
  (MEL-1473) também o par das fichas, no lugar do `InfoRow` (`leitura`,
  `vazio="—"`, `colunas`; `mono`, `href` e `className` no par), `CampoComMascara`
  (CPF, CNPJ, dinheiro… com máscara; veio do DP em 18/12/2026), `BotaoDaDica`, `MenuDeMaisAcoes`, `Stepper`
  (a etapa desabilitada com o motivo na `dica`, 09/12/2026, MEL-1287),
  `EtiquetaRemovivel`,
  `EtapasNumeradas`, `Prioridade` e `SelectDePrioridade`, `ValorComTrocar` (o valor
  que o Connect deduz, com o "trocar") e `GradeEditavel` (faixas em grade, colar do
  Excel), 09/12/2026, MEL-1280 (respiro entre as células e largura da janela,
  15/12/2026, MEL-1349), `BarraDeProgresso`
  (quanto de um todo já foi feito; trilha na cor da borda, 06/12/2026,
  MEL-1134; `textoDoValor` quando o todo não é contagem, e a `BarraAndando`,
  o trecho que corre para o que não tem fim conhecido, 08/12/2026, BUG-1200), `LinhaDeAjuste` (o item de lista que liga e desliga, com o campo
  embaixo) e as demais da pasta.
- **`src/components/shared/`** — o que monta tela: `PageContainer`,
  `CascoDaTabela`, `ListaComTitulo`, `ListaResponsiva` (com `TabelaPadrao`, `TextoDaCelula` e
  `CabecalhoDeAcoes`), `FiltrosDaTela`,
  `FiltroDeColunas`, `Pagination` (pelo endereço com `buildHref` ou na
  memória com `aoMudar`, 18/12/2026, MEL-1473), `TabelaDeDados` (a tabela
  "colunas + linhas" de dado lido, com busca, páginas ou "Mostrar mais", no
  casco; 18/12/2026, MEL-1473), `BulkActionBar`, `AcoesDeLinha`,
  `JanelaDeCadastro` (o cadastro pelo botão ou pelo endereço, ao lado ou no
  centro; o `PainelDeCadastro` do admin entrou nela em 18/12/2026, MEL-1473),
  `FiltroDaEmpresa` (a faixa "Trabalhando em", veio de `empresas/` em
  18/12/2026), `IconeDoArquivo` (o ícone do arquivo pelo tipo, numa cor por
  tipo: PDF `danger`, planilha `success`, imagem `brand`, XML e código
  `warning`, texto e Word `fg-secondary`, o resto `fg-muted`; em ícone ou em
  etiqueta; as quatro cópias saíram em 18/12/2026, MEL-1473), `EscolhaComBusca` e `EscolhaMultipla` (07/12/2026),
  `CampoDeEmpresa` (todo campo de empresa em formulário) e `EmpresaNaCelula`
  (a empresa numa coluna de outra lista), 08/12/2026,
  `CartaoDaPessoa` (o nome ou a foto de um colega que abre o cartão de
  perfil, 08/12/2026, FUN-1193), `PessoasEmpilhadas` (mais de uma pessoa
  numa linha: avatares empilhados e os nomes escritos, 09/12/2026, MEL-1283),
  `CodigoParaCopiar` (a linha digitável, o PIX copia e cola, 08/12/2026,
  FUN-1263),
  `FocoNoCampo` (o foco no campo que o endereço pede, `?campo=`, 15/12/2026,
  MEL-1349),
  `ListPageSkeleton`, `Breadcrumb`, `BotaoDeExportar`,
  `ModoApresentacao`, `Folhinha`, `PrazoDaLinha` e as peças de conversa
  (`PecasDaConversa`, `AreaDaConversa`, `CompositorDaConversa`,
  `TelaDeConversa`).
- **`src/components/shell/`** — o casco do app (`AppShell`, `NavLink`,
  `GlobalSearch`, `NotificationBell`). Mexer aqui muda todas as telas.

### Regras escritas

| Documento | Cobre |
|---|---|
| [DESIGN-SYSTEM-RECEITAS.md](./DESIGN-SYSTEM-RECEITAS.md) | **Comece por aqui ao montar uma tela** (10/12/2026, MEL-1322). São cinco moldes tirados das telas que já estão no padrão: Lista, Detalhe ou configuração em seções (`SecaoDaTela`, `ParesRotuloValor`), Passo a passo com comando, Painel com faixa de totais e tira, e Abas. Cada um traz quando usar, o esqueleto em JSX, os componentes, a tela de referência e o que não fazer. O PR de tela nova ou redesenhada leva a captura ao lado da tela de referência da mesma receita. |
| [VERIFICACAO-VISUAL-TELAS.md](./VERIFICACAO-VISUAL-TELAS.md) | O que o CI confere nas telas com login: captura em 375/768/1366/1920 px, vazamento na horizontal e axe, com seed e login de teste (04/12, MEL-1044). |
| [PLANO-CORRECAO-DESIGN.md](./PLANO-CORRECAO-DESIGN.md) | A base: escala tipográfica, raio, acessibilidade, `PageHeader`, `Button`, `Card`, estados de tela, regras de abas, filtros e tabelas (30/09), polimento do Perímetro, menos texto e contagem na barra (02/12), números curtos em selo com ícone (04/12). |
| [DESIGN-SYSTEM-CABECALHO.md](./DESIGN-SYSTEM-CABECALHO.md) | Toda tela e ficha abre com o `PageHeader`: linha de meta, `voltar`, `imagem` (foto ou logo da ficha), voltar × trilha; nada de `<h1>` à mão (04/12/2026, MEL-1068); no alto, uma ação principal e o "Mais ações" (06/12/2026, MEL-1132), com a tabela de onde cada coisa fica — o "+ Novo" sempre no alto, "Esperando você", a situação que é o botão (17/12/2026, MEL-1416); o que apaga o registro vai no "⋯", não à vista (06/12, D1, MEL-1083); `colado` para a seção que continua o título (07/12, detalhe da tarefa); a faixa de fatos da ficha da empresa em selos e a marca rara ("Empresa do escritório") no "⋯" (07/12, Notion 07/12, ponto 26, MEL-1203), com o CNPJ que copia logo abaixo do nome, no subtítulo (09/12, MEL-1288); a ficha de um registro com os números em cima, a informação à esquerda e as ações num cartão à direita (o detalhe da nota fiscal, 08/12, MEL-1216); dado lido de fora com "Atualizado há X" ao lado do botão "Atualizar do Omie", a barrinha sob o título enquanto atualiza e a espera do Omie no próprio botão (Estoque do cliente, 08/12, BUG-1200), numa peça só para toda cópia do Omie (`AtualizarDoOmie`, Estoque, Produção e Notas a receber, 08/12, FUN-1227; Contratos de serviço, FUN-1262), e no relatório sobre cópia do Omie antes do Exportar (Compras por categoria, 08/12). |
| [DESIGN-SYSTEM-FILTROS-DA-LISTA.md](./DESIGN-SYSTEM-FILTROS-DA-LISTA.md) | Recorte de lista é o `FiltrosDaTela`, com as etiquetas do filtro ligado; o que não é recorte (contexto, navegação, campo) e o que ainda usa o `FilterButton`, com o motivo (04/12/2026, MEL-1068); a etiqueta com "×" é a `EtiquetaRemovivel` (06/12, D5, MEL-1083); um padrão só de filtro de tabela — busca e Filtros à esquerda (o Filtros a 8px da busca, que tem a largura que a tela dá: `BuscaEFiltros`, 08/12, MEL-1266), contagem à direita, situação em abas "Ativas · Inativas · Todas" no topo do painel e a coluna filtrável como campo do painel, sem funil (07/12, MEL-1206); filtros de data nas pílulas de Período (por dia) e de Competência (por mês) ao lado do Filtros, com raiz e estabelecimento no painel (07/12, MEL-1214), menos na aba Consultar CT-e, em que a raiz é o campo da aba (08/12, decisão 19.9); as pílulas também no DP e no Contábil Core, com o "vazio" (Todas, Qualquer data) onde a data é opcional e a escolha fora da URL na pílula de Período (08/12, 2.11, MEL-1214); a tela que era por mês e passou a ser por dia — os relatórios prontos do BPO — na pílula de Período com `comMeses` (os atalhos de mês e ano em dias, em duas colunas), o endereço antigo por mês ainda valendo e a exportação com o mesmo período (09/12, MEL-1291); o filtro em estado da tela (`local`) e o campo digitado (`tipo: "texto" | "data"`) no `FiltrosDaTela`, que levaram a ele seis dos sete `FilterButton` que sobravam — falta o período da tabela dinâmica (18/12/2026, MEL-1473, lote 4). |
| [DESIGN-SYSTEM-CAMPOS.md](./DESIGN-SYSTEM-CAMPOS.md) | Tamanho do texto no campo e no rótulo; caixa de busca; largura igual num grupo de escolha ou de campos (04/12/2026); opção vazia à vista num grupo de escolha, numa linha só (06/12, D7), e a pílula tracejada de "adicionar" (`Button variant="adicionar"`, 06/12, D6, MEL-1083); escolher digitando no campo (`EscolhaComBusca`), escolher várias em etiquetas (`EscolhaMultipla`), o `CampoTelefone` com máscara e a lista fechada com "Outro" (07/12, Notion, ponto 7); desde 08/12 (escolha 19.4) todo campo de empresa em formulário é o `CampoDeEmpresa` (digitando, com as filiais), e a lista das telas que mudaram; o código junto à descrição numa escolha de cadastro ("14.06 – Instalação…", `codigoEDescricao`, 09/12, MEL-1292); escolher digitando é a `EscolhaComBusca`, e o `SearchableSelect` saiu (18/12/2026, decisão 3, MEL-1473). |
| [DESIGN-SYSTEM-FORMULARIOS.md](./DESIGN-SYSTEM-FORMULARIOS.md) | Rodapé de formulário (`FormFooter`), "Todos os setores", telas de configuração, lista de ajustes com interruptor (`LinhaDeAjuste`, 06/12, MEL-1143), peças comuns de 02/12; configuração de módulo mora nas Configurações (`/admin/<tela>`, trilha e abas) e a lista de cadastro dentro dela é a tabela padrão (07/12, Notion, MEL-1211/MEL-1212); cadastro de mais de um tipo numa janela só — tipo em cartões, campos em seções, identificador gerado do nome, o interruptor no rodapé (`esquerda` do `FormFooter`) e o botão que diz o que cria (Orquestrador, 08/12, MEL-1209); a prévia antes de gravar no Omie do cliente, `PreviaNoOmie` em `src/components/omie` — o aviso da empresa, "no Omie hoje → depois" campo a campo, o formulário que pede a prévia e a prévia que grava (contas a pagar e a receber, 08/12, MEL-1150 fase 2); o boleto e o PIX pelo Omie na aba "Boleto e PIX" da gaveta, o código para copiar (`CodigoParaCopiar`), o selo "Esperando remessa" e a aba de mesmo nome por conta corrente (08/12, FUN-1263); a ação sem formulário que abre a prévia numa janela e a ação em pausa por decisão, apagada com o motivo (Contratos de serviço, 08/12, FUN-1262); formulário que baixa arquivo na mesma tela, com a recusa ao lado dos botões (`FormularioDeDownload`, 08/12, FUN-861); a lista de itens que o formulário cria junto (os contatos da empresa nova) num `ListaComTitulo` só, o mesmo bloco para 0, 1 ou mais e o "+ Adicionar" na linha de título (09/12, MEL-1284); registro com passo a passo na janela da configuração — lista limpa com um selo e "Abrir", a mesma janela troca para o registro com "‹ Todas as …", as etapas no `Stepper` centralizado, a etapa que não abre desabilitada com o motivo (`StepDef.dica`), resultado em números e o técnico num bloco fechado (Omie por empresa, 09/12, MEL-1287); o rascunho de um formulário longo — "Salvar como rascunho" no rodapé, a lista "Rascunhos" da tela com "Continuar" e o excluir no "⋯", do registro e não da pessoa (Nova NFS-e, 09/12, MEL-1292). |
| [DESIGN-SYSTEM-ABAS-E-FILTROS.md](./DESIGN-SYSTEM-ABAS-E-FILTROS.md) | Aba desabilitada com dica, e a etapa do `Stepper` desabilitada com o motivo (09/12, MEL-1287); recorte de fila é aba, não segmento na barra nem pílula (Assinaturas e Certidões, 06/12); seletor da lista é aba no topo do cartão (`CartaoComAbas`, 06/12, MEL-1143); recorte pela faixa de totais quando a tela já tem abas (Orquestrador, 06/12, D8/MEL-1083 e MEL-1144), e o resumo acima das abas com a faixa "Pedem atenção" e a coluna Situação (Estoque do cliente, 08/12, BUG-1200; também Produção e Notas a receber, com a situação nas abas do painel); filtro com valor padrão; etiquetas com teto ("+N") e pílula do filtro salvo; o botão "Configurar" (04/12); configuração com várias seções em abas por endereço, com as pessoas no cartão do registro e as regras em linhas curtas com ícone (Setores e módulos, 07/12, MEL-1210); a mesma configuração para mais de um escopo com o seletor no cabeçalho (Atendimento por canal, 08/12, MEL-1211); perguntas diferentes da mesma lista em abas com a contagem no lugar dos cartões do topo e o técnico no detalhe (Auditoria, 08/12, MEL-1112); tela que todos do módulo veem e só quem pode ajusta, com o controle travado e o "Ver" no lugar do "Configurar" (Ceci, 08/12, MEL-1194); o segmento não é aba — aba é `AbasDeLink` ou `Tabs` na `FileiraDeAbas`, o `SegmentedControl` fica para visão, escopo e valor (18/12/2026, decisão 4, MEL-1473); menu e painel suspenso são o `Popover`, e o `Dropdown` saiu (18/12/2026, decisão 2, MEL-1473). |
| [DESIGN-SYSTEM-APRESENTACAO.md](./DESIGN-SYSTEM-APRESENTACAO.md) | Modo Expandir (era Modo Apresentação): tela cheia escura, passo a passo, para fluxos e manuais (03/12, FUN-1016); topo de duas linhas, "Recolher" e topo e rodapé contando igual (04/12, MEL-1072). |
| [DESIGN-SYSTEM-VAZIO.md](./DESIGN-SYSTEM-VAZIO.md) | Lista vazia: o `EmptyState` dentro da moldura da lista (`Card` ou casco), como nos Chamados (04/12, MEL-1073). Vazio de painel ou de seção dentro da tela: o `VazioDeSecao`, frase em `text-helper` com ícone pequeno opcional e o mesmo respiro (06/12, D3, MEL-1083). Enquanto lê: o `Carregando`, na linha ou em bloco (18/12/2026, MEL-1473, lote 3). |
| [DESIGN-SYSTEM-QUADRO.md](./DESIGN-SYSTEM-QUADRO.md) | Quadro de tarefas (04/12, MEL-1048): a **exceção** do cabeçalho numa linha só (vale só nesta tela), o "Configurar", o pé fixo da coluna e o teto de etiquetas no cartão. Desde 06/12: o cartão só com o que pede atenção (barra das subatividades e "Parada há N dias", MEL-1134), as Configurações do Quadro em abas (MEL-1136) e a Abertura automática com seletor de quadro, faixa de colunas, "A Ceci sugere" recolhido e o gatilho por data (MEL-1137). Desde 07/12 (Notion 07/12): "+ Adicionar atividade" à esquerda abrindo a janela da Nova tarefa na coluna; os detalhes do cartão numa letra só (`tamanho="cartao"`); desde 08/12 (tema 10A) o tempo parado é texto âmbar com relógio, sem fundo, na última linha do cartão ("53 dias parada"), para não parecer etiqueta; os Campos do detalhe de volta na caixa, como primeira seção da coluna da esquerda; o título colado nos Campos e os comentários parados enquanto a coluna da esquerda rola. |
| [DESIGN-SYSTEM-ENTRADA-DO-DIA.md](./DESIGN-SYSTEM-ENTRADA-DO-DIA.md) | A folhinha (papel branco nos dois temas), o cartão do dia do Início e a abertura com a ilustração do dia no primeiro acesso (04/12, FUN-1066); a abertura como o carregamento principal, sem o cartão branco "Carregando…" (07/12, Notion 07/12, MEL-1188); o calendário das 27 ocasiões, com prioridade e cobertura do ano, e o aniversário da pessoa (07/12, MEL-1188). |
| [DESIGN-SYSTEM-ARRUMACAO.md](./DESIGN-SYSTEM-ARRUMACAO.md) | O modo de edição das telas de blocos, um só para o Início e o Meu dia (`shared/ArrumacaoDeBlocos`): a faixa "Editando…", o bloco com alça, engrenagem e olho, a galeria "+ Adicionar bloco" do Meu dia e os blocos dela (07/12, Notion 07/12, MEL-1185); uma porta só de configuração por tela de blocos, a da pessoa: saiu o "Configurar" da equipe e do padrão do setor do Meu dia, com o cadeado, e o "Personalizar" ficou no lugar dele (09/12, MEL-1282); a moldura do bloco na edição com a borda tracejada por dentro, o respiro da grade entre os contornos e o cabeçalho afastado do cartão (`MOLDURA_DO_BLOCO`, 09/12, BUG-1285). |
| [CRITERIO-CRIACAO-INLINE-VS-NOVO.md](./CRITERIO-CRIACAO-INLINE-VS-NOVO.md) | Criar e editar em janela ou painel ao lado, não em página `/novo`; o que traz tabela (as Integrações) abre em janela no centro (`PainelDeCadastro janela`, 07/12); desde 18/12/2026 (MEL-1473, lote 3) o cadastro é um componente só, a `JanelaDeCadastro` (pelo botão ou pelo endereço com `voltarPara`; ao lado ou no centro com `lugar="centro"`), e o `PainelDeCadastro` saiu. |
| [TELA-EM-VARIOS-SETORES.md](./TELA-EM-VARIOS-SETORES.md) | Uma tela usada por mais de um setor. Nas telas do DP (08/12/2026, BUG-1273): o salário "Restrito" para quem entra só pelo "Também em…" sem o "Ver salário" (`TELAS_COM_SALARIO`), e as ações que mexem na folha só para o setor dono e o acesso total — o botão aparece desabilitado com o motivo (`FormularioDoDp2 bloqueado`, `title` no botão da linha) e a ação recusa com o mesmo texto. |
| [AUDITORIA-UX-UI-2026-10-30.md](./AUDITORIA-UX-UI-2026-10-30.md) | Última auditoria do app inteiro, com o que ficou pendente. |
| [VERIFICACAO-VISUAL.md](./VERIFICACAO-VISUAL.md) | O que o CI confere nas telas: Lighthouse e axe nas públicas (04/12, MEL-1041). |
| [DESIGN-SYSTEM-PRIORIDADE.md](./DESIGN-SYSTEM-PRIORIDADE.md) | Prioridade (04/12, MEL-1067): uma escala (Baixa, Média, Alta, Urgente; "Sem prioridade"), a bandeira e o texto do `ui/Prioridade` — não o Selo —, a conversão do valor gravado de cada módulo e o `SelectDePrioridade`. |
| [DESIGN-SYSTEM-RESPONSIVO.md](./DESIGN-SYSTEM-RESPONSIVO.md) | O casco e as peças comuns no celular e no tablet (04/12, BUG-1075): topo com a lupa à vista, ações do `PageHeader` que quebram, abas que rolam com a borda esmaecida e a ativa à vista (`FileiraDeAbas`), tabela que rola dentro do casco, vazio no cartão, faixa da empresa e etapas sem traço solto (fileira compacta no celular). |
| [DESIGN-SYSTEM-ACESSIBILIDADE.md](./DESIGN-SYSTEM-ACESSIBILIDADE.md) | Letra vermelha sobre a tinta (`text-danger-fg`) e sobre a superfície no escuro (`--text-color-danger`, 07/12, BUG-1113), o nome do botão contém o texto à vista (`sr-only` em vez de `aria-label` divergente), `aria-label` só em elemento com papel e `tablist` só com aba (05/12, MEL-1083, do axe das telas). |
| [DESIGN-SYSTEM-CONVERSA.md](./DESIGN-SYSTEM-CONVERSA.md) | As conversas (06/12, MEL-1138 e MEL-1140): um desenho só para o Atendimento, o WhatsApp do Recrutamento e as Solicitações — bolha, nota interna, separador do dia e compositor em `shared/`; a conversa rola por dentro, com a altura da janela, e a coluna ao lado não estica (`items-start`), regra que vale para toda tela de duas colunas com conteúdo que cresce. A lista do Atendimento nos cartões do WhatsApp do Recrutamento, com pílulas Todas / Sem setor / Minhas e o filete de 4 px na cor do setor (07/12, Notion, MEL-1190). |
| [DESIGN-SYSTEM-LISTA-COM-TITULO.md](./DESIGN-SYSTEM-LISTA-COM-TITULO.md) | Lista em cartão com a linha de título (`ListaComTitulo`, 06/12, MEL-1139): a contagem no `Contador` e a ação de criar ("+ Nova pasta") com a lista, não na barra do alto; contagem e estado em `Contador`/`Selo`, não em texto solto; baixar no "⋯" para não competir com o enviar; estado trocado em outra tela é rótulo; cabeçalho do registro numa linha com a busca; cada aba da ficha da empresa abre com o cartão de título — Contatos, SPED, Conversas, Histórico e Acesso ao portal (07/12, Notion 07/12, pontos 27 e 28, MEL-1204 e MEL-1205). |
| [DESIGN-SYSTEM-TABELAS.md](./DESIGN-SYSTEM-TABELAS.md) | Tabelas (04/12, MEL-1067): tudo no centro, texto longo numa linha com a dica (`TextoDaCelula`), coluna de ações sem rótulo à vista (`CabecalhoDeAcoes`), largura pelo conteúdo nas colunas curtas, as exceções de planilha e a linha inteira que abre a ficha (05/12); coluna de prazo com selo só no que pede ação, `PrazoDaLinha` (06/12, D4, MEL-1083); o espaço entre colunas vem do casco, sem `px-3` em cada célula (07/12, Notion 07/12); a empresa numa coluna de outra lista em `EmpresaNaCelula` (logo + nome em texto, sublinha no passar do mouse) e categoria em selo neutro com ponto de cor (`Selo ponto=`), 08/12, tema 10A; a barreira do valor longo — a célula parte a palavra sem espaço, o `truncate` ganha teto, nome e descrição em até duas linhas (`TextoDaCelula linhas={2}`) e valor técnico numa linha, os dois com a dica, e o cartão do celular sem passar da largura (09/12, BUG-1286); a linha que falhou sem `colSpan`, com o selo e o motivo cortado numa coluna de situação (10/12, BUG-1321); a lista de arquivos como no Explorador do Windows, com a barra de endereço e o cabeçalho que ordena, `CabecalhoQueOrdena` (17/12, MEL-1418); o `Badge` saiu — situação é o `Selo` com `tom`, categoria o `Selo` com `ponto` (18/12/2026, decisão 1, MEL-1473); lista em memória pagina com o `Pagination` com `aoMudar`, e a tabela "colunas + linhas" de dado lido é a `TabelaDeDados` — saíram as cascas do Contábil, do SPED, da prévia fiscal e do motor (18/12/2026, MEL-1473, lote 3); as tabelas com a moldura à mão no `TabelaPadrao`, com a busca e a contagem na barra do casco, e as exceções (planilha, gráfico, conteúdo) no `PERMITIDOS` da guarda, com o motivo — sobram a lista de tarefas e a grade da Calculadora (18/12/2026, MEL-1473, lote 4); a ordem à vista no `CabecalhoQueOrdena` (seta na coluna da ordem, ⇅ nas outras, `aoClicar` para lista em memória) e o `BotaoDeOrdenar` do celular, a barra do lote no topo (`BulkActionBar noTopo`, no lugar da barra do casco) e, só nos Arquivos, a ordem lembrada por pessoa, "N arquivos" à direita (`c41-a-direita`), a data relativa, a linha "Detalhes" com "Baixar" ao passar o mouse, o "Subir" e os atalhos das pastas (18/12/2026, MEL-1476); a linha que abre na própria lista (`SetaDaPasta`, recuo por `.c41-recuo`, `treegrid` com o teclado do Explorador e a `LinhaDeApoio` sem `colSpan` para "Carregando…" e "Mostrar mais") e, nos Arquivos, a seleção entre pastas abertas, arrastar e soltar com a `FaixaDeSoltar` e as faixas "Fixadas" e "Abertas por você" no início (18/12/2026, MEL-1477); a lista de arquivos em "Detalhes | Grade" (`SegmentedControl` na barra do casco), a grade de cartões com a miniatura ou o ícone grande do tipo (`GradeDeArquivos`, `.c41-grade-de-arquivos`, tamanhos P/M/G e duas colunas no celular) e a prévia do arquivo ao lado da lista (`PainelDePrevia`, no `SlideOver` leve, ← → e Esc) e, nos Arquivos, o modo lembrado por pessoa em cada pasta e a sugestão "Ver em grade" onde a maioria é foto ou PDF (18/12/2026, MEL-1478). |
| [DESIGN-SYSTEM-CARTAO-DE-PERFIL.md](./DESIGN-SYSTEM-CARTAO-DE-PERFIL.md) | Todo nome ou foto de colega abre o cartão de perfil (`CartaoDaPessoa`, 08/12/2026, FUN-1193): um ponto de parada por pessoa (a foto com `repete`), gatilho sem caixa, nunca dentro de link ou botão, só usuário do escritório e só no app interno; o cartão no painel do `FilterButton` (foto, nome, setores, os campos ligados em caixa alta e as 3 conquistas mais raras); Sua conta › "O que os colegas veem", tudo desligado por padrão, opção sem dado travada com o caminho e a prévia ao lado; várias pessoas numa linha com os avatares empilhados e os nomes escritos ("Bruno Lima, Carla Melo e mais 3", `PessoasEmpilhadas`, 09/12/2026, MEL-1283). |
| [DESIGN-SYSTEM-DP.md](./DESIGN-SYSTEM-DP.md) | As telas do DP (09/12/2026, MEL-1280, página de opções com 123 escolhas): o bloco `Secao` como a `ListaComTitulo`, o `FormularioDoDp2` só para ação de um botão com o resultado no aviso rápido, cadastro em janela, o valor deduzido com "trocar" (`ValorComTrocar`), faixas em grade com colar do Excel (`GradeEditavel`; desde 15/12/2026, MEL-1349, com respiro entre as células, na largura da janela e rolando de lado só quando não cabe), o "Corrigir" que leva ao campo (`FocoNoCampo`), um dono por dado (ficha × contrato), as tabelas oficiais nos Cálculos e as regras de lista, linha, empresa e termos técnicos; desde 15/12/2026 (MEL-1349) os campos numéricos com máscara (`CampoComMascara`, em `ui/` desde 18/12/2026, MEL-1473: CPF, CNPJ, CEP, PIS, CBO, dígitos, inteiro, decimal, dinheiro e percentual — só dígitos e vírgula, com os pontos, traços e barras), a coluna de ações que não quebra, cadastros irmãos numa lista só com o tipo no Filtros e o "+ Cadastrar ▾", e o excluir rubrica que oferece desativar a já usada; desde 15/12/2026 (FUN-1353) o "Baixar o Assinador" onde ele falta (`AvisoSemAssinador`) e o ambiente do eSocial à vista no envio (`AvisoDoAmbiente`, `EscolhaDoAmbiente`). |
| [DESIGN-SYSTEM-RECOLHIVEL.md](./DESIGN-SYSTEM-RECOLHIVEL.md) | O fundo do `BlocoRecolhivel`: cartão na página, tom de apoio dentro de cartão; nunca sem fundo (05/12, Ajustes Connect). Fechado, não deixa área em branco no fim da página: o `Accordion` recorta também o que é `absolute` (07/12, Notion 07/12). Partes de um cadastro na ficha em blocos, não em abas: um cartão com título para a seção, sem rolagem por dentro, os blocos fechados com o resumo na linha e o `resumoLongo` que corta com dica (o cadastro da empresa, 09/12/2026, MEL-1283). |
| [DESIGN-SYSTEM-TIRA-DE-DIAS.md](./DESIGN-SYSTEM-TIRA-DE-DIAS.md) | A tira dos últimos dias de uma rotina diária (`TiraDeDias`, 09/12/2026, FUN-1296): um quadradinho por dia — cheio verde certo, cheio vermelho falhou, tracejado vermelho não rodou, tracejado cinza hoje antes da hora —, abaixo do resumo e acima das abas, com o texto de cada dia e o resumo ao lado (backup da plataforma); a linha no centro da página, pela `FaixaDaTira` (10/12/2026, BUG-1321). |
| [DESIGN-SYSTEM-PASSO-A-PASSO.md](./DESIGN-SYSTEM-PASSO-A-PASSO.md) | O roteiro que a pessoa segue fora da tela (`PassosNumerados`, 10/12/2026, BUG-1321): o número no círculo, o comando com o `CodigoParaCopiar` sem rótulo embaixo da frase, o aviso antes dos passos, uma `FormSection` por parte, os dados do registro em pares rótulo/valor e o roteiro longo num `BlocoRecolhivel` fechado (o "Como baixar ou restaurar" do backup). |

Decisões que valem em todo lugar e ainda não têm documento próprio:

- Bloco recolhível começa **fechado**, com o resumo na linha.
- Cartão de número (`MetricCard`, 06/12/2026, decisão D2, MEL-1083): o rótulo
  quebra em até duas linhas em qualquer largura, nunca corta com "…" numa
  linha só. Para os valores de uma fileira ficarem na mesma altura, quem
  monta a fileira reserva as duas linhas (`rotuloInteiro`): a `FaixaDeTotais`
  faz isso sozinha quando algum rótulo passa de 20 letras, e os cartões do
  Início sempre. O ícone vai num quadradinho tingido (raio `md`, não mais o
  círculo do `lg`); com `corDoIcone`, a cor do quadradinho é a do que o cartão
  conta e não muda com o número — os cartões do topo do Início usam
  (`corDoCartao`: a cor que o número tem quando pede atenção, azul no que só
  conta, verde nas empresas ativas), e o número segue com o tom da situação
  (07/12/2026, Notion 07/12, MEL-1202).
- O valor do cartão de número nunca corta com "…" nem quebra linha
  (16/12/2026, MEL-1380, proposta B do canvas "Cartão de número sem corte"):
  numa faixa de totais (`FaixaDeTotais`, `FaixaComDicas`), quem se ajusta é o
  cartão, não o número. O destaque sai da grade e vira a faixa na largura
  toda, com o valor à direita (`MetricCard forma="faixa"`). Os outros cartões
  ficam numa grade cuja coluna mínima é a largura do maior valor da fileira
  (`gradeDosTotais`): cabem quantos couberem, e se três não cabem a grade passa
  a dois. No celular, cada cartão é uma linha, com o rótulo à esquerda e o
  valor à direita (`forma="linha"`). Faixa nova de números usa
  `gradeDosTotais`, e não colunas fixas por quantidade de itens.
- Gráfico mês a mês (16/12/2026, MEL-1382, opção A do canvas "Gráficos dos
  Indicadores do DP"): `ColunasDoPeriodo` (`src/components/shared`). Cada eixo
  tem nome (o vertical com a unidade, "Custo do mês (R$)"; o de baixo,
  "Competência (mês da folha)"), e o vertical tem escala redonda com linhas de
  grade. A janela é de pelo menos 6 meses, sem pular mês (`janelaDeMeses`): o
  mês sem valor vira uma vaga tracejada com o motivo, e não um buraco. Coluna
  feita de partes vem empilhada, com legenda. Até 6 meses, o valor curto fica
  em cima de cada coluna; com mais, só no último mês e no maior, e o exato de
  todos fica na dica e na tabela acessível. Na virada do ano, uma linha no
  gráfico e o ano embaixo do mês. O `Colunas` de `Graficos.tsx` continua nos
  painéis pequenos (Início, CECI, Processos); gráfico de meses numa tela de
  indicadores usa o `ColunasDoPeriodo`.
- Tabela agrupada (as categorias dos Chamados, 04/12/2026, MEL-1070): a linha do
  grupo é um botão com a seta que abre e fecha o grupo, começa fechada e traz o
  resumo na própria linha ("10 categorias · 1 desligada" e a soma das colunas de
  número). No alto, a busca, que abre os grupos em que achou, e "Abrir todos".
- Painel ou popover novo parte do painel do `FilterButton`: rótulo em caixa
  alta e um seletor por filtro.
- Densidade de computador: barras de 32/36px; alvo de 44px só onde há toque
  (portal, APK, carreiras).
- Cartão de setor (os Serviços contratados da ficha, 07/12/2026, Notion 07/12,
  ponto 26): a cor do setor é o filete à esquerda (`border-l-4` com a cor do
  setor), nunca o fundo do cartão; o setor inativo leva o filete cinza e o
  selo "Inativo". Criar item que é escolher numa lista curta ("+ Contratar
  setor") é a pílula `Button variant="adicionar"` que abre o `Popover`.
  Desde 09/12/2026 (MEL-1283) o setor tem mais de um responsável: os
  `PessoasEmpilhadas` no cartão e o lápis que abre a `EscolhaMultipla`; na
  Visão geral, o cartão dos serviços vem em cima do cadastro.
- Campo que a tela pede aparece sempre, mesmo sem dado: desabilitado e com o
  caminho para habilitar.
- As seis decisões da auditoria dos componentes (18/12/2026, MEL-1473; o
  Kauan ficou com a opção A, a recomendada, nas seis):
  1. O `Badge` sai: situação é o `Selo` com `tom`, categoria é o `Selo` com
     `ponto` ([tabelas](./DESIGN-SYSTEM-TABELAS.md)).
  2. O `Dropdown` sai: fica só o `Popover`
     ([abas e filtros](./DESIGN-SYSTEM-ABAS-E-FILTROS.md)).
  3. Fica a `EscolhaComBusca`; o `SearchableSelect` sai
     ([campos](./DESIGN-SYSTEM-CAMPOS.md)).
  4. O `SegmentedControl` não é aba: aba é `AbasDeLink` (e a `FileiraDeAbas`
     por baixo) ou `Tabs` ([abas e filtros](./DESIGN-SYSTEM-ABAS-E-FILTROS.md)).
  5. O kit do design sync no Claude é só `ui`, `shared` e `shell` (seção 3,
     passo 4).
  6. As vitrines (site, login, carrosséis do portal e da entrada) terão uma
     escala própria, escrita à parte (lote 7 da padronização). Até lá o
     tamanho e a cor fixos delas seguem congelados na guarda, e nada delas
     serve de modelo para tela do app.

  As peças que saíram ficam marcadas `@deprecated` no código até o último uso
  sair, e a guarda conta cada uso (seção 5).

## 2. As 5 diretrizes de UX/UI

Toda tela, componente ou fluxo novo cumpre:

1. **Consistência visual** — papéis de texto, espaçamento na escala, estados
   Default/Hover/Focus/Active/Disabled, cor por token e nunca só por cor,
   contraste AA.
2. **Ergonomia** — poucas ações primárias por tela, alvo de clique adequado,
   retorno imediato (carregando, aviso, botão travado no envio).
3. **Acessibilidade** — teclado com foco visível, HTML semântico, `aria` nas
   peças feitas à mão.
4. **Responsividade** — flex/grid, texto longo com corte e dica, estado vazio.
5. **Entrega** — o PR termina com a lista das decisões de UX/UI.

Onde uma diretriz genérica briga com uma decisão já tomada aqui (densidade,
tabela centralizada, caixa alta no painel de filtros), a decisão do projeto
vence.

## 3. Como o padrão muda

1. **Decidir.** Mudança de padrão (não um ajuste de uma tela só) começa por
   uma página de alternativas: a tela de hoje e as opções desenhadas no visual
   real, com a recomendada marcada. A escolha fica registrada.
2. **Codar o padrão.** No mesmo PR: o componente em `ui/` ou `shared/` (ou o
   token em `globals.css`) **e** a regra escrita num `DESIGN-SYSTEM-*.md` (ou
   numa seção nova do plano de correção), com data e o item do Controle
   interno. Componente sem regra escrita e regra sem componente não entram.
3. **Atualizar este índice** quando nascer documento, token ou peça nova.
4. **Sincronizar o design system no Claude.** Depois do merge, quem mergeou
   roda `/design-sync` no Claude Code para o projeto **"connect-41 design
   system"**, que atualiza só os componentes que mudaram. É o que os
   protótipos e desenhos feitos no Claude usam como base. Desde 18/12/2026
   (decisão 5, MEL-1473) o kit tem só `src/components/ui`, `shared` e
   `shell`, sem os arquivos que importam de `@/app` (as Server Actions):
   peça de domínio que serve a mais de uma tela sobe para `ui` ou `shared`
   para aparecer lá. As regras que o kit ensina estão em
   `.design-sync/conventions.md`, e os previews das peças das receitas em
   `.design-sync/previews`; como o sync funciona, em `.design-sync/NOTES.md`.
5. **Varrer as telas antigas** quando a regra nova pedir, em PRs por área,
   como na Fase 8.

## 4. Antes de abrir um PR com tela

- A tela segue uma [receita](./DESIGN-SYSTEM-RECEITAS.md), e o PR traz a
  captura dela ao lado da tela de referência da mesma receita.
- A tela usa os componentes daqui, sem botão, campo, rodapé, aba ou tabela
  montados à mão.
- Texto pelos papéis (`text-*`), cor pelos tokens, raio e sombra pela escala.
- Estado vazio, carregando e erro existem.
- Funciona no celular (tabela rola de lado, nada vaza da tela).
- A descrição do PR lista as decisões de UX/UI.

## 5. O que o CI confere sozinho

Desde 04/12/2026 (MEL-1033) o `npm test` roda o teste-guarda do design system
(`src/components/designSystem/guardaDoDesignSystem.test.ts`). Ele lê o `src`
como texto e falha, com o arquivo e a linha, quando aparece:

| Regra | O que pega | No lugar |
|---|---|---|
| `texto-fixo` | `text-[13px]` | o papel `text-*` |
| `medida-fixa` | `p-[7px]`, `w-[312px]`, `rounded-[5px]`, `shadow-[…]`, `z-[60]`; desde 18/12/2026, também `rounded-xl`/`-2xl`/`-3xl` (inclusive por canto) e `shadow-xl`/`-2xl`, que não estão na escala | a escala do Tailwind (`rounded-sm/md/lg`, `shadow-xs/sm/md/lg`) ou o token por `var(--…)` |
| `cor-fixa` | hex, `rgb()`, `hsl()`, `bg-[#fff]` fora do `globals.css` | o token `--color-*` |
| `texto-fora-do-papel` | `text-sm`, `text-xs`, `text-lg`… | o papel `text-*` |
| `cor-fora-do-token` | `text-gray-500`, `bg-blue-600`, `text-white`, `bg-black/40` | o token (`text-on-brand`, `text-fg`…) |
| `botao-a-mao` | `<button>` fora de `ui/` e `shared/` | `Button`, `IconButton` |
| `tabela-fora-do-casco` | `<table>` num arquivo sem `CascoDaTabela`, `TabelaPadrao`, `TabelaNoDesktop` ou `CASCO_DA_TABELA`; desde 18/12/2026 a `.c41-tabela` escrita à mão não conta como casco | o casco da lista |
| `h1-a-mao` | `<h1>` fora de `ui/` e `shared/` (as páginas públicas fora do casco ficam de fora) — desde 04/12/2026, MEL-1068 | o `PageHeader` ([cabeçalho](./DESIGN-SYSTEM-CABECALHO.md)) |
| `filtro-a-mao` | `<FilterButton>` fora de `ui/` e `shared/` (o `FilterButtonSection` sozinho não conta) — desde 04/12/2026, MEL-1068 | o `FiltrosDaTela` ([filtros da lista](./DESIGN-SYSTEM-FILTROS-DA-LISTA.md)) |
| `prioridade-fora-do-componente` | a definição de um mapa de cor ou tom da prioridade (`const PRIORITY_COLOR`, `TOM_DA_PRIORIDADE`…) e o `<Selo>` escrito "Prioridade …" (04/12, MEL-1067) | `ui/Prioridade` e `lib/prioridade.ts` |
| `cartao-a-mao` | `<div>`/`<section>` (desde 18/12/2026, também `<li>`/`<article>`) cujo `className` (entre aspas ou num template) junta `border`, `rounded-lg`/`-xl`/`-2xl` e `bg-surface`, fora de `ui/` e `shared/`. Ficam de fora o raio `md`, o fundo `bg-surface-2` e a borda de um lado só (caixa de código, chip, bloco de apoio) — desde 10/12/2026, MEL-1322 | `Card`, `SecaoDaTela`, `ListaComTitulo`, `CascoDaTabela` ([receitas](./DESIGN-SYSTEM-RECEITAS.md)) |
| `linha-na-largura-toda` | `colSpan` de 3 ou mais, ou uma expressão (`colSpan={colunas.length}`), num arquivo com `CascoDaTabela`, `TabelaPadrao` ou `TabelaNoDesktop` — desde 10/12/2026, MEL-1322 | a situação numa coluna com `TextoDaCelula`; o vazio é o `EmptyState` no lugar da tabela ([tabelas](./DESIGN-SYSTEM-TABELAS.md)) |
| `coluna-sem-cabecalho` | `<th>` vazio (`<th></th>`, `<th />`, `<th className="w-10"></th>`) fora de `ui/` e `shared/` — desde 10/12/2026, MEL-1322 | `CabecalhoDeAcoes` |
| `rodape-a-mao` | `<div className="… justify-end …">` que abre com um `Button` num arquivo com `Modal` ou `SlideOver` — desde 17/12/2026, MEL-1404 (até 18/12/2026, só com Cancelar ou Fechar) | `FormFooter`, `RodapeDaJanela` ([formulários](./DESIGN-SYSTEM-FORMULARIOS.md)) |
| `badge-obsoleto` | `<Badge>` fora de `ui/` e `shared/` — desde 18/12/2026, decisão 1 | `Selo` com `tom` ou com `ponto` ([tabelas](./DESIGN-SYSTEM-TABELAS.md)) |
| `dropdown-obsoleto` | `<Dropdown>` fora de `ui/` e `shared/` — desde 18/12/2026, decisão 2 | `Popover`, `MenuDeMaisAcoes` ([abas e filtros](./DESIGN-SYSTEM-ABAS-E-FILTROS.md)) |
| `searchable-select-obsoleto` | `<SearchableSelect>` fora de `ui/` e `shared/` — desde 18/12/2026, decisão 3 | `EscolhaComBusca`, `EscolhaMultipla`, `CampoDeEmpresa` ([campos](./DESIGN-SYSTEM-CAMPOS.md)) |
| `segmento-como-aba` | `SegmentedControl` nos `recortes` do `CascoDaTabela`, ou num arquivo com `role="tabpanel"` e nenhuma aba — desde 18/12/2026, decisão 4 | `AbasDeLink`, `Tabs` ([abas e filtros](./DESIGN-SYSTEM-ABAS-E-FILTROS.md)) |

Não pega: `var(--…)` entre colchetes, fração de grade (`grid-cols-[1fr_auto]`),
variante (`has-[:checked]:`, `max-[480px]:`) e comentário. Os campos crus
(`<input>`, `<select>`, `<textarea>`, data e cor nativas) já eram barrados pelo
ESLint (`eslint.config.mjs`, com as exceções escritas lá), que aponta a linha no
editor; o teste não repete essa regra.

**Duas listas de exceção:**

- **`PERMITIDOS`** (`varredura.ts`) — a fronteira da regra, cada uma com motivo:
  os próprios componentes de `ui/` e `shared/`; a cor como dado em `src/lib`
  (setor, etiqueta, paleta, série de gráfico) e os documentos gerados (PDF,
  e-mail), que não leem o tema; o manifesto do PWA. Entrar aqui pede motivo e
  revisão no PR.
- **`congelados.json`** — o legado de 04/12, por arquivo e por regra. **Só
  diminui**: arquivo novo não entra, e o arquivo que melhorou baixa o número no
  mesmo PR (o teste pede). O comando baixa sozinho, sem nunca subir:

  ```
  BAIXAR_CONGELADOS=1 npx vitest run src/components/designSystem
  ```

  No PowerShell: `$env:BAIXAR_CONGELADOS=1; npx vitest run src/components/designSystem`.
  Mover ou renomear um arquivo congelado pede mover a entrada dele no JSON.

Levantamento de 04/12 (o que ficou congelado): `texto-fixo` 101 em 17
arquivos · `medida-fixa` 1.439 em 496 · `cor-fixa` 409 em 48 ·
`texto-fora-do-papel` 6 em 6 · `cor-fora-do-token` 124 em 36 (todos branco ou preto:
`text-white` 64, `bg-white` 27, `bg-black` 21…; cor da paleta do Tailwind, como `text-gray-500`: zero) ·
`botao-a-mao` 231 em 125 · `tabela-fora-do-casco` 111 em 64. As duas regras de
04/12/2026 (MEL-1068) entraram com `h1-a-mao` 3 em 3 e `filtro-a-mao` 7 em 7;
Transferências, Chamados e Academia, de outra frente em andamento, ficaram em
`PERMITIDOS` como temporários, até o PR final da Sessão F.
`prioridade-fora-do-componente` 8 em 8 entrou com o MEL-1067, e o MEL-1067
baixou `tabela-fora-do-casco` para 47 em 34. O PR final da Sessão F (05/12/2026)
baixou `prioridade-fora-do-componente` para 2 (os Chamados) e `h1-a-mao` para 2;
Transferências e Academia saíram do `PERMITIDOS` (o `FiltrosDoBanco` da
Academia entrou congelado em `filtro-a-mao`), e só os Chamados continuaram lá
até 05/12/2026: a varredura de design (MEL-1083) levou o filtro deles ao
`FiltrosDaTela` e a prioridade ao `ui/Prioridade`, e o `PERMITIDOS` não tem mais
temporário; `prioridade-fora-do-componente` ficou com zero congelado.

**As regras de montagem (10/12/2026, MEL-1322).** Até aqui a guarda conferia
o vocabulário (cor, tamanho, botão e `<table>` à mão), e a montagem escapava:
a tela do Backup importava o `TabelaPadrao` e passava, com o `colSpan` na
largura toda e a coluna sem cabeçalho. Entraram três regras, com o legado do
dia congelado de uma vez:

| Regra | Congelado em 10/12 |
|---|---|
| `cartao-a-mao` | 163 em 134 arquivos |
| `linha-na-largura-toda` | 4 em 3 arquivos |
| `coluna-sem-cabecalho` | 24 em 15 arquivos |

Calibragem do `cartao-a-mao`, contando as aberturas de `<div>`/`<section>`
fora de `ui/` e `shared/`, numa medição à parte (sem tirar os comentários,
por isso um a menos que a regra): com raio `lg`/`xl`/`2xl`, `border` e
`bg-surface`, 162 em 133. Aceitando o raio `md`, 172 em 141. Aceitando o
`bg-surface-2`, 173 em 138. Ficou a primeira: as dez a mais do `md` e as onze do `surface-2` são,
na maioria, caixas de código, chips e blocos de apoio dentro de um cartão. Na
amostra da regra escolhida, tudo é cartão de verdade: blocos do Início,
esqueletos de carregamento, molduras de `.c41-tabela` e listas
`c41-casco-lista` à mão. A regra lê o `className` escrito entre aspas ou num
template. O que vem do `cn(…)`/`clsx(…)` fica para a revisão.
`linha-na-largura-toda` só olha arquivo de tabela do casco: o `colSpan` de
tabela `.c41-tabela` ou solta já cai no `tabela-fora-do-casco`. A tela do
Backup (`app/(app)/admin/backup/page.tsx` e `components/admin/backup`) passa
nas três sem congelado.

O legado de uma regra nova se grava com um comando explícito, que só aceita
regra sem chave no JSON (uma regra que já está lá nunca sobe por ele):

```
CONGELAR_REGRA_NOVA=cartao-a-mao,linha-na-largura-toda,coluna-sem-cabecalho npx vitest run src/components/designSystem
```

No PowerShell: `$env:CONGELAR_REGRA_NOVA="cartao-a-mao,…"; npx vitest run src/components/designSystem`.
Depois, o número só baixa, pelo `BAIXAR_CONGELADOS=1`, como as outras.

**As regras de 18/12/2026 (MEL-1473, lote 2 da padronização).** Quatro regras
ficaram mais largas e quatro entraram com as decisões da auditoria dos
componentes. As largas foram recongeladas com o levantamento do dia — na main,
o congelado de cada arquivo era igual ao de hoje, então o número novo é o
antigo mais o que a regra larga passou a ver, e daí só baixa:

| Regra | Antes | Congelado em 18/12 |
|---|---|---|
| `medida-fixa` (+ `rounded-xl/2xl`, `shadow-xl/2xl`) | 1.222 em 424 | 1.241 em 425 |
| `tabela-fora-do-casco` (sem a `.c41-tabela` à mão) | 20 em 17 | 72 em 60 |
| `cartao-a-mao` (+ `<li>`, `<article>`) | 162 em 133 | 180 em 148 |
| `rodape-a-mao` (qualquer `Button` no `justify-end` da janela) | 4 em 4 | 17 em 14 |
| `badge-obsoleto` | — | 54 em 41 |
| `dropdown-obsoleto` | — | 28 em 14 |
| `searchable-select-obsoleto` | — | 32 em 22 |
| `segmento-como-aba` | — | 3 em 3 |

O `segmento-como-aba` só pega o que o texto afirma (o recorte no casco e o
segmento que troca um `tabpanel`); o segmento por endereço não conta, porque
é como a visão e o escopo se escrevem. As regras das peças que saíram contam
cada uso (`<Badge>`, `<Dropdown>`, `<SearchableSelect>`), não o import, para
o número baixar a cada tela que muda. Para recongelar uma regra que ficou mais
larga, apague a chave dela no JSON e grave com o `CONGELAR_REGRA_NOVA`, no
mesmo PR da mudança da regra.
