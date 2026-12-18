# Design system — campos e buscas

Regras do Connect para o tamanho do texto nos campos de formulário, para as caixas de busca e para a
largura dos campos e escolhas de um mesmo grupo (seção 3, 04/12/2026).
Escritas em 02/12/2026 (melhoria-973, Fase 8 dos Ajustes Gerais; decisões 28 e 54 do Kauan).
Complementam as regras de 30/09 em `docs/PLANO-CORRECAO-DESIGN.md`.

## 1. Campo no tamanho do rótulo

- O rótulo do `CampoForm` é `text-label` (14px).
- O texto do campo é `text-input`, que vale **14px do `sm` para cima e 16px no celular**.
  - No computador, rótulo e valor ficam no mesmo degrau: o valor não parece maior que o nome dele.
  - No celular, 16px é o mínimo para o iPhone não dar zoom ao focar o campo. Não baixe.
- A regra mora num lugar só, o token `--fs-input` em `src/app/globals.css` (o `@media (width >= 40rem)`
  logo depois da escala). Valem por ela: `Input`, `Select`, `Textarea`, as caixas de
  data/mês/hora/período/número (`classesDaCaixa`), o `SearchableSelect` e a busca do topo.
- Não crave `text-[16px]`, `text-fs-6` nem `text-label` num campo para "acertar" o tamanho: use
  `text-input`, ou o `compact` do componente (13px, `text-ui`) nas barras densas.
- Rótulo de campo é sempre o do `CampoForm` (ou, numa barra de filtro, o painel do `FiltrosDaTela`/
  `FilterButton`). Rótulo à mão em 11–13px sobre um campo maior é o erro que esta regra corrige.

## 2. Caixa de busca

- Use o `CampoDeBusca` (`src/components/ui/CampoDeBusca.tsx`): lupa, `type="search"` e o "limpar"
  próprio. `Input` cru com `type="search"` não.
- **Compacta por padrão** (32px, 13px): a busca mora na barra da lista, junto dos botões de 32px.
- A grande (`compact={false}`, 36px) é exceção e precisa de motivo:
  - a busca-herói de uma tela cujo assunto é buscar (a Central de Ajuda);
  - o site público (carreiras);
  - o portal do cliente, que é usado no celular.
- **O placeholder cabe na caixa.** A 13px cabem, com a lupa e o limpar:

  | Largura | Caracteres no placeholder |
  |---|---|
  | `w-56` | até ~22 |
  | `w-72` | até ~28 |
  | `w-80` | até ~34 |
  | `w-96` | até ~46 |

  Passou? Encurte para os campos que a pessoa mais busca, sem o "Buscar por…" (a lupa já diz), ou
  alargue a caixa. Exemplo, quando ajuda, vai no `title` (dica), não no placeholder.
- Placeholder sem largura (`flex-1`) também segue a tabela pela menor largura que a barra chega a ter.

## 3. Largura igual num grupo de escolha ou de campos (04/12/2026, FUN-1038)

Pedido do Kauan ao aprovar a janela "Manutenção de {tela}" e a do retorno de tela em teste: num
formulário, campos e botões de um **mesmo grupo** ocupam a largura por igual, sem espaço em branco
sobrando à direita.

- **Escolha entre opções do formulário** (o valor que vai gravar): as opções dividem a largura da
  janela em partes iguais.
  - Em cartões (com descrição): `RadioGroup` `variante="cartao"` com `colunas="sm:grid-cols-2"`
    (ou 3) — "Bloquear" / "Em teste".
  - Em segmentos (rótulo curto): `SegmentedControl` com `larguraCheia` (e `tone="brand"`, que é
    grava-valor) — "Algo deu errado" / "Tenho uma sugestão".
- **Campo sozinho na linha** (data, data e hora, texto): ocupa a largura da janela. `CampoData`,
  `CampoDataHora`, `Input` e `Select` já fazem isso sem `w-*`; não ponha largura fixa neles dentro de
  janela.
- **Dois ou três campos na mesma linha**: dividem a linha por igual (`grid sm:grid-cols-2`), em
  vez de um campo estreito e um buraco ao lado.

Quando **não** vale — continua a largura pelo conteúdo (`PLANO-CORRECAO-DESIGN.md`, regra 5 das
peças de formulário):

- Campo de tamanho conhecido no meio de outros: UF, CEP, número, %, dia, hora numa coluna estreita
  fixa, ao lado de um campo que estica.
- Barras de ferramentas e filtros (`compact`): o `SegmentedControl` sem `larguraCheia` troca a visão
  (Listas/Kanban, Dia/Semana/Mês) e fica do tamanho dos rótulos, junto dos botões de 32px.

A seção 1 ("Campo no tamanho do rótulo") é sobre o **tamanho do texto** do campo, e não muda com
esta: o texto segue `text-input`, a largura segue esta seção.

## 4. Opção vazia num grupo de escolha (06/12/2026, D7, MEL-1083)

Quando o campo é **opcional**, o vazio é uma opção à vista no `SegmentedControl`
— "Não informada" na Origem do candidato (Adicionar candidato) —, e não o
gesto de clicar de novo na escolhida para desmarcar, que ninguém adivinha. O
grupo diz o que está gravado.

- A opção do vazio vem **primeiro** e não grava nada (a tela troca a chave dela
  por `null`).
- Com muitas opções, as partes iguais da seção 3 quebravam o rótulo mais
  comprido em duas linhas, grande demais perto dos outros. Aí o grupo usa
  `rotulosNumaLinha` (com `larguraCheia`): cada opção na largura do rótulo, todas
  crescendo juntas até a largura da janela, **numa linha só sempre que couber**
  (pedido do Kauan ao escolher a D7). No celular estreito, se não couber, a
  fileira quebra.

## 5. O lugar que recebe algo — `Button variant="adicionar"` (06/12/2026, D6, MEL-1083)

O "+ tag" do candidato e o "Adicionar" pessoa dos Chamados são a pílula de borda
tracejada: o lugar vazio que recebe mais uma etiqueta ou pessoa. É a variante
`adicionar` do `Button` (com `size="xs"`), que traz foco, hover e desabilitado
do botão; aberta (o `aria-expanded` do gatilho de um `Popover`), ganha a tinta
da marca. Não monte a pílula tracejada à mão.

## 6. Escolher digitando, escolher várias e o telefone (07/12/2026, Notion, ponto 7)

Do pedido do Kauan sobre o formulário de Contatos: a empresa só se achava
clicando no campo e procurando a busca dentro da lista, e os papéis eram uma
fileira de checkboxes que confundia com muitas opções.

- **Escolha única digitando no campo — `EscolhaComBusca`**
  (`src/components/shared`): o campo já é a busca; fora de foco mostra a
  escolhida, e sair sem escolher volta à escolha de antes. Mesma busca do
  `SearchableSelect` (nome e, com 3+ dígitos, o CNPJ), filial recuada embaixo
  da matriz com o documento na linha de baixo, e `indisponiveis` para o que já
  foi escolhido em outra linha. Desde 08/12 (seção 7) é o campo de toda
  escolha de empresa em formulário, também com a busca no servidor.
- **Várias opções — `EscolhaMultipla`** (`src/components/shared`): as
  escolhidas viram etiquetas (`EtiquetaRemovivel variante="tag"`) dentro da
  caixa, digitar filtra, e a lista fica aberta para marcar mais de uma, com o ✓.
  No lugar da fileira de `Checkbox` quando as opções passam de umas cinco ou
  quando há uma por linha de uma lista que se repete. Os papéis do contato são o
  primeiro uso.
- **Telefone — `CampoTelefone`** (`src/components/ui`): máscara brasileira
  enquanto digita ("(41) 99999-9999", "(41) 3333-3333"), `pattern` para o balão
  da validação e a mesma regra no servidor (`telefoneValido`, em
  `src/lib/validation/contato.ts`). E-mail de contato: `type="email"` com
  `PADRAO_DO_EMAIL` e `DICA_DO_EMAIL` do mesmo arquivo (pede o ponto no domínio).
- **Lista fechada com "Outro"**: o cargo do contato é um `Select` com as opções
  e "Outro…", que abre o texto livre embaixo. O texto livre que já estava
  gravado volta como "Outro" com ele.

## 7. Todo campo de empresa em formulário — `CampoDeEmpresa` (08/12/2026, escolha 19.4)

O Kauan aprovou o campo de empresa do Contatos como padrão: **em formulário,
a empresa se escolhe digitando o nome ou o CNPJ direto no campo**, com as
filiais recuadas embaixo da matriz e o CNPJ na linha de baixo. Antes cada tela
tinha um jeito: `SearchableSelect` (clicar e achar a busca dentro da lista),
`<select>` nativo com centenas de empresas, sem filial.

- **A peça é `CampoDeEmpresa`** (`src/components/shared/CampoDeEmpresa.tsx`): a
  `EscolhaComBusca` com o logo (ou as iniciais) e os "Recentes" ligados (a
  chave `empresas`, a mesma de todos os campos de empresa) e o texto "Digite o
  nome ou o CNPJ…". As opções vêm de `opcoesDeEmpresa`
  (`lib/empresas/opcoesDoSeletor.ts`), que já monta logo, CNPJ e matriz — mande
  `cnpj`, `logoUrl` e `parentCompanyId`/`matrizId` do servidor, senão a filial
  não recua e o CNPJ não busca.
- **O valor enviado não muda**: com `name`, vai num `<input type="hidden">`,
  como no `SearchableSelect`, e a action lê `form.get(name)`. Sem estado de
  fora, use `defaultValue`; com estado, `value` + `onChange(valor, opcao)`.
- **Validação**: campo obrigatório leva `required` (o balão "Escolha a empresa
  na lista." aparece no envio, e o servidor confere de novo). Campo opcional
  leva `vazioLabel` ("Nenhuma", "Geral (sem empresa)", "Deduzir do XML"), a
  primeira opção da lista, que limpa a escolha.
- **"Recentes" desligado** (`lembrarRecentes={false}`) quando a lista é um
  recorte que não casa com o dia a dia: a matriz no cadastro da empresa, as
  empresas do mesmo grupo no DP 2, a raiz do SPED.
- **Seletor de empresa ou colaborador** (Transferências, Kanban: nova tarefa,
  nova atividade e duplicar): a `EscolhaComBusca` direto, com `buscar` (a
  lista vem do servidor), `avatar` e os "Recentes" só no modo empresa.
- **Barra de ação compacta** (escolher a empresa e apertar um botão `sm` ao
  lado, como "Tirar da régua"): `compact`.
- **Fora do padrão, de propósito**: as **barras de filtro** (`FiltrosDaTela`,
  `FiltroDePeriodo`) e os seletores que **trocam a
  empresa da tela** (`SeletorDeEmpresaQueNavega`, o contexto da Prévia fiscal)
  — não são formulário. Escolha de **várias** empresas em caixas de marcar
  (DCTFWeb) segue com a sua lista; no Acesso ao portal, o "Adicionar empresa"
  que junta uma por vez já é o `CampoDeEmpresa`.

Telas que mudaram nesta troca: Obrigações (nova obrigação), Contas do Omie
(nova conta), Agenda (nova reunião, editar reunião e registro), Pasta de rede
(piloto), Atendimento ("Quem é este contato?"), Senhas do BPO, Régua de
cobrança (tirar e devolver empresa), Contábil Core (ligar empresa), Documentos
do cliente, cadastro da empresa (matriz), Categorias do cliente ("Copiar de…"),
editar documento fiscal, entrada de XML, Questões do SPED, Honorários (empresa
da pasta), Pendências (nova pendência), Pessoas (empresa atual), Acesso ao
portal (adicionar empresa), Revisão contábil (novo fechamento), Abertura de
processo, Licenças, Nova solicitação, Planejamento tributário (nova avaliação),
Vagas, DP 2 (transferir colaborador e empresa centralizadora), Setores e
módulos (marcar empresa do escritório), Transferências (nova) e Kanban (nova
tarefa, nova atividade e duplicar).

## 8. Código junto à descrição numa escolha de cadastro (09/12/2026, MEL-1292)

O BPO pediu no CHA-21: na escolha do serviço e da categoria da NFS-e, o
código e a descrição juntos — "14.06 – Instalação de máquinas e
equipamentos", "1.01.02 – Receita de serviços". Só o código obrigava a
abrir o Omie; só a descrição escondia o código que a prefeitura e o plano de
contas usam.

- **Formato:** o código, um traço meio (–) com espaço dos dois lados e a
  descrição, pela função `codigoEDescricao` (`src/lib/format.ts`). Sem
  código, só a descrição; sem descrição, só o código.
- **Onde vale:** toda escolha de cadastro que tem código próprio — serviço
  (o da LC 116, senão o municipal, senão o código da empresa no Omie),
  categoria do plano de contas, conta contábil. Vale também nas frases que
  citam o cadastro ("Sugerida pela OS 000122 (1.01.02 – Receita de
  serviços)") e na prévia.
- **A busca acha pelos dois:** digitar "14.06" ou "instalação" encontra.
  Os outros códigos (o interno, o municipal) vão na linha de baixo da opção
  e no `busca`.
- **Lista com código conhecido é escolha, não texto livre:** a categoria da
  NFS-e virou `EscolhaComBusca` quando as categorias do Omie da empresa já
  estão no Connect. Sem elas, o campo de texto continua, com a frase dizendo
  de onde elas chegam (o campo pedido aparece sempre). O código escolhido que
  não está na lista (veio da última OS ou de um rascunho) aparece como opção,
  com "Não está entre as lidas do Omie" embaixo.

## 9. Escolher digitando é a EscolhaComBusca: o SearchableSelect saiu (18/12/2026, decisão 3, MEL-1473)

Na auditoria dos componentes de 18/12/2026 o Kauan escolheu a opção A: fica a
`EscolhaComBusca` (seção 6), e o `SearchableSelect` sai do padrão. As duas
faziam a mesma coisa; a `EscolhaComBusca` é o campo que se digita (o texto
escrito é a busca), com os recentes, o avatar e a busca no servidor do
`SearchableSelect`.

- Uma opção de lista longa: `EscolhaComBusca` (`buscar` quando a lista vem do
  servidor).
- Várias: `EscolhaMultipla`.
- Empresa num formulário: `CampoDeEmpresa` (seção 7).
- O seletor que troca a empresa da tela (`SeletorDeEmpresaQueNavega`) e as
  barras de filtro seguem fora do padrão de formulário, como na seção 7.

O `shared/SearchableSelect` fica marcado `@deprecated`; a `EscolhaComBusca`
reaproveita a busca e os recentes dele, por isso o arquivo continua. A guarda
(`searchable-select-obsoleto`) conta cada `<SearchableSelect>` fora de `ui/` e
`shared/`: o legado de 18/12 ficou congelado (32 em 22 arquivos) e só baixa.

## 10. Campo que só recebe número é o CampoComMascara, em ui/ (18/12/2026, MEL-1473, lote 3)

O `CampoComMascara` nasceu no DP (15/12/2026, MEL-1349; a regra completa está
em `DESIGN-SYSTEM-DP.md`, "Campos numéricos") e já era usado fora dele (Contas,
SPED, motor fiscal). Desde 18/12 mora em `src/components/ui/CampoComMascara.tsx`,
junto dos outros campos, e entra no kit do Claude Design.

- CPF, CNPJ, CEP, PIS, CBO, código só de dígitos, inteiro, decimal, dinheiro e
  percentual: `CampoComMascara` com a `mascara` do que o campo guarda. Não um
  `Input` com `inputMode` e a formatação à mão.
- Telefone continua no `CampoTelefone` (seção 6).
- Import: `@/components/ui/CampoComMascara`. O caminho antigo
  (`components/dp2/`) saiu.
