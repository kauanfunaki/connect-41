# Prioridade — uma escala e um desenho

Decidido em 04/12/2026 (Controle interno **MEL-1067**, Ajustes Gerais 2,
página "Prioridade: um desenho só"). Escolha do Kauan: **B · Bandeira e
texto**.

## O que havia

A prioridade aparecia em pelo menos onze lugares, com nove desenhos e quatro
escalas: Baixa · Média · Alta · Urgente (Chamados, Transferências, Controle
interno), Baixa · Normal · Alta · Urgente (Societário), Sem prioridade · Alta
· Urgente (Quadro de tarefas) e Baixa · Média · Alta (Vagas, DRE). A mesma
**Alta** saía em âmbar, laranja, vermelho ou só em negrito; Urgente em âmbar no
Quadro de tarefas; Baixa em verde no seletor do chamado e na DRE.

## A regra

**Uma escala:** Baixa, Média, Alta, Urgente — `lib/prioridade.ts`
(`NIVEIS_DE_PRIORIDADE`, `ROTULO_DO_NIVEL`, `rotuloDaPrioridade`). Quem não tem
prioridade (o nível 0 das Tarefas) é **"Sem prioridade"**, em todo lugar.

**Um desenho:** `ui/Prioridade` — a bandeira (`Flag`) na cor do nível e o nome
ao lado.

| Nível | Bandeira | Texto |
|---|---|---|
| Baixa | vazada, `text-fg-muted` | normal, `text-fg-secondary` |
| Média | vazada, `text-brand` | normal, `text-fg-secondary` |
| Alta | **cheia**, `text-warning` | negrito, `text-warning-fg` |
| Urgente | **cheia**, `text-danger` | negrito, `text-danger` |

- **Não depende da cor:** o nome vai sempre escrito, e a bandeira cheia ×
  vazada separa quem pede atenção (Alta, Urgente) de quem não pede.
- Baixa e Média são discretas de propósito: o olho vai para o que pede.
- **Tamanhos:** `pequeno` (padrão, 13px) na tabela e na linha de ficha;
  `grande` no fato em destaque (a faixa de fatos da vaga), em que o tamanho do
  texto vem de quem está em volta; `cartao` (07/12/2026, Notion 07/12, ponto
  31) no cartão do Kanban — 12px e peso médio em todo nível, a letra do prazo e
  das etiquetas ao lado; a cor do nível continua (regra em
  `DESIGN-SYSTEM-QUADRO.md`).
- **Só o ícone** (`soIcone`): para lugar apertado (o canto do cartão do
  quadro). O nome vai na dica (`data-dica`) e no `aria-label`.

### Por que não é Selo

O `Selo` é a **situação** da linha (regra 2A de 08/10/2026: "Vencida", "Em
andamento"). Prioridade não é situação: com o mesmo desenho, os dois selos
disputavam o olho na linha e no cartão, e a Média em azul se confundia com "Em
andamento". A bandeira é uma forma própria — e já era o desenho do Quadro de
tarefas e da Vaga (e do ClickUp, a referência das Tarefas).

### O valor gravado não muda

Cada módulo continua gravando do seu jeito; `lib/prioridade.ts` converte:

| Módulo | Gravado | Conversão |
|---|---|---|
| Societário (`ProcessPriority`) | BAIXA, **NORMAL**, ALTA, URGENTE | `NIVEL_DO_SOCIETARIO` — o NORMAL é exibido como **"Média"** |
| Chamados (`HelpdeskPriority`) | BAIXA, MEDIA, ALTA, URGENTE | `NIVEL_DOS_CHAMADOS` |
| Transferências (`HandoffPriority`) | LOW, MEDIUM, HIGH, URGENT | `NIVEL_DAS_TRANSFERENCIAS` |
| Vagas (`VagaPrioridade`) | BAIXA, MEDIA, ALTA (sem Urgente) | `NIVEL_DAS_VAGAS` |
| DRE · análises do CFO | "Baixa", "Média", "Alta" (sem Urgente) | `NIVEL_DA_DRE` |
| Controle interno | 0 a 3 | `nivelDoControleInterno` |
| Quadro de tarefas | 0, 1, 2 | `nivelDaTarefa` — 0 é Sem prioridade, 1 Alta, 2 Urgente |

## Onde usar

- **Tabela:** uma coluna "Prioridade" com `<Prioridade nivel={…} />`, sempre
  (Média inclusive).
- **Cartão e cabeçalho de ficha:** a Média (o padrão) pode ficar de fora — marca
  em todo cartão deixa de chamar atenção onde importa. Baixa, Alta e Urgente
  aparecem.
- **Ficha (dados):** a linha "Prioridade" com o componente.
- **Filtro:** o rótulo da opção vem de `rotuloDaPrioridade` (o "Normal" do
  Societário é "Média" também ali).

### No formulário

`ui/SelectDePrioridade`: o `Select` de sempre, com a bandeira de cada nível
antes do nome — na lista e no campo. Recebe as opções do módulo
(`{ valor, nivel }`: `OPCOES_DE_PRIORIDADE_DO_PROCESSO`,
`OPCOES_DE_PRIORIDADE_DA_VAGA`). Por baixo, a prop nova do `Select`,
`iconeDaOpcao`. O seletor segmentado (Transferências, Chamados) leva a mesma
bandeira no segmento quando for refeito.

## O que a guarda confere

Regra `prioridade-fora-do-componente` do teste-guarda
(`src/components/designSystem/varredura.ts`): a **definição** de um mapa de cor
ou tom com o nome da prioridade (`const HANDOFF_PRIORITY_TOM`,
`PRIORITY_COLOR`, `TOM_DA_PRIORIDADE`, `PRIORIDADE_COR`…) e o `<Selo>` escrito
"Prioridade …". Conta a definição, não cada uso: quem importa o mapa sai junto
com ele. Não pega a cor posta por um `if` solto — essa fica para a revisão do
PR. Eram 8 arquivos congelados em `congelados.json` em 04/12; desde o PR final
da Sessão F (05/12/2026), só os 2 dos Chamados.

## Já aplicado (MEL-1067)

- Societário: `lib/societario/prioridade.ts` (sai o `PRIORIDADE_VARIANTE`;
  NORMAL → "Média"), `ProcessosFila` (coluna sempre com a bandeira; cartão sem a
  Média), `KanbanDeProcessos`, a ficha (`processos/[id]`), a página da empresa
  no Societário e o seletor do formulário (`CamposDoProcesso`).
- Recrutamento: a faixa de fatos da vaga (`FatosDaVaga`, tamanho `grande`) e o
  seletor do formulário (`VagaForm`).
- DRE: a resposta do CFO (`AbasDeAnalise` — era um Badge com Alta vermelha e
  Baixa verde).
- Início: a tabela das transferências que chegaram (`TabelasDoInicio`).
- Empresa: o resumo da IA (`AiCompanySummary`).
- PR final da Sessão F (05/12/2026, BUG-1076 e MEL-1067):
  - Controle interno: a tabela e a ficha (`controle-interno/page.tsx`,
    `[id]/page.tsx`) com `Prioridade`; o cartão do kanban (`VisoesTech`) e o do
    celular sem a Média; a pílula do formulário (`PilulasDeEscolha`, por
    `FormularioItem`) com a bandeira antes do nome.
  - Transferências: sai o `HANDOFF_PRIORITY_TOM` (`lib/handoffs.ts`; o rótulo
    vem de `ROTULO_DO_NIVEL`); lista (tabela sempre, cartão sem a Média), ficha
    (com a Média: é a única linha que mostra a prioridade) e o resumo da Nova
    transferência com `Prioridade`; o segmentado da Nova e do Editar com a
    bandeira em cada segmento, aceso no azul.
  - Quadro de tarefas: `KanbanBoard` (Urgente em vermelho, não mais âmbar),
    `TaskFieldsPanel` e `NovaTarefaModal` (sai o mapa de cor), `SubtasksSection`
    (o mapa era só o cinza da bolinha sem etapa), `TaskListView` ("Normal" →
    "Sem prioridade"; o anel colorido do avatar vira a bandeira no canto dele, e
    a bolinha do menu, a bandeira), e os rótulos de `BoardView`,
    `lib/kanban/camposDaTarefa.ts` e `kanban/actions.ts` por `nivelDaTarefa` +
    `rotuloDaPrioridade`.

## Os Chamados (05/12/2026, MEL-1083)

Ficaram de fora do PR final da Sessão F porque outra frente mexia nas telas
deles (BUG-726, #914). Entraram na varredura de design, depois dela:

| Arquivo | O que mudou |
|---|---|
| `components/chamados/CartaoDoChamado.tsx` | O quadradinho na cor do tom virou o `Prioridade` |
| `components/chamados/SeletorDePrioridade.tsx` | As bolinhas de cor fixa (Baixa verde, Média amarela) viraram a bandeira do nível, no mesmo `SegmentedControl` |
| `components/chamados/DetalheDoChamado.tsx` | O selo "Prioridade urgente" do cabeçalho e o dos dados viraram o `Prioridade` |
| `components/chamados/ConfiguracaoDosChamados.tsx` | O nome da prioridade na tabela de prazos ganhou a bandeira |
| `lib/chamados/tons.ts` | Saiu o `TOM_DA_PRIORIDADE`; o valor gravado passa por `NIVEL_DOS_CHAMADOS` |

Com isso a guarda `prioridade-fora-do-componente` ficou sem nenhum arquivo congelado.
