# Chamados: a migração do Hub para o Connect

07/12/2026, Controle interno **MIG-1189** (ligado ao **MEL-830**), Notion 07/12, ponto 9:
"fazer a migração dos chamados do Hub para o histórico real dos chamados do Connect:
sair de /chamados/configuracoes/historico para /chamados, consequentemente removendo a
integração com o Hub".

Este documento diz o que existia, o que este PR muda, o passo a passo da migração (quem
roda é o Kauan, depois do backup) e a lista exata do que sai **depois** que a migração
rodar na produção. A integração com o Hub **não sai neste PR**.

## 1. O que existia (até 07/12/2026)

### 1.1 O "Histórico do Hub" (`/chamados/configuracoes/historico`)

Não era espelho nem leitura ao vivo: era uma **cópia em outra tabela**, só para a triagem
por IA aprender.

- O botão **Trazer do Hub** chamava `importarHistorico` (`src/app/(app)/chamados/configuracoes/historico/actions.ts`)
  → `importarHistoricoDoHub` (`src/lib/chamados/historico-servidor.ts`), que fazia
  `GET {HUB_API_URL}/api/integrations/connect41/historico` com `Authorization: Bearer {HUB_SERVICE_TOKEN}`.
- A rota do Hub (`server/routes.ts` do 41-Tech-Hub, branch `feat/connect41-chamados`)
  devolve título, descrição, situação, prioridade, caminho da categoria, setor que pediu,
  datas e as respostas da equipe — **sem nome nem e-mail de ninguém, sem anexos** e sem as
  mensagens de quem abriu. Deixa de fora os chamados com `request_data.origem = 'connect41'`.
- Cada chamado virava um `HelpdeskHistoricCase` (tabela `helpdesk_historic_cases`), com o
  texto sem senha, e-mail, telefone e documento. A IA lia cada caso (`processarCasos`, depois
  da resposta e no motor de alertas) e sugeria a categoria; a equipe revisava na tela.
- Os casos **CONFIRMADOS** alimentam os exemplos da triagem (`exemplosParaATriagem`). Não
  eram chamados: fora da fila, do SLA, dos indicadores e da numeração.

### 1.2 O modelo dos chamados do Connect

`helpdesk_tickets` (`HelpdeskTicket`) com rascunho obrigatório (`helpdesk_drafts`, um por
chamado), número curto por escritório (`short_address_counters`, tela `chamado`),
`helpdesk_comments` (mensagens; `requestId` único por chamado), `helpdesk_attachments`
(arquivos em `storage/helpdesk/<tenantId>/`), `helpdesk_events` (linha do tempo e avisos;
`dispatchedAt` nulo = falta avisar), `helpdesk_assignees`, `helpdesk_ticket_views` (o número
do menu), `helpdesk_sla_cycles` (prazo). As situações do Connect são as mesmas do Hub, mais
`AGUARDANDO_TRIAGEM` e `EM_TESTE`.

### 1.3 Tudo o que depende da integração com o Hub

| O quê | Onde | Função |
|---|---|---|
| Envio do chamado ao Hub (só de ida) | `src/lib/chamados/hub.ts`, `src/lib/chamados/hub-servidor.ts` (`levarAoHub`, `reenviarAoHub`) | Depois da triagem, `POST {HUB_API_URL}/api/integrations/connect41/tickets`; guarda o id e o link de lá |
| Chamada na triagem | `src/lib/chamados/triagem-servidor.ts` (import de `levarAoHub` e a chamada no fim da triagem) | Dispara o envio |
| Reenvio no motor de alertas (o "cron") | `src/lib/alerts.ts`, item `"chamados no Hub"` | A cada passada (15 min), 5 pendentes por vez, até 8 tentativas |
| Leitura do histórico | `src/lib/chamados/historico-servidor.ts` (`importarHistoricoDoHub`), `src/lib/chamados/historico.ts` (`lerHistoricoDoHub`) | `GET {HUB_API_URL}/api/integrations/connect41/historico` |
| IA do histórico no motor de alertas | `src/lib/alerts.ts`, item `"histórico de chamados"` (`processarCasos`) | Lê os casos que ficaram em PROCESSANDO |
| Tela e ações do histórico | `src/app/(app)/chamados/configuracoes/historico/` (`page.tsx`, `actions.ts`), `src/components/chamados/RevisaoDoHistorico.tsx` | Trazer e revisar |
| Dado "No Hub" no chamado | `src/components/chamados/DetalheDoChamado.tsx` (bloco "A cópia no Hub", import de `TENTATIVAS_NO_HUB`) | Link `hubTicketUrl` — o `PUBLIC_BASE_URL` do Hub monta esse link lá |
| Colunas | `helpdesk_tickets.hubTicketId`, `hubTicketUrl`, `hubSentAt`, `hubPending`, `hubAttempts`, `hubLastError` e o índice `[tenantId, hubPending]` | A cópia e o reenvio |
| Variáveis do Connect | `HUB_API_URL`, `HUB_SERVICE_TOKEN`, `HUB_CHAMADOS_ESCRITORIO` (`.env.example` e o EasyPanel) | Sem as três, nada vai e nada vem (`configDoHub` devolve nulo) |
| No Hub (outro repositório) | rotas `POST /api/integrations/connect41/tickets`, `GET /api/integrations/connect41/historico` e `POST /api/integrations/connect41/access-requests`; variáveis `CONNECT41_SYSTEM_USER_EMAIL`, `CONNECT41_TICKET_CATEGORY_NAME`, `CONNECT41_REQUESTER_SECTOR_NAME`; o token de serviço com escopo `connect41`; `PUBLIC_BASE_URL` (link `/tickets/<id>` devolvido ao Connect) | O outro lado |
| Testes | `src/lib/chamados/hub.test.ts`; o fixture de `src/components/chamados/DetalheDoChamado.test.ts` (campos `hub*`) | |
| Inventário do isolamento | `src/lib/isolamento/inventario.json`: `…/historico/actions.ts#importarHistorico` e `#revisarCasoDoHistorico` | |

Não há webhook do Hub para o Connect: a integração é só de ida (e a leitura do histórico,
sob demanda). A tela de login não usa mais o Hub desde 01/10/2026 (o comentário do
`.env.example` sobre "Esqueci a senha / Solicitar acesso" está velho).

## 2. O que este PR muda

### 2.1 Migration `20261207210000_chamados_origem_do_hub`

Três colunas nulas em `helpdesk_tickets`, sem carga:

- `origin` (`"hub"` no chamado trazido; nulo no aberto no Connect) e `originId` (o id do
  chamado no Hub), com a unique `(tenantId, origin, originId)` — é ela que impede duplicar;
- `originPeople` (JSON): as pessoas do Hub **sem usuário no Connect** que aparecem no
  chamado, `{ "hub:<id do Hub>": "Nome" }`. O chamado grava `hub:<id>` no lugar do usuário
  (quem abriu, quem escreveu, quem anexou, quem resolveu) e a tela mostra o nome.

### 2.2 O script

- `scripts/chamados/exportar-do-hub.sql` — roda no `psql` do banco do Hub e gera
  `chamados-do-hub.json` com chamados, mensagens (inclusive as de quem abriu e as internas),
  anexos (nome, arquivo em disco, tipo, tamanho), responsáveis e as pessoas citadas (nome e
  e-mail). A rota de histórico do Hub não serve: não traz autor, mensagens de quem abriu nem
  anexos.
- `scripts/chamados/migrar-do-hub.ts` — **`--previa` é o padrão** (só lê e imprime);
  `--executar` grava. Regras puras em `src/lib/chamados/migracaoDoHub.ts`, com teste
  (`migracaoDoHub.test.ts`, sem banco).

O que o script faz com cada chamado do Hub:

| Do Hub | No Connect |
|---|---|
| Chamado que o Connect mandou ao Hub (`request_data.connectTicketId`, ou id igual a um `hubTicketId`) | Fica de fora (já é chamado daqui) |
| Chamado já trazido (`originId` existe) | Fica de fora — rodar de novo não duplica |
| Situação | A mesma (as listas são iguais). `NA_FILA` e `AGUARDANDO_APROVACAO` entram como **Aberto** (a ordem da fila e a aprovação de lá não vêm). Situação desconhecida entra como Aberto e aparece na prévia |
| Resolvido | `closedAt` = data de fechamento do Hub e **já fechado** (`finalizedAt`): a resposta de quem pediu não reabre o que acabou no Hub; a régua não mexe |
| Datas | Abertura, atualização, fechamento, mensagens e anexos com a data original (o Hub guarda UTC sem fuso) |
| Número | O próximo do contador do escritório (CHA-N), na ordem de abertura no Hub |
| Categoria | A **confirmada no histórico da triagem** (o caso do mesmo chamado, CONFIRMADO); senão a de mesmo caminho ("SUPORTE › Sistema Travando \| Erro"); senão **A classificar**. No resolvido, vale também como categoria de fechamento (indicadores) |
| Quem abriu, escreveu, anexou, resolveu | O usuário do Connect com o mesmo e-mail (ou, sem e-mail que case, o único com o mesmo nome). Sem par: `hub:<id>` + o nome em `originPeople`, e a prévia lista a pessoa |
| Responsáveis | Só os que têm usuário no Connect (os outros entram na lista da prévia). Ganham o "visto agora", para o chamado antigo não acender o número do menu |
| Setor que pediu | O setor de mesmo nome ou código (DP/RH → `dp`, Sócios → `gestao`, como em `scripts/importar-usuarios-hub.ts`); sem par, o nome do Hub como está (listado na prévia) |
| Setor que atende | O do Hub, se for um dos que atendem no Connect; senão o dono dos chamados |
| Texto | Como está, menos senha/token colado com ":" ou "=" (`senha: [omitida]`). Os campos de formulário do Hub vão no fim da descrição ("Campos do formulário no Hub") |
| Mensagens | `helpdesk_comments`, internas como internas, `requestId = hub:<id da mensagem>` |
| Anexos | Copiados da pasta do Hub (`--anexos`), com a mesma checagem de tipo do Connect (PDF, imagem, DOCX, XLSX, TXT, CSV, ZIP, MP4, WEBM; até 10 MB). O recusado não vem e aparece no fim da execução |
| Eventos | "abriu", cada mensagem e, no encerrado, "resolveu/cancelou", **já despachados**: ninguém recebe aviso ou e-mail pelo passado |
| Prazo (SLA) | Não vem: sem ciclo, o chamado não fica "Atrasado" nem dispara aviso de prazo |

Cada chamado vai na sua transação: um que falhe não segura os outros, e a próxima rodada o
traz. No fim, uma linha na Auditoria ("trouxe o histórico de chamados do Hub") com as
contagens, no nome de quem rodou (`--quem`).

### 2.3 Tela

- **`/chamados`**: o chamado trazido aparece na lista como qualquer outro, com a marca
  discreta **Hub** (`Badge` neutro, no fim da linha da categoria e do setor; dica "Trazido do
  Hub"). No **Filtros**, o campo **Origem** (Todas / Hub), só para quem vê algum chamado do
  Hub. As abas preservam o filtro.
- **Detalhe do chamado**: em **Registro**, a linha **Origem — Trazido do Hub**, sem link (o Hub
  sai). Quem não tem usuário aparece pelo nome do Hub, mas não entra nas listas de escolha
  (participantes, responsáveis).
- **`/chamados/configuracoes/historico`** leva para **`/chamados?aba=historico&origem=hub`**.
  O botão "Histórico do Hub" saiu de Configurar chamados. A revisão dos casos deixa de ter
  tela: a categoria do chamado trazido se corrige no próprio chamado.

Os casos do histórico (`helpdesk_historic_cases`) **continuam** como exemplos da triagem;
nada muda na triagem.

## 3. Passo a passo para o Kauan

1. **Deploy deste PR** com a migration antes (`npx prisma migrate deploy`; conferir
   `20261207210000_chamados_origem_do_hub` em `_prisma_migrations`).
2. **Backup** do banco do Connect **e** do volume `storage/helpdesk` do app.
3. **Exportar do Hub**, numa pasta vazia fora do repositório:
   `psql "<url do banco do Hub>" -f "<repo>/scripts/chamados/exportar-do-hub.sql"` → `chamados-do-hub.json`.
4. **Copiar os anexos do Hub**: a pasta `<UPLOAD_DIR do Hub>/tickets` (no container do Hub,
   `/app/uploads/tickets`, salvo outro `UPLOAD_DIR`) para uma pasta local.
5. **Prévia** (na pasta do repositório, com o `.env` apontando para a produção e `npx prisma generate` feito):
   ```
   npx tsx --env-file=.env scripts/chamados/migrar-do-hub.ts --arquivo=C:\migracao\chamados-do-hub.json --anexos=C:\migracao\tickets
   ```
   Confira: quantos a importar, ainda abertos no Hub, pessoas sem usuário, setores sem par,
   arquivos que faltam. Se quiser, crie antes os usuários que faltam e rode a prévia de novo
   (pessoa que ganha usuário depois da execução continua como texto naquele chamado).
   O escritório vem de `HUB_CHAMADOS_ESCRITORIO`; sem ele, `--escritorio=<slug>`.
6. **Chamados ainda abertos no Hub**: o ideal é a equipe encerrar lá antes; os que
   sobrarem entram com a situação que têm, **sem prazo**, na fila do setor que atende.
7. **Executar**:
   ```
   npx tsx --env-file=.env scripts/chamados/migrar-do-hub.ts --arquivo=C:\migracao\chamados-do-hub.json --anexos=C:\migracao\tickets --executar --quem=<seu e-mail no Connect>
   ```
   Sem a pasta de anexos, o script pede `--sem-anexos` para seguir sem os arquivos.
8. **Copiar os arquivos para o servidor**: o script grava em `storage/helpdesk/<tenantId>/`
   **da pasta de onde rodou** e diz o caminho no fim. Copie o conteúdo dessa pasta para o
   volume `storage/helpdesk/<tenantId>/` do app no EasyPanel **logo em seguida** (até lá, o
   download desses anexos dá "arquivo não encontrado"). Apague a cópia local e o JSON depois.
9. **Conferir**: em `/chamados?aba=historico&origem=hub`, a contagem; abrir alguns chamados
   (mensagens, anexos, nomes). Rodar a prévia de novo deve dar **0 a importar**.
10. **Desligar o envio** (seção 4) e, com a equipe de acordo, abrir o PR de remoção (seção 5).

Se algo der errado: os chamados trazidos se acham por `origin = 'hub'`. Voltar é restaurar o
backup (o script não apaga nada; não há "desfazer" automático).

## 4. Desligar o envio ao Hub sem PR

> **Feito no código em 17/12/2026** (pedido do Kauan: o Hub saiu de uso). O Connect não chama mais o Hub; o que segue é o registro de como era.

Dá para desligar **só por configuração**, a qualquer momento: no EasyPanel do Connect,
deixar **`HUB_CHAMADOS_ESCRITORIO` vazio** (ou remover) e reiniciar o app. `configDoHub`
passa a devolver nulo e:

- `levarAoHub` não marca nem manda o chamado novo; `reenviarAoHub` devolve 0 (o item
  "chamados no Hub" do motor de alertas fica sem efeito);
- "Trazer do Hub" recusaria (a tela já saiu neste PR);
- os chamados que estavam pendentes continuam com `hubPending` e o detalhe mostra "No Hub —
  Ainda não foi" até o PR de remoção tirar o bloco.

Depois disso, o script precisa de `--escritorio=<slug>` (ele lê o slug dessa variável).
**Não desliguei**: a decisão é do Kauan, depois da migração.

## 5. O que sai depois da migração (o PR de remoção)

> **Feito em 17/12/2026**, menos as colunas `hubTicket*` (migration à parte, depois de a migração ser conferida) e o que fica no próprio Hub. A migração (seção 3) continua podendo rodar: ela lê o banco do Hub exportado, e não a rota dele. Informe o escritório com `--escritorio=<slug>`.

Só depois de rodar a seção 3 na produção e conferir. Arquivos e trechos:

- Apagar: `src/lib/chamados/hub.ts`, `src/lib/chamados/hub.test.ts`,
  `src/lib/chamados/hub-servidor.ts`, `src/app/(app)/chamados/configuracoes/historico/`
  (`page.tsx` e `actions.ts`), `src/components/chamados/RevisaoDoHistorico.tsx`.
- `src/lib/chamados/triagem-servidor.ts`: o import de `levarAoHub` e a chamada no fim da triagem.
- `src/lib/alerts.ts`: os itens `"chamados no Hub"` e `"histórico de chamados"` (sem
  importação nova, não há caso para a IA ler).
- `src/lib/chamados/historico-servidor.ts`: `importarHistoricoDoHub`, `processarTudo`,
  `processarCasos`, `revisarCaso` e o import de `configDoHub`. **Fica** `exemplosParaATriagem`.
- `src/lib/chamados/historico.ts`: `lerHistoricoDoHub` e o schema dele (e o teste). **Ficam**
  `casosParecidos`, `categoriaDoConnect`, `limparSegredos` e o resto usado pela triagem e
  pela migração.
- `src/components/chamados/DetalheDoChamado.tsx`: o bloco "A cópia no Hub" e o import de
  `TENTATIVAS_NO_HUB`; `DetalheDoChamado.test.ts`: os campos `hub*` do fixture.
- `src/lib/isolamento/inventario.json`: as duas entradas de `…/historico/actions.ts`
  (`ATUALIZAR_ISOLAMENTO=1 npx vitest run src/lib/isolamento`).
- `src/lib/auditoria/acoes.ts`: `helpdesk.historico.review` pode sair; `helpdesk.historico.import`
  **fica** (a linha da migração usa).
- `docs/HELPDESK.md`: as seções "Cópia no Hub" e "Histórico do Hub" (deixar um parágrafo
  apontando para este documento).
- `.env.example`: o bloco "Integração com o 41-Tech-Hub" (`HUB_API_URL`,
  `HUB_SERVICE_TOKEN`, `HUB_CHAMADOS_ESCRITORIO`). No EasyPanel, apagar as três.
- Colunas `hubTicketId`, `hubTicketUrl`, `hubSentAt`, `hubPending`, `hubAttempts`,
  `hubLastError` e o índice `[tenantId, hubPending]`: **migration à parte, depois**. O script
  usa `hubTicketId` para reconhecer as cópias; enquanto houver chance de rodar a migração de
  novo, as colunas ficam. Apagar perde o vínculo com o chamado de lá (só histórico).
- No Hub (outro repositório, outra pessoa): revogar o token de escopo `connect41`; tirar as
  rotas `/api/integrations/connect41/*` e as variáveis `CONNECT41_*` — quando o Hub sair do ar
  ou antes, se ninguém mais usar.

Não sai: `scripts/chamados/` (a migração, para consulta) e as colunas `origin`/`originId`/
`originPeople` (a marca dos chamados trazidos).

## 6. Decisões a confirmar

- **Chamado ainda aberto no Hub** entra aberto, com a situação de lá e sem prazo. Alternativa:
  pular os abertos (e a equipe encerra no Hub). Hoje: entram.
- **A revisão dos casos sai de tela.** Os casos "A revisar" que sobrarem ficam sem categoria
  confirmada e não viram exemplo da triagem. Se fizer falta, o próximo passo natural é os
  exemplos virem dos chamados resolvidos (`closingCategoryId`), inclusive os trazidos.
- **Setor sem par fica com o nome do Hub** no lugar do código (a tela mostra o nome, mas o
  filtro por setor e "quem vê os do setor" não o acham). Alternativa: criar o setor antes, ou
  cair no setor de quem abriu.
- **Anexo de formato que o Connect não aceita** não vem (fica no backup do Hub).
