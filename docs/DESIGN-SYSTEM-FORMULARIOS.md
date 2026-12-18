# Design system — rodapé, setores e configuração

Regras de 02/12/2026 (melhoria-974). Complementam as de 30/09 em `docs/PLANO-CORRECAO-DESIGN.md` e as de campos e busca em `docs/DESIGN-SYSTEM-CAMPOS.md`.

Saíram da varredura de padrão visual dos Ajustes Gerais (Fase 8, PRs 3 a 5;
decisões 28 e 55 do Kauan). Como as de 30/09, a regra vem com o componente que
a cumpre — tela nova usa o componente, não reescreve o desenho.

### Rodapé de formulário

- Todo rodapé de formulário é o `ui/FormFooter`: `[erro ou nota] … [Cancelar]
  [Salvar]`, à direita, o principal por último. Modal e painel usam `onCancel`;
  página usa `cancelHref`; o editor que salva por clique, fora de um `<form>`,
  usa `onSubmit` (o botão vira `type="button"`).
- **Rodapé preso no pé da tela** (o botão à vista enquanto se escreve um texto
  longo) é o `fixo` do `FormFooter`, nunca uma `div sticky` à mão. O valor diz
  em que recipiente a barra encosta, porque a margem negativa é o padding dele:
  `true`/`"pagina"` (`PageContainer`, `p-6`), `"modal"` (`Modal`, `px-5 pb-5`),
  `"lateral"` (`SlideOver`, `px-5 py-4`) e `"cartao"` (`Card` `p-4`). A moldura
  é sempre a mesma: linha em cima, o fundo do recipiente, de borda a borda,
  `py-3`, e os botões com 44px no celular.
- Barra fixa que não é de formulário (o pé do painel dos Honorários, com o "⋯"
  à esquerda) usa `molduraDoRodapeFixo(onde)`, a mesma moldura.
- O rodapé fixo só fica no fim do recipiente que rola — o último filho dele.
  Recipiente com outro padding não inventa margem: ganha o padding do padrão
  (o editor de fluxo passou a `p-6`).
- O "Cancelar" do rodapé já volta para a lista; a página não repete um
  "Voltar para a lista" no cabeçalho.

### Rodapé de janela que não é formulário (17/12/2026, MEL-1404)

O resultado com um "Fechar", a importação com "Cancelar · Conferir" e os botões
que mudam com a etapa usam o `RodapeDaJanela` (`src/components/ui`): a linha de
cima, 24px do último campo e os botões à direita, como o `FormFooter`. A
varredura das telas dos setores achou 66 rodapés montados à mão em 54 arquivos,
uns com a linha e outros sem.

**O respiro é um só, 24px** (`RESPIRO_DO_RODAPE`), no rodapé solto e no preso ao
pé da janela (`fixo`). Quando o formulário tem `gap` ou `space-y`, ele já conta,
e a margem só completa: ninguém soma margem na tela. Antes, a janela sem `gap`
(quase todas as do DP) ficava com os botões a 8px do último campo.

Entre campos, `gap-4`. A regra `rodape-a-mao` do teste-guarda cobra o rodapé.

### "Todos os setores"

- Quem vê o escritório inteiro — Super Admin, Administrador e Diretoria
  (`isFullAccess`) — aparece com **"Todos os setores"**, nunca com a lista dos
  setores marcados no cadastro. A regra é `lib/auth/todosOsSetores`
  (`veTodosOsSetores`, `rotuloDosSetores` para texto corrido) e o desenho é o
  `ui/SetoresDaPessoa` (um `SectorChip` com a cor da marca; os outros, um chip
  por setor e "+N" com a dica do app).
- Só o papel decide. Quem tem todos os setores marcados sem o papel de acesso
  total continua com a lista: o setor criado amanhã não é dele.
- No formulário de usuário, para esses papéis, o acesso aparece como "Todos os
  setores" e o seletor vira "Setores no menu" — os marcados continuam valendo,
  são os que aparecem na troca de setor do topo.
- Onde vale: Sua conta, Usuários (tabela, cartão e formulário), aba Acesso da
  pessoa, Permissões › Pessoas e Gestão › Coordenadores.

### Telas de configuração

- Um formato só (decisão 55): **um cartão por bloco**, o título dentro do
  cartão (`text-card-title`) com a explicação no **"?"** ao lado (a dica do
  app, `AjudaDoCampo`), os campos embaixo e o `FormFooter` no fim. É a
  `ui/SecaoDaTela` com `ajuda` (o "?"), `acao` à direita do título e `id`
  para link ao meio da tela, empilhada num `div` com `flex flex-col gap-4`.
  Até 18/12/2026 (MEL-1473, lote 3) era a cópia
  `configuracoes/SecaoDeConfiguracao`, que saiu
  ([receitas](./DESIGN-SYSTEM-RECEITAS.md), receita 2).
- Sai o formato de duas colunas (escolha 1B de 15/10: ícone, título e parágrafo
  à esquerda, campos à direita). Sem segundo cartão dentro do bloco.
- A explicação é curta e vai no "?", não em parágrafo (a regra do "Menos
  texto", #646). Aviso de bloqueio, de erro ou de consequência (sessões
  encerradas ao trocar a senha) continua visível.
- Dois blocos do mesmo assunto, curtos, podem ir **lado a lado e na mesma
  altura** (Prazos e Lembretes, Quem atende e Quem abre, nos Chamados, 04/12/2026,
  MEL-1070): `lg:grid-cols-2 items-stretch`, cada `SecaoDaTela` com
  `className="h-full flex flex-col"`, o formulário `flex flex-1 flex-col` e o `FormFooter`
  num `div` com `mt-auto`, para os dois rodapés ficarem na mesma linha.
- Onde vale: Sua conta, Empresa (tenant), Workspace e Cálculo de rescisão (a
  do escritório e a da empresa). As Configurações do Atendimento estão em abas
  (6F, MEL-965) — um cartão por aba, com grupos — e o DP 2 tem o seu `Secao`;
  os dois ficam para a sua própria rodada.
- **Configuração de módulo mora nas Configurações** (07/12/2026, Notion 07/12,
  pontos 34 e 35, MEL-1211 e MEL-1212): em `/admin/<tela>`, com a trilha
  "Configurações › área", o `PageHeader` só com o título e as abas por endereço
  (`AbasDeLink`, `?aba=`), e não num endereço do próprio módulo com "Voltar ao
  módulo". O Atendimento saiu de `/atendimento/configuracoes` para
  `/admin/atendimento` (abas Canais, Horário, Equipe e setores, Desfechos,
  Mensagens prontas, Modelos da Meta), e os Assuntos das solicitações viraram
  aba do Portal do cliente (`/admin/portal?aba=assuntos`). O endereço antigo
  redireciona, levando a aba ou o painel aberto. O módulo leva até lá pelo botão
  "Configurar".
- **Lista de cadastro dentro da configuração é a tabela padrão**: o
  `CascoDaTabela` com `buscaAEsquerda` (busca, Filtros com a situação — Ativos
  no padrão —, "+ Novo" na barra e a contagem à direita), a tabela no
  `TabelaPadrao` e criar/editar na `JanelaDeCadastro` com `voltarPara` (era o
  `PainelDeCadastro` até 18/12/2026, MEL-1473, lote 3). Exemplo: a aba Assuntos
  das solicitações (`app/(app)/admin/portal/assuntos.tsx`).

### Lista de ajustes

Regra de 06/12/2026 (Ajustes Connect, ponto 10, alternativa B, MEL-1143),
nascida no Prêmio do mês da Academia.

- Quando cada item de um bloco **liga e desliga** e, ligado, pede um valor (o
  prêmio do pódio e o da maior evolução), cada item é uma `ui/LinhaDeAjuste`:
  o título com o "?" à esquerda, o `Switch` à direita e o campo embaixo, que só
  aparece ligado. Desligado, fica uma linha curta dizendo o que isso quer dizer
  ("Sem prêmio do pódio neste mês").
- As linhas vão empilhadas numa lista com borda e divisória
  (`divide-y divide-border rounded-lg border border-border`), no cartão na
  largura da tela, com o `FormFooter` no fim.
- Desligar não apaga o valor: quem usa guarda o texto, que volta ao religar, e
  o servidor grava o interruptor à parte (no prêmio, as colunas `podioLigado` e
  `evolucaoLigada`). Texto vazio não é o jeito de desligar; ligado sem valor é
  erro.
- O que escolhe o recorte do bloco (o mês do prêmio) fica **centralizado** no
  alto, com um respiro (`mt-6`) antes da lista — observação do Kauan: colado,
  ele se lia como mais uma linha da lista.


### Cadastro de mais de um tipo numa janela só

Regra de 08/12/2026 (Notion 07/12, ponto 32, opção A do tema 11, MEL-1209),
nascida no Orquestrador (`ops/CadastroNoOrquestrador`): eram duas janelas —
"Nova automação" e "Novo site/app" — com oito campos em fila, do mesmo peso, e
o identificador técnico logo no início.

- **Uma janela para os tipos irmãos** (robô, site e app), com o tipo escolhido
  em cartões no topo: o `RadioGroup` na variante `cartao`, ícone e nome, três
  numa linha do `sm` para cima. Na edição, a mesma janela, com o tipo do
  registro marcado e os outros desabilitados.
- **Campos em seções pelo que significam** (`FormSection`, rótulo em caixa
  alta): "O que é" (nome, endereço, o que faz), "Quem cuida" (dono e, no robô,
  cliente ou grupo) e "Onde roda" (repositório e pastas) num
  `BlocoRecolhivel` fechado, com o resumo na linha (`bg-surface-2`, dentro da
  janela). Um erro num campo de dentro abre o bloco.
- **Identificador técnico gerado do nome** (`identificadorDoNome`, em
  `lib/ops/regras`): sem acento, minúsculo, ligado por "_", sem as palavras de
  ligação. Aparece numa linha embaixo do nome ("Identificador:
  importar_planilhas_dominio · trocar"); o "trocar" abre o campo. Na edição,
  a linha diz que ele não muda.
- **O estado que vale para o registro inteiro** ("Recebendo", "Ativo") é o
  `Switch` no rodapé, à esquerda (`esquerda` do `FormFooter`), longe dos
  campos e perto do salvar.
- **O botão diz o que cria**: "Cadastrar robô", "Cadastrar site",
  "Cadastrar app"; na edição, "Salvar alterações".

### Lista de itens que o formulário cria junto (0, 1 ou mais)

Regra de 09/12/2026 (MEL-1284, pedido do Kauan), nascida nos contatos do
cadastro da empresa (`contatos/ContatosNovosDaEmpresa`, regra pura em
`lib/contatos/novosDaEmpresa`). Era um primeiro bloco já aberto, um "Adicionar
contato" fantasma solto embaixo e, em cima, uma seção "Contato" com o e-mail e
o telefone da empresa — pareciam uma seção do "primeiro contato" e outra dos
"adicionais".

- **Uma lista só, no desenho da lista da ficha**: o `ListaComTitulo` com o
  nome da lista, a contagem no `Contador` e o "+ Adicionar …" na linha de
  título (`Button variant="secondary" size="xs"`, o mesmo do "+ Novo contato"
  da aba Contatos). O botão fica à vista com 0, 1 ou 20 itens e só some no teto.
- **Cada item é o mesmo bloco**: a linha "Contato N" com o remover
  (`IconButton` com a lixeira) à direita, em todos — inclusive no primeiro —, e
  os mesmos campos embaixo (`FieldGrid`, `CampoForm`). Os blocos ficam em
  `<ul className="divide-y divide-border">`, cada um um grupo com o título
  (`role="group"` + `aria-labelledby`).
- **Começa vazia** quando o item é opcional, com o `VazioDeSecao` dizendo o que
  entra ali e que dá para salvar sem. O bloco acrescentado recebe o foco no
  primeiro campo. Bloco em branco não vai no envio; com algo preenchido, o
  campo que identifica o item (o nome) passa a ser pedido.
- **Item obrigatório** (ao menos um) não ganha seção à parte para o primeiro:
  a lista começa com um bloco, no mesmo desenho. Ainda fora deste desenho: as
  "Empresas e papéis" do formulário de Contatos (`ContatoForm`), em que o
  primeiro bloco é obrigatório e o remover só aparece com dois ou mais.
- **Dado do próprio registro não fica com cara de item da lista**: o e-mail, o
  telefone e o site da empresa são a seção "Canais da empresa", com a frase que
  diz que as pessoas vão na lista abaixo.

### Prévia antes de gravar no Omie do cliente

Desde 08/12/2026 (MEL-1150 fase 2, módulo 4), toda tela que grava no Omie de
uma empresa cliente passa por uma prévia antes de confirmar — o componente
`PreviaNoOmie` (`src/components/omie/PreviaNoOmie.tsx`), sobre a
`PreviaDaGravacao` da base de gravação (`lib/integracoes/omie/gravacao.ts`).
Contas a pagar e a receber e os Contratos de serviço (08/12/2026, FUN-1262)
usam agora; compras, cobrança e produção usam a mesma peça quando gravarem.

- **O formulário pede a prévia, a prévia grava.** O botão do formulário diz
  "Ver o que muda no Omie"; o da prévia diz o que grava ("Lançar o pagamento
  no Omie", "Incluir as 3 parcelas no Omie"). "Voltar" devolve ao formulário
  com o que foi digitado (o formulário fica montado, escondido).
- **No alto, o aviso âmbar com a nuvem:** "Vai gravar no Omie da empresa X" —
  é o Omie do cliente, e a pessoa precisa ver de quem.
- **Campo a campo, "no Omie hoje → depois":** o de antes riscado e apagado, o
  novo em destaque; "vazio" quando não há. Na inclusão, só o novo.
- **Várias gravações** (o lote, as parcelas): até três abertas; acima disso,
  cada uma num `BlocoRecolhivel` fechado, com o registro na linha.
- **Desfazer no Omie** (cancelar a baixa) tem o botão de confirmar vermelho.
  Quem não pode desfazer (só o administrador do setor) vê o botão apagado, com
  o motivo na dica.
- **O erro do Omie** aparece no rodapé da prévia, já traduzido, sem o
  "ERROR:" — a mensagem dele vai junto, porque é ela que diz o campo que falta.
- **Na tela que já tem o caminho do Connect**, a conta que vem do Omie diz
  isso antes do formulário, num `Aviso tom="marca"` com a nuvem ("Esta conta
  vem do Omie: o pagamento vai para o Omie da empresa X"), e só oferece o que
  o Omie aceita (as contas ligadas a uma conta corrente de lá; os cadastros com
  o código do Omie).
- **Ação sem formulário** (08/12/2026, FUN-1262, Contratos de serviço): ativar,
  suspender, reativar e faturar abrem a prévia direto numa janela (`Modal`),
  que a pede ao abrir; a recusa (permissão, situação, o Omie) aparece no lugar
  dela, num `Aviso`. A ação que cria no Omie o que não existia (faturar: a
  nota, a conta a receber) é do tipo `faturar` e mostra só o "depois", como a
  inclusão. A janela mora fora do botão ou do "Mais ações" que a abre
  (`useJanelaComPrevia` em `components/omie/contratos/AcoesDoContrato.tsx`).
- **Ação em pausa por decisão** (faturar contrato enquanto a NFS-e espera a
  reforma, decisão C5): o botão aparece apagado, com o motivo na dica, e a tela
  diz uma vez, num `Aviso tom="info"`, que o Omie continua fazendo sozinho.

### Boleto e PIX pelo Omie (08/12/2026, FUN-1263)

O mesmo caminho da prévia, para a cobrança da conta a receber que vem do Omie
(módulo 6 do plano do BPO, caminho A: a remessa CNAB continua no Omie).

- **A aba "Boleto e PIX" na gaveta do título**, só na conta a receber que vem
  do Omie: um bloco Boleto e um bloco PIX, com o rótulo em caixa alta como as
  outras abas. Sem boleto, o `VazioDeSecao` diz o que falta e traz o botão
  ("Gerar boleto no Omie"); o título que não pode ter boleto (sem conta
  corrente com cobrança, quitado) diz o porquê no lugar do botão.
- **Gerar, prorrogar e cancelar abrem o painel ao lado com a `PreviaNoOmie`**;
  prorrogar pede antes a data. Cancelar o boleto e o PIX fica no "⋯" (o que
  encerra vai no menu, vermelho) e é do administrador do setor: os outros veem
  o item apagado com o motivo.
- **Código para copiar:** a linha digitável e o PIX copia e cola vão no
  `CodigoParaCopiar` (`src/components/shared`) — o rótulo em cima, o código
  inteiro em letra de máquina numa caixa de apoio, que quebra onde precisar e
  nunca corta com "…", e o "Copiar" ao lado, que diz "Copiado" por um
  instante. Use a mesma peça para qualquer código que a pessoa cola em outro
  lugar.
- **A situação da remessa é selo:** "Esperando remessa" (âmbar, com a dica do
  que fazer no Omie) até alguém marcar; depois, "Foi na remessa em dd/mm".
  O boleto gerado direto no Omie leva só o selo "Gerado no Omie" (com a dica
  de que a remessa dele é feita lá) e não entra em "Esperando remessa"; se o
  Connect o prorrogar, volta a esperar a marca (09/12/2026, FUN-1263).
- **"Esperando remessa" é aba de Contas a receber**, só na empresa lida do
  Omie, com a contagem na aba: um `ListaComTitulo` por conta corrente (é por
  conta que o Omie gera o arquivo), com a seleção e "Foram na remessa (N)" na
  linha do título, e o `Aviso tom="info"` dizendo que a remessa é gerada no
  Omie.
- **Em lote:** "Gerar boleto das marcadas" na barra de seleção; a prévia diz,
  num `BlocoRecolhivel` fechado, as contas que ficam de fora e o porquê, e o
  resto segue.

### Rascunho de um formulário longo (09/12/2026, MEL-1292)

O primeiro é a Nova NFS-e (Emitir NFS-e), a pedido do BPO no CHA-21: a ordem
de serviço se prepara aos poucos (o pedido do cliente chega, falta o rateio, o
valor muda) e se emite depois. Vale para todo formulário que a pessoa precise
largar no meio e retomar.

- **"Salvar como rascunho" no rodapé da janela**, botão secundário ao lado do
  Cancelar; retomado, ele diz "Salvar rascunho" e grava por cima. Ao lado, a
  hora em que foi salvo ("Rascunho salvo às 14:32", em `text-helper`) e, no
  lugar dela, a recusa. A janela continua aberta: salvar não é terminar.
- **O rascunho é do registro de cima, não da pessoa** (na NFS-e, da empresa):
  quem pode emitir pela empresa vê e retoma qualquer um, porque no setor quem
  prepara nem sempre é quem conclui. A lista diz quem salvou por último e
  quando; nada é bloqueado por pessoa — o último a salvar vale.
- **A lista "Rascunhos" fica no corpo da tela, acima da lista principal**, num
  `ListaComTitulo` com a contagem; sem rascunho, ela não aparece. Uma linha
  por rascunho: o que identifica (tomador), o que se faz e o valor, e "salvo em
  dd/mm hh:mm por Fulano". "Continuar" (secundário, `sm`) abre a mesma janela
  preenchida; "Excluir rascunho" fica no "⋯", vermelho, com o `ConfirmDialog`
  dizendo que nada foi enviado e que não há como recuperar.
- **Retomar não repete o que o formulário faria ao escolher** (na NFS-e, ler a
  última OS do tomador e passar por cima dos grupos): a linha embaixo dos
  grupos diz "Do rascunho salvo em … por …". O que sumiu da origem (tomador
  inativo no Omie) volta vazio, com a frase no campo pedindo para escolher de
  novo.
- **Concluir apaga o rascunho; a recusa, não.** Na NFS-e, a nota que vai ao
  Omie tira o rascunho da lista; a recusada deixa a janela aberta e o rascunho
  onde estava. Abrir "Nova" depois de um rascunho começa vazio.
- **Peças:** a lista e o contexto que liga o "Continuar" à janela do cabeçalho
  estão em `src/components/omie/RascunhosDaNfse.tsx`
  (`ProvedorDosRascunhos`, `useRascunhos`); a leitura defensiva do que foi
  salvo (o formulário muda de versão), em
  `lib/integracoes/omie/rascunhoDaNfse.ts`. O próximo formulário com rascunho
  parte deles.

## Peças comuns de 02/12/2026 (melhoria-993)

- **Controle à esquerda do rodapé** (08/12/2026, MEL-1209): o `FormFooter` aceita `esquerda`, encostado à esquerda da barra — o interruptor do estado do registro ("Recebendo" no cadastro do Orquestrador). Com ele, o erro e a nota passam para junto dos botões.
- **Ação a mais no rodapé:** o `FormFooter` aceita `secundaria` (`{ rotulo, onClick, disabled?, variant? }`), que fica entre o Cancelar e o principal — "Pular este", "Manter só como complementar", "Salvar rascunho". Uma só; rodapé com mais escolhas pede outra tela. Com `noEnvio: true` ela fica livre enquanto o principal envia — o "Abrir sem esperar" do Novo chamado, enquanto a IA lê o pedido (03/12/2026).
- **Envio verde:** `submitVariant="success"` para o envio que encerra bem — "Resolver o chamado". `size="lg"` para o envio que é a ação da página inteira (o Novo chamado).
- **Tabela que não some no celular:** `TabelaPadrao` (`src/components/shared/ListaResponsiva.tsx`), o casco `.c41-tabela` que rola de lado. Para a lista sem o par de cartões (grade de número, Contábil Core, DP 2). Com cartões no celular, continua o `TabelaNoDesktop padrao`.
- **O "?" de uma linha:** `BotaoDaDica` mora em `src/components/ui/` (era `dre/`). Para a dica de um campo de formulário, use a `dica` do `CampoForm`.

## Formulário que baixa um arquivo (08/12/2026, FUN-861)

- **Baixa na mesma tela:** o formulário GET que gera um PDF ou Excel é o `FormularioDeDownload` (`src/components/dp2/FormularioDeDownload.tsx`), não um `<form target="_blank">`. O arquivo vem por `fetch` e é salvo com o nome que a rota manda; o botão clicado vai junto (`name="formato"`).
- **A recusa aparece ao lado dos botões:** quando a rota responde com erro (`{ error }`), a frase fica na mesma linha dos botões, como nos formulários do DP. Com a aba nova, a pessoa via o JSON cru do erro.
- Os demais formulários de download do DP com `target="_blank"` passam para ele quando forem mexidos.

## Registro com passo a passo na janela da configuração (09/12/2026, MEL-1287)

Escolha **B** do Kauan na página de opções de 09/12 (Decisão 2), nascida no
Omie por empresa (Configurações › Integrações › Omie,
`src/components/admin/ContasOmie.tsx`). O que voltava de Testar, das prévias e
de Importar aparecia em texto dentro da coluna Situação, a linha crescia com a
prévia das contas, e a prévia das notas caía no fim da tabela, longe da
empresa.

- **A lista fica limpa:** uma linha da mesma altura por registro — o nome, o
  dado curto (App Key), **um selo** de situação e "Abrir". Nada de texto de
  resultado dentro da linha; o detalhe que cabe numa frase (o erro, a data da
  virada) vai na `dica` do selo. A lista é a tabela padrão (`CascoDaTabela`,
  contagem e "+ Adicionar" na barra, a situação no Filtros).
- **Abrir troca o conteúdo da mesma janela:** sem painel por cima da janela
  (uma camada só). No alto, "‹ Todas as empresas" (`Button variant="link"`), o
  nome com o selo e o "⋯" do registro; o foco vai para o nome ao abrir.
- **As etapas no `Stepper`, no centro** (a "outra ideia" do Kauan): 1 Testar →
  2 Prévia → 3 Importar, embaixo a etapa atual, com o rodapé padrão
  (`FormFooter` com `onSubmit`, o próximo passo como principal e o refazer em
  `secundaria`). No celular, a fileira compacta do `Stepper` (só os números e
  o nome da atual) e os botões do rodapé descem um embaixo do outro.
- **A etapa que ainda não abre fica à vista, desabilitada, com o motivo:** o
  `Stepper` ganhou a `dica` na etapa (`StepDef.dica`): com ela a etapa fica
  `aria-disabled`, recebe o foco e mostra o motivo na dica do app, como a aba
  desabilitada com dica. No Omie, o Importar espera a prévia ("Veja a prévia
  antes…"), e a regra é pura e testada (`lib/integracoes/omie/etapasDaEmpresa`).
- **Resultado em números, não em frase:** a prévia das contas vem do servidor
  com os números separados (`resumoDoFinanceiro`: `numeros`, `pontos`,
  `conciliacao` e a `frase` de sempre). Na tela, os quatro na `FaixaDeTotais
  compacta`, o que pede um olhar numa lista curta ("Para conferir") e a
  conciliação num `BlocoRecolhivel` fechado.
- **O técnico fica num bloco fechado:** a prévia das notas (a estrutura que o
  Omie devolve) é um `BlocoRecolhivel` fechado no fim da empresa, lido só
  quando se abre.
- **As ações raras no "⋯" do registro:** trocar a chave (numa janela, não mais
  na linha), importar notas, prévia das notas, virar para o Connect e desfazer
  a virada.
- Vale para a próxima configuração em que cada registro tem um fluxo de
  conferir antes de gravar (outra integração por empresa, por exemplo).
