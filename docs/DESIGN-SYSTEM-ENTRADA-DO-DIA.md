# Design system — a entrada do dia (folhinha, cartão do dia, abertura)

Escrito em 04/12/2026, item **FUN-1066** (Ajustes Gerais 2, ponto 18 do Notion:
"algo diferente a cada dia ao entrar"). O Kauan escolheu as alternativas **A e
B juntas** na página de opções da entrada do dia.

## 1. A folhinha (`src/components/shared/Folhinha.tsx`)

A data como uma folha de calendário: a faixa de cima na cor da marca
(`bg-brand-solid text-on-brand`) com o mês abreviado em caixa alta, e o dia
grande embaixo, na fonte de display.

- **Papel branco e número escuro nos dois temas**, como uma folhinha de verdade
  (pedido do Kauan): `bg-folhinha-papel` e `text-folhinha-tinta`, tokens que
  **não mudam no escuro**. Não troque por `bg-surface`/`text-fg`, que invertem.
- Leva a data em `<time dateTime>` e a data por extenso para o leitor de tela;
  mês e número são decorativos.
- Num cartão, fica **centralizada na altura** (`items-center` no cartão), não
  no topo.
- Largura fixa da escala (`w-14`): a folhinha não estica.

Use a folhinha quando a data de hoje (ou de um evento) for o destaque de um
bloco. Para uma data numa lista ou num campo, continua o texto formatado.

## 2. O cartão do dia (`src/components/home/CartaoDoDia.tsx`)

Logo abaixo do "Olá" do Início, fora do "Personalizar":

1. a folhinha de hoje;
2. o rótulo "Hoje no escritório" com o **selo da ocasião do dia** (o ícone da
   ilustração da abertura e o nome: "Fechamento do ano", "Primavera"…);
3. a frase da agenda — o que a Agenda junta **hoje** para os setores da pessoa,
   com as fontes que ela deixou ligadas, os números em negrito — e os dias
   úteis que faltam para fechar o mês (ou o ano, em dezembro), com os feriados
   do escritório. Sem nada hoje, uma frase curta e neutra;
4. a curiosidade do dia ("Você sabia?", lâmpada no tom de atenção, fundo
   `bg-warning/10`);
5. o "x" (`IconButton ghost`) esconde **até amanhã**, por pessoa e navegador
   (cookie com a marca pessoa + dia). Com a marca de hoje, o servidor nem monta
   o cartão — não pisca.

A linha da agenda chega em `Suspense`: o cartão aparece com a folhinha e a
curiosidade sem esperar a busca da agenda.

## 3. A abertura do dia (`src/components/home/AberturaDoDia.tsx`)

Entre o login e o Início, **só no primeiro acesso do dia** (por pessoa e
navegador), **no lugar do esqueleto** de carregamento:

- tela cheia na cor da marca (`.c41-abertura`: brand-600 → brand-900, a grade
  fina do login), o símbolo do Connect no papel branco, a ilustração do dia,
  "Bom dia/Boa tarde/Boa noite, <primeiro nome>" (hora de Brasília), uma frase
  curta do mês ou da data e a barrinha "Abrindo o Início…";
- **não acrescenta espera**: usa o tempo de carga que já existe. Some quando o
  Início chega, com um mínimo de 700 ms para não piscar e um esmaecer de 300 ms;
- com "reduzir movimento", a barrinha fica parada e a saída é seca;
- nos acessos seguintes do dia, o esqueleto de sempre;
- com `navigator.webdriver` (o Playwright das telas) ela não aparece no
  navegador, para não entrar na captura do Início pronto.

A camada fica acima da lateral e do topo: `z-[var(--c41-z-abertura)]` (60). Ela
não pode morar dentro de um bloco do `PageContainer` — a animação de entrada
dele usa `transform` e prenderia a camada fixa.

### 3.1 A abertura é o carregamento principal (07/12/2026, Notion 07/12, ponto 1 · A, MEL-1188)

Saiu o cartão branco "Carregando empresas…" (`ConnectLoadingScreen`, com o
círculo girando e as palavras que trocavam), que o login segurava por 3 s e
que, no primeiro acesso do dia, vinha seguido da abertura: eram duas telas de
espera. Agora há uma só, a azul:

- **No login**, a resposta do formulário é a mesma tela azul, sem a
  ilustração e sem saudação (`src/lib/auth/telaDeEntrada.ts`: HTML em texto,
  porque a resposta é um Route Handler sem o CSS do app), com "Abrindo o
  Início…" (ou "Abrindo o Connect…", quando a entrada leva a outra tela) — e
  vai ao destino **na hora**, sem os 3 s;
- **no primeiro acesso do dia**, o Início continua com a abertura com a
  ilustração, como antes;
- **nos outros acessos, logo depois do login**, o Início continua com a mesma
  tela azul **sem a ilustração**, que some assim que ele chega (sem mínimo, com
  o esmaecer de 300 ms). Quem marca a ida é o cookie curto `c41_entrando` (um
  minuto, só a caminho do Início), que a página apaga ao chegar;
- **ir ao Início pelo menu ou recarregar** continua com o esqueleto: a tela
  azul é da entrada, não de cada navegação. As outras telas seguem com o
  esqueleto delas (`loading.tsx`).

A regra de qual tela aparece é `modoDaAbertura` (`src/lib/home/entradaDoDia.ts`),
com teste. "Reduzir movimento" vale nas duas: barrinha parada e saída seca.

## 4. As ilustrações (`src/components/home/IlustracaoDoDia.tsx`)

Dez cenas em SVG próprio, desenhadas para o fundo azul da abertura: as quatro
estações (pelas datas do hemisfério sul) e as datas do escritório — Carnaval
(do sábado à Quarta-feira de Cinzas), festa junina (12 a 30/06), véspera de
feriado (pelos feriados do escritório), fechamento do ano (1º a 23/12), Natal
(24 e 25/12) e Ano-novo (26/12 a 02/01). A regra de qual vale em cada dia está
em `ocasiaoDoDia` (`src/lib/home/entradaDoDia.ts`), com teste.

- O traço é `currentColor` (o branco do `text-on-brand`).
- As tintas são os tokens `--c41-ilustracao-*` (amarelo, laranja, vermelho,
  verde, rosa, gelo), **iguais nos dois temas** e só para as cenas: são
  decorativas, nenhum texto vai em cima, e não servem como cor de situação.
- Nada de imagem baixada da internet.

**Acrescentar uma data**: um id em `IdDaOcasiao` e a regra em `ocasiaoDoDia`
(com teste), a cena em `CENAS` e o ícone lucide em `ICONE_DA_OCASIAO`
(`CartaoDoDia.tsx`). Meia hora a uma hora.

## 5. Tokens (`src/app/globals.css`, seção "A entrada do dia")

| Token | Uso |
|---|---|
| `--c41-folhinha-papel` / `bg-folhinha-papel` | O papel da folhinha e o fundo do símbolo na abertura. Branco nos dois temas. |
| `--c41-folhinha-tinta` / `text-folhinha-tinta` | O número da folhinha. Escuro nos dois temas (17:1 no papel). |
| `--c41-ilustracao-amarelo`, `-laranja`, `-vermelho`, `-verde`, `-rosa`, `-gelo` | Só as cenas da abertura. |
| `--c41-z-abertura` | A camada da abertura (60), acima da lateral e do topo (50). |
