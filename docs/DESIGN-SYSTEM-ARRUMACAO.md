# Design system — o modo de edição das telas de blocos (Início e Meu dia)

Escrito em 07/12/2026, item **MEL-1185** (Notion 07/12, ponto 5, opção **A** da
página de opções: "o modo de edição do Início, com galeria de blocos"). Um
padrão só para personalizar uma tela feita de blocos: quem aprendeu no Início
sabe no Meu dia.

## 1. As peças (`src/components/shared/ArrumacaoDeBlocos.tsx`)

Saíram do `home/InicioEditavel.tsx`, onde nasceram (escolha 11A, 20/10/2026), e
valem para toda tela de blocos que a pessoa arruma:

- **`FaixaDaArrumacao`** — a faixa "Editando o …", presa no topo ao rolar
  (`sticky`, `z-10`, abaixo dos menus do cabeçalho), fundo opaco com o
  `brand-subtle` por dentro, a frase do que fazer em `text-fg-secondary` e,
  à direita, **Restaurar padrão** (ghost), **Cancelar** (secundário) e
  **Concluir** (primário, com "Salvando…"). Grava só no Concluir.
- **`BlocoArrumavel`** — o bloco no modo de edição: contorno tracejado da
  marca, cabeçalho com a **alça** (arrastar, ou setas com o foco nela), o
  nome, a **engrenagem** quando o bloco tem ajuste, e o **olho** para esconder.
  O conteúdo fica à vista e `inert`: na edição, o bloco é para arrumar. O
  **cadeado** do bloco fixado pelo padrão do setor saiu em 09/12/2026
  (MEL-1282), com o padrão do setor do Meu dia.
- **`moverNaLista`** — a troca de lugar dentro da coluna.

### A moldura do bloco (09/12/2026, BUG-1285)

Na edição do Início, o contorno de um bloco encostava e se sobrepunha ao do
vizinho, e o cabeçalho do bloco ficava colado ao cartão, com o topo colorido
dos painéis cortado. A regra, em `MOLDURA_DO_BLOCO`:

- **O contorno é borda por dentro da caixa** (`border-2 border-dashed
  border-brand/40`, raio `lg`), nunca `outline` com `outline-offset`, que
  desenha para fora e invade o espaço do vizinho.
- **O respiro entre dois contornos é o `gap` da grade** (o `gap-4` do Início e
  do Meu dia), o mesmo de fora da edição. A moldura não soma margem.
- **Dentro, `p-2` e `gap-2`**: o cabeçalho (faixa `rounded-md` com o
  `brand-subtle`) fica separado do cartão, e o cartão do contorno. O cartão
  aparece inteiro, com o filete e o topo tingido dos painéis.
- **O conteúdo cresce** (`flex-col` e `*:flex-1`): na grade de painéis
  (`items-stretch`), os cartões de uma fileira ficam da mesma altura, como
  fora da edição.
- **Bloco não traz margem própria.** O respiro é de quem monta a faixa: a
  "Próxima reunião" perdeu o `mb-4`, e a faixa do topo do Início é uma coluna
  com `gap-4` e `mb-4`, que nem entra quando não há bloco com o que mostrar.

A coluna (ou a faixa) é do bloco: a arrumação ordena dentro dela, nunca leva
um bloco para a outra coluna.

## 2. O Meu dia (`src/components/tarefas/MeuDiaEditavel.tsx`)

- "**Personalizar**" no cabeçalho, como no Início, entra no modo de edição. É o
  Meu dia de quem abre e vale só para ela. Desde 09/12/2026 (**MEL-1282**) é
  a **única** configuração do Meu dia: saiu o "**Configurar**", em que o
  coordenador e o admin configuravam o Meu dia da equipe e o padrão do setor
  (com o cadeado), porque brigava com a escolha de cada um. O "Personalizar"
  ficou no lugar do botão que saiu: no cabeçalho, depois da troca
  **Meu dia / Meu time** e antes da **Agenda** (`Button` secundário `sm`, ícone
  `SlidersHorizontal`, o texto some no celular). No Meu time e no "Ver todas"
  de um bloco não há arrumação, e o cabeçalho fica com a troca e a Agenda.
- Regra: uma tela de blocos tem **uma** porta de configuração, a da pessoa.
  Padrão para os outros (equipe, setor) não convive com o "Personalizar" da
  mesma tela.
- O que ficou no banco: o padrão gravado por setor (`SectorTaskView`) não é
  mais lido nem gravado, e a tabela fica, sem migration. O Meu dia de cada um
  é o que ela arrumou (`UserTaskView`) sobre o padrão do código
  (`padraoDoSetor`, sem "Próximas reuniões" no setor que não usa reuniões). A
  configuração que um coordenador gravou para alguém da equipe antes de
  09/12 segue valendo como a da pessoa; ela desfaz com "Restaurar padrão".
- **Engrenagem** nas listas ("Pede você agora", "Em andamento", "Para começar",
  "Feitos na semana"): o painel "Nas listas", com uma chave por origem
  (atividades, processos, pendências, solicitações, transferências). É uma
  escolha só, para todas as listas — a dica do painel diz isso.
- **"+ Adicionar bloco"** (`Button variant="adicionar"`), no fim da coluna
  principal, abre a **galeria**: no desenho do painel de filtros (rótulo em
  caixa alta), o **Modelo** por função (quando os setores da pessoa têm), os
  blocos **Para adicionar** com o que cada um mostra e o botão "Adicionar", e
  os que já estão **No seu Meu dia**, marcados com o visto. O que
  entra vai para o fim da coluna dele e aparece ao concluir.
- A ordem fica no mesmo JSON da configuração da pessoa (`UserTaskView.widgets`,
  campo `ordem`, sem migration).
- O "Meu time" e o "Ver todas" de um bloco não têm a arrumação.

### Os blocos da galeria (07/12/2026)

Os de sempre (as listas, os de ação de cada setor, reuniões, prazos) e, novos,
todos **fora do padrão** — ninguém vê a tela mudar sem pedir:

| Bloco | Coluna | Para quem | De onde vem |
|---|---|---|---|
| Feitos na semana | principal | todos | os itens da Gestão concluídos nos últimos 7 dias |
| Solicitações com resposta atrasada | principal | todos (fila da pessoa) | a regra do cartão "Resposta atrasada" |
| Carga por pessoa | principal | quem coordena | a matriz do Meu time, por pessoa |
| Transferências a distribuir | principal | quem coordena | a aba "A distribuir" (era só do Contábil) |
| Minha equipe hoje | lateral | quem coordena | ausências da ficha ligada à conta + atrasados |
| Chamados que abri | lateral | todos | os chamados da pessoa em aberto |
| Aniversários e ausências | lateral | todos (setores da pessoa) | nascimento e ausências da ficha ligada à conta, 7 dias |

Ficou de fora, por não haver o dado no Connect: **Recados fixados** (não existe
recado interno fixável). Linha de bloco sem ação (aniversário, ausência) não
tem botão: o título é texto (`LinhaDeAcao` sem `href`).

## 3. Tokens

| Token | Uso |
|---|---|
| `--c41-colunas-do-dia` | As duas colunas do Meu dia (`1.7fr 1fr`), como no Início. |
| `--c41-teto-do-painel` | O teto dos painéis da galeria e das fontes (rolam por dentro). |
