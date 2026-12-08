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

## Etapa 1 — Um menu só (esta)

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

## Etapa 2 — O ciclo num sentido só

**Objetivo:** o colaborador nasce, muda e sai pelo DP 2, e tudo o que hoje lê o
DP atual passa a ler o DP 2 (decisões 1 e 2).

- **Admissão cria o contrato:** a admissão (hoje `/admissoes`, ficha da pessoa
  e `api/admissao/[token]/submit`) termina num `Dp2Vinculo`. O
  `promoverParaColaborador` do Recrutamento (`src/app/(app)/vagas/[id]/actions.ts`)
  cria o contrato junto com a pessoa.
- **Rescisão grava o desligamento:** a rescisão do DP 2
  (`src/app/(app)/dp2/actions.ts`, perto de `prisma.termination.findFirst`)
  passa a gravar `Person.dismissalDate` e `employmentStatus` — hoje só o DP atual
  grava. A ligação com `Termination` some.
- **Férias e afastamentos lançados no DP:** as telas da ficha da pessoa
  (`pessoas/[id]/ferias`, `pessoas/[id]/afastamentos`) passam a lançar no DP 2.
- **Uma lista só:** o Quadro de pessoal (`/colaboradores-clientes`) se junta aos
  Colaboradores do DP 2, com a ficha completa; o Recrutamento continua com a
  tela pelo "Também em…" (ponto 6 do MIG-1173).
- **Quem lê o DP atual passa a ler o DP 2:**
  - Ceci do DP: `src/lib/ia/ferramentas-dp.ts`, o `assistente_do_dp` de
    `src/lib/ia/catalogo.ts` e o módulo `dp_colaboradores` de
    `src/lib/ia/chat/agentes.ts` (o agente do setor DP);
  - Agenda: `src/lib/prazosDaAgenda.ts`;
  - alertas: `src/lib/alerts.ts` (férias, desligamentos, exames, links de admissão);
  - Indicadores de RH: `src/lib/indicadoresRH.ts`, `src/lib/relatoriosRH.ts`;
  - gatilhos do Quadro: `src/lib/kanban/gatilhosServidor.ts`;
  - Meu dia e Home: `src/lib/meuDia/blocosDoDp.ts` (blocos `dp-*`),
    `src/lib/home/dadosDosPaineis.ts`, `src/lib/home/cartoesServidor.ts`;
  - rescisão: `src/lib/rescisao/loader.ts`; conflito de escala:
    `src/lib/scheduleVacationConflict.ts`.
- **Ajuda:** o artigo do DP 2 em `src/lib/ajuda/artigos/pessoas-e-processos.ts`
  (chave `dp2_painel`) é reescrito como o artigo do DP; o do DP atual sai.
  "Abra 'Painel do DP 2'" e os 35 "DP 2 › …" do artigo viram "DP".
- **Migrations:** provavelmente nenhuma de estrutura; se a admissão precisar de
  campo novo no contrato, `2026120x…` depois da última.
- **Riscos:** a folha muda de fonte (Victor confere uma competência antes e
  depois); a Ceci responde com dado diferente durante a troca; gatilhos do
  Quadro disparam duas vezes se as duas fontes ficarem ligadas.
- **Como testar:** admitir pelo Recrutamento e conferir o contrato; rescindir
  no DP e conferir a data na ficha; perguntar à Ceci do DP; conferir os
  Indicadores de RH e a Agenda de uma empresa com férias e desligamento.

## Etapa 3 — O que não tem par no DP 2

**Objetivo:** decisão 3.

- **Treinamentos e Avaliações** ficam, no grupo Desenvolvimento do DP
  (`dp_treinamentos`, `dp_avaliacoes`, telas `/treinamentos` e `/avaliacoes`),
  lendo os colaboradores do DP 2. Tabelas `Training*`, `Competency`,
  `Evaluation*` **ficam** (não entram no drop da etapa 5).
- **Hora extra aprovada vira evento na competência:** `OvertimeEntry` aprovada
  lança o evento da rubrica de hora extra na competência aberta do DP 2; a tela
  `/horas-extras` passa a ser a aprovação.
- **Escalas ficam** (`ScheduleEntry`, `WorkShift`, `/escalas`,
  `empresas/[id]/turnos`), lendo os colaboradores do DP 2.
- **VR e VA viram rubrica fixa** do contrato: o que está em `BenefitCatalog` e
  `BenefitAssignment` vira rubrica fixa no DP 2 (carga com prévia).
- **Migrations:** a carga das rubricas fixas (script com `--previa` e
  `--aplicar`, não migration); coluna de origem no evento, se preciso.
- **Riscos:** a hora extra lançada duas vezes (a carga confere o que já entrou);
  VR/VA com incidência errada (Victor confere as rubricas).
- **Como testar:** aprovar uma hora extra e ver o evento na competência;
  calcular a folha de um colaborador com VR; turma de treinamento com
  colaborador do DP 2.

## Etapa 4 — A empresa do escritório na folha

**Objetivo:** decisão 6.

- O DP 2 para de filtrar `isInternal: false` para a empresa do escritório. Hoje
  o filtro está em 8 arquivos: `src/lib/dp2/servidor.ts`,
  `documentosServidor.ts`, `indicadoresServidor.ts`, `esocial/servidor.ts`,
  `esocial/importacaoServidor.ts`, `src/app/(app)/dp2/actions.ts`,
  `dp2/acoes/eventosDeProcessos.ts`, `dp2/acoes/importacaoPorPlanilha.ts`. A
  regra vira "a pessoa da empresa", sem olhar `isInternal`; a equipe interna é o
  quadro da empresa marcada `isOfficeCompany` (MEL-1141).
- **Escritório novo** ganha a empresa do escritório na criação
  (`src/app/(app)/admin/workspaces/actions.ts`), marcada `isOfficeCompany`.
- A regra "Empresas que o setor vê no RH" (MEL-1142) é revista com o Kauan: na
  41 o Recrutamento cuida da equipe; o DP passa a calcular a folha dela.
- **Migrations:** nenhuma de estrutura. Script para criar a empresa do
  escritório nos tenants que não têm, com prévia.
- **Riscos:** salário da equipe visível a quem é do DP (campo sensível
  `SALARIO`, `canViewSensitiveField`); a equipe aparece em listas que hoje a
  escondem.
- **Como testar:** usuário só do DP abre a empresa do escritório e calcula a
  folha de um interno; usuário sem a permissão de salário não vê o valor.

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
