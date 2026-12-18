# Filtros da lista — o `FiltrosDaTela`

04/12/2026, Controle interno **MEL-1068** (Ajustes Gerais 2, Sessão F, Fase 5).
Decisão da página de alternativas "Filtros: 70 telas no FiltrosDaTela; uns 20
arquivos ainda fazem o seu". Complementa o
[DESIGN-SYSTEM-ABAS-E-FILTROS.md](./DESIGN-SYSTEM-ABAS-E-FILTROS.md) (valor
padrão, teto de etiquetas, filtro salvo, "Configurar").

## A regra

**Recorte de lista é o `FiltrosDaTela`** (`src/components/shared/FiltrosDaTela.tsx`),
na barra do `CascoDaTabela` (`naBarra`): o botão "Filtros", o painel com um
seletor por campo (busca quando a lista passa de 7 opções) e, ao lado, as
**etiquetas do filtro ligado**, com o "×" que tira só aquele. A escolha vai para
a URL (copiável, o voltar do navegador desfaz) e volta a lista para a página 1.

- O valor padrão da tela não é filtro ligado: vai em `vazioLabel` (ou `padrao`)
  e não ganha etiqueta — em Pessoas, "só ativos" sem `?situacao=` (desde
  07/12/2026 nas abas de situação, abaixo).
- A busca por texto fica fora do painel, à vista (`CampoDeBusca`/
  `DebouncedSearchInput`), porque se digita.
- Nada de painel próprio montado com `FilterButton` para escolher entre
  valores: era o que Pessoas e Colaboradores de clientes faziam
  (`PessoasFilterButton`, removido em 04/12) — sem etiqueta, e cada tela com
  um desenho.

## Um padrão só de filtro de tabela (07/12/2026, MEL-1206)

Notion de 07/12, ponto 29 — opção A da página de opções ("Situação em abas
dentro do painel"). Até aqui conviviam três jeitos: o painel do Filtros, o
"12 inativas ocultas · Mostrar todas" ao lado da contagem e o funil em cada
coluna, com outro desenho de painel. Ficou um:

- **A barra do casco é uma só** (`CascoDaTabela`): à esquerda a busca, o botão
  Filtros (com as etiquetas) e os botões da lista; à direita a contagem ("312
  empresas") e o total. Era o contrário; o `buscaAEsquerda` (Chamados,
  Auditoria) virou o único desenho e a prop é ignorada. O painel abre para a
  direita, preso à ponta esquerda do botão.
- **O Filtros vem logo depois da busca** (08/12/2026, MEL-1266, opção A
  escolhida pelo Kauan): a busca tem a largura que a tela dá à `CampoDeBusca`
  (`w-64`, `w-72`, `w-80`…, pelo que dá para buscar ali; sem largura, 20rem) e o
  Filtros fica a 8px da ponta direita dela, com as etiquetas depois. A caixa da
  busca não estica mais (era `flex-1 max-w-md`, e o Filtros ficava solto, longe
  do campo). No celular a busca ocupa a linha com o Filtros ao lado, e a
  contagem desce. Peça: `BuscaEFiltros` (`shared/CascoDaTabela.tsx`), que o
  casco usa sozinho quando recebe `busca`; barra montada fora do casco (a da
  tela Arquivos) usa a mesma peça.
- **Situação em abas no topo do painel** (`situacao` do `FiltrosDaTela`):
  "Ativas 312 · Inativas 12 · Todas 324", com o substantivo da lista
  (Ativos/Ativas) e a contagem de cada aba. A aba de valor vazio é o padrão da
  tela (sem parâmetro na URL, sem etiqueta); outra aba liga o filtro, conta no
  botão e ganha a etiqueta com o "×". A tela conta as duas (ativos e inativos)
  com os outros filtros aplicados; "Todas" é a soma. Para pessoas, contatos e
  cadastros com `active`, `situacaoDaPessoa` (`src/lib/personActiveFilter.ts`).
  O "N inativas ocultas · Mostrar todas" (`ForaDaLista`) saiu de toda tabela;
  o `ForaDaLista` fica para o aviso que não é situação (os ex-clientes fora da
  auditoria, em Honorários).
- **Sem filtro por coluna.** O funil do cabeçalho saiu. A coluna filtrável
  continua marcada com `FiltroDaColuna` no `<th>`, que agora só desenha o
  rótulo e registra o campo: ele aparece no painel do Filtros da barra do
  casco, depois dos campos da URL, com as opções em cascata e a contagem de
  cada uma. Esse campo filtra as linhas que a tela já trouxe, no navegador, e
  só no computador (como a tabela: os cartões do celular não se filtram); a
  contagem da barra vira "5 de 40 colaboradores" enquanto ele filtra. Sem
  `filtros`, o casco põe sozinho o painel só com as colunas
  (`PainelDasColunas`); a `TabelaFiltravel` fora de casco põe uma barra com o
  botão Filtros em cima da tabela.
- **O funil que filtrava no servidor virou campo da URL** (Empresas: Regime e
  Localização; Candidatos: Tag; Vagas: Setor; Testes: Teste; Lançamentos e
  Contas a pagar e a receber: as colunas). Um valor por campo, como o resto do
  painel (o funil marcava vários). O vazio do campo ("(sem categoria)", "(sem
  tag)") vai como `sem`/`sem-tag`, porque no painel o vazio é "sem filtro".
  Campo de lista grande (o fornecedor de Contas a pagar) pede as opções ao
  servidor quando abre (`carregarOpcoes`); o já filtrado vem com as opções, para
  a etiqueta dizer o nome.
- A opção do painel mostra a contagem à direita do rótulo (`n` da
  `OpcaoDeFiltro`), em vez de "(12)" no texto, quando a tela a tem.

Telas que mudaram: as do `ForaDaLista` de inativos (Empresas, Equipe do
escritório, Colaboradores, Contatos, Fornecedores e sacados com Centros de
custo, Projetos e Contas correntes); as do funil no servidor (acima); e toda
tabela com `TabelaFiltravel` — dentro do casco (Admissões, Afastamentos,
Aprovações, Autorizações e Consumo, Certificados, Desligamentos, Emitir NFS-e,
Escalas, Exigências, Férias, Fornecedores, Horas extras, Leads, Pendências,
Solicitações, Envios e Pedidos, Modelos de teste, Treinamentos, Valora,
Cobrança e Pendências do portal, Usuários, Aprovações do portal, Senhas do BPO,
Filiais da empresa, Contas do portal, Acessos do portal) e fora dele
(Obrigações, Plano de contas, Avaliações, Cargos e salários, Horas da Gestão,
avaliações e treinamentos da pessoa, Processos da empresa, Treinamento,
Parâmetros do Valora, Chamadas de IA, Contas do Omie, Transações da
conciliação, Listas e lista de tarefas, Relatórios, Licenças, Processos e Taxas
do Societário). Nestas o código da tela não mudou: o componente comum mudou
por elas.

## Filtros de data: as pílulas de Período e de Competência (07/12/2026, MEL-1214)

Notion de 07/12, ponto 37 — opção A da página de opções ("Uma pílula para
período e outra para competência"). Os filtros de data do Fiscal seguiam a
linha do gerador de SPED: o mês solto sem rótulo, o "De … até …" e as datas
num formulário com "Consultar", cada tela de um jeito. Ficaram duas pílulas
(`src/components/shared/PilulasDeData.tsx`), com o mesmo desenho e o mesmo
lugar — na barra, ao lado do Filtros:

- **`PilulaDePeriodo`**, para a tela por dia: "Período: Este mês ▾". No painel,
  os atalhos (Hoje, Últimos 7 dias, Últimos 30 dias, Este mês, Mês passado) e
  "Escolher as datas" (o `CampoPeriodo`, com "Aplicar as datas"). É o desenho
  da pílula que a Auditoria já tinha. `rotulo` troca o nome quando a data é de
  outra coisa ("Rota", no CT-e).
- **`PilulaDeCompetencia`**, para a tela por mês: "Competência: jun a nov 2026
  ▾". No painel, os atalhos (Este mês, Mês passado, Últimos 6 meses, Este ano)
  e "Escolher os meses", a grade do ano com as setas: o primeiro clique é o mês
  inicial, o segundo o final, e a faixa entre eles fica marcada. Com
  `intervalo={false}`, um mês só (Este mês, Mês passado e a grade); com
  `aceitaAno`, também "Ano inteiro de 2026"; `maximoDeMeses` trava o intervalo
  (as retenções de NFS-e, doze meses).
- As duas vão para a URL na hora (sem "Aplicar"), voltam a lista para o
  começo e tiram o cursor; `tambemTira` leva junto o que era do recorte
  anterior (o item aberto do motor). Ficam acesas (o azul do filtro ligado)
  quando a data é a escolhida da tela. Fora da URL (o cenário de teste da
  prévia, as Notas do Contábil Core), `aoEscolher` devolve a escolha à tela —
  nas duas pílulas desde 08/12/2026 —, e a tela diz `ligada`.
- **Data opcional** (08/12/2026, MEL-1214): onde a tela também abre sem data
  (o Extrato do Contábil Core mostra todos os meses), `vazio` dá o nome desse
  caso — "Todas" na Competência, "Qualquer data" no Período. Ele é o primeiro
  atalho do painel, tira o parâmetro da URL e é o que a pílula diz sem data,
  apagada. É o "×" da etiqueta que a data tinha antes: a data não vira
  etiqueta, a pílula já diz o que está escolhido.
- **Na tela sem barra**, a pílula vai no cabeçalho (`action` do `PageHeader`),
  como nas Guias do mês e na DCTFWeb (os Cálculos do DP); na tela com uma
  faixa de filtros própria acima da lista, no começo da faixa (o Painel do DP,
  ao lado da empresa).
- **Raiz e estabelecimento vão para o painel do Filtros**, com a etiqueta
  sempre à vista (`sempreVisivel`): mudam a tela inteira, e a etiqueta diz qual
  é. A raiz tem a primeira como padrão (`padrao`), e trocá-la tira o
  estabelecimento (`tambemTira`).
  **Exceção, a aba Consultar CT-e** (08/12/2026, decisão 19.9, aprovada pelo
  Kauan): a raiz é o único recorte e o contexto da consulta inteira, então
  volta a ser o campo da própria aba ("Cliente (raiz do CNPJ)", `CampoForm` com
  o `Select`, `fiscal/documentos/CampoDaRaiz`), ao lado da pílula da Rota.
  Trocar consulta na hora e tira o cursor, como a pílula.
- **Campo de data de formulário** (o pedido de execução do motor) é o
  `CampoPeriodo` numa caixa só, com os atalhos — não duas "Data inicial" e
  "Data final". No `CampoForm`, o `id` do `CampoPeriodo` (a ponta do início)
  é o `htmlFor` do rótulo (08/12/2026).

Telas que mudaram: as do motor do SPED (`FiltroDoMotor` — Classificação,
ICMS/IPI, Contribuições, Documentos, Entregas, Operação, Configurações, DCIP e
DIME, Questões fiscais e Enviar documentos), a NFS-e (Retenções), o SPED local
(Gerar e Progresso do mês), a consulta de CT-e dos Documentos, a EFD-Reinf, a
DCTFWeb e as Guias do mês das Autorizações, o pedido de execução do motor e o
da prévia (Período no lugar de Data inicial e final) e a competência da
prévia.

**DP e Contábil Core** (08/12/2026, decisão 2.11 do Kauan, MEL-1214): as
pílulas foram só para essas duas áreas, onde havia mês solto ou datas fora do
padrão. Telas que mudaram:

- **Painel do DP** (`/dp`): o mês solto, sem rótulo (`MesDoPainel`, removido),
  virou a pílula de Competência, um mês só, no começo da faixa, ao lado da
  empresa. Mesmo `?mes=`.
- **Cálculos do DP** (`/dp/calculos`): o mesmo mês, numa linha própria, foi
  para o cabeçalho como pílula de Competência. Mesmo `?mes=`; a aba (`?tema=`)
  fica.
- **Indicadores e relatórios do DP** (`/dp/indicadores`, o relatório
  montado): "Admitidos de" e "Admitidos até" viraram um `CampoPeriodo`
  ("Admitidos entre") — é formulário ("Montar o relatório"), não pílula.
  Mesmos `adDe`/`adAte`. A competência do cálculo continua a lista das
  competências calculadas, com a situação de cada uma.
- **Contábil Core** (`contabil-core/Filtros.tsx`, todas as abas com ele:
  Painel, Extrato, NEO, Registros e Relatórios): a Competência e o Período
  saíram do painel do Filtros (com o "Aplicar") e viraram as pílulas ao lado
  dele, depois das etiquetas. Mesmos `mes`, `de` e `ate`. No Painel, o mês que
  a tela abre (a competência atual) não acende e não tem "Todas"; nas outras
  abas o mês é opcional ("Todas"), e o período também ("Qualquer data").
- **Notas do Contábil Core**: a "Emissão" (duas datas no painel do Filtros)
  virou a pílula de Período com o rótulo "Emissão", ao lado do Filtros, com a
  escolha fora da URL (o filtro da lista mora no navegador).
- **Conferência do financeiro do Contábil Core** (abrir a análise): "De" e
  "Até" viraram um `CampoPeriodo` ("Período") — formulário.

Ficam como estão, por decisão: o `FiltroDePeriodo` do Financeiro (empresa e
mês num formulário com "Aplicar", as Notas emitidas inclusive) e o Consumo das
autorizações. A `ChipDePeriodo` da Auditoria tem o mesmo desenho e pode passar
a usar a `PilulaDePeriodo`.

Ficam de fora no DP e no Contábil Core, por serem formulário de um mês só ou
de um par de meses (não filtro): a competência ao abrir a folha, a 1ª parcela
e o relatório do consignado, o "Do mês / Até o mês" das diferenças da
competência, as vigências do eSocial e das tabelas, a exportação dos
Registros e a competência da nova fatura do cartão. A movimentação de empregados
dos Colaboradores do DP (duas datas, obrigatórias, num formulário que baixa o
PDF) fica para quando a tela for mexida: o `CampoPeriodo` ainda não tem
`required`.

### Tela que era por mês e passou a ser por dia: `comMeses` (09/12/2026, MEL-1291)

Retorno do BPO no CHA-21: os relatórios prontos dos Relatórios (Pedidos a
faturar, Faturamento do mês, Compras por categoria e os novos Faturamento das
notas emitidas e Notas de compra) pediram data inicial e final, e eram por mês
(a pílula de Competência). Viraram a **pílula de Período com `comMeses`**:

- Os atalhos de dia (Hoje, Últimos 7 e 30 dias, Este mês, Mês passado) **e** os
  de mês e ano que a Competência dava (Últimos 3 meses, Este ano, Últimos 12
  meses, Ano passado), em dias — do primeiro dia do primeiro mês ao último do
  último (`atalhosDeMesesEmDias`, `lib/datas/calendario.ts`). Em duas colunas,
  para o painel não crescer (360 px); "Escolher as datas" continua embaixo.
- O endereço guarda o dia (`?de=AAAA-MM-DD&ate=AAAA-MM-DD`). O endereço antigo
  por mês (`?de=2026-11`) e o ano sozinho (`?de=2026`) continuam valendo: abrem o
  mês ou o ano inteiro (`lib/relatorios/periodoDosProntos.ts`, `lerPeriodoOpcional`).
- `rotulo` diz de que data é ("Emissão", "Previsão"); o padrão de cada
  relatório fica aceso (`ligada`) e é dito pelo nome do atalho ("Mês passado",
  "Este ano"). Onde a data é opcional (a previsão dos pedidos), `vazio="Qualquer data"`.
- A exportação leva o mesmo período: no cabeçalho, "Período (emissão)" com o mês
  ("Nov/26") quando são meses inteiros e as datas quando não; no nome do arquivo,
  o mês, o ano ou as duas datas (`periodoNoArquivo`).
- O relatório sem período (Produtos e estoque, a posição da última leitura) não
  ganha pílula: a data da posição vai na linha de meta do cabeçalho.

Use `comMeses` na tela por dia que tinha o hábito do mês; a tela que só olha
dias recentes (Auditoria) fica com os atalhos de dia.

## O que não é recorte de lista (e fica como está)

- **Seletor de contexto** da área, acima da lista: a empresa da tela
  (`FiltroDaEmpresa`) e a abrangência do SPED local. Mudam a área inteira, não
  cortam uma lista. A raiz e o estabelecimento do motor SPED (`FiltroDoMotor`)
  e a competência saíram daqui em 07/12/2026: ver "Filtros de data", abaixo.
  - O `FiltroDaEmpresa` mora em `src/components/shared/FiltroDaEmpresa.tsx`
    desde 18/12/2026 (MEL-1473, lote 3); antes ficava em `components/empresas`.
    É a fileira dos filtros logo abaixo do cabeçalho, ligada à faixa
    "Trabalhando em": confere a empresa em foco, avisa quando o endereço pedia
    outra e, sem empresa, dá o lugar da escolha (`EscolhaAEmpresa`). A faixa
    em si (`FaixaDoFoco`) e os botões do foco continuam em `components/empresas`,
    porque chamam as Server Actions do foco; o `FiltroDaEmpresa` só os usa.
    Tela que mostra uma empresa por vez parte dele; não monta a fileira à mão.
- **Navegação** com cara de seletor (a obrigação da apuração, em
  `Apuracoes.tsx`, troca de rota) — é aba.
- **Campo de formulário** (o regime no Simulador do Valora) e **modo de
  visão** (o "agrupar por" das contribuições do GitHub).
- **Painel de outra coisa** com o rótulo do `FilterButtonSection`: tema
  (`BotaoDeTema`), configurar tarefas, visão dos quadros, gatilhos do quadro. O
  rótulo em caixa alta é o modelo de todo painel; o botão "Filtros" não.

## O que ainda usa o `FilterButton` (04/12/2026; lote 4, 18/12/2026)

O teste-guarda (`filtro-a-mao`, `src/components/designSystem/varredura.ts`)
acusa `<FilterButton>` fora de `ui/` e `shared/`. O que existia está congelado
(`congelados.json`) e só diminui:

| Arquivo | Por que ainda não foi |
|---|---|
| `relatorios/ConfiguracaoDaTabela.tsx` | O período da tabela dinâmica: De e Até por mês (`CampoMes`), com intervalo aberto ("Desde X", "Até Y"), um "Sem período" que é outro estado que não o padrão e uma etiqueta só para os dois campos, que volta ao período padrão. O `FiltrosDaTela` não tem campo de mês nem três estados (padrão, vazio, sem período). Saídas: estender o componente (`tipo: "mes"` e o "sem período") ou levar o período à `PilulaDeCompetencia` com `vazio="Todo o histórico"`, perdendo o intervalo aberto. Decisão do Kauan. |

Saíram da lista no lote 4 (18/12/2026, MEL-1473; era o MEL-1116), com o
`FiltrosDaTela` estendido (abaixo): os filtros do Contábil Core (`Filtros`, pela
URL, com a faixa de valor em dois campos digitados, "Valor de" e "Valor até"; o
"Linhas por página", que não é filtro, virou um seletor ao lado), as notas do
Contábil Core (emitente, CNPJ e chave digitados, em estado da tela), a
conciliação do Contábil Core, o banco de questões da Academia, o quadro de
tarefas e as contas do portal. No portal, as etiquetas de 28 px ficam
recolhidas (`recolherEtiquetas`) e as do próprio portal, de 44 px no celular,
entram pelo `aoLado`.

### Filtro em estado da tela e campo digitado (18/12/2026, MEL-1473, lote 4)

- **`local`** (`{ valores, aoMudar }`): o filtro mora no estado da tela, fora
  da URL — o mesmo painel, as mesmas etiquetas e o mesmo "Limpar filtros". Use
  quando o filtro já era de estado (quadro de tarefas, banco de questões,
  conciliação). Não leve para a URL o que era estado, nem o contrário. O
  "Limpar filtros" chama `aoMudar` uma vez por campo, em seguida: a tela
  atualiza o estado por função (`setFiltro((f) => …)`), senão a segunda chamada
  desfaz a primeira.
- **`tipo: "texto"`**: o campo digitado no lugar da lista de opções (emitente,
  CNPJ, chave, valor). Na URL aplica com Enter ou ao sair do campo; no modo
  local, a cada tecla. A faixa é dois campos ("Valor de", "Valor até").
- **`tipo: "data"`**: o `CampoData` no painel, aplicado na hora; a etiqueta sai
  em dd/mm/aaaa. Período de lista continua sendo a pílula de Período (acima);
  o campo de data é para a data solta de um filtro.

Os Chamados saíram do `PERMITIDOS` em 05/12/2026 (MEL-1083), depois do BUG-726:
o "Atribuídos a mim" do `ControlesBuscaChamados` é um campo do `FiltrosDaTela`,
com a etiqueta e o "×". A Academia saiu do temporário em 05/12/2026: o
`FiltrosDoRanking` virou a faixa de filtros à vista do ranking (MEL-1073, escolha
do Kauan), sem `FilterButton`, e o `FiltrosDoBanco` foi para a lista acima. No
mesmo dia (MEL-1123, pedido do Kauan no relatório "Ajustes Connect") a faixa
saiu: o ranking recorta pelo `FiltrosDaTela` (Teste, Mês, Nível e Setor no
painel, começando recolhidos), com o teste e o mês sempre à vista nas
etiquetas (`sempreVisivel`); Nível e Setor saem do painel onde não valem (Média
geral, Evolução, Por setor). O Hall dos campeões ganhou o filtro de mês no
mesmo componente. Para os que sobraram, ver o MEL-1116 (campo digitado e estado
local).

Saiu da lista em 04/12/2026 (MIG-1056, fase 2 do SPED): `fiscal/sped/EstacaoSped.tsx`. Os produtos de entrada da Classificação (`ClassificacaoDoSped.tsx`) recortam a situação no segmento do casco (A decidir, Decididos, Todos, Simples Nacional), e o CFOP entra na busca, como no SPED Generator.

Para tirar o último arquivo da lista: a decisão do período da tabela dinâmica,
acima. Componente e regra mudam juntos, no mesmo PR.

## A etiqueta do filtro ligado — `EtiquetaRemovivel` (06/12/2026, D5, MEL-1083)

A etiqueta com "×" é uma peça só: `EtiquetaRemovivel`
(`src/components/ui/EtiquetaRemovivel.tsx`). Cinco telas montavam a sua, com o
mesmo desenho e um "×" cru de 16 a 20 px, menor que o menor `IconButton`.

- `variante="filtro"` (padrão): o campo em letra apagada ("Situação:"), o valor
  e, com `aoTirar`, o azul do filtro ligado e o "×" ("Tirar o filtro de
  situação"). Sem `aoTirar`, é o valor padrão à vista, neutro e sem "×". Usada
  no `FiltrosDaTela`, na Configuração da tabela dinâmica e nos filtros do
  Contábil Core.
- `variante="tag"`: a etiqueta cinza de uma palavra solta (as tags do chamado).
- O "×" é o `BotaoDeTirarEtiqueta`, que também vai dentro da etiqueta colorida
  (`EtiquetaColorida`, as tags do candidato, `tom="herda"`) e da pessoa do
  chamado (`tom="cinza"`). O desenho é o de antes; o alvo do clique é de 24 px
  por um `::before`, sem mudar o tamanho da etiqueta nem a altura da barra.
- Etiqueta com "×" montada à mão em tela nova não passa: use a peça.
