# Cabeçalho de tela e de ficha — o `PageHeader`

04/12/2026, Controle interno **MEL-1068** (Ajustes Gerais 2, Sessão F, Fase 5).
Decisão da página de alternativas "Cabeçalho de tela: quase tudo já é
PageHeader; faltam as fichas".

## A regra

**Toda tela e toda ficha do app abre com o `PageHeader`**
(`src/components/ui/PageHeader.tsx`). Ele já estava em 205 das 320 páginas; as
fichas de empresa e de pessoa, a tela de manutenção e a avaliação do
Planejamento tributário montavam o título à mão, cada uma num tamanho.

O que ele traz, de cima para baixo:

| Peça | Prop | Quando |
|---|---|---|
| Voltar | `voltar={{ rotulo, href }}` ou `voltar={{ rotulo, onClick }}` | A tela não tem trilha fixa, ou sair pede confirmação (avaliação com alteração não salva usa o `onClick`). |
| Traço do setor e sobretítulo | `sobretitulo` | Sempre o traço; o sobretítulo em caixa alta quando a tela tem um modo ou uma data acima do nome ("Avaliação rápida"). |
| Foto ou logo | `imagem` | Ficha de empresa (o logo, com a troca por cima) e de pessoa (a foto). À esquerda do título. |
| Título | `title` | O nome da tela ou do registro. Nome comprido quebra (`break-words`), não vaza. |
| Subtítulo | `subtitle` | Uma frase, se precisar (razão social na ficha da empresa). Menos texto explicativo na tela. |
| Linha de meta | `meta` | Selos, prazo, setor, id curto, documento, contatos — a situação primeiro (`Selo`, `StatusDot` ou `Badge`, pela regra de 08/10). |
| Ações | `action` | À direita; descem quando não cabem. Grupo de botões em `flex flex-wrap gap-2`, para quebrar dentro da tela no celular — desde 04/12/2026 (BUG-1075) o componente força o `flex-wrap` no grupo, para a ação principal nunca sair da tela. |
| Respiro embaixo | `colado` | Padrão: 28px até o conteúdo. `colado` (07/12/2026, Notion 07/12, ponto 2): 16px, quando a primeira seção é continuação do título — hoje só o detalhe da tarefa, em que os Campos vêm logo abaixo. Passe `meta` só quando houver o que mostrar: um fragmento vazio ainda soma 12px. |

## Ação que apaga, no "⋯"

06/12/2026, decisão **D1** do Kauan na varredura de design (MEL-1083).

- Nas ações do cabeçalho, o que apaga ou encerra o registro (excluir,
  inativar, arquivar) **não fica à vista**: vai no "⋯" (`MenuDeMaisAcoes`),
  como último item, em vermelho (`ItemDoMenu danger`), e abre a confirmação de
  sempre. Fica no "⋯" mesmo sendo a única ação do menu (regra do
  `MenuDeMaisAcoes`, D3 de 15/10/2026).
- Nas fichas de empresa e de pessoa: `MaisAcoesDoCadastro`
  (`src/components/exclusao/ExcluirCadastro.tsx`), com "Excluir empresa" ou
  "Excluir pessoa". À vista ficam as ações do dia a dia ("Solicitar
  transferência", "Editar").
- Por quê: o "Excluir" vermelho ao lado do "Editar" dava à ação mais rara e
  mais perigosa da tela o mesmo peso das outras, e no celular descia sozinho
  para uma linha própria.

## Ações do alto: uma principal e o "Mais ações"

06/12/2026, Controle interno **MEL-1132** (Fiscal mais Connect, decisão 3,
alternativa A). Documentos tinha seis botões no alto e Autorizações de acesso,
até sete.

- No `action` do `PageHeader` fica **uma** ação principal, a do dia a dia
  (`Button` primário), e o resto vai no `MenuDeMaisAcoes` (`size="md"`,
  `sempreMenu`), à esquerda dela, com um `ItemDoMenu` por ferramenta (ícone e,
  quando o nome não basta, a `descricao`).
- O que só muda de tela (Cadastro fiscal, Guias, EFD-Reinf) é `ItemDoMenu` com
  `href`. O que abre janela usa a função de filhos do menu (`close`) e a janela
  mora fora do menu, que some ao fechar (`AcoesDasAutorizacoes`).
- Um recorte da lista que estava num botão do alto vira aba (o "XML
  recusados" é a aba Recusados de Documentos).
- Exemplos: `src/app/(app)/documentos-fiscais/page.tsx` e
  `src/components/autorizacoes/DialogosDaAutorizacao.tsx`.

### Onde cada coisa fica (17/12/2026, MEL-1416)

Escolhas do Kauan na página "Topos com botões demais", todas na alternativa A.
Antes de pôr um botão no alto, veja em qual destes ele cai:

| O que é | Onde fica | Exemplo |
|---|---|---|
| A ação do dia a dia | À direita do título, primário. Uma só. | "Abrir processo", "+ Nova licença" |
| Criar um item da lista ("+ Novo") | **Sempre no alto, à direita**, nunca na barra da lista. Com abas, é o da aba aberta. | Rubricas: "+ Nova rubrica" na primeira aba, "+ Nova base" em Bases |
| O que chegou e espera alguém | A linha `EsperandoVoce`, embaixo do título, só quando há algo | Avisos da Junta e propostas da Ceci |
| A mesma lista desenhada de outro jeito | `SegmentedControl` na barra, depois do Filtros (`acoes` do casco) | Processos: "Lista \| Kanban" (`VisaoDosProcessos`) |
| Outra lista do mesmo assunto | Aba | Licenças: "Inscrição estadual" |
| O que se está vendo (mês, obrigação, visão) | Na linha do título, antes do "⋯" | SPED: competência e obrigação; DRE: "Equipe \| Cliente" no fim das abas |
| Mudar a situação de um registro | Na própria situação: o `SeloComMenu`, com "▾", abre o menu | Ficha do processo (`SituacaoDoProcesso`) |
| Ir para uma tela ligada ao registro | Na lista de atalhos do Resumo | Ficha do processo: visão societária, cadastro, cartão |
| O resto: importar, exportar, configurar, outra tela | No "⋯", com a `descricao` | Valora, Lançamentos, Meu dia, vaga |

- O "⋯" vem **antes** da ação principal, que fica na ponta direita, e tem a
  altura do botão ao lado (`size="md"`; com botão de 36px, `classeDoGatilho="h-9! w-9!"`).
- Botão que nasce dentro da aba (a janela lê as opções dela): o cabeçalho
  reserva o lugar com `LugarDaAcao` e a aba usa `AcaoNoAlto`
  (`components/shared/AcaoNoAlto.tsx`). Se a página já tem os dados, passe o
  botão direto no `action`.
- **Exceção do "+ Novo":** tela com mais de uma lista ou seção ao mesmo tempo
  (Cadastros da configuração do DP: cargos, horários e níveis). Ali o botão fica
  com a lista dele, porque no alto não daria para saber de qual é.
- Escolha de muitas opções que se ligam e desligam (as fontes da Agenda) não é
  fileira de etiquetas: é um "Mostrar ▾" com a contagem (`MostrarFontes`).
- O mês aplica sozinho (`PilulaDeCompetencia`); "Aplicar" só onde há mais de um
  campo no mesmo formulário.

## Faixa de fatos da ficha da empresa

Regra de 07/12/2026 (Notion 07/12, ponto 26, opção A, MEL-1203).

- Na `meta` do `PageHeader` da ficha, os fatos da empresa vão em `Selo`: a
  situação (com a bolinha no selo; `sucesso` em operação, `atencao` no
  prospecto, `neutro` na inativa e na cancelada), o regime, "Aberta em AAAA" (só
  PJ), a cidade (com o ícone do lugar) e, quando marcada, "Empresa do
  escritório" (`marca`). Depois, o id curto e os setores que atendem a empresa
  (os serviços ativos) no `SectorChip`.
- O documento que copia (CNPJ ou CPF) fica no `subtitle`, logo abaixo do nome
  e depois da razão social, na mesma letra dela (`text-label`), com o
  "copiado" anunciado ao leitor de tela (09/12/2026, MEL-1288, pedido do
  Kauan): na faixa de fatos, com muitos setores, a linha quebrava em duas. No
  celular, a razão social e o documento quebram entre si antes de o documento
  se partir. Vale só para a ficha da empresa (`empresas/CompanyHeader`); a
  ficha da pessoa (o CPF) e o cabeçalho da empresa nos Arquivos seguem com o
  documento na `meta` — a faixa deles é curta e não quebra.
- O e-mail e o telefone saíram da linha de meta: ficam na aba Contato do
  cartão do cadastro, onde continuam abrindo o e-mail e a ligação.
- Marca que se liga e desliga raramente e só o administrador troca ("Empresa
  do escritório") não é interruptor solto num cartão: é selo na faixa quando
  ligada, e a troca é um item do "⋯" (`MaisAcoesDoCadastro` com `outros`), antes
  do "Excluir".

## Ficha de um registro: números em cima, informação à esquerda, ações à direita

Regra de 08/12/2026 (Notion 07/12, ponto 39, opção A do tema 17, MEL-1216),
nascida no detalhe da nota fiscal (`/documentos-fiscais/[id]`). Era uma pilha de
seis cartões de largura cheia, cada um com pouco conteúdo (Documento, Partes,
Destino, Lançamento, Corrigir documento e Registro), e muito espaço em branco.

- Logo abaixo do `PageHeader` (e dos avisos), os números do registro na
  `FaixaDeTotais` (`compacta`, quatro numa linha já no `md`): o principal
  primeiro, no cartão azul (na nota, Valor total; depois Líquido, Emissão e
  Competência). O que explica um número vai no `detalhe` do cartão ("retido
  R$ …").
- Embaixo, duas colunas a partir do `lg`
  (`lg:grid-cols-5`, 3 + 2 colunas, `items-start`): à esquerda,
  a informação (na nota, "emitente → destinatário" em duas caixas na tinta de
  apoio, com a seta, e a chave, a origem e o registro); à direita, **um cartão
  só** com o que se faz com o registro, em seções com rótulo em caixa alta
  (`c41-rotulo`) separadas por linha: Destino (o `SegmentedControl` na largura
  da coluna), Lançamento (os campos numa coluna e o botão na largura, dizendo o
  que nasce: "Lançar a pagar") e "Corrigir documento" num `BlocoRecolhivel`
  fechado, com o resumo na linha (`bg-surface-2`, por estar dentro de cartão).
- No celular e no tablet as colunas empilham: a informação vem antes das
  ações.

## Dado lido de fora: "Atualizado há X" ao lado do botão (08/12/2026, BUG-1200)

Escolha E2 = A do Kauan na página de opções do estoque, nascida no Estoque do
cliente (`components/omie/AtualizarEstoqueDoOmie.tsx`, frases em
`lib/integracoes/omie/atualizacaoDoEstoque.ts`). Vale para a tela que mostra
uma cópia guardada de um sistema de fora e deixa pedir de novo.

- O botão diz o que faz e de onde: **"Atualizar do Omie"**, não "Ler de novo".
- Ao lado dele, na ação do `PageHeader` (não na `meta` embaixo do título): um
  ponto de cor e "Atualizado há 7 h · hoje às 03:12, automática" — há quanto,
  o dia ("hoje", "ontem" ou a data) e se foi automática ou pedida.
- Atualizando: "Atualizando do Omie · começou há 40 s", contando, o botão
  travado em "Atualizando…" e, **sob o título**, a `BarraAndando` (a barra da
  `BarraDeProgresso` com um trecho que corre, para o que não tem fim conhecido)
  com a frase de que os números na tela são os de antes e quanto a anterior
  levou. Nada de aviso cinza no meio da tela.
- Espera conhecida do sistema de fora (o minuto do Omie) aparece **antes** do
  clique, no próprio botão travado: "Pode atualizar às 10:43". Não como erro
  depois do clique.
- Cópia de mais de um dia, ou última tentativa que falhou: a frase em âmbar
  (`text-warning-fg`, ponto âmbar) e o botão "Tentar de novo"; o motivo da
  falha, quando há, num `Aviso` de atenção acima do conteúdo.
- Que a atualização também é automática vai na dica do botão e na
  `NotaDeFonte`, não numa linha a mais no cabeçalho.
- **Uma peça só** (08/12/2026, FUN-1227): o desenho e o relógio moram em
  `components/omie/AtualizarDoOmie.tsx`; cada tela passa só a Server Action
  que pede a leitura e a dica do botão, num invólucro de uma linha
  (`AtualizarEstoqueDoOmie`, `AtualizarProducaoDoOmie`, `AtualizarNotasDoOmie`,
  `contratos/AtualizarContratosDoOmie`, 08/12/2026, FUN-1262). Tela nova com
  cópia do Omie usa a mesma peça, não copia o botão. O esqueleto da primeira
  leitura (`EsqueletoDoEstoque`) aceita a frase da tela (`frase`).
- **Relatório sobre cópia do Omie** (08/12/2026, Compras por categoria): o
  "Atualizado há X"/"Atualizar do Omie" vem antes do "Exportar", na mesma
  linha do cabeçalho — o relatório só vale com a leitura recente, e quem
  exporta vê de quando é o dado. O Exportar só aparece depois da primeira
  leitura que deu certo.

## Voltar × trilha

- Onde a hierarquia é fixa (Empresas › ficha, Pessoas › ficha, sub-páginas da
  ficha), o caminho de volta é a **trilha** (`Breadcrumb`, ou
  `PessoaBreadcrumb`), acima do `PageHeader` — decisão de 08/10/2026. Não use a
  trilha e o `voltar` juntos.
- O `voltar` é para a tela que não tem trilha, ou cuja saída precisa de
  confirmação.

## O que não pode

- **`<h1>` à mão** fora de `src/components/ui` e `src/components/shared`. O
  teste-guarda (`h1-a-mao`, `src/components/designSystem/varredura.ts`) acusa.
  Ficam fora da regra, com motivo escrito em `PERMITIDOS`, as páginas públicas
  fora do casco (site, carreiras, pedido do cliente, entrada, telas de aviso
  públicas, Sobre). O que sobrou em 04/12 está congelado (`congelados.json`) e
  só diminui.
- Cartão em volta do cabeçalho (o "card" da ficha de empresa e de pessoa até
  04/12): o cabeçalho é o da tela, não um bloco de conteúdo.
- Um segundo `<h1>` na tela: o título de um documento dentro da tela (página de
  manual, fluxo, relatório) é `<h2>`.
- Fileira de ações sem `flex-wrap`: no celular, o último botão saía da tela (o
  "Excluir" da ficha da empresa em 375 px, achado do #866).

## O que ficou para depois (04/12/2026)

- `KanbanItemDetail` (detalhe da tarefa) e `HandoffForm` (nova transferência)
  passaram ao `PageHeader` no PR final da Sessão F (05/12/2026): o título da
  tarefa com a ficha, a solicitação e o processo na `meta`; o "Nova
  transferência" em cima do cartão, sem `voltar` (a trilha já é o caminho). O
  temporário de Transferências saiu do `PERMITIDOS`.
- `RelatorioDaAvaliacao` e a Política de privacidade do portal: congelados.
- `LeituraDoFluxo` e `ManualWorkspace` já usam o `<h2>` para o título do
  documento, embaixo do `PageHeader` da tela: estão certos.
