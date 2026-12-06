# Design system — o casco e as peças comuns no celular e no tablet

Regras de 04/12/2026 (BUG-1075, lote final do pente fino de responsividade da
Sessão F). O pente fino fotografou as telas em 375, 768, 1366 e 1920 px; os
defeitos que se repetiam em muitas telas vinham das peças comuns, e são
corrigidos nelas — a tela não remenda.

## Topo do app (`AppShell`)

- No celular (abaixo de `sm`) a fileira da direita fica mais junta, o tema é
  **um botão só** (o ícone do tema que vale; tocar troca para o outro) e a
  engrenagem sai do topo: para quem administra, "Configurações" entra no menu
  do perfil; para os outros a engrenagem já levava à "Sua conta", que está lá.
  É o que deixa a lupa da busca à vista: ela encolhia a zero em todas as telas
  a 375 px.
- A caixa de busca do topo (de `sm` a `lg`) diz "Buscar empresas, pessoas…" e
  mostra o "Ctrl K" só quando a caixa tem pelo menos 20rem (`@container`).
  Antes o texto cortava no meio antes do atalho.

## Ações do `PageHeader`

- O grupo de botões que a tela passa em `action` quebra linha dentro da largura
  da tela (o componente força o `flex-wrap` no grupo). A ação principal nunca
  sai da tela. Continue pondo as secundárias no "⋯" (`MenuDeMaisAcoes`) quando
  forem muitas; ver [cabeçalho](./DESIGN-SYSTEM-CABECALHO.md).

## Abas (`Tabs`, `AbasDeLink`)

- A aba tem a largura do rótulo e não encolhe; quando a fileira não cabe, ela
  **rola de lado** (`FileiraDeAbas`). Os rótulos ficavam uns por cima dos
  outros (Gestão, Inteligência artificial, ficha da pessoa, Fluxo de caixa).
- O sinal de que há mais aba é a borda esmaecendo do lado em que ainda há o que
  rolar (`.c41-fileira-rolavel`, 10 degraus da escala). Tudo cabendo, nada
  esmaece.
- A aba ativa entra à vista ao abrir a tela e quando muda — só a fileira rola,
  a página não.
- Não monte fileira de abas à mão: use o componente.

## Tabela larga no tablet

- A tabela rola **dentro do casco**; a tela não rola de lado. O casco da tabela
  (`TabelaNoDesktop`, `TabelaPadrao` e qualquer `.c41-tabela`) é o bloco de
  contenção do que é `absolute` dentro dela (`position: relative`).
- A causa, para não voltar: o "Abrir"/"Ações" do cabeçalho é `sr-only`, que é
  `absolute`. Sem bloco de contenção na tabela, ele se media pelo `<main>`
  (`relative`), ficava fora da rolagem da tabela, no ponto da coluna, e
  esticava o `<main>` — 67 px nas Admissões, 245 px em Processos, e o botão
  Abrir fora da tela. Tabela escrita à mão fora do casco precisa do mesmo
  `relative` no contêiner que rola.

## Lista vazia no celular

- No celular, quando o `CascoDaTabela` tem um `EmptyState` como filho, o casco
  desenha o cartão em volta da barra e do vazio, como no computador. O vazio
  ficava solto embaixo do cartão da barra. Ver [lista vazia](./DESIGN-SYSTEM-VAZIO.md).

## Faixa da empresa (`FaixaDoFoco`)

- "Nenhuma empresa escolhida" encolhe com reticências e, no celular, vira
  "Nenhuma empresa"; o "Escolher empresa" fica inteiro ao lado.
- A aba da empresa tem no máximo 160 px no celular (320 px do `sm` para cima),
  para o "×" que a tira caber ao lado (05/12/2026, MEL-1083, 2ª rodada do pente
  fino: em 375 px o nome comprido empurrava o "×" para baixo do "+").
- A empresa aparece como "código · Nome · UF · Matriz/Filial"
  (`rotuloDaEmpresaNaFaixa`, em `src/lib/empresas/foco.ts`), na aba e na
  lista da busca; o código é o da Domínio, da ficha, e some quando falta, como
  a UF. Na janelinha das unidades, sem o "Matriz/Filial", que lá é um selo. Do
  `sm` para cima a aba passou de 256 px para 320 px para caber o rótulo mais
  longo (06/12/2026, MEL-1132).
- O estado da fonte da empresa fica à direita, junto do "Todas as empresas"
  (`OmieNaFaixa`, 06/12/2026, MEL-1150): um ponto na cor da situação (verde
  lida, amarelo atrasada ou parada no meio, vermelho falhou, cinza lendo ou
  virada), o texto curto ("Omie · lido às 09:12") e o "Ler agora". O texto
  sai abaixo do `md` (fica só o ponto, com o texto para o leitor de tela) e o
  rótulo do botão abaixo do `sm` (fica o ícone). Só nas telas que leem o
  espelho das contas (`TELAS_COM_O_OMIE_NA_FAIXA`), e o detalhe (o erro, a
  rodada de 6 h) vai na dica, não na faixa. Enquanto lê, o botão some e a tela
  se relê a cada 5 s.

## Etapas (`Stepper`, `EtapasNumeradas`)

- Do `sm` para cima, as etapas com os nomes numa fileira; quando quebram, a
  ligação do fim de cada linha some (a ligação fica depois da etapa e a do
  último item da linha ganha `data-solta`, escondida por `visibility`, sem
  mexer na quebra). Nenhuma linha começa ou termina com traço solto.
- No celular, a **fileira compacta**: só os números, ligados e esticados na
  largura, e embaixo o nome da etapa atual com "etapa 3 de 7". A lista
  vertical, com 7 etapas, ocupava a primeira dobra inteira. As etapas
  continuam clicáveis, e o nome de cada uma vai no `aria-label`.
