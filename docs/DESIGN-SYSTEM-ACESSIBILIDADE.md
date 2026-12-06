# Design system — letra vermelha e nome acessível

Regras de 05/12/2026 (Controle interno **MEL-1083**, varredura de design). Saíram
do axe das capturas do Playwright "telas" (`docs/VERIFICACAO-VISUAL-TELAS.md`):
os defeitos que se repetiam em muitas telas vinham de peças comuns e foram
corrigidos nelas.

## 1. Letra vermelha sobre a tinta vermelha: `text-danger-fg`

- O vermelho ganhou o tom de **letra**, como o verde e o âmbar já tinham
  (`text-success-fg`, `text-warning-fg`, escolha 1A de 08/10/2026):
  `--c41-danger-fg` / `text-danger-fg` em `src/app/globals.css`.
- **Quando usar:** texto (e o ícone dele) sobre `bg-danger/NN` ou
  `bg-danger-bg` — o selo "Vencida", o `Badge` e o `Aviso` de perigo, o
  segmento vermelho, o item destrutivo do menu (que ganha a tinta no hover), o
  botão `danger` de contorno.
- O `#C93A50` passa no branco (4,99:1), mas sobre a própria tinta de 10% dava
  4,32:1 — o axe acusava em Férias, Licenças, Meu dia, Gestão e Solicitações.
  O `#AD2B40` dá 5,69:1 ali (5,16 no pior caso, a tinta sobre o canvas). No
  escuro, o `#F28B9B` (o `#EB6478` dava 3,94 na tinta).
- Fundo, borda, ponto, gráfico e o botão cheio continuam no `--c41-danger` (ou
  `--c41-danger-solid`). `text-danger` sozinho, sobre a superfície branca,
  continua valendo no claro.
- Já seguem: `Selo` (`tom="perigo"`), `Badge` `danger`, `Aviso` `perigo`,
  `Button` `danger`, `Dropdown` e `Popover` (item `danger`), `SegmentedControl`
  `danger`, `Stepper` (etapa com erro), `MetricCard` `critico`, `Graficos`
  (`ruim`) e os mapas de cor das telas que passavam a tinta com `text-danger`.

## 2. O nome do botão contém o texto à vista

- Botão com texto à vista **não** leva um `aria-label` que diga outra coisa: o
  leitor de tela anuncia o `aria-label`, e quem usa comando de voz fala o que
  vê. Era o botão do perfil no topo ("Menu do usuário", com o nome da pessoa
  escrito), em todas as telas.
- Quando o botão precisa de contexto a mais, o texto extra vai num
  `<span className="sr-only">`, e o que é desenho (iniciais do avatar, foto)
  vai com `aria-hidden`. Assim o nome é "Menu do usuário: Ana…", e não "AA".
- Quando o `aria-label` é inevitável, ele começa pelo texto à vista ("Horário
  da grade 8h–18h, mudar"); a frase longa vai na dica (`data-dica`/`title`).

## 3. `aria-label` só em elemento com papel

- `aria-label` num `<div>`, `<span>` ou `<time>` sem `role` é proibido e não é
  lido. A data da `Folhinha` passou a ser um `sr-only` dentro do `<time>`.
- `role="tablist"` só quando há aba dentro: a faixa das empresas, vazia
  ("Nenhuma empresa escolhida"), era uma fileira de abas sem nenhuma aba — o
  erro crítico do axe nas telas do BPO.

## O que o CI confere

O Playwright "telas" roda o axe em 22 telas e 4 larguras e grava as violações
no artefato `verificacao-telas` (`resultados/telas/*.json`). As regras acima
corrigem as violações `color-contrast`, `label-content-name-mismatch`,
`aria-prohibited-attr` e `aria-required-children` da captura de 05/12/2026;
violação nova dessas regras numa tela é sinal de peça montada fora delas.
