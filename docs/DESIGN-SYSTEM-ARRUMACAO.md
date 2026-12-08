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
  nome, a **engrenagem** quando o bloco tem ajuste, e o **olho** para esconder
  — ou o **cadeado** (`CadeadoDoCampo`), no bloco que o padrão do setor fixou.
  O conteúdo fica à vista e `inert`: na edição, o bloco é para arrumar.
- **`moverNaLista`** — a troca de lugar dentro da coluna.

A coluna (ou a faixa) é do bloco: a arrumação ordena dentro dela, nunca leva
um bloco para a outra coluna.

## 2. O Meu dia (`src/components/tarefas/MeuDiaEditavel.tsx`)

- "**Personalizar**" no cabeçalho, como no Início, entra no modo de edição. É o
  Meu dia de quem abre e vale só para ela; o da equipe e o padrão do setor
  seguem no "**Configurar**" (só para quem configura outros).
- **Engrenagem** nas listas ("Pede você agora", "Em andamento", "Para começar",
  "Feitos na semana"): o painel "Nas listas", com uma chave por origem
  (atividades, processos, pendências, solicitações, transferências). É uma
  escolha só, para todas as listas — a dica do painel diz isso.
- **"+ Adicionar bloco"** (`Button variant="adicionar"`), no fim da coluna
  principal, abre a **galeria**: no desenho do painel de filtros (rótulo em
  caixa alta), o **Modelo** por função (quando os setores da pessoa têm), os
  blocos **Para adicionar** com o que cada um mostra e o botão "Adicionar", e
  os que já estão **No seu Meu dia**, marcados (o fixo, com o cadeado). O que
  entra vai para o fim da coluna dele e aparece ao concluir.
- A ordem fica no mesmo JSON da configuração da pessoa (`UserTaskView.widgets`,
  campo `ordem`, sem migration); o "Configurar" liga e desliga sem perder a
  ordem.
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
