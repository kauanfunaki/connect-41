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
  e não ganha etiqueta — em Pessoas, "só ativos" sem `?situacao=`.
- A busca por texto fica fora do painel, à vista (`CampoDeBusca`/
  `DebouncedSearchInput`), porque se digita.
- Nada de painel próprio montado com `FilterButton` para escolher entre
  valores: era o que Pessoas e Colaboradores de clientes faziam
  (`PessoasFilterButton`, removido em 04/12) — sem etiqueta, e cada tela com
  um desenho.

## O que não é recorte de lista (e fica como está)

- **Seletor de contexto** da área, acima da lista: a empresa da tela
  (`FiltroDaEmpresa`), a raiz, o estabelecimento e a competência do motor SPED
  (`FiltroDoMotor`), a abrangência e o período do SPED local. Mudam a área
  inteira, não cortam uma lista.
- **Navegação** com cara de seletor (a obrigação da apuração, em
  `Apuracoes.tsx`, troca de rota) — é aba.
- **Campo de formulário** (o regime no Simulador do Valora) e **modo de
  visão** (o "agrupar por" das contribuições do GitHub).
- **Painel de outra coisa** com o rótulo do `FilterButtonSection`: tema
  (`BotaoDeTema`), configurar tarefas, visão dos quadros, gatilhos do quadro. O
  rótulo em caixa alta é o modelo de todo painel; o botão "Filtros" não.

## O que ainda usa o `FilterButton` (04/12/2026)

O teste-guarda (`filtro-a-mao`, `src/components/designSystem/varredura.ts`)
acusa `<FilterButton>` fora de `ui/` e `shared/`. O que existia está congelado
(`congelados.json`) e só diminui:

| Arquivo | Por que ainda não foi |
|---|---|
| `contabil-core/Filtros.tsx`, `contabil-core/Notas.tsx`, `relatorios/ConfiguracaoDaTabela.tsx` | Painel com campo digitado (período em datas, faixa de valor, CNPJ, chave, CFOP) ou caixa de marcar: o `FiltrosDaTela` só tem escolha numa lista. |
| `contabil-core/ConcilPro.tsx` | Filtro em estado da tela, fora da URL: levar para o `FiltrosDaTela` mudaria o comportamento (o filtro passaria a ficar no endereço). |
| `portal/ListaDeContasDoPortal.tsx` | Portal: alvo de toque de 44 px; a etiqueta do `FiltrosDaTela` tem 28 px. |
| `kanban/BoardView.tsx` | Quadro de tarefas, refeito no #875; filtro em estado da tela. |
| `academia/admin/FiltrosDoBanco.tsx` | Banco de questões da Academia: filtro em estado da tela, fora da URL. Entrou na lista em 05/12/2026, saindo do temporário. |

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

Para tirar um arquivo da lista: o `FiltrosDaTela` precisa de um campo digitado
(data, valor, texto) e de um modo em estado local, sem URL. Componente e regra
mudam juntos, no mesmo PR.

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
