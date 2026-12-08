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

Uma cena em SVG próprio por ocasião (27 desde 07/12/2026, MEL-1188),
desenhadas para o fundo azul da abertura: as quatro estações (pelas datas do
hemisfério sul), as datas do escritório e do ano e duas datas da própria
pessoa. A regra de qual vale em cada dia está em `ocasiaoDoDia`
(`src/lib/home/ocasioes.ts`, puro e reexportado por `entradaDoDia.ts`), com
teste.

### O calendário, na ordem de prioridade

A ordem de `REGRAS` (e de `IDS_DAS_OCASIOES`) **é** a prioridade: no dia, ganha
a primeira que vale. Datas em "DD/MM"; "dia útil" é sem sábado, domingo e os
feriados do escritório (nacionais + cadastrados).

| # | id | Selo | Quando | Ícone |
|---|---|---|---|---|
| 1 | `aniversario` | Seu aniversário | O dia (só dia e mês) — só com a data no cadastro. Só a própria pessoa vê. | `Cake` |
| 2 | `aniversario-de-casa` | Aniversário de casa | O dia da admissão, a partir de 1 ano — só com a ficha ligada à conta, de funcionário do escritório, vínculo ativo. | `Award` |
| 3 | `natal` | Natal | 24 e 25/12. | `Gift` |
| 4 | `ano-novo` | Ano-novo | 26/12 a **05/01** (até 07/12/2026 ia a 02/01). Frase de "boas festas" até 31/12 e de "feliz ano novo" depois. | `Sparkles` |
| 5 | `black-friday` | Black Friday | A sexta depois da quarta quinta-feira de novembro. | `ShoppingBag` |
| 6 | `dia-do-contador` | Dia do Contador | 25/04. | `Calculator` |
| 7 | `dia-da-mulher` | Dia da Mulher | 08/03. | `Flower` |
| 8 | `dia-do-cliente` | Dia do Cliente | 15/09. | `Handshake` |
| 9 | `dia-das-criancas` | Dia das Crianças | 12/10. | `Balloon` |
| 10 | `meio-ambiente` | Meio Ambiente | 05/06. | `Sprout` |
| 11 | `dia-da-arvore` | Dia da Árvore | 21/09. | `TreeDeciduous` |
| 12 | `folclore` | Folclore | 22/08. | `Wind` |
| 13 | `dia-do-amigo` | Dia do Amigo | 20/07. | `Users` |
| 14 | `dia-do-cafe` | Dia do Café | 01/10 (Dia Internacional do Café). | `Coffee` |
| 15 | `carnaval` | Carnaval | Do sábado à Quarta-feira de Cinzas (Páscoa − 50 a − 46). | `PartyPopper` |
| 16 | `pascoa` | Páscoa | Da Sexta-feira Santa à segunda depois (Páscoa − 2 a + 1). A quinta continua a véspera. | `Egg` |
| 17 | `imposto-de-renda` | Imposto de Renda | Os 5 dias úteis até o último dia útil de maio (o prazo da declaração nos últimos anos; se a Receita mudar, muda aqui). | `Receipt` |
| 18 | `decimo-terceiro` | 13º salário | Os 3 dias úteis até 30/11 (1ª parcela) e até 20/12 (2ª), antecipando quando a data não é dia útil. | `Coins` |
| 19 | `dia-das-maes` | Dia das Mães | De segunda ao segundo domingo de maio. | `Heart` |
| 20 | `dia-dos-pais` | Dia dos Pais | De segunda ao segundo domingo de agosto. | `HandHeart` |
| 21 | `vespera` | Feriado amanhã | O dia antes de um feriado do escritório, quando hoje não é feriado. | `Flag` |
| 22 | `festa-junina` | Festa junina | 12 a 30/06. | `Flame` |
| 23 | `fechamento` | Fechamento do ano | 1º a 23/12. | `CalendarCheck` |
| 24–27 | `verao`, `outono`, `inverno`, `primavera` | a estação | O resto do ano: 21/12, 20/03, 21/06 e 23/09. | `Sun`, `Leaf`, `Snowflake`, `Flower2` |

### As regras de equilíbrio

- **Data de um dia em dia sem expediente** (fim de semana ou feriado): vale no
  próprio dia e também no **último dia útil antes**, com a frase no futuro
  ("No domingo é o Dia do Contador."; "Amanhã é o Dia das Crianças, e
  feriado."). Toda data aparece para quem trabalha, todo ano. Vale também para
  as duas datas da pessoa.
- **Data de um dia ganha das janelas de vários dias** (Carnaval, Páscoa, retas
  de prazo, semanas): elas perdem um dia, a data perderia o ano. Por isso a
  Mulher (08/03) ganha da segunda de Carnaval em 2038.
- **Ninguém engole a véspera**: quando uma data curta (as de 1, 2, 5 a 14 e 17
  a 20 da tabela) ganha da véspera de feriado, a frase leva "Amanhã é feriado: …" no
  fim. Natal, Ano-novo, Carnaval e Páscoa não levam: o feriado é delas.
- **Janela curta**: as datas novas ficam em até 5 dias úteis seguidos (teste).
  Só as que já existiam (Ano-novo, Festa junina, Fechamento do ano) passam
  disso.
- **As estações ficam com a maior parte do ano** (mais de 60%, teste): 254
  dias em 2027 e 259 em 2028.
- **Nenhuma ocasião some**: o teste confere, de 2026 a 2060, que toda ocasião
  (fora as pessoais) aparece pelo menos um dia em cada ano.

### Cobertura do ano (feriados nacionais, sem as datas da pessoa)

| Ocasião | 2027 | 2028 |
|---|---|---|
| Natal | 2 | 2 |
| Ano-novo | 11 | 11 |
| Black Friday | 1 | 1 |
| Dia do Contador | 2 | 1 |
| Dia da Mulher | 1 | 1 |
| Dia do Cliente | 1 | 1 |
| Dia das Crianças | 2 | 2 |
| Meio Ambiente | 2 | 1 |
| Dia da Árvore | 1 | 1 |
| Folclore | 2 | 1 |
| Dia do Amigo | 1 | 1 |
| Dia do Café | 1 | 2 |
| Carnaval | 5 | 5 |
| Páscoa | 4 | 4 |
| Imposto de Renda | 8 | 7 |
| 13º salário | 9 | 6 |
| Dia das Mães | 7 | 7 |
| Dia dos Pais | 7 | 7 |
| Feriado amanhã | 7 | 8 |
| Festa junina | 19 | 18 |
| Fechamento do ano | 18 | 20 |
| Verão | 67 | 68 |
| Outono | 58 | 61 |
| Inverno | 71 | 72 |
| Primavera | 58 | 58 |

Contados em dias do calendário (a reta do Imposto de Renda e a do 13º
atravessam o fim de semana).

### As ocasiões da pessoa

- Só com a data **que já está no cadastro**; nada é pedido no primeiro acesso.
  O aniversário vem de **Configurações › Sua conta › Aniversário** (só dia e
  mês, `User.birthdayMonthDay`, "MM-DD") e, sem ele, do nascimento da ficha de
  colaborador ligada à conta (`Person.linkedUserId`). O aniversário de casa vem
  da admissão dessa ficha.
- **Só a própria pessoa vê**: a data é lida na entrada do dia dela e não sai
  para lista, API, busca nem log — a auditoria registra só que o campo mudou.
- 29/02 vira 28/02 nos anos que não são bissextos.
- O aniversário ganha de tudo, inclusive do Natal: é uma vez por ano e é o dia
  da pessoa.

- O traço é `currentColor` (o branco do `text-on-brand`).
- As tintas são os tokens `--c41-ilustracao-*` (amarelo, laranja, vermelho,
  verde, rosa, gelo), **iguais nos dois temas** e só para as cenas: são
  decorativas, nenhum texto vai em cima, e não servem como cor de situação.
- Nada de imagem baixada da internet.

- As cenas não têm texto dentro e são todas diferentes (teste em
  `IlustracaoDoDia.test.ts`).

**Acrescentar uma data**: o id em `IDS_DAS_OCASIOES` e a regra em `REGRAS`
(`src/lib/home/ocasioes.ts`) **na posição da prioridade**, com teste das datas
e das colisões; a cena em `CENAS` e o ícone lucide em `ICONE_DA_OCASIAO`
(`CartaoDoDia.tsx`) — o teste de `IlustracaoDoDia` quebra se faltar um dos
dois. Janela de 1 a 5 dias úteis; rode a cobertura de dois anos e confira que
nenhuma ocasião some. Atualize a tabela acima.

## 5. Tokens (`src/app/globals.css`, seção "A entrada do dia")

| Token | Uso |
|---|---|
| `--c41-folhinha-papel` / `bg-folhinha-papel` | O papel da folhinha e o fundo do símbolo na abertura. Branco nos dois temas. |
| `--c41-folhinha-tinta` / `text-folhinha-tinta` | O número da folhinha. Escuro nos dois temas (17:1 no papel). |
| `--c41-ilustracao-amarelo`, `-laranja`, `-vermelho`, `-verde`, `-rosa`, `-gelo` | Só as cenas da abertura. |
| `--c41-z-abertura` | A camada da abertura (60), acima da lateral e do topo (50). |
