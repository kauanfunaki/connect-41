# Tabelas — alinhamento, texto longo e coluna de ações

As regras de base estão em [PLANO-CORRECAO-DESIGN.md](./PLANO-CORRECAO-DESIGN.md)
("Regras de 30/09": tabela centralizada, cabeçalho e células, inclusive valor) e
no casco (`.c41-tabela` em `globals.css`, `TabelaPadrao`/`TabelaNoDesktop
padrao` em `shared/ListaResponsiva.tsx`, `CascoDaTabela`). Este documento junta
o que veio depois.

## Alinhamento de tabelas (04/12/2026, MEL-1067)

Página "Alinhamento de tabelas" dos Ajustes Gerais 2. Escolha do Kauan: **A ·
Tudo no centro, texto longo numa linha**.

**Continua valendo:**

- Tabela centralizada — cabeçalho e células, inclusive valor (30/09).
- Empresas centralizada também no nome, com a filial marcada pelo ↳ (02/10).
- `c41-a-esquerda` só para árvore na primeira coluna (tarefa → subtarefa), onde
  o recuo é a leitura.

**Novo:**

1. **Texto longo numa linha, com a dica.** O título, a descrição, o nome da
   empresa: uma linha só, cortada com reticências, e o texto inteiro na dica ao
   passar o mouse (ou no foco, quando é link). Peça: `TextoDaCelula`
   (`shared/ListaResponsiva`) — um bloco `truncate` com teto de largura
   (`max-w-64` por padrão; `largura` troca). A `DicaFlutuante` do layout pega
   `table .truncate` e só abre quando o texto foi mesmo cortado. Antes, o
   título centralizado quebrava em três linhas, com a borda irregular.
2. **Coluna de ações sem rótulo à vista.** "Ações" só para o leitor de tela —
   nem "AÇÕES" escrito, nem `<th>` vazio sem nome. Peça: `CabecalhoDeAcoes`.
   O fio do cabeçalho já sabe não desenhar a divisória antes dela.
3. **Sem caixa alta à mão nem alinhamento que o casco ignora.** O casco já
   escreve o cabeçalho em caixa alta, 11px, com fundo e fio; `uppercase
   tracking-wide text-micro` no `<tr>` e `text-left`/`text-right` nas células
   saem. Dentro do casco, a célula só leva o espaço entre colunas (`px-3`) —
   e, desde 07/12/2026 (Notion 07/12, pontos 23 e 24), nem isso: o casco dá os
   12px a toda célula, na camada de componentes (o `px-*` escrito na tela ganha,
   e as pontas seguem com 1rem). A célula que esquecia o `px-3` ficava colada na
   vizinha: os cabeçalhos do Estoque do cliente viravam "UNIDADESALDOMÍNIMO" e
   a hora da Auditoria encostava na pessoa.
4. **Largura pelo conteúdo nas colunas curtas.** Data, valor, selo e ações com
   `COLUNA_PELO_CONTEUDO` (`w-px whitespace-nowrap`): a coluna tem a largura do
   que mostra e nada quebra de linha. Quem cresce é a coluna do nome. Não use
   em tabela `table-fixed` — lá a largura vem do `<col>`.

**Toda tabela no casco.** `TabelaPadrao` (rola de lado no celular) ou
`TabelaNoDesktop padrao` (com o par de cartões no celular), dentro do
`CascoDaTabela` quando a lista tem barra. A guarda `tabela-fora-do-casco`
congela o que ainda não está.

**A tabela rola dentro do casco (04/12/2026, BUG-1075).** O contêiner que rola
(`.c41-tabela`, `TabelaNoDesktop`) é `relative`: é o bloco de contenção do
`sr-only` do `CabecalhoDeAcoes` e do "Abrir", que é `absolute`. Sem isso ele
esticava o `<main>` e a tela inteira rolava de lado no tablet. Ver
[responsivo](./DESIGN-SYSTEM-RESPONSIVO.md).

### A lista de arquivos: como no Explorador do Windows (17/12/2026, MEL-1418)

Pedido do Kauan: a tela Arquivos se lê como o Explorador, que é onde a equipe
aprendeu a procurar arquivo. Vale para pastas, arquivos e para a lista de
empresas dos Arquivos, e só ali.

- **Tudo à esquerda**, cabeçalho e células (`c41-a-esquerda`): o nome com o
  ícone e as colunas curtas ao lado dele. É a exceção à tabela centralizada.
- **Colunas fixas:** Nome, Data de modificação, Tipo, Tamanho e Enviado por (a
  partir de `xl`). A pasta mostra a data do arquivo mais novo de dentro e
  quantos arquivos tem. A quantidade é texto da coluna (`text-fg-secondary`), não
  etiqueta neutra: no tema escuro a etiqueta some.
- **A linha inteira abre** (`after:absolute after:inset-0` no link do nome); a
  caixa de escolher, os selos e o "⋯" ficam por cima (`relative z-10`).
- **O cabeçalho ordena:** `CabecalhoQueOrdena` (`shared`). É link, a ordem mora
  na URL (`?ordem=`, `?sentido=`), um clique ordena e outro inverte. Serve a
  qualquer lista que ordene no servidor.
- **A barra de endereço** (`arquivos/BarraDeEndereco`) fica na barra do casco,
  colada na lista: o botão "Subir" ("Voltar" até 18/12/2026), e o caminho clicável. A
  trilha solta no alto passava despercebida.

### A ordem à vista, o lote no topo e a linha do Explorador (18/12/2026, MEL-1476)

Fase 1 do redesenho dos Arquivos, nas escolhas do Kauan (A1, B1, C1, D3 e F1 da
página de alternativas). Três regras valem para qualquer lista; as outras, só
para os Arquivos.

**Para qualquer lista:**

- **A ordem se vê sem passar o mouse** (`CabecalhoQueOrdena`, `shared`): na
  coluna da ordem, o rótulo forte e a seta do sentido; nas outras, um ⇅ fraco,
  sempre à vista, que diz que dá para clicar. Lista que ordena, ordena por todas
  as colunas que mostram dado. Duas formas: `href` (a ordem na URL, o servidor
  devolve a página pronta) e `aoClicar` (a lista já chegou inteira, como o
  resultado de uma busca, e ordena no navegador com `ordenarEmMemoria`).
- **No celular, o botão "Ordenar"** (`BotaoDeOrdenar`, no mesmo arquivo): os
  cartões não têm cabeçalho. O botão diz a ordem de agora e abre as colunas num
  `Popover`; a escolhida, de novo, inverte; "Ordem de sempre" volta ao padrão.
- **A barra do lote no topo** (`BulkActionBar noTopo`): enquanto há seleção, ela
  toma o lugar do conteúdo da `BarraDoCasco` — o lote fica onde o olho está, e
  some quando a seleção acaba. A barra flutuante embaixo da tela continua o
  padrão das listas que já a usam; lista nova com casco prefere a do topo. O
  `antes` recebe a caixa que marca e desmarca tudo.

**Só nos Arquivos:**

- **A ordem é lembrada por pessoa** (`ordemLembrada`, em `UsuarioPreferencia`):
  uma para a lista de empresas, outra para dentro das pastas. A URL sem
  `ordem` usa a guardada; `?ordem=padrao` esquece. As pastas ficam sempre antes
  dos arquivos.
- **A quantidade é sempre "N arquivos"**, o número forte e a palavra miúda,
  alinhada pela direita (`c41-a-direita`, só para a quantidade e o tamanho dos
  Arquivos). A data é relativa ("Hoje, 09:42", "Ontem, 16:02", "12/12, 11:30"),
  com a data inteira na dica (`dataRelativa`, que recebe o dia do servidor para
  sair igual no navegador).
- **A linha no jeito "Detalhes"**: a coluna Tamanho é só de arquivo (a pasta
  mostra "—" e a quantidade miúda ao lado do nome); o tipo é curto ("PDF",
  "Planilha", o longo na dica). "Baixar" e "⋯" aparecem ao passar o mouse ou com
  o foco dentro da linha; onde não há mouse, ficam à vista.
- **"Subir" no lugar de "Voltar"**, e, com uma pasta aberta, os atalhos das pastas
  do primeiro nível embaixo do caminho (`arquivos/AtalhosDasPastas`): à vista só
  as do modelo e "Enviados pelo cliente" (com o número do que chegou), até seis;
  as outras no "Mais". A fileira nunca quebra linha.
- **A caixa da lista filtra só empresas**; procurar arquivo em todas as empresas
  é a página `/arquivos/procurar`, que só procura no clique, com o aviso de que
  pode demorar.

### A linha que abre na própria lista, arrastar e soltar e os atalhos (18/12/2026, MEL-1477)

Fase 2 do redesenho dos Arquivos, nas escolhas do Kauan (E1, G1 e H1 da página
de alternativas). As duas primeiras regras valem para qualquer lista com árvore;
as outras, só para os Arquivos.

**Para qualquer lista com árvore:**

- **A setinha abre na própria lista** (`SetaDaPasta` e `SemSeta`,
  `arquivos/LinhasDoNavegador`; a regra pura em `lib/drive/arvore.ts`): ▸ fechada,
  ▾ aberta, `IconButton` `sm` com 44 px no celular, fora da ordem do Tab (a linha
  anda pelas setas). O de dentro vem logo embaixo, recuado um passo por nível
  pela classe `.c41-recuo` com `--nivel` (1,25 rem na tabela; 0,75 rem no item do
  celular) — nunca `pl-[…]` por nível. O ícone vira a pasta aberta. A linha sem
  setinha leva o `SemSeta`, para os nomes do mesmo nível alinharem. A ordem da
  coluna vale em cada nível, as pastas antes. A tabela é `role="treegrid"`, a
  linha leva `aria-level` e, quando abre, `aria-expanded`; ↑ ↓ andam, → abre (ou
  desce), ← fecha (ou sobe), Espaço marca, Enter é o do link.
- **Carrega quando abre**, e o que ainda vem fica numa linha de apoio no nível
  dos filhos (`LinhaDeApoio`): "Carregando “Folha”…" (`Carregando`), o erro com
  "Tentar de novo" e "Mostrar mais N · M arquivos em “12” · Abrir a pasta" acima
  de 50. A linha de apoio ocupa só a coluna do nome; as outras ficam vazias, sem
  `colSpan`.

**Só nos Arquivos:**

- **O que estava aberto volta aberto** na mesma aba do navegador, por empresa
  (`sessionStorage`), e "Recolher tudo" fica na barra enquanto houver pasta
  aberta. Entrar numa pasta recomeça a árvore a partir dela.
- **A seleção atravessa as pastas abertas**: fechar não desmarca o de dentro, a
  caixa do cabeçalho marca só o que está à vista, e a barra do lote diz "em 2
  pastas". O lote confere cada item no caminho dele e o "Desfazer" devolve cada
  um à pasta de onde saiu.
- **Arrastar e soltar** (`arquivos/ArrastarNaLista`): arquivos do computador
  soltos na lista vão para a pasta aberta; em cima de uma pasta, para ela — o
  envio é a janela de sempre (`EnvioDeArquivos`), que já abre enviando. Uma
  linha (ou a seleção) solta em cima de uma pasta muda de lugar, sem prévia, com
  o "Desfazer" da faixa do lote. Enquanto se arrasta, a faixa `FaixaDeSoltar`
  (`Aviso` `marca`) diz para onde vai e se o cliente vê, e a pasta de destino
  acende com o contorno da marca. Só quem mexe arrasta; a pasta do modelo não.
- **"Fixadas" e "Abertas por você"** (`arquivos/AtalhosDoInicio`): duas faixas
  em cima da lista de empresas, cada uma com o rótulo em caixa alta (como os
  atalhos das pastas) e cartões `Card` com link, numa fileira que rola de lado.
  Faixa vazia não aparece. Fixa-se no "⋯" da pasta ("Fixar no início") e, na
  empresa, no botão ao lado da "Ficha da empresa". O que a pessoa deixou de ver
  some da faixa.

### Detalhes ou Grade, a grade de cartões e a prévia ao lado (18/12/2026, MEL-1478)

Fase 3 do redesenho dos Arquivos, na escolha I3 do Kauan ("Detalhes e grade,
lembrados por pasta, com grade sugerida onde há foto e PDF") e na observação
dele: "com preview". A grade de cartões e o painel de prévia são padrões novos;
valem para outra lista de arquivos ou de imagens que venha depois.

**Para qualquer lista de arquivos:**

- **O modo é um `SegmentedControl` na barra do casco**, "Detalhes | Grade", com
  o ícone de cada um (é troca de visão: tom neutro, nunca aba). Na grade, ao
  lado, o tamanho da miniatura em outro segmento ("P | M | G", escondido no
  celular, onde a grade tem sempre duas colunas) e o `BotaoDeOrdenar` à vista
  em toda largura — a grade não tem cabeçalho para clicar. O "Selecionar tudo"
  também fica à vista, pelo mesmo motivo.
- **A grade de cartões** (`arquivos/GradeDeArquivos`, classes
  `.c41-grade-de-arquivos` e `.c41-cartao-do-arquivo` do globals.css): as
  colunas que cabem na largura pelo tamanho (P 7,5 rem, M 10,5 rem, G 15 rem por
  cartão; no celular, duas), as pastas antes dos arquivos, na ordem da lista. O
  cartão é a miniatura em 4:3 em cima (`.c41-miniatura`; a foto cobre, o PDF
  mostra o topo da página) e o nome em até duas linhas (`line-clamp-2`) com o
  inteiro, o tipo, o tamanho e quem mandou na dica; embaixo, a data e o tamanho
  em `text-helper` (no P, só o nome). Sem miniatura, o `IconeDoArquivo` grande,
  na cor do tipo; a pasta, o ícone dela na cor da marca. A caixinha fica no
  canto de cima à esquerda e o "⋯" (as mesmas ações da linha) à direita; os
  dois aparecem ao passar o mouse, com o foco dentro ou com algo marcado, e
  ficam à vista onde não há mouse. Marcado, a borda e o fundo da marca. O link
  cobre o cartão inteiro, e as setas andam pela grade (← → de um em um, ↑ ↓ uma
  fileira), Enter abre e Espaço marca. Cartão não é o `Card`: é peça de grade,
  sem título nem seções, por isso tem classe própria.
- **A prévia ao lado da lista** (`arquivos/PainelDePrevia`): o clique no
  arquivo, nos dois modos, abre o `SlideOver` com o fundo leve (`max-w-xl` no
  computador, a tela inteira no celular) — Ctrl/⌘ ou o botão do meio seguem
  abrindo numa aba nova, pelo link. Em cima, "Baixar", "Abrir em nova aba", o
  "⋯" do arquivo e "‹ 3 de 12 ›"; no meio, o PDF no visualizador do navegador
  (num quadro) ou a foto inteira (`.c41-previa-do-arquivo`, até 62% da altura);
  o que não é PDF nem foto mostra o ícone grande e "Baixe para abrir"; embaixo,
  os selos do arquivo e os dados em `ParesRotuloValor` (tipo, tamanho,
  modificado, enviado por, pasta). ← e → passam para o anterior e o seguinte da
  mesma pasta; Esc fecha. O arquivo que sai da lista fecha a prévia.

**Só nos Arquivos:**

- **O modo é lembrado por pessoa em cada pasta**, como o "Exibir" do Explorador
  (preferência `arquivos.exibicao`, regra pura em `lib/drive/exibicao.ts`): a
  escolha numa pasta vale só para ela (as últimas 200); no primeiro nível vira
  o padrão da pessoa para as pastas em que ela nunca escolheu. O tamanho é um só
  para toda a grade. A troca é na hora; a gravação vai depois, sem esperar.
- **A sugestão "Ver em grade"**: numa pasta em que a pessoa nunca escolheu, em
  Detalhes, com 3 ou mais arquivos e pelo menos 60% deles foto ou PDF, uma linha
  discreta em `text-helper` ao lado da contagem — "Quase tudo aqui é foto ou
  PDF. Ver em grade · Não sugerir nesta pasta". Nunca troca sozinha; fechada,
  não volta naquela pasta.
- **A miniatura** é a primeira página do PDF ou a foto reduzida, em WebP de até
  320 px, gerada quando o arquivo entra (`lib/drive/miniaturaServidor.ts`) e
  servida pela rota `/api/arquivos/[id]/miniatura`, com a régua do arquivo. Os
  arquivos antigos ganham a deles pelo `scripts/miniaturas-dos-arquivos.ts`.
  Até lá, e se a imagem não vier, o ícone — a grade nunca quebra.
- **Arrastar e soltar (G1) vale na grade**: o cartão leva os mesmos atributos da
  linha, e a pasta acende com o contorno da marca. As pastas abertas pela
  setinha (E1) ficam para o Detalhes; a grade mostra o nível da pasta aberta.

### Exceções (ficam fora do casco, de propósito)

- **Planilha:** a DRE e seus relatórios (`TabelaDaDre`, `RelatorioAnual`,
  `RelatorioOrcadoRealizado`), as grades de orçamento e de previsto
  (`GradeDoOrcamento`, `GradeDoPrevisto`, `CenarioDoFluxo`), as comparações das
  análises da DRE (`AbasDeAnalise`, `SimuladorDeCenarios`), os relatórios
  contábeis do Contábil Core (DRE, balancete com recuo de nível, livro caixa) e
  a tabela dinâmica dos Relatórios. Rótulo à esquerda com recuo de hierarquia,
  número à direita — centralizar desmancha a leitura (exceção já escrita no
  plano de correção).
- **Tabela só para o leitor de tela** de um gráfico (`sr-only`:
  `PontosPorSemana`, `GraficoDaTransicao`).
- **Conteúdo, não lista:** a tabela dentro da resposta da Ceci, a descrição da
  vaga no 41 Carreiras e a prévia de uma planilha anexada.
- **Grade de digitação:** a tabela de itens da Calculadora da reforma
  (`tributario/calculadora/CalculadoraDaReforma.tsx`). Cada linha é um
  formulário (NCM, base, quantidade…), com `table-fixed` e `<colgroup>`, e no
  celular vira bloco (`max-lg:block`); o respiro de 12px do casco e a
  centralização desmontariam a digitação. O cabeçalho já copia o do casco
  (`bg-table-header-bg`, `text-table-header-fg`). Decidido em 05/12/2026 sem o
  Kauan (BUG-1079/MEL-1067): fica no congelado; a alternativa é levar a grade
  ao casco com `c41-a-esquerda` nas colunas de campo.

### O que mudou no lote final da Sessão F (05/12/2026, BUG-1079)

Saíram do congelado mais 16 arquivos (26 tabelas, contando a do leitor de tela
do gráfico da transição, que segue `sr-only`): o Tributário inteiro menos a
grade da Calculadora (as constantes de `tributario/estilos.ts` passaram a só
levar o espaço entre colunas, a largura pelo conteúdo nos valores e o fio da
linha — `LINHA`, no `<tr>` —, e `ROLAGEM_DA_TABELA` deu lugar ao
`TabelaPadrao`), a conta de cada tributo no detalhe da Calculadora, as três
tabelas do documento da Revisão contábil (com o cabeçalho que faltava nas
Rubricas), a análise da Revisão contábil, a prévia da importação de cadastro
do Contábil Core, o "antes e depois" da trava do Acessórias e a lista do envio
em lote nos Honorários, a página pública dos eventos do mês e as duas listas de
marcar do Financeiro.

**Lista dentro de janela** (`JanelaDaBaixaEmLote`, `RegraDeConciliacao`):
continua tabela, no casco, com o cabeçalho parado no alto (`thead` com
`sticky top-0`) e a altura limitada no `TabelaPadrao`. Conta (ou linha do
extrato) e valor se leem lado a lado, e a coluna da marca leva o nome só para
o leitor de tela. Decidido sem o Kauan; a alternativa é virar lista em linhas
(`c41-casco-lista`), sem cabeçalho.

### O que mudou no PR do alinhamento (04/12/2026)

Saíram do congelado 30 arquivos (64 tabelas; de 111 em 64 arquivos para 47 em
34): o DP 2 inteiro (as telas já usavam a classe do casco por uma constante, e
passam ao `TabelaPadrao`), as abas de Contratos e honorários (com o
`CabecalhoDeAcoes` no lugar do "AÇÕES" escrito) e o histórico de envios ao
Acessórias, as Métricas e as mensagens padrão do Atendimento, a prévia da
importação de lançamentos, o de-para da Domínio, os documentos da Revisão
contábil e a revisão do contrato social pela IA.

### Falta levar ao casco

Desde o lote 4 (18/12/2026, abaixo) o congelado de `tabela-fora-do-casco` tem
só dois arquivos, que pedem decisão de desenho:

| Arquivo | Por que ainda não foi |
|---|---|
| `kanban/TaskListView.tsx` | Lista de tarefas com as linhas de grupo e de etapa na largura toda (`colSpan={5}`), cabeçalho `sticky`, árvore na primeira coluna e arrastar e soltar. No casco, a regra `linha-na-largura-toda` acusaria os grupos, e o respiro de 12px mudaria a altura das linhas. Falta escolher como o grupo se escreve sem a célula na largura toda. |
| `tributario/calculadora/CalculadoraDaReforma.tsx` | A grade de digitação (exceção acima, decidida em 05/12 sem o Kauan). |

As exceções de planilha, de gráfico (`sr-only`) e de conteúdo saíram do
congelado e foram para o `PERMITIDOS` da guarda (`varredura.ts`), com o motivo
escrito: arquivo novo desses tipos entra ali pelo PR, com a revisão do Kauan.

### O que mudou no lote 4 (18/12/2026, MEL-1473)

Troca de casca, sem redesenho: as tabelas com a moldura `.c41-tabela` escrita à
mão (ou sem moldura) passaram ao `TabelaPadrao` — ou ao `TabelaNoDesktop
padrao`, quando a tela já tinha os cartões do celular —, e a busca, os botões da
lista e a contagem que ficavam soltos acima da tabela entraram na barra do
`CascoDaTabela`. O congelado foi de 71 tabelas em 59 arquivos para 2 em 2; a
`linha-na-largura-toda` foi a zero.

- **Páginas:** Autorizações (DCTFWeb, guias), Ceci, Reinf, DRE econômica (o
  resultado por centro de custo é lista, não planilha), Coordenadores, Processos
  da empresa e Relatórios do Societário, Robô e Parâmetros e Simulador do Valora.
- **Cadastros e listas:** Contatos, Empresas, Pessoas, Colaboradores,
  Candidatos, Listas do quadro, Categorias dos chamados (busca, contagem, "Abrir
  todos" e "Nova categoria" na barra), Central de operações, Matriz do time,
  Assinaturas, acordo da Cobrança e nota da triagem.
- **Fiscal, SPED, conciliação e Societário:** participantes, produtos, vínculos
  do NCM, guias do portal, reforma da nota, ajustes IBS/CBS, apuração, quadro de
  CFOP, painel de classificação, transações da conta, advogados e testemunhas,
  modelos de documento e taxas do processo.
- **Tributário, DRE e Contábil Core:** cronograma e preços da reforma, rascunho
  da DRE, fluxo de caixa (lista por mês e por empresa, com cartões — não é
  planilha), gastos do cartão (busca e contagem na barra) e o extrato × SISPAG
  (os botões de situação nos `recortes`, a busca e a contagem na barra).

**Sem a célula na largura toda:**

- O vazio que era uma linha "Nenhum…" com `colSpan` virou o `EmptyState` no
  lugar da tabela (SLA do Societário, quadro de CFOP, apuração do SPED,
  categorias dos chamados, extrato × SISPAG).
- A linha do grupo (categorias dos chamados) e a do dia (Auditoria) mantêm as
  colunas: o rótulo na primeira, as outras vazias. Na Auditoria o rótulo do dia
  tem largura zero e passa por cima das células vazias, para não alargar a
  coluna Quando.
- O total do quadro de CFOP é "Total" mais uma célula por coluna.
- O detalhe aberto do extrato × SISPAG abre dentro da célula Observação, numa
  caixa `bg-surface-2`, em vez de uma linha inteira embaixo.
- O motivo de a linha dos feriados locais entrar ou não virou a coluna
  Situação ("Entra" / "Fica de fora", com o motivo), como na regra da linha que
  falhou.

Nas tabelas que **já** estão no casco, o texto longo e a coluna de ações seguem
o desenho antigo até cada tela ser tocada: a regra vale para tela nova e para a
que for mexida.

## Valor longo: a barreira (09/12/2026, BUG-1286)

Um valor sem espaço — a senha de 100 caracteres do cofre de Senhas, uma URL,
um e-mail, uma observação colada — esticava a coluna até caber, a tabela
ganhava rolagem lateral e as colunas desregulavam. A barreira mora no casco e
nas peças comuns, e vale em toda tabela sem a tela fazer nada:

1. **O texto da célula parte a palavra que não cabe.** Todo `<td>` da
   `.c41-tabela` tem `overflow-wrap: anywhere` (`globals.css`). Ao contrário
   do `break-words`, o `anywhere` tira a palavra longa da largura mínima da
   coluna — é isso que segura a tabela na largura da tela.
2. **A coluna curta não quebra.** Data, valor, selo e ações com
   `COLUNA_PELO_CONTEUDO` (`w-px whitespace-nowrap`) seguem numa linha: o
   nowrap vence o `anywhere`. Número e data em coluna sem o
   `COLUNA_PELO_CONTEUDO` podem partir quando a tabela aperta: ponha a
   constante (já era a regra de 04/12).
3. **O corte numa linha tem teto.** O `.truncate` dentro da célula sem
   `max-w-*` ganha `max-width: 20rem` (na camada de componentes: o `max-w-*`
   da tela ganha). Sem teto, a coluna se media pelo texto inteiro e o corte
   nunca acontecia. Fora da `table-fixed`, em que a largura vem do `<col>`.
4. **No celular, o cartão.** `Cartao` tem `wrap-anywhere` e o nome do
   `TopoDoCartao` encolhe (`min-w-0`): o valor sem espaço quebra dentro do
   cartão em vez de empurrar o valor à direita para fora da tela.

**Por tipo de coluna** (`TextoDaCelula`, `shared/ListaResponsiva`):

| Tipo | Como sai | Peça |
|---|---|---|
| Nome, título, descrição | Até **duas linhas**, partindo a palavra sem espaço; corta com reticências na segunda; o texto inteiro na dica | `<TextoDaCelula linhas={2}>` (`CORTE_EM_DUAS_LINHAS`) |
| Valor técnico — senha revelada, token, chave, URL, e-mail, usuário | **Uma linha** com reticências e a dica; o botão de copiar ao lado, quando a tela tem | `<TextoDaCelula>` (padrão; `CORTE_NUMA_LINHA` para um link) |
| Data, valor, selo, ações | Uma linha, sem quebrar, com a largura do conteúdo | `COLUNA_PELO_CONTEUDO` |
| Texto solto na célula, sem peça | Quebra onde precisar, sem limite de linhas (a barreira 1) | — |

- A dica é a de sempre (`DicaFlutuante`): só abre quando o texto foi cortado
  — na largura, no `.truncate`; na altura, no `c41-duas-linhas`. O
  `c41-cortavel` do `TextoDaCelula` leva a dica também ao cartão do celular,
  fora da tabela.
- O `TextoDaCelula` sem `linhas` continua numa linha (escolha A do
  alinhamento, MEL-1067): as telas que já o usavam no nome não mudaram. O
  `linhas={2}` entra no nome e na descrição das telas tocadas.
- Célula que não pode partir palavra (o nome de pessoa em Usuários, que
  quebra entre as palavras, BUG-1082) escreve `break-words` no texto, que
  volta ao `break-word`. O chip de setor (`SectorChip`) já traz o
  `break-words`: o nome do setor quebra entre palavras, nunca no meio de uma.
- Tabela fora do casco (`tabela-fora-do-casco`) não recebe a barreira 1 e 3.
  A lista de tarefas (`kanban/TaskListView`), a única lista de verdade nesse
  grupo, segura o título com teto no próprio título (`truncate max-w-80`,
  20rem): o título comum aparece inteiro e o longo sem espaço para no teto e
  corta. Uma trilha `minmax(0, 1fr)` no lugar do `flex` deixava a coluna sem
  mínimo nenhum, e no tablet o título virava "F…".
- Planilha e relatório largo (as exceções acima) continuam rolando de lado
  pelo `min-w` deles; o que não acontece mais é uma célula sozinha criar a
  rolagem.

Telas conferidas em 09/12/2026: Senhas do Apoio (título e empresa em duas
linhas, usuário, URL e a senha revelada numa linha com a dica, ao lado do
copiar), contas do Omie nas Integrações (empresa em duas linhas, App Key numa
linha), a lista de tarefas e os nomes de arquivo cortados do Arquivos (com a
dica). Usuários, Contatos, Chaves de API e Webhooks já usavam o
`TextoDaCelula` nos valores técnicos; Empresas, Contas a pagar e a receber,
Documentos fiscais e a busca do Arquivos são `table-fixed`, com o corte na
largura da coluna; o Controle interno e as categorias dos Chamados ficam com a
barreira do casco; a lista de Chamados é de cartões com `min-w-0`.

## A linha que falhou (10/12/2026, BUG-1321)

No backup da plataforma, a rodada que falhou era uma célula com `colSpan` de
toda a largura ("Falhou" e o motivo). Com o motivo longo, a tabela se
desmontava: a coluna Quando esticava, a linha boa ficava altíssima e a coluna
da ação, sem cabeçalho, saía com uma letra por linha. A regra:

- **Nada de `colSpan` numa lista.** A linha que falhou tem as mesmas colunas
  das outras; o que ela não tem sai "—" em `text-fg-muted`, e a célula da ação
  fica vazia.
- **A situação numa coluna própria**, logo depois da data
  (`COLUNA_PELO_CONTEUDO`): o selo ("Certa", "Passou" em verde; "Falhou" em
  vermelho) e, quando falhou, o motivo ao lado, numa linha, cortado com a dica
  (`TextoDaCelula largura="max-w-56"`, `text-danger-fg`). A linha que falhou
  pode levar o fundo `bg-danger/5`, nunca como a única marca.
- **A ação da linha** é botão (`Button variant="secondary" size="xs"`), numa
  linha só, na coluna do `CabecalhoDeAcoes`.

## A linha que abre a ficha (05/12/2026, Ajustes Connect, ponto 21)

Na lista de Documentos fiscais só o número abria a nota, e nem quem usa a tela
todo dia achava esse caminho. Agora, quando a linha leva a uma ficha, a linha
inteira abre a ficha:

- O link continua num texto da linha, o número ou o nome. É ele que o Tab e o
  leitor de tela encontram, com um `aria-label` que diz o que abre ("Abrir NF-e
  123/1").
- O link ganha `after:absolute after:inset-0 after:content-['']`, e a `<tr>`
  (ou o `Cartao` do celular) ganha `relative`. Com isso, o clique em qualquer
  ponto da linha cai no link, e o acender da linha no hover (`.c41-tabela`)
  mostra que ela é clicável.
- Isso só vale quando a linha não tem outro controle, como botão, caixa de
  marcar ou menu. Se tiver, o controle fica embaixo do `::after`. Nesse caso,
  use a coluna "Abrir" (`CabecalhoDeAcoes`) ou ponha o controle com
  `relative z-10`, como no `CartaoDoChamado`.

Exemplo: `src/components/fiscal/AcervoTable.tsx`.

Quando a ficha é uma gaveta ao lado da lista (o título de Contas a pagar e a
receber, 06/12/2026, MEL-1150, como o produto do Estoque do cliente), o link
leva ao mesmo endereço com o parâmetro da gaveta (`titulo=`), sem perder os
filtros (`enderecoComTitulo`), e `scroll={false}`. A gaveta abre por link,
volta com o "voltar" do navegador e fecha tirando o parâmetro. A linha inteira
abre a gaveta: o link é o nome, com o `aria-label` "Abrir o título de …" e o
`::after`; a caixa de marcar, os selos com link e as ações ficam por cima, com
`relative z-10`, e não abrem a gaveta. Exemplo:
`src/components/financeiro/GavetaDoTitulo.tsx`.

## Coluna de prazo (06/12/2026, decisão D4, MEL-1083)

Numa coluna de prazo (vencimento, período concessivo, validade), **o selo vai
só no que pede ação**:

| Situação | Como sai |
|---|---|
| Vencido | `Selo tom="perigo"` com o nome da tela ("Vencida", "Vencido"). |
| Perto de vencer | `Selo tom="atencao"` com os dias: "Vence em 41 dias", "Vence hoje". A janela é a do módulo (60 dias nas férias, 30 nos dependentes do DP 2). |
| No prazo | Texto apagado ("A vencer", "Em dia"), sem selo. |
| Sem data | Texto apagado ("Sem data"). |

A peça é `PrazoDaLinha` (`src/components/shared/PrazoDaLinha.tsx`), com
`situacaoDoPrazo(fim, agora, diasDeAtencao)` para a regra e
`textoDoPrazoParaFiltro` para o funil da coluna (o "perto" vira "Vence em até
N dias", sem um valor por linha). Usada em Férias e nos dependentes do DP 2.

Por quê: em Férias só o vencido tinha selo, e o "A vencer" em texto nas outras
linhas parecia um selo faltando; nos dependentes, todas as linhas tinham selo,
inclusive o verde "Em dia", e o que pedia ação não se destacava. Selo em todas
as linhas (alternativa B) dava mais ruído; texto com ícone (C) fugia do `Selo`
das outras listas.

## Empresa e categoria numa lista (08/12/2026, Notion 07/12, ponto 7, tema 10A)

Em Contatos, a empresa em link azul e os papéis em selo azul deixavam a tabela
toda de uma cor. O jeito escolhido (alternativa A, MEL-1187):

- **A empresa numa coluna de outra lista** sai como no cadastro de Empresas:
  o quadradinho do logo (ou as iniciais) e o nome em texto normal (`text-fg`),
  que **sublinha só no passar do mouse** e continua abrindo a ficha. A peça é
  `EmpresaNaCelula` (`src/components/shared/EmpresaNaCelula.tsx`); passe a
  largura máxima da coluna em `className` (`max-w-64`) para o nome cortar com
  a dica.
- **Categoria (papel, tipo) que não é situação** vai em `Selo tom="neutro"`
  com um **ponto de cor** (`ponto="var(--c41-grupo-…)"`): a cor fica só no
  ponto e vem da área de uso, não de uma cor nova por categoria. Os papéis do
  contato usam `corDoPapel` (`lib/contatos/papeis.ts`); "Outro" fica com o
  ponto cinza. Vale na lista de Contatos e nos cartões da aba Contatos da
  ficha da empresa.

## O Badge saiu: categoria é o Selo com ponto (18/12/2026, decisão 1, MEL-1473)

Na auditoria dos componentes de 18/12/2026 o Kauan escolheu a opção A: o
`Badge` sai do padrão. Havia duas peças para a mesma pílula — o `Selo` para a
situação e o `Badge` para a categoria (escolha 2A de 08/10/2026) —, e o
protótipo feito no Claude escolhia ao acaso entre as duas.

- **Situação** de uma linha ou registro ("Vencida", "Em análise",
  "Concluída"): `Selo` com `tom` (`neutro`, `marca`, `atencao`, `perigo`,
  `sucesso`). Quem tem um mapa situação → variante do Badge passa ao `Selo`
  com `tomDaVariante`, sem reescrever o mapa.
- **Categoria** (tipo, origem, setor, etiqueta de classificação): `Selo`
  neutro com `ponto` na cor da área (`<Selo ponto="var(--c41-grupo-…)">`),
  como na seção acima. A cor fica no ponto; o texto diz o que é.
- **Ativo/inativo** de cadastro segue na bolinha (`StatusDot`).

O `ui/Badge` fica marcado `@deprecated` até o último uso sair. A guarda
(`badge-obsoleto`) conta cada `<Badge>` fora de `ui/` e `shared/`: o legado
de 18/12 ficou congelado (54 em 41 arquivos) e só baixa.

## A `.c41-tabela` à mão não é casco (18/12/2026, MEL-1473)

A classe `.c41-tabela` é a que o `TabelaPadrao`, o `TabelaNoDesktop` e o
`CASCO_DA_TABELA` (`shared/ListaResponsiva`) põem na moldura. Escrita à mão numa
`<div>` em volta da `<table>`, ela desenha a moldura sem a barra do casco (busca,
Filtros, contagem) e sem o vazio no lugar certo. Desde 18/12/2026 a guarda não
a aceita mais como casco: a `<table>` num arquivo que só tem a `.c41-tabela`
cai no `tabela-fora-do-casco` (o legado do dia ficou congelado: 72 em 60
arquivos). Use o `CascoDaTabela` com o `TabelaPadrao`, como na receita da lista.

## Paginação na memória e a `TabelaDeDados` (18/12/2026, MEL-1473, lote 3)

**A paginação é sempre o `Pagination`** (`shared/Pagination`). Ele tem dois
modos:

- **Pelo endereço** (`buildHref`): a lista que o servidor pagina. A página mora
  na URL e cada botão é um link.
- **Local** (`aoMudar`): a lista que já veio inteira e se pagina na memória. A
  página é um estado da tela e cada botão chama `aoMudar(pagina)`.

Nada de "Anterior / Próxima" escrito à mão. Com uma página só, o `Pagination`
some. `compacta` serve a um painel estreito (a revisão da conciliação, com duas
colunas lado a lado). O "Voltar ao início / Próxima página" das listas do motor
SPED (`PaginacaoDoMotor`) fica: o motor só devolve o cursor da próxima, não há
número de página. O "Anterior / Próxima" do holerite também fica: troca de
pessoa, não de página.

**A tabela "colunas + linhas" de dado lido é a `TabelaDeDados`**
(`shared/TabelaDeDados`). Ela recebe as colunas e as linhas (`{ id, celulas }`)
e cuida do resto:

| Prop | O que faz |
|---|---|
| `busca`, `rotulo` | Põem a tabela no `CascoDaTabela`, com a busca nas linhas carregadas e a contagem na barra. Sem eles, só a moldura (para dentro de um casco, de um `Card` ou de um bloco com título). |
| `porPagina` | Linhas por página (50). A página é local, ou da URL com `paginaNoEndereco`. |
| `paginacao="mostrar-mais"` | Para fila de decisão (os pagamentos a conferir, até 2000): o "Mostrar mais" traz o lote seguinte sem tirar as linhas de cima. |
| `noCelular="rolar"` | A tabela rola de lado no celular, em vez de virar cartões. |
| `alinhamento="topo"`, `marcada` | Célula de várias linhas; a linha aberta no painel ao lado. |
| `vazio`, `descricaoVazio`, `vazioComMoldura` | O `EmptyState`. Na barra, é filho direto do casco; sem barra, a moldura é a de fora (ou a borda da tabela, com `vazioComMoldura`). |

Ela substitui as quatro cascas por módulo: a `TabelaContabil` (Contábil), a
`Tabela` do SPED local, a `TabelaFiscal` da prévia e a `TabelaLivre` do motor.
Os nomes antigos ficam como uma linha que chama a `TabelaDeDados`, porque dezenas
de telas os usam. Tabela com a linha que abre a ficha, ordenação ou filtro por
coluna continua montada com o `CascoDaTabela` e o `TabelaPadrao`.
