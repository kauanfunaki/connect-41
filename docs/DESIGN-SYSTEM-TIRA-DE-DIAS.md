# Design system — a tira dos dias de uma rotina

Escrito em 09/12/2026, com a tela de backup da plataforma (FUN-1296, desenho B
da página de opções `.local/paginas/backup-tech-0912`). O componente é o
`TiraDeDias` (`src/components/ui/TiraDeDias.tsx`).

## Quando usar

Numa tela que acompanha uma rotina **diária** (o backup das 03:15), logo abaixo
do resumo e acima das abas, para mostrar os últimos dias de uma vez. A frase de
situação diz como está **hoje**; a tira mostra o buraco que a frase esconderia
("ontem falhou, hoje deu certo").

Não use para série com valor (quanto, quantos): isso é gráfico. A tira é só
"deu certo / falhou / não rodou".

## O desenho

- Um quadradinho por dia (`size-3.5`, raio `sm`), do mais antigo ao de hoje, à
  esquerda o mais antigo. 14 dias, o padrão do backup.
- **Deu certo:** cheio, `bg-success`. **Falhou:** cheio, `bg-danger`.
  **Não rodou** (dia passado sem nada): contorno tracejado `border-danger`.
  **Hoje, antes da hora:** contorno tracejado `border-border-strong`.
- Na linha: o rótulo à esquerda ("Últimos 14 dias", `text-fg-muted`) e o resumo
  à direita (`text-helper`): "14 de 14 certas", "28/11 falhou" ou "3 noites
  com problema".

## Acessibilidade

Nunca só pela cor: a lista é um `<ol>` com `aria-label`, e cada dia leva o
texto ("28/11: a cópia falhou") na dica (`title`) e num `sr-only`. O resumo ao
lado diz o problema por escrito. O estado "não rodou" tem forma diferente
(contorno), não só outra cor.

## Onde está

- Backup da plataforma, `/admin/backup` (09/12/2026, FUN-1296): a regra dos
  dias em `src/lib/backup/regras.ts` (`tiraDosDias`, `resumoDaTira`), com o dia
  de Brasília.
