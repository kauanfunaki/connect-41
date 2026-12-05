# Tabelas — alinhamento, texto longo e coluna de ações

As regras de base estão em [PLANO-CORRECAO-DESIGN.md](./PLANO-CORRECAO-DESIGN.md)
("Regras de 30/09": tabela centralizada, cabeçalho e células, inclusive valor) e
no casco (`.c41-tabela` em `globals.css`, `TabelaPadrao`/`TabelaNoDesktop
padrao` em `shared/ListaResponsiva.tsx`, `CascoDaTabela`). Este documento junta
o que veio depois.

## Alinhamento de tabelas (04/12/2026, MEL-1067)

Página "Alinhamento de tabelas" dos Ajustes Gerais 2. Escolha do Kauan: **A ·
Tudo no centro, texto longo numa linha**.

**Continua valendo:**

- Tabela centralizada — cabeçalho e células, inclusive valor (30/09).
- Empresas centralizada também no nome, com a filial marcada pelo ↳ (02/10).
- `c41-a-esquerda` só para árvore na primeira coluna (tarefa → subtarefa), onde
  o recuo é a leitura.

**Novo:**

1. **Texto longo numa linha, com a dica.** O título, a descrição, o nome da
   empresa: uma linha só, cortada com reticências, e o texto inteiro na dica ao
   passar o mouse (ou no foco, quando é link). Peça: `TextoDaCelula`
   (`shared/ListaResponsiva`) — um bloco `truncate` com teto de largura
   (`max-w-64` por padrão; `largura` troca). A `DicaFlutuante` do layout pega
   `table .truncate` e só abre quando o texto foi mesmo cortado. Antes, o
   título centralizado quebrava em três linhas, com a borda irregular.
2. **Coluna de ações sem rótulo à vista.** "Ações" só para o leitor de tela —
   nem "AÇÕES" escrito, nem `<th>` vazio sem nome. Peça: `CabecalhoDeAcoes`.
   O fio do cabeçalho já sabe não desenhar a divisória antes dela.
3. **Sem caixa alta à mão nem alinhamento que o casco ignora.** O casco já
   escreve o cabeçalho em caixa alta, 11px, com fundo e fio; `uppercase
   tracking-wide text-micro` no `<tr>` e `text-left`/`text-right` nas células
   saem. Dentro do casco, a célula só leva o espaço entre colunas (`px-3`).
4. **Largura pelo conteúdo nas colunas curtas.** Data, valor, selo e ações com
   `COLUNA_PELO_CONTEUDO` (`w-px whitespace-nowrap`): a coluna tem a largura do
   que mostra e nada quebra de linha. Quem cresce é a coluna do nome. Não use
   em tabela `table-fixed` — lá a largura vem do `<col>`.

**Toda tabela no casco.** `TabelaPadrao` (rola de lado no celular) ou
`TabelaNoDesktop padrao` (com o par de cartões no celular), dentro do
`CascoDaTabela` quando a lista tem barra. A guarda `tabela-fora-do-casco`
congela o que ainda não está.

**A tabela rola dentro do casco (04/12/2026, BUG-1075).** O contêiner que rola
(`.c41-tabela`, `TabelaNoDesktop`) é `relative`: é o bloco de contenção do
`sr-only` do `CabecalhoDeAcoes` e do "Abrir", que é `absolute`. Sem isso ele
esticava o `<main>` e a tela inteira rolava de lado no tablet. Ver
[responsivo](./DESIGN-SYSTEM-RESPONSIVO.md).

### Exceções (ficam fora do casco, de propósito)

- **Planilha:** a DRE e seus relatórios (`TabelaDaDre`, `RelatorioAnual`,
  `RelatorioOrcadoRealizado`), as grades de orçamento e de previsto
  (`GradeDoOrcamento`, `GradeDoPrevisto`, `CenarioDoFluxo`), as comparações das
  análises da DRE (`AbasDeAnalise`, `SimuladorDeCenarios`), os relatórios
  contábeis do Contábil Core (DRE, balancete com recuo de nível, livro caixa) e
  a tabela dinâmica dos Relatórios. Rótulo à esquerda com recuo de hierarquia,
  número à direita — centralizar desmancha a leitura (exceção já escrita no
  plano de correção).
- **Tabela só para o leitor de tela** de um gráfico (`sr-only`:
  `PontosPorSemana`, `GraficoDaTransicao`).
- **Conteúdo, não lista:** a tabela dentro da resposta da Ceci, a descrição da
  vaga no 41 Carreiras e a prévia de uma planilha anexada.

### O que mudou neste PR

Saíram do congelado 30 arquivos (64 tabelas; de 111 em 64 arquivos para 47 em
34): o DP 2 inteiro (as telas já usavam a classe do casco por uma constante, e
passam ao `TabelaPadrao`), as abas de Contratos e honorários (com o
`CabecalhoDeAcoes` no lugar do "AÇÕES" escrito) e o histórico de envios ao
Acessórias, as Métricas e as mensagens padrão do Atendimento, a prévia da
importação de lançamentos, o de-para da Domínio, os documentos da Revisão
contábil e a revisão do contrato social pela IA.

### Falta levar ao casco (por área)

| Área | Arquivo | Observação |
|---|---|---|
| Fiscal · Tributário | `tributario/premissas/AtividadesDaAvaliacao.tsx` (3), `ControlesDaFolha.tsx` (2), `ControlesDoSimples.tsx` (2), `RevisaoAnual.tsx` (3), `TributosExternos.tsx` (1), `tributario/relatorio/RelatorioDaAvaliacao.tsx` (2), `tributario/resultado/GraficoDaTransicao.tsx` (a visível), `tributario/calculadora/CalculadoraDaReforma.tsx`, `ResultadoDaReforma.tsx` | Usam `tributario/estilos.ts` (`TABELA`, `CABECALHO`, `CELULA`) dentro de painel: trocar as constantes pelo casco num PR só da área. |
| Contábil | `app/(app)/revisao-contabil/[id]/documentos/[docId]/page.tsx` (3), `revisao-contabil/abas/AbaAnalise.tsx`, `contabil-core/ImportarCadastro.tsx` | Tabelas dentro de `Card`. |
| Financeiro | `financeiro/JanelaDaBaixaEmLote.tsx`, `financeiro/conciliacao/RegraDeConciliacao.tsx` | Lista de marcar dentro de janela, sem cabeçalho: decidir se vira lista (não tabela). |
| Honorários | `honorarios/FaixaDosHonorarios.tsx` (detalhe), `honorarios/DialogosDoAcessorias.tsx` (lista na janela) | |
| Público | `app/eventos-do-mes/[token]/page.tsx` | Página do cliente, fora do app. |
| Sessão E | `app/(app)/admin/whatsapp/[id]/page.tsx` | Arquivo de outra sessão em 04/12. |
| Sessão D | `academia/ColunaDoEu.tsx` | Arquivo de outra sessão em 04/12. |
| #875 | `kanban/TaskListView.tsx` | Lista de tarefas, com cabeçalho dividido próprio. |

Nas tabelas que **já** estão no casco, o texto longo e a coluna de ações seguem
o desenho antigo até cada tela ser tocada: a regra vale para tela nova e para a
que for mexida.
