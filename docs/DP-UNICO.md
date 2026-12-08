# DP único — o DP 2 passa a ser o DP

Plano das cinco etapas do MIG-1173. Decisão do Kauan em 07/12/2026, alinhada
com o Victor: o DP atual (setor `dp`) sai do Connect e o DP 2 (setor `dp2`),
que nasceu ao lado em 11/11/2026 (funcionalidade-621) para calcular a folha,
passa a ser o único DP.

## As seis decisões (07/12/2026)

| # | Ponto | Escolha |
|---|---|---|
| 1 | Cadastro do colaborador | **A** — uma lista só, a do DP 2, com a ficha completa. |
| 2 | Ciclo do colaborador | **A** — um fluxo só, que termina no cálculo: a admissão cria o contrato (`Dp2Vinculo`), férias e afastamentos são lançados no DP, a rescisão grava o desligamento da pessoa. |
| 3 | Telas sem par no DP 2 | **A** — Treinamentos e Avaliações ficam no novo DP (grupo Desenvolvimento); a hora extra aprovada vira evento na competência; as Escalas ficam; VR e VA viram rubrica fixa. |
| 4 | Dados gravados no DP atual | **C** — apagar, depois do backup. A migration que apaga é a **última** etapa, e roda só depois de tudo o que lê essas tabelas passar a ler o DP, com o backup conferido. Quem roda é o Kauan. |
| 5 | Código do setor e endereços | **A** — fica o `dp`; as telas do DP 2 passam ao setor DP e perdem o "2" no nome; os endereços `/dp2/…` continuam; o setor `dp2` é desativado no fim. |
| 6 | Equipe do escritório na folha | **C** — por padrão o DP calcula a folha do próprio escritório: a empresa do escritório (`Company.isOfficeCompany`) entra no DP como as clientes, e a equipe interna (`Person.isInternal`) é o quadro dela. |

Regras que valem para todas as etapas:

- Telas que ainda não estão prontas ficam escondidas por **Manutenção ›
  Bloqueio** (FUN-1169), e não por código.
- Teste sempre com **perfil de um setor só** — um usuário só do DP e outro só
  do DP 2 —, no escritório **41 Tech**. A conta do Kauan é administrador e vê
  tudo: não serve de prova de acesso.
- Migration antes do deploy, sempre com `npx prisma migrate deploy` (nunca
  `db push`, nunca `prisma format`). O Kauan roda.
- O Victor valida a folha (critério do MIG-1173: a folha do novo DP bate com a
  do DP 2 antes da troca).

---

## Etapa 1 — Um menu só (feita)

**Objetivo:** o menu tem um DP só, com as telas do DP 2 e as do DP atual que
ainda não saíram. Ninguém perde tela; nada é apagado.

### O que muda

- **Catálogo** (`src/lib/module-catalog.ts`): os 12 módulos `dp2_*` passam ao
  setor `dp`. O código do módulo e a rota (`/dp2/…`) ficam — não se perde
  módulo ligado, tela fixada, ordem salva, link do sino nem artigo da ajuda.
  "Painel do DP 2" vira "Painel do DP".
- **Ordem do menu do DP** (`ORDEM_DAS_TELAS_DO_SETOR.dp`): Operação (Painel,
  Competência do mês, eSocial); Pessoas na ordem do ciclo (Colaboradores,
  Admissões, Férias, Afastamentos, 13º salário, Rescisões, Quadro de pessoal);
  Jornada (Horas extras, Escalas); Desenvolvimento (Treinamentos, Avaliações);
  Cadastros (Configuração da empresa, Tabelas oficiais, Rubricas, Convenções
  coletivas); Cálculos solto no fim (Apoio).
- **"Quadro de pessoal"**: a tela de Colaboradores do MEL-1141
  (`recrutamento_colaboradores_clientes`, `/colaboradores-clientes`) trocou de
  nome, porque "Colaboradores" é a lista do DP 2 (decisão 1) e duas telas com o
  mesmo nome no mesmo grupo não dá. O título da tela e as trilhas
  (`PessoaBreadcrumb`, Nova pessoa, Conferência do desligamento) seguem.
- **Setor padrão**: o `dp2` saiu de `DEFAULT_SECTORS` — escritório novo não
  ganha um setor sem tela.
- **Setor incorporado** (`src/lib/setores/setorIncorporado.ts`): quem é do
  `dp2` é também do `dp` (nunca o contrário). Vale no contexto de autenticação
  (`getAuthContext` e `getRequestUser`), no setor ativo (o cookie e o endereço
  `dp2.` levam ao DP; quem era só do DP 2 cai direto no DP) e no escopo de
  leitura (no DP, quem é do DP 2 ou vê tudo enxerga junto o que ainda está no
  `dp2` — quadros, cartões). Cobre três brechas que a migration não fecha: o
  token de 15 minutos do login de antes, quem for posto só no DP 2 depois da
  migration (o setor ainda aparece em Configurações › Usuários) e o setor de
  origem gravado como `dp2`.
- **Textos**: "DP 2 › …" (o caminho no menu) virou "DP › …" nas mensagens,
  dicas e avisos do DP 2; o aviso do sino diz "Veja no Painel do DP". Os outros
  "DP 2" do texto corrido ("contrato no DP 2", "Só quem gere o DP 2…") ficam
  até a etapa 5, enquanto o DP atual ainda existe e a distinção ainda diz algo.

### Tudo o que dependia de `"dp2"` e como ficou

| Lugar | Antes | Agora |
|---|---|---|
| `module-catalog.ts` | 12 módulos com `sectorCode: "dp2"` | `"dp"`, rótulo sem "DP 2" |
| `sector-constants.ts` (`DEFAULT_SECTORS`) | semeava o `dp2` | saiu; os escritórios que têm o setor ficam com ele |
| `dp2/avisosNotificacao.ts` | `notifySector("dp2")` sem responsável | `notifySector("dp")`; o responsável do serviço `dp2` continua na frente do `dp` |
| `taskWidgets.ts` (bloco "Folha do mês", `dp2-folha`) | `setores: ["dp2"]` | `["dp"]` (a chave ficou) |
| `meuDia/modelos.ts` ("Analista de folha") | `setor: "dp2"` | `"dp"` |
| `meuDia/blocosDoDp.ts` (carteira da folha) | módulo ∪ `dp`, reserva `dp2` | módulo ∪ `dp` ∪ `dp2`, reserva `dp` |
| `setores/iconeDoSetor.ts` | ícone do `dp2` | fica, com nota: o setor ainda existe nos escritórios antigos |
| `permissoes/telasPorSetor.ts` | não compara com `"dp2"` (só o módulo `dp2_calculos`) | sem mudança; a coluna DP 2 da matriz fica vazia |
| `setores/empresasDoRh*` | regra lida no dono das telas `dp2_*` | o dono é o DP; o DP 2 entra junto na soma até a etapa 5, para quem era do DP 2 não perder empresa |
| `auth/context.ts`, `auth/request.ts`, `auth/activeSector.ts` | — | `setorIncorporado.ts` |

### Migration `20261207180000_dp_unico_etapa_1` (só dado, aditiva, idempotente)

1. Cria o setor DP onde há o DP 2 e não há o DP (com a ordem e a regra do RH do DP 2).
2. Ativa o DP onde ele está inativo e o DP 2 ativo.
3. Copia "Empresas que o setor vê no RH" do DP 2 para o DP onde o DP não tem
   regra e nenhuma tela do DP 2 já chegava ao DP.
4. Dá o DP a quem é do DP 2 (`user_sectors`).
5. Tela `dp2_*` transferida para o próprio `dp2` → volta ao catálogo (nulo = DP).
6. Outra tela transferida para o `dp2` ganha o DP no "Também em…" (o dono fica).
7. Copia o "Também em…" do DP 2 para o DP.
8. Copia o serviço DP 2 da empresa como serviço DP onde falta.

Nada do `dp2` é apagado. Rodar de novo não acha nada a fazer (conferido num
banco de verificação, com escritórios de DP inativo, sem DP e com regra).

### Prévia

```
npx prisma generate
npx tsx --env-file=.env scripts/dp-unico-etapa-1.ts --previa
```

Antes da migration: o que ela vai fazer em cada escritório. Depois: a parte "A
migration faz" volta zerada. A segunda parte lista o que ainda aponta para o
`dp2` e fica para a etapa 5 (ordem do menu, Geral, quadros, agenda, gatilhos,
pastas, chamados…), e avisa quando o DP tem ordem de menu salva.

### Riscos

- **Quem era só do DP passa a ver as telas do DP 2, e vice-versa.** É a
  decisão 5 (um DP só). Onde uma tela ainda não deve aparecer, Manutenção ›
  Bloqueio.
- **Ordem do menu salva do DP** (`SectorMenuOrder`) vence o padrão: as telas do
  DP 2 entram no fim. No deploy, "Restaurar padrão" no Organizar menu do DP.
- **Regra do RH diferente entre DP e DP 2** quando a migration não copia: quem
  é dos dois soma as duas (pode ver mais empresas, nunca menos). A prévia avisa.
- **Configuração do setor DP 2** (Geral escondido, trocas de tela, faixa
  "Trabalhando em", quadros, agenda) não vem para o DP: quem era do DP 2 passa a
  ver a do DP. A prévia lista o que existe para refazer à mão.
- **Serviço DP e DP 2 com responsáveis diferentes** na mesma empresa: ficam os
  dois; o sino prefere o do DP 2, a carteira da folha lê os dois.

### Como testar (41 Tech)

1. Prévia; migration; prévia de novo (zerada).
2. Usuário só do DP 2: entra direto no DP; vê Painel do DP, Competência,
   Colaboradores, Férias, 13º, Rescisões, eSocial, Configuração, Tabelas,
   Rubricas, Convenções e Cálculos; abre e grava como antes; as empresas da
   regra do RH são as mesmas; o endereço `/dp2/…` antigo abre.
3. Usuário só do DP: vê as mesmas telas do DP 2 e as do DP atual; não ganhou
   setor nenhum.
4. Usuário de outro setor: não vê nenhuma tela do DP.
5. O aviso do sino sem responsável chega ao setor DP.

---

## Etapa 2 — O ciclo num sentido só (feita)

**Objetivo:** o colaborador nasce, muda e sai pelo DP (o antigo DP 2), e tudo o
que lia o DP atual passa a ler o DP (decisões 1 e 2).

### O que muda

- **Lista única** (decisão 1): o Quadro de pessoal
  (`recrutamento_colaboradores_clientes`, `/colaboradores-clientes`) saiu do
  catálogo e juntou-se aos Colaboradores do DP (`dp2_colaboradores`,
  `/dp2/colaboradores`). Dele vieram a busca em todas as empresas (com o teto e
  o filtro de cadastro), o resumo da empresa no alto (`FaixaDeTotais`) e o botão
  **Ficha** em cada linha, que abre a ficha completa. O endereço antigo leva à
  lista que ficou, com a empresa (`next.config.ts`). O módulo da equipe
  (`MODULO_DA_EQUIPE`, quem vê a equipe do escritório) passou a ser o
  `dp2_colaboradores`.
- **As telas do DP 2 nascem ligadas** (`defaultEnabled: true`): são o DP. O
  escritório sem linha em `tenant_modules` passa a vê-las; quem desligou uma à
  mão continua com ela desligada. O que não estiver pronto se esconde por
  Manutenção › Bloqueio.
- **A admissão termina no contrato** (decisão 2): "Concluir admissão" na ficha
  (`concluirAdmissao`) cria o `Dp2Vinculo` com o salário da ficha
  (`garantirContratoDoDp`). Sem salário, a pessoa fica "Sem contrato" em DP ›
  Colaboradores, para o DP completar — um contrato de salário zero entraria na
  folha calculando nada. **A contratação pelo funil do Recrutamento
  (`promoverParaColaborador`) não cria o contrato**: a pessoa ainda está em
  admissão, a contratação pode ser desfeita (`travaDoDesfazer`) e, com
  contrato, entraria no cálculo do mês sem ter sido admitida (decisão a
  confirmar com o Kauan).
- **A rescisão grava o desligamento**: gravar a rescisão no DP grava na ficha
  a data (`Person.dismissalDate`) e a situação "Desligado"; excluir a rescisão
  desfaz (só se a data da ficha ainda é a da rescisão). A ligação com o
  desligamento do DP atual (`Termination`) saiu: `Dp2Rescisao.terminationId`
  fica nulo e cai na etapa 5.
- **Sub-páginas da ficha** (decisão 2: férias e afastamentos lançados no DP):
  `pessoas/[id]/salario`, `/ferias`, `/afastamentos` e `/desligamento` viraram
  redirecionamentos para a tela do DP com a empresa e a pessoa escolhidas
  (`src/lib/dp/irParaODpServidor.ts`; contrato, férias, eSocial/S-2230 e
  rescisões). Os atalhos da ficha pedem o módulo da tela de destino e mudaram
  de nome ("Contrato e salário", "Rescisão"). As ações e os formulários delas
  saíram (ninguém mais chegava a eles). A conferência do TRCT
  (`desligamento/[terminationId]/conferencia`) fica até a etapa 5.
- **Quem lia o DP atual lê o DP** — um leitor só, `src/lib/dp/ciclo.ts`
  (regras puras) e `src/lib/dp/cicloServidor.ts` (consultas): férias gravadas
  (`Dp2Ferias`) e os períodos aquisitivos em aberto, rescisões gravadas
  (`Dp2Rescisao`, "em andamento" = sem data de pagamento) e afastamentos (os
  S-2230 do eSocial do DP, como o cálculo da folha os lê).

| Leitor | Antes (DP atual) | Agora (DP) |
|---|---|---|
| Ceci do DP (`ferramentas-dp.ts`, `agentes.ts`, `catalogo.ts`) | `vacations`, `absences`, `terminations`; portas `dp_colaboradores`, `dp_afastamentos` | férias gravadas e períodos, S-2230, rescisões gravadas; portas `dp2_colaboradores`, `dp2_ferias`, `dp2_rescisoes`, `dp2_esocial` (horas extras seguem em `dp_horas_extras`) |
| Agenda (`prazosDaAgenda.ts`, `fontesDaAgenda.ts`) | férias aprovadas/programadas e exames marcados | férias gravadas pelo início do gozo; o tipo "exame" saiu (o ASO do DP é o S-2220, sem data marcada) |
| Alertas (`alerts.ts`) | férias vencendo, ASO vencendo, prazo da rescisão | férias e ASO pelos avisos do DP (já existiam, `notificarAvisosDoDp2`); prazo da rescisão gravada sem pagamento, a 3 dias, no dia e uma vez vencida. Links de admissão parados ficam (a admissão continua) |
| Indicadores de RH (`indicadoresRH.ts`, `indicadoresRHMensal.ts`) | dias perdidos, férias por situação, bruto da folha, desligamentos finalizados | dias de afastamento (S-2230) nos últimos 30 dias, férias pelos períodos aquisitivos refeitos mês a mês, proventos da folha mensal calculada, desligamentos pela data da ficha. Horas extras e benefícios: etapa 3 |
| Relatórios de RH (`relatoriosRH.ts`) | férias e exames admissionais | períodos de férias em aberto e ASO periódico vencendo |
| Gatilhos do Quadro (`gatilhosServidor.ts`, `gatilhos.ts`) | `terminations`, `vacations`, `absences` | `Dp2Rescisao`, `Dp2Ferias`, S-2230 (as chaves dos gatilhos ficaram; a origem mudou de tipo) |
| Meu dia (`blocosDoDp.ts`, `taskWidgets.ts`) | admissões, férias, exames, desligamentos | admissões (com o selo "Sem contrato"), férias gravadas, ASO periódico vencendo, rescisões a pagar; carteira do serviço DP e DP 2 |
| Home (`dadosDosPaineis.ts`, `cartoesServidor.ts`, `cartoes.ts`, `Paineis.tsx`, `acessoDosPaineis.ts`) | as quatro tabelas | o leitor do DP; os cartões e o painel levam às telas do DP (chaves dos cartões ficaram; "Exames pendentes" virou "ASO periódico vencendo") |
| Escala × férias (`scheduleVacationConflict.ts`) | férias aprovadas | férias gravadas |
| Ajuda (`pessoas-e-processos.ts`) | artigos do DP atual (Colaboradores, Afastamentos) e do Quadro | saíram; o artigo do DP 2 virou o do DP (`dp2_painel`), com "Encontrar um colaborador e abrir a ficha" e "Admitir um colaborador"; "DP 2 › …" virou "DP › …" |

### Migration `20261208010000_dp_unico_etapa_2` (só dado, aditiva, idempotente)

1. O "Também em…" do Quadro de pessoal vale para os Colaboradores do DP (o
   Recrutamento continua com a lista, ponto 6 do MIG-1173).
2. Quadro transferido para outro setor: o setor entra no "Também em…" dos
   Colaboradores do DP.
3. A rescisão gravada antes desta etapa grava o desligamento na ficha onde a
   ficha está sem data.

### Prévia

```
npx prisma generate
npx tsx --env-file=.env scripts/dp-unico-etapa-2.ts --previa
```

Antes e depois da migration ("A migration faz" volta zerada). A parte "Para
conferir" mostra as telas do DP 2 que passam a aparecer ligadas, quem está com
e sem contrato e quantas linhas do DP atual ninguém lê mais.

### Riscos

- **O Recrutamento vê o salário do contrato**: com o "Também em…" copiado do
  Quadro, quem é do Recrutamento abre DP › Colaboradores, que mostra o salário
  do contrato. Se não for para ver, tire o Recrutamento do "Também em…" da
  tela (Configurações › Setores e módulos).
- **Números da Home e dos Indicadores mudam de fonte**: o que era lançado à mão
  no DP atual (férias programadas, afastamentos, desligamentos) some deles;
  entra o que está gravado no DP. O DP atual só tinha dado de teste.
- **Telas do DP 2 aparecem em escritórios que não as ligaram** (nascem
  ligadas). É a decisão 5 (um DP só).
- **Gatilho do Quadro com a origem nova**: a rescisão, as férias e o
  afastamento gravados depois do deploy abrem tarefa; os do DP atual não.

### Como testar (41 Tech)

1. Prévia; migration; prévia de novo (zerada).
2. Usuário só do DP: DP › Colaboradores mostra o resumo, "Ficha" abre a ficha,
   a busca acha em todas as empresas; `/colaboradores-clientes` cai lá.
3. Na ficha, "Férias", "Afastamentos", "Rescisão" e "Contrato e salário" abrem
   a tela do DP com a pessoa escolhida.
4. Concluir uma admissão com salário na ficha: a pessoa aparece "Com contrato".
5. Gravar a rescisão: a ficha mostra o desligamento e a situação; excluir a
   rescisão desfaz.
6. Perguntar à Ceci do DP sobre férias vencendo e rescisões; conferir a
   Agenda (férias), a Home (painel do DP) e os Indicadores de RH.
7. Usuário só do DP 2 (token antigo): o mesmo. Usuário do BPO: nada do DP.

## Etapa 3 — O que não tem par no DP 2 (feita)

**Objetivo:** decisão 3. As telas do DP atual sem par no DP 2 ficam no DP, e as
tabelas delas também.

### O que muda

- **Horas extras é a aprovação**: em DP › Horas extras cada lançamento pendente
  tem "Aprovar" e "Reprovar" (quem gere a tela). A hora extra aprovada — ali
  ou na ficha — vira lançamento (`Dp2Evento`) na competência mensal da empresa
  do contrato, no mês da hora extra: rubrica de 100% no domingo, no feriado ou
  com adicional de 100% ou mais; de 50% nos outros dias (o percentual é o da
  convenção). O lançamento leva a origem "Horas extras" (`HORA_EXTRA`) e o id
  da hora extra (`origemId`), e a hora extra passa a "Enviado para folha" —
  nada entra duas vezes. Competência calculada volta a aberta; fechada não
  recebe.
- **A que não pôde entrar espera**: sem a competência do mês aberta, ou sem
  contrato no DP, a aprovada aparece no aviso "ainda fora da folha", com o
  motivo, e entra sozinha quando a competência for aberta (pela tela ou pela
  rotina automática, `lancarHorasExtrasDaCompetencia`).
- **Treinamentos e Avaliações** escolhem participantes e avaliados entre os
  colaboradores do quadro (`COLABORADOR_NO_QUADRO`: ativos e não desligados —
  a rescisão grava o desligamento desde a etapa 2). **Escalas** continuam, e o
  conflito com as férias lê as férias gravadas no DP (etapa 2).
- **VR e VA viram rubrica fixa** do contrato: a carga (script, não migration)
  põe o desconto do empregado de cada vale ativo de quem tem contrato numa
  rubrica de desconto sem incidência ("Vale-refeição (desconto)" e
  "Vale-alimentação (desconto)", criadas no primeiro código livre a partir do
  083), do mês de início ao de fim. O valor pago pela empresa não vira
  rubrica (a folha não lança custo da empresa): vai na observação. O atalho
  "Benefícios" da ficha leva ao contrato em DP › Colaboradores, e as ações do
  DP atual na ficha saíram. O catálogo de benefícios da empresa
  (`empresas/[id]/beneficios`) sai na etapa 5.
- **Indicadores de RH**: as horas extras do mês passam a ser os lançamentos de
  hora extra (50% e 100%) das competências mensais do DP.
- **Ceci**: as horas extras pendentes dizem também quantas aprovadas ainda não
  entraram na folha.
- **Ajuda**: o artigo de Horas extras explica a aprovação e a ida à folha.

### Migration `20261208011000_dp_unico_etapa_3` (estrutura, aditiva)

`dp2_eventos.origemId` (VARCHAR(36), nula) e o índice dela. Nada é apagado.

### Carga do VR e do VA (depois do deploy, antes da etapa 5)

```
npx prisma generate
npx tsx --env-file=.env scripts/dp-unico-etapa-3.ts --previa
npx tsx --env-file=.env scripts/dp-unico-etapa-3.ts --aplicar
```

A prévia lista, por escritório, o que vira rubrica fixa e o que fica de fora
(sem contrato, sem desconto, outro benefício). Rodar duas vezes não duplica.
Como o DP atual só tem dado de teste (07/12, noite), a carga é para conferir o
caminho; o que ficar de fora some com as tabelas na etapa 5.

### Riscos

- **Hora extra com o percentual errado**: a regra é pelo tipo do dia e pelo
  adicional informado. O Victor confere a primeira competência.
- **Hora extra aprovada antes desta etapa** (situação "Aprovado") entra na
  próxima vez que a competência do mês for aberta — a aberta antes do deploy
  não puxa sozinha: reprovar e aprovar de novo, ou lançar à mão.

### Como testar (41 Tech)

1. Migration; carga com `--previa` e `--aplicar`.
2. Usuário gestor só do DP: aprovar uma hora extra de um colaborador com
   contrato, com a competência do mês aberta — o lançamento aparece na
   competência com a origem "Horas extras"; aprovar com a competência ainda
   fechada/não aberta — aparece no aviso e entra ao abrir a competência.
3. Membro do DP (sem gerir) não vê "Aprovar". Usuário de outro setor não abre.
4. Turma de treinamento e ciclo de avaliação não oferecem quem foi desligado.
5. Calcular a folha de um colaborador com VR carregado.

## Etapa 4 — A empresa do escritório na folha (feita)

**Objetivo:** decisão 6. Por padrão o DP calcula a folha do próprio escritório.

### O que muda

- **O DP não deixa mais a equipe de fora**: o filtro `isInternal: false` saiu
  das consultas do DP (`src/lib/dp2/servidor.ts`, `documentosServidor.ts`,
  `indicadoresServidor.ts`, `esocial/servidor.ts`,
  `esocial/importacaoServidor.ts`, `src/app/(app)/dp2/actions.ts`,
  `dp2/acoes/eventosDeProcessos.ts`, `dp2/acoes/importacaoPorPlanilha.ts`). A
  regra é "a pessoa da empresa"; a trava de empresa (faixa e regra do RH)
  continua a mesma. Um teste-guarda (`src/lib/dp/etapa4.test.ts`) falha se o
  filtro voltar.
- **A empresa do escritório entra no seletor do DP**, no alto e marcada ("·
  do escritório"), mesmo fora das ativas (`abrirTelaDeEmpresaDoDp2`), como já
  entrava no Quadro de pessoal.
- **Quem entra pelo DP na empresa do escritório é da equipe**: o novo
  colaborador, o sócio no pró-labore e a importação do eSocial nessa empresa
  gravam `isInternal` verdadeiro; a importação aceita quem já é da equipe
  quando a empresa é a do escritório (nas clientes, continua recusando).
- **Escritório novo** (`criarWorkspace`) nasce com a empresa do escritório,
  com o nome e o CNPJ do escritório (`criarEmpresaDoEscritorio`).
- **Salário da equipe é campo sensível**: na empresa do escritório, quem não
  tem a permissão de ver salário (Configurações › Permissões › Dados
  sensíveis) vê "Restrito" na coluna de salário de DP › Colaboradores, não
  abre o contrato, e a gravação do contrato recusa. Nas clientes nada muda.
  **Fica de fora**: a competência, o holerite e os relatórios da folha da
  empresa do escritório mostram os valores a quem abre a tela — para
  esconder, use a regra "Empresas que o setor vê no RH" (MEL-1142) ou
  Manutenção › Bloqueio (decisão a confirmar com o Kauan).
- **Regra do RH** (MEL-1142) revista com o Kauan: na 41 o Recrutamento cuida
  da equipe; o DP passa a calcular a folha dela. Setor do DP com "Só as
  clientes" não vê a empresa do escritório — ajuste em Setores e módulos ›
  Regras do setor se o DP for fazer essa folha.

### Migrations

Nenhuma de estrutura. Script para os escritórios que já existem:

```
npx prisma generate
npx tsx --env-file=.env scripts/dp-unico-etapa-4.ts --previa
npx tsx --env-file=.env scripts/dp-unico-etapa-4.ts --aplicar
```

Cria a empresa do escritório onde não há nenhuma marcada (nome e CNPJ do
escritório) e põe nela a equipe sem empresa (com uma empresa marcada só). Quem
da equipe está em outra empresa fica como está; com mais de uma marcada, nada
é escolhido. O contrato de cada um (salário etc.) é cadastrado em DP ›
Colaboradores — a carga não inventa salário.

### Riscos

- **Salário da equipe visível na competência e no holerite** para quem abre a
  competência da empresa do escritório (ver acima).
- **A equipe aparece nas listas do DP** que antes a escondiam (Colaboradores,
  competência, eSocial, indicadores do DP) — é a decisão 6.
- **Empresa criada pelo script** num escritório que tinha a sua sem a marca:
  marque a certa na ficha e apague a criada (a prévia mostra antes).

### Como testar (41 Tech)

1. Prévia; `--aplicar`; prévia de novo.
2. Usuário só do DP: a empresa do escritório aparece no alto da faixa; abre
   Colaboradores, cadastra o contrato de um da equipe, abre a competência e
   calcula a folha dele.
3. Usuário só do DP sem a permissão de salário: na empresa do escritório vê
   "Restrito" e não abre o contrato; nas clientes, vê como antes.
4. Usuário de outro setor: não abre nada do DP.
5. Criar um escritório em Admin › Escritórios: ele já tem a empresa do
   escritório.

## Etapa 5 — O backup e a saída do DP atual

**Objetivo:** decisão 4, e o fim do setor `dp2` (decisão 5). Só depois das
etapas 2 a 4 no ar e conferidas.

1. **Backup** do banco, conferido (restaurado num banco à parte e contado).
2. **Telas** do DP atual que saem: Admissões (`dp_colaboradores`, `/admissoes`,
   com as abas de Desligamentos e Férias), Afastamentos (`dp_afastamentos`),
   e as da ficha da pessoa que lançavam no DP atual (salário, férias,
   afastamentos, desligamento e conferência, exames, benefícios, folha da
   empresa em `empresas/[id]/folha`). O módulo sai do catálogo, a rota vira
   redirecionamento para o par no DP 2 (`next.config`), os testes-guarda
   (`src/lib/fluxos/arquivos.test.ts`, inventário de isolamento, exclusão e
   auditoria) são atualizados no mesmo PR.
3. **Tabelas** que caem (a lista das 21 da página de opções é conferida contra
   a decisão 3 antes do drop — as de Treinamentos, Avaliações e Escalas
   ficam): `salary_changes`, `vacations`, `absences`, `terminations`,
   `termination_checks`, `payroll_competencies`, `payroll_entries`,
   `overtime_entries` (depois da carga da etapa 3), `benefit_catalog`,
   `benefit_assignments` (depois da carga das rubricas), `exames_admissionais`,
   `admissao_links` (se a admissão da etapa 2 não as usar). Cada uma com a lista
   de quem lê, por grep, zerada antes do drop — hoje: `lib/exclusao/pessoa.ts`,
   `lib/exclusao/empresa.ts`, `lib/exclusao/usuario.ts`,
   `lib/isolamento/fixture.ts`, `lib/payrollAnomalies.ts`,
   `scripts/faxina-dados-de-teste.ts`, `scripts/dados-de-exemplo/gerador.ts`,
   além dos leitores da etapa 2.
4. **Setor `dp2`:** move para o `dp` o que a prévia da etapa 1 lista na parte
   "Fica no DP 2" (quadros, pipelines, etiquetas, campos, modelos e gatilhos de
   tarefa, aberturas automáticas, obrigações, reuniões, pastas do Drive,
   chamados, ordem de menu, Geral, `users.originSectorCode`), junta os serviços
   `dp2`/`dp` da empresa, apaga as linhas `dp2` de `user_sectors`,
   `tenant_modules`, `tenant_module_sectors` e `company_services`, e desativa o
   setor. No código: sai o `dp2` de `iconeDoSetor.ts`, a reserva `"dp2"` de
   `blocosDoDp.ts` e `avisosNotificacao.ts`, o `incorporadosPor` de
   `empresasDoRhServidor.ts`; o `setorIncorporado.ts` fica enquanto houver
   token ou cookie antigo (ou para sempre, é barato). O host `dp2.` redireciona.
5. **Textos:** os "DP 2" que sobraram no texto corrido (≈300, `grep "DP 2"`)
   viram "DP"; o "2" do nome das pastas `dp2` no código fica (é só código).
6. **Migrations:** a de dado (passo 4) e a de drop (passo 3), separadas; a de
   drop por último, rodada pelo Kauan depois do backup.
- **Riscos:** perda de dado sem volta (por isso o backup conferido e a lista de
  leitores zerada); link antigo quebrado (redirecionamento); teste-guarda de
  tabela vermelho no CI.
- **Como testar:** a prévia do passo 4 zerada; `grep` dos modelos que caem sem
  resultado fora do gerado; `npx vitest run` inteiro; os endereços antigos
  levam ao par novo; usuário só do DP faz o ciclo inteiro.

---

## Ajuda e Ceci, por etapa

| Etapa | Ajuda (`src/lib/ajuda/artigos/pessoas-e-processos.ts`) | Ceci (`src/lib/ia/`) |
|---|---|---|
| 1 | Nada. O artigo do DP 2 segue pela chave `dp2_painel` e aparece no DP; o texto ainda diz "Painel do DP 2" e "DP 2 › …". | Nada. O agente do DP (`assistente_do_dp`) lê o DP atual. |
| 2 | Reescrever o artigo do DP 2 como o do DP (ciclo: admissão → contrato → competência → rescisão); tirar o do DP atual (Admissões, Afastamentos, Férias, Desligamentos). | `ferramentas-dp.ts` lê o DP 2 (contrato, férias, rescisões); a descrição do `assistente_do_dp` em `catalogo.ts` e o módulo de `chat/agentes.ts` (`dp_colaboradores` → `dp2_colaboradores`). |
| 3 | Treinamentos, Avaliações, Escalas lendo o DP 2; hora extra como evento; VR/VA como rubrica fixa. | Ferramenta de hora extra e de benefícios pelo DP 2. |
| 4 | A folha da equipe do escritório. | A Ceci do DP alcança a empresa do escritório (campo sensível de salário). |
| 5 | Tirar as menções às telas que saíram; "DP 2" vira "DP" em todo o texto. | Tirar o que ainda citar as tabelas que caíram; bateria (`src/lib/ia/bateria`) refeita. |
