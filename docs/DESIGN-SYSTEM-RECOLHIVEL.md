# Bloco recolhível: o fundo

O `BlocoRecolhivel` (`src/components/ui/BlocoRecolhivel.tsx`) traz a borda e o
raio. O fundo e a sombra ficam por conta de quem usa. Sem eles, o bloco fica
com a cor de quem está por baixo.

## Regra de 05/12/2026 (Ajustes Connect, ponto 20)

No Fiscal havia seções recolhíveis sem fundo, direto na página. Elas ficavam
com a cor da página, e só sobrava uma borda quase invisível. O fundo passa a
depender de onde o bloco fica:

| Onde o bloco fica | `className` |
|---|---|
| Direto na página, entre os cartões | `bg-surface shadow-xs`: é um cartão que recolhe |
| Dentro de um cartão (`Card`, `BlocoFiscal`) ou de uma janela | `bg-surface-2`: o tom de apoio separa o bloco do cartão |

Não deixe o bloco sem fundo. Quando ele estiver numa faixa de outra cor (um
`Aviso`, por exemplo), escolha o fundo que se destaca dessa faixa.

Neste PR a regra foi aplicada às telas do Fiscal e do SPED: Contribuições,
Fechamento, Gerar SPED, Validação, DCIP e DIME, Decisões, Enviar documentos e a
Prévia de fechamento do BPO, que usa o mesmo componente. As outras áreas seguem
na varredura de design.

## Fechado, o bloco não ocupa lugar (07/12/2026, Notion 07/12, ponto 3)

O conteúdo fechado continua montado, recortado numa caixa de altura zero. O
que é `absolute` lá dentro (o `sr-only` de um aviso, uma bolinha de contagem)
se posicionava pelo bloco de fora, escapava do recorte e esticava a rolagem da
página com a altura do conteúdo fechado: sobrava uma área em branco no fim de
Setores e módulos e do detalhe da tarefa. O `Accordion` (base do
`BlocoRecolhivel` e do `DetailSection`) agora faz da caixa recortada o
`relative` enquanto recorta (fechado ou animando). Aberto e parado, nada muda:
o menu ou popover de dentro continua podendo sair da caixa.

Não resolva isso na tela (altura fixa, `overflow-hidden` no cartão): o
componente já cuida.
