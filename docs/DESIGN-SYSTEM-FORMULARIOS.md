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
  app, `AjudaDoCampo`), os campos embaixo e o `FormFooter` no fim. É o
  `configuracoes/SecaoDeConfiguracao` (`titulo`, `descricao` → o "?", `acao`
  à direita do título, `id` para link ao meio da tela), empilhado pelo
  `BlocosDeConfiguracao`.
- Sai o formato de duas colunas (escolha 1B de 15/10: ícone, título e parágrafo
  à esquerda, campos à direita). Sem segundo cartão dentro do bloco.
- A explicação é curta e vai no "?", não em parágrafo (a regra do "Menos
  texto", #646). Aviso de bloqueio, de erro ou de consequência (sessões
  encerradas ao trocar a senha) continua visível.
- Dois blocos do mesmo assunto, curtos, podem ir **lado a lado e na mesma
  altura** (Prazos e Lembretes, Quem atende e Quem abre, nos Chamados, 04/12/2026,
  MEL-1070): `lg:grid-cols-2 items-stretch`, cada `SecaoDeConfiguracao` com
  `className="h-full"`, o formulário `flex flex-1 flex-col` e o `FormFooter`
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
  `TabelaPadrao` e criar/editar no `PainelDeCadastro`. Exemplo: a aba Assuntos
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
