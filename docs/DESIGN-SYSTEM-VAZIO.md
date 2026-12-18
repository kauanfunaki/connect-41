# Design system — lista vazia e vazio de seção

Regra de 04/12/2026 (Ajustes Gerais 2, ponto 15, MEL-1073); o vazio de painel
ou de seção entrou em 06/12/2026 (D3, MEL-1083). Complementa os estados de
tela de `docs/PLANO-CORRECAO-DESIGN.md`.

## O vazio fica na moldura da lista

- Lista vazia usa o `EmptyState` (`src/components/ui/EmptyState`) **dentro da
  moldura onde a lista estaria**: o `Card` da lista, ou o `CascoDaTabela` quando
  a lista é tabela. Nunca solto na página, sem borda.
- O modelo é o dos Chamados (`src/app/(app)/chamados/page.tsx`):
  `<Card><EmptyState … /></Card>`. Com o `CascoDaTabela`, o vazio vai como filho
  do casco (a barra continua à vista, e é nela que se tira o filtro que
  esvaziou a lista). No celular, o casco com o vazio desenha o cartão em volta
  da barra e dele, como no computador (04/12/2026, BUG-1075: o vazio ficava
  solto embaixo do cartão da barra). O `EmptyState` tem de ser filho direto do
  casco para isso valer.
- O texto diz o que entra na lista e, quando há, o caminho para começar no
  `action` do `EmptyState` (um botão secundário: "Fazer um teste", "Nova
  questão").
- Lista com coluna ao lado (o Feed da Academia, com "Para você"): o vazio fica
  na coluna da lista; a coluna ao lado continua.

## Vazio de painel ou de seção: o `VazioDeSecao`

Regra de 06/12/2026 (decisão D3 do Kauan, alternativa A, MEL-1083).

O `EmptyState` é o vazio **da lista inteira** de uma tela. Dentro de uma tela
há painéis e seções que também ficam vazios (a Agenda do Início, os
Comentários de um item, o Histórico de um cartão, as Taxas de um processo).
Esses usam o `VazioDeSecao` (`src/components/ui/VazioDeSecao`): ícone pequeno
opcional e uma frase em `text-helper`, `text-fg-muted`, com o mesmo respiro
(`py-3`) em todo painel. Sem título, sem círculo, sem botão grande. Antes eram
parágrafos soltos em quatro tamanhos (`text-fs-2`, `text-fs-3`, `text-ui`,
`text-body`) e com espaços diferentes.

| Quando | Peça |
|---|---|
| A lista que é o assunto da tela está vazia (Chamados, Transferências, o Feed) | `EmptyState` no `Card` ou no casco |
| Um painel ou uma seção dentro da tela não tem nada (o quadro "Agenda", os "Comentários", as "Licenças" da ficha) | `VazioDeSecao` |

```tsx
<h2 className="text-section font-semibold text-fg mb-3.5">Agenda</h2>
{reunioes.length === 0 ? (
  <VazioDeSecao>Nenhuma reunião agendada.</VazioDeSecao>
) : (
  <ListaDeReunioes reunioes={reunioes} />
)}
```

- **A frase** diz o que falta, com ponto final ("Nenhum anexo.", "Sem
  descrição."). Pode trazer o caminho em texto ("Abra a primeira ao lado.").
- **`icone`** (opcional): um ícone do lucide, pequeno (14px) e decorativo
  (`aria-hidden`).
- **`acao`** (opcional): um caminho curto ao lado da frase, `Button`
  `size="xs"` secundário ou `variant="linkMuted"`, nunca o botão principal da
  tela. Exemplo: "Anexar currículo" na ficha do candidato.
- **`centro`**: só no vazio de uma área larga sem título (a conversa do
  WhatsApp e do Atendimento, uma coluna filtrada). No painel com título a
  frase fica à esquerda, embaixo do título.
- **`className`**: alinhamento com as linhas do painel (`px-4` quando as
  linhas têm `px-4`) ou uma borda. O respiro de cima e de baixo é da peça: não
  se põe `mt-`/`mb-`/`py-` por fora.
- **Acessibilidade**: é texto comum, sem papel especial. `anunciar` põe
  `role="status"`, e só serve quando o vazio nasce de uma busca ou de um filtro
  que a pessoa muda na hora (o leitor de tela anuncia que nada sobrou); o vazio
  que vem com a página não se anuncia.

**Não é `VazioDeSecao`**: mensagem de erro (`Aviso`), texto de ajuda de campo,
"Sem dados" ou "—" dentro de célula de tabela, opção de select ("Nenhum"),
valor de campo ("Sem responsável", "Sem prazo" como valor de uma linha), texto
dentro de gráfico, e o "nada encontrado" de uma lista suspensa ou de um campo
de busca com sugestões (é do componente do campo).

## Onde já vale

Chamados, Transferências (no casco) e, na Academia, o Feed e o Hall dos
campeões. O Ranking (média, teste, Evolução e Por setor) e a Administração
(textos e questões) entram no PR do ranking e da administração (MEL-1073).

Em 05/12/2026 (MEL-1083, 2ª rodada do pente fino, com os módulos ligados no
escritório de teste) entraram no cartão os vazios que estavam soltos: Contábil
Core, Painel do DP 2, Emitir NFS-e, Revisão do fechamento e as quatro telas dos
Honorários (`SemVarredura`). O botão do vazio do DP 2 passou a secundário, como
manda o texto acima.

O `VazioDeSecao` (06/12/2026, MEL-1083) entrou nos painéis e seções de todas
as áreas: o Início, a ficha do item do Controle interno, as fichas de pessoa e
de empresa, o Quadro de tarefas, a Agenda, o WhatsApp e o Atendimento, e as
telas do BPO, do Fiscal, do Contábil, do DP, do Societário, do Recrutamento e
das Configurações. Ficaram de fora, por enquanto, os arquivos que tinham PR
aberto de outra frente naquele dia (entre eles Chamados, a atividade das
Transferências e do Quadro, a Conciliação de compras do Contábil Core e o Chat
de IA) e os das outras frentes do MEL-1083 (Tags do candidato, Configurações ›
Assinaturas, `/ops`): entram quando esses PRs fecharem.

## Carregando (18/12/2026, MEL-1473, lote 3)

O vazio tem um irmão: o estado de quem ainda está lendo. A frase
"Carregando…" é o `Carregando` (`src/components/ui/Carregando.tsx`), com
`role="status"` para o leitor de tela avisar. Duas aparências:

- **Na linha** (padrão): a frase solta em `text-ui` secundário. É o
  `fallback` do `Suspense` que troca uma parte da tela (uma aba, a tabela).
- **Em bloco** (`aparencia="bloco"`): a frase com o giro, numa caixa de apoio.
  Para a leitura que demora mais que alguns segundos, em que a pessoa precisa
  ver que algo anda; a frase diz quanto pode demorar.

A frase diz o que está sendo lido ("Carregando o acervo do motor SPED…"), não
só "Carregando…". O esqueleto da página inteira continua sendo o
`ListPageSkeleton` e o `SkeletonParts`; a barra que corre sob o título, a
`BarraAndando`.

As duas cópias do motor fiscal (`CarregandoLeitura` e
`CarregandoLeituraPesada`, em `components/fiscal/motor/LeituraDoMotor.tsx`)
ficaram só com a frase do motor e chamam o `Carregando`. O `CarregandoOInicio`
do Início não é cópia: ele escolhe entre a abertura do dia e o esqueleto no
`loading.tsx`, e continua lá. Os outros "Carregando…" soltos das telas (cerca
de 50) passam para o `Carregando` no lote 6 da padronização.
