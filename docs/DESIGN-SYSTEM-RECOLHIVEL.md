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

## Partes de um cadastro na ficha: blocos, não abas (09/12/2026, MEL-1283)

O cadastro da empresa na Visão geral tinha quatro abas dentro do cartão
(Cadastro, Contato, Fiscal e CRM). O cartão mudava de altura a cada aba, o
Serviços contratados pulava junto, e as abas tinham o desenho das abas da
ficha, parecendo outra navegação. Escolha B da página de opções de 09/12
(`CadastroEmBlocos`):

- **Um cartão para a seção**, com borda e o título "Cadastro" (`Card` + `h2`
  em `text-section`, como o Serviços contratados). É a área delimitada da
  seção: cresce quando a pessoa abre um bloco e **não rola por dentro**.
- **Um `BlocoRecolhivel` por parte**, com `bg-surface-2` (dentro de cartão,
  pela regra de 05/12). Começam **fechados**, com o **resumo na linha** — o que
  mais se procura sem abrir: CNPJ, regime e cidade; e-mail e telefone; a
  situação da IE e o CNAE; a origem e o mês de entrada. Abre mais de um ao
  mesmo tempo.
- **Parte vazia aparece**, com "Não informado" no resumo e o `VazioDeSecao`
  dizendo onde preencher: os blocos ficam no mesmo lugar em toda ficha.
- **Resumo longo:** `resumoLongo` no `BlocoRecolhivel`. O título fica inteiro e
  o resumo corta com "…", com o texto inteiro na dica (`data-dica`). Sem ele, o
  resumo curto ("6 de 9 ligados") nunca corta, como antes.

O texto do resumo sai de `lib/empresas/resumoDoCadastro.ts` (puro, com teste).
Na mesma decisão (1.3), o Serviços contratados foi para cima do cadastro na
coluna da direita: muda mais, é o que a equipe procura e não é empurrado quando
um bloco abre. Um componente por bloco na página: inverter a ordem é trocar
duas linhas.
