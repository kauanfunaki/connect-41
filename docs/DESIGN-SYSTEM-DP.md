# Design system — telas do DP

Regras de 09/12/2026 (MEL-1280). Saíram da página de opções de padrão do DP:
123 decisões escolhidas pelo Victor sobre três auditorias das telas do DP (o
antigo DP 2, hoje o DP único). Complementam as regras gerais do índice
([DESIGN-SYSTEM.md](./DESIGN-SYSTEM.md)); onde uma tela do DP pedia exceção,
ela está escrita aqui.

## Peças

| Peça | Onde | Para quê |
|---|---|---|
| `Secao` | `components/dp2/Secao.tsx` | O bloco de toda tela do DP. Desde 09/12 é a `ListaComTitulo` do sistema (faixa de título, `Contador`, "?" e a ação à direita) com o conteúdo embaixo (X19). `semRespiro` para a tabela encostar na moldura. |
| `SubtituloComDica` | `components/dp2/Secao.tsx` | O rótulo de seção do sistema (`.c41-rotulo`) com o "?". Não é mais um h3 em tamanho próprio. |
| `FormularioDoDp2` | `components/dp2/Formulario.tsx` | Só a **ação de um botão** (Calcular, Gerar o evento, Lançar o adiantamento). O resultado vai num aviso rápido (`Toast`); a recusa também fica ao lado do botão (X11). |
| `ModalDoDp2` / `JanelaDeCadastro` | `components/dp2`, `components/shared` | Cadastro e lançamento com campos: janela com o rodapé padrão (`FormFooter`), aberta por "+ Novo…" (X10). A linha abre a mesma janela para editar. |
| `ValorComTrocar` | `components/ui/ValorComTrocar.tsx` | O valor que o Connect já sabe, escrito com a origem e o "trocar" (X4, X6). O formulário envia o valor deduzido até a pessoa trocar. |
| `GradeEditavel` | `components/ui/GradeEditavel.tsx` | Faixas em grade (INSS, IRRF, sindicato patronal, níveis): colunas com nome, "+ Faixa" e colar do Excel (X15). Envia o mesmo texto de antes ("; " entre as células). |

## Regras

1. **Um dono por dado (X1).** A ficha da pessoa guarda o que é da pessoa
   (documentos, endereço e contato, banco, sexo, raça/cor, estado civil, grau
   de instrução, município). O contrato do DP guarda o que é do trabalho
   (categoria, salário, cargo, horário, departamento, centro de custo,
   adicionais, dependentes, situação e demissão). O outro lado mostra em
   leitura, com "Editar no…".
2. **Uma fonte só (X2).** As tabelas oficiais (INSS, IRRF, FGTS) moram na aba
   Tabelas dos Cálculos; o item "Tabelas oficiais" saiu do menu e o endereço
   antigo leva para lá.
3. **O que o Connect sabe vem preenchido (X4, X6).** `ValorComTrocar` para o
   valor deduzido; seletor com busca (`EscolhaComBusca`) para os códigos
   (natureza da rubrica, FPAS, CBO, banco, Tabela 24), com o nome e o código
   em cinza. O raro do eSocial num `BlocoRecolhivel` fechado com o resumo.
4. **Campo de um tipo só aparece para o tipo (X5):** estágio só na categoria
   901, professor só na hora-aula. Campo que depende de cadastro aparece
   sempre, desabilitado, com o caminho ("Cadastre os níveis em Configuração da
   empresa").
5. **Termo técnico com a explicação no "?" (X7).** O código fica (S-2299,
   GILRAT, Turnover); a explicação vai na dica, não em texto embaixo.
6. **Abas por assunto (X8).** Assuntos diferentes viram abas com endereço
   próprio; dentro da aba, o raro em recolhível fechado com o resumo; a
   ferramenta é item do "Mais ações".
7. **Listas (X9).** A lista que é o assunto da tela vai para o casco
   (`CascoDaTabela`: busca, Filtros, "+ Novo", contagem, período quando é por
   data). Sub-lista curta é `ListaComTitulo`. Tabela de leitura dentro de um
   bloco fica na tabela padrão, sem barra. Sem coluna "Abrir →": a linha
   inteira abre.
8. **Linha (X12).** A linha abre o registro; uma ação do dia a dia pode ficar
   à vista ("Recibo", "Gerar o evento"); o resto no "⋯", com Excluir em
   vermelho por último.
9. **Empresa (X13).** Cadastros e indicadores seguem a faixa "Trabalhando em".
   As filas do escritório (Painel, Horas extras, Escalas) e as listas de
   pessoas de Treinamentos e Avaliações mostram todas, com a coluna Empresa.
10. **Colaborador (X14)** é escolhido digitando o nome, e vem escolhido quando
    se chega pela linha ou pela ficha.
11. **Simulador em janela (X16).** Férias e Rescisões abrem pela lista; a
    janela simula enquanto se preenche e grava pelo rodapé.
12. **Exportar (X18).** Um "Exportar ▾" por tela (`BotaoDeExportar`).
13. **Selo só no que pede atenção (X20)**; o prazo pelo `PrazoDaLinha`.
14. **Vazio (X21)** é o `EmptyState` (lista) ou o `VazioDeSecao` (bloco).

## Exceções aceitas

- O Victor avisou que algumas telas vão destoar um pouco do padrão, de
  propósito, e que dá a polida visual depois dos ajustes.
- Editar pessoa continua no assistente de passos (X22, "manter como hoje").
