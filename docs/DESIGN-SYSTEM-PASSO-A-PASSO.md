# Design system — roteiro passo a passo na tela

Escrito em 10/12/2026, com o "Como baixar ou restaurar" do backup da
plataforma (BUG-1321). O componente é o `PassosNumerados`
(`src/components/ui/PassosNumerados.tsx`).

## Quando usar

Quando a tela ensina algo que a pessoa faz **fora dela**, numa ordem: rodar
comandos no notebook, configurar outro serviço (o Healthchecks com o Slack),
restaurar um backup num incidente. Era texto corrido ou `<ol>` com
`list-decimal`, em letra miúda, difícil de seguir.

Não é o `EtapasNumeradas` nem o `Stepper`: aqueles são navegação (cada etapa é
um link ou um passo de formulário, e uma delas é a atual). No
`PassosNumerados` nada é clicável; só se lê na ordem.

## O desenho

- Um círculo com o número (`size-6`, contorno `border-border-strong`, número
  em `text-helper` semibold), o mesmo desenho da etapa ainda não alcançada do
  `EtapasNumeradas`, e o passo ao lado em `text-ui`.
- Passo que é rodar um comando: a frase do passo e, embaixo dela, o
  `CodigoParaCopiar` **sem rótulo** (a frase já diz o que o comando faz), com o
  botão "Copiar". A frase não leva número escrito ("1. …"): o número é o do
  círculo.
- O que não pode passar despercebido (o risco de apagar a produção, a chave sem
  a qual nada abre) vai num `Aviso tom="atencao"` com ícone **antes** dos
  passos, não perdido no meio deles.
- Roteiro com mais de uma parte (baixar, depois restaurar): uma `FormSection`
  por parte, com o título em caixa alta e uma linha de descrição.
- Os dados de um registro ao lado do roteiro (a cópia: banco, MySQL, última
  migration, pastas) em pares rótulo/valor: o `ParesRotuloValor` (rótulo
  `c41-rotulo` ao lado, como no detalhe da Auditoria; desde 10/12/2026,
  MEL-1322, era a `<dl>` montada na tela); contagens em pares "nome … número" com o fio embaixo, como na
  gaveta do título.
- Roteiro longo fica num `BlocoRecolhivel` fechado, com o resumo na linha
  ("5 passos, feito uma vez, fora do Connect"; "a mais nova, de 10/12 03:15 ·
  4f2a91c3"). Abre sozinho quando a pessoa chega por um link que pede aquele
  registro ("Ver o que entrou" na tabela).

## Acessibilidade

O número vem do `<ol>` para o leitor de tela; o círculo é `aria-hidden`. O
`aria-label` da lista diz o que ela ensina ("Baixar pelo notebook").

## Onde está

- Backup da plataforma, `/admin/backup` (10/12/2026, BUG-1321): o "Como baixar
  ou restaurar" da aba Cópias e o "Como ligar o Healthchecks ao Slack" da aba
  Como está configurado.
