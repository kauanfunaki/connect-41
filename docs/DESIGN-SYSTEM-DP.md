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
| `GradeEditavel` | `components/ui/GradeEditavel.tsx` | Faixas em grade (INSS, IRRF, sindicato patronal, níveis, os meses do S-2500 e do S-2501): colunas com nome, "+ Faixa" e colar do Excel (X15). Envia o mesmo texto de antes ("; " entre as células). Desenho de 15/12/2026 na regra 15. |
| `FocoNoCampo` | `components/shared/FocoNoCampo.tsx` | O foco no campo que o endereço pede (`?campo=cpf`), abrindo a etapa do `Stepper` em que ele está. Regra 16. |
| `CampoComMascara` | `components/ui/CampoComMascara.tsx` (em `dp2/` até 18/12/2026; MEL-1473, lote 3) | Campo numérico com máscara: CPF, CNPJ, CPF ou CNPJ, CEP, PIS, CBO, dígitos (código com zero à esquerda), inteiro, decimal, dinheiro e percentual. As funções puras em `lib/dp2/mascaras.ts`. Ver "Campos numéricos", abaixo. |
| `AvisoSemAssinador`, `AvisoAssinadorDesatualizado`, `BotaoBaixarAssinador` | `components/dp2/BaixarAssinador.tsx` | O Assinador do Connect que falta ou está velho: os passos e o "Baixar o Assinador" (o exe do deploy, `/api/dp/assinador`). Regra 18. |
| `JanelaDoGrupo` | `components/dp2/JanelaDoGrupo.tsx` | Gravar vários de uma vez (férias coletivas e em grupo, rescisão em grupo). Regra 20. |
| `DocumentosDoRegistro` | `components/dp2/DocumentosDoRegistro.tsx` | Os PDFs de um registro gravado, um botão por documento, e o "Guardar nos Arquivos". Regra 21. |
| `AvisoDoAmbiente`, `EscolhaDoAmbiente` | `components/dp2/AmbienteDoEsocial.tsx` | O ambiente do eSocial da empresa (produção × produção restrita): o aviso na janela de envio e a escolha, com confirmação para a produção. Regra 19. |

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
15. **Grade de colar do Excel (15/12/2026, MEL-1349).** Toda grade de colar
    do Excel é a `GradeEditavel`, e ela já vem com o desenho: um respiro entre
    as células, na horizontal e na vertical (o cabeçalho "Mês (AAAA-MM)Base do
    INSS" grudava), e a grade na largura da janela, cada coluna com uma
    largura mínima (texto, valor, ou `larga` para o texto comprido) e o resto
    dividido entre elas. Só rola de lado quando de fato não cabe. A janela que
    tem grade é larga o bastante para ela caber sem rolar: `max-w-5xl` nos
    eventos S-1070, S-2500 e S-2501, `max-w-4xl` no sindicato patronal.
16. **O "Corrigir" leva ao campo (15/12/2026, MEL-1349).** Na aba "O que falta
    no cadastro" do eSocial, o botão abre a tela de destino já no campo que
    falta: CPF, nascimento e endereço na edição da pessoa
    (`/pessoas/<id>/editar?campo=cpf`), a natureza na janela da rubrica
    (`/dp/rubricas?codigo=090&campo=naturezaEsocial`, com o bloco eSocial
    aberto). O link sai do texto da pendência (`esocial/corrigir.ts`), então
    vale também para os eventos que já estão na fila; a tela lê o `?campo=` e
    usa o `FocoNoCampo`.
17. **Cadastro longo em etapas numeradas (15/12/2026, MEL-1349).** A convenção
    coletiva segue a janela do contrato do colaborador: 1 Geral · 2 Hora extra
    · 3 Contribuição e licenças no `Stepper` compacto, "Próxima: …" no rodapé
    e o gravar valendo em qualquer etapa; o campo obrigatório de outra etapa
    leva até ela. Saíram as abas dentro da janela (`AbasDaJanela`).
18. **Sem o Assinador, baixar e ativar (15/12/2026, FUN-1353).** Onde a tela
    precisa do Assinador do Connect (enviar ao eSocial, buscar no eSocial,
    consultar o consignado na Dataprev) e ele não responde, vale o
    `AvisoSemAssinador`: os três passos, o "Baixar o Assinador" e o "Procurar
    de novo". Nada de "peça ao TI". Onde o Assinador é opcional (a Dataprev ao
    lado do arquivo), basta o `BotaoBaixarAssinador` como link. Com o
    Assinador aberto, mas mais antigo que o do deploy, o
    `AvisoAssinadorDesatualizado`.
19. **O ambiente do eSocial à vista (15/12/2026, FUN-1353).** A janela de
    envio diz sempre o ambiente da empresa (`AvisoDoAmbiente`: produção em
    atenção, restrita no tom de teste). Sem ambiente escolhido, a janela pede
    a escolha antes de enviar (`EscolhaDoAmbiente`), a mesma da Configuração
    do DP › Folha; a produção pede confirmação.
20. **Gravar vários de uma vez (17/12/2026, FUN-1276 e FUN-1277).** A
    `JanelaDoGrupo`: os campos comuns em cima, "Ver a prévia" e a tabela com
    cada colaborador, os valores e quem fica de fora, com o motivo escrito na
    linha. O botão só vira o de gravar depois da prévia, e mudar um campo pede
    a prévia de novo. O que desliga gente (rescisão) vem com ninguém marcado;
    as férias coletivas, com todos.
21. **Documento de um registro gravado (17/12/2026, FUN-1276 e FUN-1277).** Os
    PDFs saem de dois lugares: no "⋯" da linha ("Baixar o aviso", pelo item
    `baixar` do `MaisAcoesDaLinha`) e no registro aberto
    (`DocumentosDoRegistro`). Baixam na mesma tela; a recusa e o que falta no
    cadastro vão no aviso rápido. O dado que o Connect não tem sai em branco ou
    como "conferir", nunca deduzido.

## Exceções aceitas

- O Victor avisou que algumas telas vão destoar um pouco do padrão, de
  propósito, e que dá a polida visual depois dos ajustes.
- Editar pessoa continua no assistente de passos (X22, "manter como hoje").

## Campos numéricos (15/12/2026, MEL-1349, item 13)

Regra do Victor: "Campos que só receberão dígitos e vírgulas, só aceitem eles,
fazendo também a formatação automática dos valores, adicionando pontos,
traços, barras onde são necessários."

- **Todo campo do DP que só recebe número é o `CampoComMascara`**, com a
  máscara do que ele guarda. Não é mais um `Input` com `inputMode`.
  - Documento e código com desenho fixo: `cpf` (000.000.000-00), `cnpj`
    (00.000.000/0000-00), `cpfOuCnpj` (o desenho do CPF até 11 dígitos, o do
    CNPJ depois), `cep` (00000-000), `pis` (000.00000.00-0) e `cbo` (0000-00).
    Levam o `pattern` do desenho completo: a validação dos formulários aponta
    o documento pela metade antes de enviar.
  - `digitos`: código sem desenho, só dígitos e com o zero à esquerda
    (agência, conta, código de terceiros, CA do EPI, CRM, códigos do eSocial).
    O teto vai em `maxDigitos`.
  - `inteiro` (dia do mês, quantidade, minutos): só dígitos, sem zero à
    esquerda.
  - `decimal`, `percentual` (com o "%") e `dinheiro` (com o "R$"): dígitos e
    uma vírgula, com o teto de casas (`casas`; 2 no dinheiro e no percentual,
    4 no decimal). O ponto digitado vira a vírgula no decimal e no percentual;
    no dinheiro, os pontos de milhar entram sozinhos ("1.234.567,89") e o
    dinheiro completa as duas casas ao sair do campo.
- **O formulário recebe o texto mascarado**, no formato que as ações já leem:
  os documentos com `replace(/\D/g, "")` e os números com `lerNumero`
  (`lib/dp2/entrada.ts`), que entende "1.234,56". Campo novo de dinheiro
  confere antes se a ação lê com `lerNumero`: o `Number(x.replace(",", "."))`
  não entende o ponto de milhar.
- **O valor do banco entra mascarado** (`valorDeInicio`): "1234.5" (o decimal
  do Prisma) e "1.234,50" dão o mesmo "1.234,50".
- **Fica fora** o que aceita letra (dígito da agência e da conta, que pode ser
  "X"; número no órgão de classe; código da rubrica), as horas ("10:30", no
  `CampoHora` ou no campo livre do lançamento por horas) e a contagem com − e
  + (`CampoNumero`).

## Ajustes de tela de 15/12/2026 (MEL-1349)

- **Coluna de ações da tabela** não quebra: a célula também é
  `COLUNA_PELO_CONTEUDO` (largura pelo conteúdo, sem quebra), com os botões
  numa linha (`flex-nowrap`). Era só o cabeçalho, e o "Excel" das Saídas da
  folha saía uma letra por linha.
- **Campos curtos numa linha de ajuste** (Rotina automática, Adiantamento):
  grade de quatro colunas iguais, um campo por coluna; a caixa de marcar ao
  lado vai no `AlinhadoAoCampo`, na altura da caixa do campo, e o texto de
  apoio ("Última rotina…") desce para baixo da grade.
- **O que o Connect sugere num seletor** vai inteiro embaixo do campo ("Em
  branco, o Connect sugere: 09 · Não é base de cálculo…"), entre o campo e o
  "Digitar outro código". Dentro do campo era cortado.
- **Cadastros irmãos numa lista só** (Médicos, ambientes e EPI, na aba SST da
  Configuração): sem abas, o tipo é um campo do Filtros ao lado da busca e uma
  coluna com selo neutro, como os Cargos e funções. O "+ Cadastrar ▾" escolhe
  o tipo num menu (com a frase de cada um) e abre a janela do tipo; a linha
  abre a janela do tipo do registro. "Cadastrar profissional" não servia:
  ambiente e EPI não são pessoas.
- **Excluir rubrica** (Rubricas, "⋯" da linha da rubrica livre): pergunta antes
  (`ConfirmDialog`). A do motor não se exclui. A livre que já foi usada
  (lançamento, rubrica fixa, saldo inicial de média, cálculo gravado ou base
  de cálculo) não se apaga: a pergunta diz onde ela está e oferece desativar.
  A regra é `decidirExclusao` (`lib/dp2/exclusaoDeRubrica.ts`).
- **Indicadores e relatórios** sem o "← Painel do DP": a tela é item do menu.
