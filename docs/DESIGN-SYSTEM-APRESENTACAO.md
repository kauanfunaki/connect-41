# Modo Expandir

Escrito em 03/12/2026 (FUN-1016) como "Modo Apresentação". Escolha do Kauan na
página de alternativas dos Ajustes Gerais 2 (tema C, alternativa A). Em
04/12/2026 (Ajustes Gerais 2, ponto 14, alternativa A, MEL-1072) o botão
"Apresentar" virou **"Expandir"**, e a moldura ganhou o topo de duas linhas, o
progresso em segmentos e o rodapé com os nomes do passo anterior e do próximo.
Componente: `src/components/shared/ModoApresentacao.tsx`. Endereços e o script
do escuro: `src/lib/apresentacao.ts` (o endereço `/apresentar` continua, por
causa dos links salvos).

## Quando usar

Para mostrar a outras pessoas um conteúdo que já existe, passo a passo, numa
reunião ou num treinamento. Hoje são dois: o fluxo (Apoio › Fluxos) e o manual
(Apoio › Manuais). Não é para editar: quem pode editar expande em modo leitura.

## Como é

- **Rota própria, fora do grupo `(app)`** (`/apresentar/fluxo`,
  `/apresentar/manual`): sem o menu lateral e sem o topo do Connect. O acesso é
  o da tela de origem (mesmo setor, mesma régua); o proxy já pede a sessão.
- **Sempre escura**, enquanto está aberta: o `<html>` ganha `data-theme="dark"`
  (script na primeira carga e efeito na navegação) e o tema da pessoa volta ao
  sair. Usa os tokens do escuro; nada de cor fixa.
- **Topo de duas linhas:** o ícone do conteúdo num selo azul; em cima, em caixa
  alta, o tipo e o setor ou a versão ("Fluxo · BPO · versão 3"); embaixo, o
  título grande. À direita, o passo atual ("Etapa 2 de 6") com o nome dele
  embaixo ("Conferir extrato"), a tela cheia e **"Recolher"** com a tecla Esc.
- **Progresso em segmentos**, um por passo, acesos até o atual, logo abaixo do
  topo, na cor da marca.
- **Rodapé:** à esquerda, "Anterior" com o passo de antes pelo nome; à direita,
  "Próximo" com o de depois; no meio, "← → para andar". Nas pontas, a seta
  daquele lado fica apagada.
- **O topo e o rodapé contam igual.** Os dois leem a mesma lista de passos
  (`passos`, com `rotulo` e `nome`). Antes o topo dizia "Etapa 2 de 6" e o
  rodapé "3 de 7", porque o rodapé contava a visão geral como passo.
- **Teclado:** ← → (e PageUp/PageDown) andam, Home e End vão às pontas, Esc
  recolhe e volta à tela de onde veio — no manual, à página em que parou.
- **Tela cheia** pela Fullscreen API ao abrir, se o navegador deixar; sem ela a
  rota já ocupa a janela inteira. Sair da tela cheia pelo Esc do navegador
  também recolhe (é o mesmo Esc).

## O conteúdo de cada passo

- **Fluxo:** o passo 1 é a "Visão geral", o desenho inteiro (`DesenhoDoFluxo`
  com `encaixar`, que cabe na caixa nas duas medidas). Do 2 em diante, cada
  etapa e decisão na ordem da lista (`passosDoFluxo`), com o nome dela: a etapa
  acesa no desenho, à esquerda, e os campos dela num cartão em letra grande
  (`text-title` no nome, `text-section` nos valores): Quem faz, Prazo, Entra,
  Sai, Se der erro e, na decisão, para onde vão o Sim e o Não. Início e Fim não
  viram passo. Clicar numa caixa do desenho vai ao passo dela. No celular, só o
  cartão.
- **Manual:** cada página da pasta é um passo ("Página 2 de 5", com o título da
  página), em `READING_CLASS`, com a letra maior por escala (`zoom: 1.25` no
  artigo, para título e texto crescerem juntos). O endereço acompanha a página
  (`?pagina=`).

## Para um conteúdo novo

Use a moldura (`ModoApresentacao`) e controle o passo de fora; o conteúdo de
cada passo cuida da própria rolagem (a área do meio não rola). Crie a rota em
`src/app/apresentar/<conteudo>/page.tsx`, com o `SCRIPT_DO_ESCURO`, e o botão
**"Expandir"** (`Button variant="secondary" size="sm"`, ícone `Expand`) na tela
de leitura do conteúdo, visível para quem lê.
