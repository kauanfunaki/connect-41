# Modo Apresentação

Escrito em 03/12/2026 (FUN-1016). Escolha do Kauan na página de alternativas
dos Ajustes Gerais 2 (tema C, alternativa A). Componente:
`src/components/shared/ModoApresentacao.tsx`. Endereços e o script do escuro:
`src/lib/apresentacao.ts`.

## Quando usar

Para mostrar a outras pessoas um conteúdo que já existe, passo a passo, numa
reunião ou num treinamento. Hoje são dois: o fluxo (Apoio › Fluxos) e o manual
(Apoio › Manuais). Não é para editar: quem pode editar apresenta em modo leitura.

## Como é

- **Rota própria, fora do grupo `(app)`** (`/apresentar/fluxo`,
  `/apresentar/manual`): sem o menu lateral e sem o topo do Connect. O acesso é
  o da tela de origem (mesmo setor, mesma régua); o proxy já pede a sessão.
- **Sempre escura**, enquanto está aberta: o `<html>` ganha `data-theme="dark"`
  (script na primeira carga e efeito na navegação) e o tema da pessoa volta ao
  sair. Usa os tokens do escuro; nada de cor fixa.
- **Barra fina no topo (44px):** nome do conteúdo, setor ou versão, o passo
  ("Etapa 3 de 8", "Página 2 de 5") e "Esc · sair". O botão de tela cheia fica
  ao lado.
- **Barra de progresso** de 2px logo abaixo, na cor da marca.
- **Rodapé:** ← "X de N" →, com as setas desabilitadas nas pontas.
- **Teclado:** ← → (e PageUp/PageDown) andam, Home e End vão às pontas, Esc
  sai e volta à tela de onde veio — no manual, à página em que a apresentação
  parou.
- **Tela cheia** pela Fullscreen API ao abrir, se o navegador deixar; sem ela a
  rota já ocupa a janela inteira. Sair da tela cheia pelo Esc do navegador
  também encerra a apresentação (é o mesmo Esc).

## O conteúdo de cada passo

- **Fluxo:** o passo 1 é o desenho inteiro (`DesenhoDoFluxo` com `encaixar`,
  que cabe na caixa nas duas medidas). Do 2 em diante, cada etapa e decisão na
  ordem da lista (`passosDoFluxo`): a etapa acesa no desenho, à esquerda, e
  os campos dela num cartão em letra grande (`text-title` no nome,
  `text-section` nos valores): Quem faz, Prazo, Entra, Sai, Se der erro e, na
  decisão, para onde vão o Sim e o Não. Início e Fim não viram passo. Clicar
  numa caixa do desenho vai ao passo dela. No celular, só o cartão.
- **Manual:** cada página da pasta é um passo, em `READING_CLASS`, com a letra
  maior por escala (`zoom: 1.25` no artigo, para título e texto crescerem
  juntos). O endereço acompanha a página (`?pagina=`).

## Para um conteúdo novo

Use a moldura (`ModoApresentacao`) e controle o passo de fora; o conteúdo de
cada passo cuida da própria rolagem (a área do meio não rola). Crie a rota em
`src/app/apresentar/<conteudo>/page.tsx`, com o `SCRIPT_DO_ESCURO`, e o botão
"Apresentar" (`Button variant="secondary" size="sm"`, ícone `Presentation`) na
tela de leitura do conteúdo, visível para quem lê.
