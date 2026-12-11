# API do Connect

A API pública do Connect, em `/api/v1`. As decisões de estrutura estão no FUN-1151
(06/12/2026); a implementação segue por fases, cada uma com o seu item no Controle interno.

| Fase | O que entra | Item |
|---|---|---|
| 0 | `X-Request-Id` em toda resposta, `GET /api/v1/eu`, OpenAPI gerado do zod, erro do Ops com `code` | FUN-1160 |
| 1 | Chave do escritório `c41k_`, leitura de empresas, documentos fiscais, arquivos e chamados | FUN-1161 |
| 2 | Escrita: abrir e comentar chamado, enviar arquivo, mover tarefa; `Idempotency-Key` e `If-Match` | FUN-1217 |
| 3 | Webhooks de saída: fila, assinatura HMAC com horário, retentativa, registro de entregas | FUN-1218 |
| 4 | Portal `/desenvolvedores`, sandbox de demonstração, limites da API por plano | FUN-1219 |
| 5 | DP com `dp:ler` e `dados-pessoais:ler`; tarefas, pendências e guias em leitura; chaves do Ops na chave única | FUN-1220 |

## Como chamar

- Endereço: `https://app.useconnect.com.br/api/v1/…`.
- Credencial: `Authorization: Bearer <credencial>`, com os escopos da rota.
  - **Chave do escritório** `c41k_…` (`c41t_…` no teste), criada pelo administrador em
    Administração › Integrações › API: é a das integrações (n8n, Power BI, ERP) e a única aceita
    em empresas, documentos fiscais, arquivos e chamados. Não é de uma pessoa: se quem criou sai,
    a integração continua.
  - **Token pessoal** `c41_…`, criado em Controle interno › Conectar IA: a IA de cada pessoa e o
    MCP, no Controle interno e na Academia. Age com o acesso da pessoa.
- Os dados são sempre os do escritório da credencial. O id de outro escritório responde 404,
  como um id que não existe.

## O id da chamada

Toda resposta traz o cabeçalho `X-Request-Id`. Se a chamada manda o próprio `X-Request-Id`
(8 a 128 caracteres: letras, números e `._:-`), ele volta igual — o n8n pode mandar o id da
execução. Fora disso, o Connect gera um `req_…`. O erro repete o valor em `error.requestId`, e o
log do servidor também: é o que se cita ao pedir ajuda.

## Erros

```json
{ "error": { "code": "insufficient_scope", "message": "Este token não tem o escopo …", "requestId": "req_…" } }
```

O `code` é estável; a mensagem é em português e diz como resolver. A lista de códigos e status
está em [CONTROLE-INTERNO-API-E-MCP.md](CONTROLE-INTERNO-API-E-MCP.md#erros) e no OpenAPI.

## Testar a credencial: `GET /api/v1/eu`

Responde com qualquer token pessoal ou chave do escritório válidos, sem escopo próprio e sem pedir
módulo, e não devolve dado de nenhum módulo. É o "testar conexão" do n8n. Com a chave, `credential`
traz `"type": "office_key"` e o `environment`, `expiresAt` pode ser nulo (não vence) e `user`
vem nulo.

```bash
curl -s https://app.useconnect.com.br/api/v1/eu -H "Authorization: Bearer $CONNECT_TOKEN"
```

```json
{
  "credential": { "type": "personal_token", "id": "…", "name": "Fluxo do n8n", "hint": "c41_ab12…f9e0",
                  "scopes": ["academia:ler"], "createdAt": "2026-12-01T12:00:00.000Z", "expiresAt": "2027-03-01T12:00:00.000Z" },
  "user": { "id": "…", "name": "…", "role": "SECTOR_USER", "sectors": ["tech"] },
  "office": { "id": "…", "name": "…" }
}
```

## O contrato: `GET /api/v1/openapi.json`

OpenAPI 3.1, aberto sem token (só descreve as rotas). Importa direto no Postman, no Insomnia e no
nó HTTP Request do n8n. O endereço em `servers` é o do host que pediu.

- O documento sai de `src/lib/api-v1/openapi.ts`. As entradas do Controle interno vêm de
  `src/lib/tech-interno/contrato.ts`, os mesmos esquemas que o MCP mostra à IA.
- `src/lib/api-v1/openapi.test.ts` falha se uma rota de `src/app/api/v1` ficar fora do documento
  (ou o documento listar rota que não existe), e se o contrato descrever um campo que a rota não
  aceita. **Rota nova da v1 entra em `OPERACOES` no mesmo PR.**
- Rota nova também entra no `inventario.json` da bateria de isolamento
  (`ATUALIZAR_ISOLAMENTO=1 npx vitest run src/lib/isolamento/inventario.test.ts`) e, se o proxy
  precisar deixá-la passar sem sessão, em `ehRotaDeTokenPessoal`.

## A chave do escritório (fase 1, FUN-1161)

- **Criar**: Administração › Integrações › API › "Nova chave" — nome, o que pode ler (escopos),
  ambiente, validade (90, 180, 365 dias ou não vence) e IPs permitidos (um por linha; faixa IPv4
  em CIDR; vazio libera qualquer IP). Só o administrador. A chave aparece uma vez; a lista mostra
  só a pista (`c41k_ab12…f9e0`). Fica só o hash SHA-256 (`api_keys`), e a comparação é em tempo
  constante.
- **Trocar sem parada**: "⋯ › Trocar" faz uma chave nova com os mesmos escopos, validade e IPs, e a
  antiga continua valendo por 1, 7 ou 30 dias ("Em troca"); depois vence (`expired_token`).
- **Revogar**: "⋯ › Revogar" para na hora (`revoked_token`).
- Teto de 20 chaves ativas por escritório. Criar, trocar e revogar vão para a Auditoria
  (`chave_api.create`, `.rotate`, `.revoke`), sem a chave.

| Escopo | O que lê | Módulo que precisa estar ligado |
|---|---|---|
| `empresas:ler` | o cadastro das empresas | — |
| `documentos-fiscais:ler` | as notas e o XML | Documentos fiscais |
| `arquivos:ler` | os Arquivos, com o conteúdo | Arquivos |
| `chamados:ler` | os chamados | Chamados |
| `chamados:escrever` | abre e comenta chamados (fase 2) | Chamados e API (escrita) |
| `arquivos:escrever` | envia arquivos para as pastas (fase 2) | Arquivos e API (escrita) |
| `tarefas:escrever` | muda a coluna das tarefas dos Quadros (fase 2) | API (escrita) |
| `tarefas:ler` | as tarefas dos Quadros, com o ETag (fase 5) | — |
| `pendencias:ler` | as pendências ao cliente (fase 5) | Pendências ao cliente |
| `guias:ler` | as guias emitidas (fase 5) | — |
| `dp:ler` | os colaboradores do DP, com o CPF mascarado (fase 5) | DP 2: Colaboradores |
| `dados-pessoais:ler` | o CPF inteiro e a data de nascimento nas outras leituras (fase 5, em destaque na tela) | — |
| `ops:*` | os robôs e as automações do Ops Center, no `/api/ops` (fase 5) | Ops Center |

Além do módulo do escopo, a API pede o módulo **API (leitura)** (`api_leitura`), ligado por padrão
e incluso em todo plano; o escritório pode desligar em Setores e módulos. **API (escrita)**
(`api_escrita`) nasce desligado e fica para os planos de cima: a escrita (fase 2) e os webhooks
(fase 3) pedem ele.

### Rotas da onda 1

| Rota | Escopo | Filtros |
|---|---|---|
| `GET /api/v1/empresas`, `/{id}` | `empresas:ler` | `status`, `cnpj`, `q` |
| `GET /api/v1/documentos-fiscais`, `/{id}`, `/{id}/xml` | `documentos-fiscais:ler` | `empresa`, `competencia`, `tipo` (nfe, nfce, cte, nfse), `sentido` (com `empresa`) |
| `GET /api/v1/arquivos`, `/{id}/conteudo` | `arquivos:ler` | `empresa`, `pasta` |
| `GET /api/v1/chamados`, `/{id}` | `chamados:ler` | `situacao`, `setor` |

- Sem os dados pessoais (CPF do cliente pessoa física, responsável legal, nomes de quem abriu ou
  atende o chamado). Desde a fase 5, o CPF do cliente pessoa física sai em `cpf`, mascarado sem
  `dados-pessoais:ler`.
- A nota que saiu da origem continua na lista com `removed: true`; o arquivo da lixeira, com
  `deletedAt` — para a sincronização apagar do lado de lá. O conteúdo do arquivo da lixeira não sai.
- O XML vem do motor do SPED (como o "Baixar os XML" da tela): só a nota que veio do motor com o XML
  guardado (`hasXml: true`); fora disso, 404 dizendo por quê; com o SPED desligado, 503 `unavailable`.
- A chave vê as pastas de setor dos Arquivos, como o administrador que a criou.

### Paginação e sincronização

As listas vêm em `{ "data": [...], "next_cursor": "…" }`, na ordem (updatedAt, id), pelo índice
(tenantId, updatedAt, id) de cada tabela. `limit` vai de 1 a 200 (padrão 50); mande o
`next_cursor` em `cursor` até ele vir nulo. `updated_since` (ISO 8601 com fuso, como
`2026-12-01T00:00:00-03:00`; só a data vale 00:00 de Brasília) traz só o que mudou: guarde a hora
do começo da leitura e use na próxima. Parâmetro desconhecido ou inválido é 422.

```bash
curl -s "https://app.useconnect.com.br/api/v1/empresas?updated_since=2026-12-01T00:00:00-03:00&limit=200" \
  -H "Authorization: Bearer $CONNECT_CHAVE"
```

### Limite e cota

- 60 chamadas por minuto, por chave, e 20 mil por dia, no escritório (os números de partida do
  FUN-1151; a fase 4 põe os números de cada plano). As variáveis `API_LIMITE_POR_MINUTO` e
  `API_COTA_POR_DIA` trocam o padrão no servidor.
- Toda resposta traz `RateLimit-Limit`, `RateLimit-Remaining` e `RateLimit-Reset`. Passou do
  minuto: 429 `rate_limited`; passou do dia: 429 `quota_exceeded` até a meia-noite de Brasília.
  Os dois com `Retry-After` em segundos.
- O minuto fica na memória do processo (o Connect roda num contêiner só); o dia começa pela
  contagem do log de chamadas, então reiniciar não zera a cota. Com réplicas, entra um Redis.

### Log de chamadas e Auditoria

Toda chamada com a chave achada (inclusive a recusada por revogação, escopo, IP ou limite) vai para
`api_request_logs`: a chave e o nome dela, o método, a rota sem o id, o status, o código do erro,
o tempo, quantos registros saíram, o IP, o navegador e o `requestId`. Nunca a chave, o corpo nem
os parâmetros. Fica 90 dias (a limpeza roda no agendador interno, a cada 15 minutos). A Auditoria
mostra estas linhas no tipo de evento **API**, com o nome da chave no lugar da pessoa; a leitura não
entra na `audit_logs`.

### Erros novos

| Código | Status | Quando |
|---|---|---|
| `ip_not_allowed` | 403 | o IP da chamada não está na lista da chave |
| `rate_limited` | 429 | passou do limite por minuto da chave |
| `quota_exceeded` | 429 | o escritório passou da cota do dia |
| `unavailable` | 503 | o motor do SPED (o XML) não está ligado ou não respondeu |

## A escrita (fase 2, FUN-1217)

A chave do escritório também grava, em quatro rotas. A escrita pede o escopo de escrita, o módulo
do escopo e o módulo **API (escrita)** (`api_escrita`, desligado por padrão, dos planos de cima):
sem ele, a chave nem nasce com escopo de escrita, e a chamada responde 403 `module_disabled`.

| Rota | Escopo | Pede | Responde |
|---|---|---|---|
| `POST /api/v1/chamados` | `chamados:escrever` | `Idempotency-Key` | 201, o chamado (como no `GET /{id}`) |
| `POST /api/v1/chamados/{id}/comentarios` | `chamados:escrever` | `Idempotency-Key` | 201, o comentário |
| `POST /api/v1/arquivos` | `arquivos:escrever` | `Idempotency-Key`, multipart | 201, o arquivo (como na lista) |
| `PATCH /api/v1/tarefas/{id}/situacao` | `tarefas:escrever` | `If-Match` | 200, a tarefa, com `ETag` |

- **Abrir chamado**: corpo `{ "description", "requesterSector", "title"?, "handlingSector"?, "priority"? }`.
  É a tela Novo chamado: nasce em `AGUARDANDO_TRIAGEM`, com a categoria A classificar, e a triagem
  roda depois da resposta (o motor de alertas retoma a que não terminar). O setor que pede segue a
  regra de quem abre do escritório.
- **Comentar**: `{ "body", "internal"? }`. `internal: true` é a nota da equipe, que quem pediu não vê.
- **Enviar arquivo**: multipart com `pasta` (o id da pasta) e `arquivo`, um por chamada, até 100 MB
  (10 MB no escritório que guarda os Arquivos no disco do servidor, sem o bucket R2), com o tipo
  conferido pelos bytes, como no envio da tela.
- **Mover tarefa**: `{ "stageId" }`, uma coluna da mesma lista. O cartão de uma solicitação ou de um
  processo societário não se move pela API (409): quem decide a coluna dele é a solicitação ou o
  processo.
- Campo desconhecido no corpo é 422, como na consulta.

### Com que acesso a chave grava

Os registros do Connect pedem uma pessoa (quem abriu o chamado, quem enviou o arquivo). A escrita
age como o **usuário técnico "Integração"** do escritório (decisão do Kauan de 08/12/2026, FUN-1217),
e não com o acesso de quem criou a chave: essa pessoa sair ou deixar de administrar não para a
integração.

- **Um por escritório**, criado com a primeira chave que tem escopo de escrita (a chave de antes dele
  o cria na primeira gravação). Trocar ou criar outra chave usa o mesmo.
- **Papel**: a coordenação (`SECTOR_ADMIN`) de todos os setores ativos — o mínimo que os comandos pedem
  em qualquer configuração (com "Só a coordenação" em quem abre chamado, o colaborador não abre; num
  espaço dos Quadros em "Comentário", não move tarefa). Abaixo do administrador: não exclui nem mexe
  em usuários, chaves ou configurações. Lista ou pasta de setor desativado responde 403 `forbidden`.
- **Não é uma pessoa**: não entra (sem senha, inativo, e-mail `.invalid`), não aparece para escolher como
  responsável, nas menções, nos aprovadores, em Usuários nem em Permissões, não conta no limite de
  usuários do plano e não recebe aviso.
- **Na Auditoria**: "Integração (chave <nome da chave>)", com o id da chave e o requestId nos detalhes.
  Na tarefa, a atividade diz "pela API (<nome da chave>)".

No código: `src/lib/usuarios/integracao.ts` (as regras) e `integracaoServidor.ts` (o banco); a marca é
`users.technical`. Lista nova de usuários que lê também as contas inativas precisa de
`technical: false` — o teste `src/lib/usuarios/integracao.test.ts` confere.

### `Idempotency-Key`

Obrigatório nos POST (sem ele, 428 `precondition_required`): um valor único por pedido, de 1 a 255
caracteres visíveis — um uuid, ou o id do pedido no ERP. Fica 24 horas, com o SHA-256 do pedido
(método, rota com o id e corpo; no arquivo, a pasta, o nome e o hash do conteúdo), em
`api_idempotency_keys`, único por escritório e valor.

- Mesmo valor e mesmo pedido: a resposta guardada volta igual, com `Idempotent-Replayed: true`, sem
  gravar de novo. É o que deixa o n8n repetir depois de uma falha de rede sem abrir o chamado duas vezes.
- Mesmo valor e outro pedido: 409 `idempotency_conflict`. Com o primeiro ainda em andamento, também
  409, com `Retry-After`.
- A gravação recusada (422, 404, 403) solta o valor: dá para corrigir e repetir com o mesmo.
- A limpeza das vencidas roda no agendador interno, a cada 15 minutos.

```bash
curl -s https://app.useconnect.com.br/api/v1/chamados \
  -H "Authorization: Bearer $CONNECT_CHAVE" -H "Content-Type: application/json" \
  -H "Idempotency-Key: erp-pedido-81723" \
  -d '{"description":"A nota do fornecedor não chegou","requesterSector":"fiscal"}'
```

### `If-Match` da tarefa

A tarefa não tem `version`: o `ETag` sai do `updatedAt` (`"t…"`). O `PATCH` pede `If-Match` com ele
(sem, 428); diferente do atual, 412 `precondition_failed`, com o `ETag` de agora no cabeçalho e em
`error.details.etag`. O `*` não vale. A resposta traz o `ETag` novo, para a próxima mudança.

### Auditoria da escrita

A escrita passa pelos comandos das telas, e a linha deles na Auditoria (`helpdesk.created`,
`helpdesk.updated`, `drive.file_upload`; `kanban.tarefa.mover`, nova) ganha nos detalhes `chaveApi`
(o nome da chave), `chaveApiId` e o `requestId` da chamada (`src/lib/api-v1/chamadaEmCurso.ts`,
lido pelo `logAudit`). A chamada também fica no log de chamadas, com a frase da escrita ("abriu um
chamado pela API").

### Erros novos

| Código | Status | Quando |
|---|---|---|
| `idempotency_conflict` | 409 | a `Idempotency-Key` já foi usada com outro pedido, ou o primeiro ainda roda |
| `precondition_failed` | 412 | o `If-Match` não é o `ETag` atual da tarefa |
| `precondition_required` | 428 | falta o `Idempotency-Key` ou o `If-Match` |

## Webhooks de saída (fase 3, FUN-1218)

O Connect avisa o sistema do cliente quando algo muda, em vez de o cliente perguntar de minuto em
minuto. Cadastro em Administração › Integrações › API › aba **Webhooks**: nome, endereço e os
eventos. Só o administrador, e pede o módulo **API (escrita)** (webhooks são do plano de cima). Teto
de 20 por escritório (a fase 4 põe o de cada plano). O segredo `whsec_…` aparece uma vez; fica
cifrado (`webhook_endpoints.secretEnc`, na lista do `recifrar`), porque o Connect precisa dele para
assinar.

| Evento | Quando | Como nasce |
|---|---|---|
| `chamado.criado` | o chamado abre (tela, Ceci ou API) | na transação da abertura |
| `chamado.atualizado` | a situação muda, ou entra mensagem pública | na transação do comando |
| `chamado.concluido` | o chamado vai para Resolvido | na transação do comando |
| `arquivo.enviado` | um arquivo entra numa pasta (equipe, portal, pasta de rede, API, DP 2) | logo depois do INSERT (`guardarArquivo`) |
| `tarefa.concluida` | a tarefa vai para uma coluna concluída (tela ou API) | logo depois do movimento |
| `empresa.criada`, `empresa.atualizada` | o cadastro da empresa muda | varredura do `updatedAt`, a cada minuto |
| `documento_fiscal.recebido` | uma nota nova entra no acervo | varredura do `updatedAt`, a cada minuto |

- O evento só é gravado se o escritório tem webhook ativo (lembrado por 30 s na memória). A falha
  ao gravar o evento não derruba a mudança.
- Empresa e documento fiscal são gravados em dezenas de lugares (telas, SPED, Omie, importação):
  em vez de um evento em cada um, a rotina lê o que mudou pelo índice (tenantId, updatedAt, id) da
  fase 1, a partir de onde parou (`webhook_cursors`). A primeira leitura começa na hora, sem mandar o
  passado. Até 200 por fonte e por passada.
- A triagem automática e a régua dos chamados mudam a situação por fora dos comandos e ainda não
  geram `chamado.atualizado`.

### O que chega

```http
POST https://erp.cliente.exemplo/connect
Content-Type: application/json
Connect-Event: chamado.concluido
Connect-Delivery: 5b1e…
Connect-Signature: t=1765036800,v1=9c4f…

{"id":"evt_…","type":"chamado.concluido","createdAt":"2026-12-08T14:30:00.000Z",
 "data":{"id":"…","number":24,"shortId":"CHA-24","title":"…","status":"RESOLVIDO",
         "url":"https://app.useconnect.com.br/api/v1/chamados/…"}}
```

- Conteúdo enxuto: o resumo do objeto e o `url` da API. O dado completo se busca com a chave, que
  respeita o escopo.
- **Conferir a assinatura**: `v1` é o HMAC-SHA256, em hexadecimal, de `"<t>.<corpo>"` com o segredo.
  Recuse se não bater ou se `t` estiver a mais de 5 minutos do relógio (`conferirAssinatura` em
  `src/lib/webhooks/assinatura.ts` é a conta).
- `Connect-Delivery` é o mesmo nas tentativas da mesma entrega, e o `id` do evento é o mesmo em
  todas: use para não processar duas vezes.

### Entrega e retentativa

- Uma rotina de minuto em minuto (agendador interno, `src/lib/webhooks/agendador.ts`, e a rota
  `POST /api/cron/webhooks` com o `CRON_SERVICE_TOKEN`, para acordar de fora) varre, distribui os
  eventos para os endpoints que os assinam, entrega e limpa. `WEBHOOKS_ENABLED=false` desliga o
  agendador interno. Cada entrega reserva a vez no banco: as duas juntas não mandam em dobro.
- 2xx em até 10 segundos é entregue. Redirecionamento não é seguido (conta como falha). Senão, de novo
  em 1 min, 5 min, 30 min, 2 h, 8 h e 24 h (umas 35 horas); depois, "Falhou".
- 410 desliga o endpoint na hora. Falhando por 3 dias sem nenhuma entrega boa, desliga também. Nos dois
  casos, os administradores recebem o aviso no sino (`WEBHOOK_DESLIGADO`), e a tela diz o motivo.
  "Retomar" religa e zera a contagem; o que estava na fila daquele endpoint fica como "Falhou".
- Antes de cada entrega, o nome do endereço é resolvido de novo: se passou a apontar para rede
  interna, a entrega não sai. No cadastro, só `https` público (porta 443 ou 8443), sem usuário e
  senha no endereço.

### A tela

A lista mostra a situação (Ativo, Falhando, Desligado, com o motivo) e as entregas dos últimos 30
dias. No "⋯": **Ver entregas** (as 50 mais novas, com o código, o tempo, a tentativa e o começo da
resposta, e **Reenviar** nas que não foram), **Testar** (um evento `ping` assinado, na hora, fora do
registro), **Pausar**/**Retomar** e **Excluir**. Tudo vai para a Auditoria (`webhook.create`,
`.update`, `.delete`, `.test`, `.resend`), sem o segredo. O registro e os eventos ficam 30 dias.

## Portal, sandbox e planos (fase 4, FUN-1219)

### `/desenvolvedores`

Aberto, sem login (o proxy deixa passar por igualdade, como a `/sobre`), no próprio Connect — sempre
na versão do ar. Traz os sete primeiros passos, o sandbox, as receitas (curl, n8n com paginação,
Power Query do Power BI e a conferência da assinatura do webhook em Node), a referência e a tabela de
erros. A referência sai do mesmo `documentoOpenApi` do `openapi.json` (`src/lib/api-v1/portal.ts`;
o teste confere que toda rota aparece): rota nova da v1 entra no portal sozinha.

### Sandbox de demonstração

- Liga só com `API_SANDBOX_CHAVE` no servidor: uma chave `c41t_` com 64 hexadecimais, gerada para
  isso (por exemplo, `node -e "console.log('c41t_'+require('crypto').randomBytes(32).toString('hex'))"`).
  Sem a variável, o portal diz que o sandbox não está no ar, e nada é criado.
- O agendador interno, na primeira passada e depois uma vez por dia a partir das 3h, garante o
  escritório `demonstracao-api` ("Escritório de demonstração da API"), as cinco empresas fictícias
  (sem CNPJ, com ids fixas — recolocadas como eram) e a chave pública com `empresas:ler` e ambiente
  Teste. Trocar a variável revoga a chave anterior. Nada é apagado, e só o escritório desse slug é
  tocado (`src/lib/api-v1/sandbox.ts`).
- A escrita com a chave desse escritório é recusada (403 `forbidden`), mesmo com o escopo.

### Limites por plano

`SubscriptionPlan.apiLimits` (JSON): `{ porMinuto, porDia, chaves, webhooks }`. Em Administração ›
Planos, o cartão do plano mostra a linha "API" e o botão **Limites da API** (só o Super Admin;
"Voltar ao padrão" tira os números do plano). O que o plano não diz vale o padrão: 60 por minuto,
20 mil por dia (as variáveis `API_LIMITE_POR_MINUTO` e `API_COTA_POR_DIA` trocam), 20 chaves e 20
webhooks. Os números de partida da página de opções:

| | Entrada | Intermediário | Completo |
|---|---|---|---|
| Chamadas por minuto, por chave | 60 | 120 | 300 |
| Chamadas por dia, no escritório | 20.000 | 100.000 | 500.000 |
| Chaves ativas | 3 | 10 | 50 |
| Webhooks | 0 | 3 | 20 |

- O limite por minuto e a cota do dia leem o plano da assinatura a cada chamada (lembrado por 60 s);
  criar chave ou webhook além do teto do plano é recusado. A tela das chaves mostra "de N do plano".
- `GET /api/v1/eu` com a chave ganha `limits: { perMinute, perDay, usedToday }`.
- OAuth2 (client credentials) fica para quando um cliente pedir (resposta 4 do FUN-1151).

## DP, dados pessoais, leituras e a chave única (fase 5, FUN-1220)

### Rotas novas (só a chave do escritório, com cursor e `updated_since`)

| Rota | Escopo | Filtros | Módulo |
|---|---|---|---|
| `GET /api/v1/tarefas`, `/{id}` | `tarefas:ler` | `lista`, `empresa`, `situacao` (tipo da coluna) | — |
| `GET /api/v1/pendencias`, `/{id}` | `pendencias:ler` | `empresa`, `situacao`, `tipo` | Pendências ao cliente |
| `GET /api/v1/guias`, `/{id}` | `guias:ler` | `empresa`, `competencia`, `tipo`, `situacao` (aberta, paga) | — |
| `GET /api/v1/dp/colaboradores`, `/{id}` | `dp:ler` | `empresa` | DP 2: Colaboradores |

- O `GET /api/v1/tarefas/{id}` traz o `ETag` no cabeçalho: é o `If-Match` do `PATCH …/situacao` da
  fase 2. A lista inclui as subtarefas (`parentItemId`).
- A guia aponta o PDF em `fileId`: baixe em `/api/v1/arquivos/{fileId}/conteudo`, com `arquivos:ler`.
- O índice (tenantId, updatedAt, id) entra em `pipeline_items`, `client_requests`, `guias` e
  `dp2_vinculos` (migration desta fase).

### O dado pessoal à parte

- `dp:ler` traz os vínculos do DP 2 com os campos mínimos: empresa, nome, matrícula, categoria do
  eSocial, função (com o CBO), admissão, departamento e aprendiz. **Salário, conta bancária,
  dependentes e dados do eSocial não saem.** O `updatedAt` é o do vínculo e é a ordem do cursor.
- A lista é de quem tem contrato no DP: quem está "Sem contrato" não aparece. Desde 08/12/2026
  (BUG-1273), três campos a mais, sem mudar os de antes: `dismissalDate` (o desligamento gravado pela
  rescisão), `employmentStatus` (a situação no dia da consulta; "Em férias" e "Afastado" vêm das
  férias em gozo e do S-2230 aberto) e `personUpdatedAt` (quando a pessoa mudou). O `updated_since`
  pega o vínculo **ou** a pessoa que mudou desde o instante, e gravar ou excluir a rescisão e editar a
  pessoa movem também o `updatedAt` do vínculo.
- Sem `dados-pessoais:ler`, o CPF sai mascarado (`***.456.789-**`) e a data de nascimento nula; com o
  escopo, o CPF inteiro (só os dígitos) e a data. Vale também para o `cpf` novo das empresas pessoa
  física (`GET /api/v1/empresas`). A tela da chave mostra o escopo com o aviso de LGPD em destaque.
- Nada disso vai para log: o log de chamadas guarda a rota e o código, nunca o corpo nem a consulta.

### A chave única do Ops

- A migration copia as chaves do Ops Center (a credencial do escritório e as chaves adicionais) para
  `api_keys`, com o mesmo hash, o escopo `ops:*` e a pista `ops_…`. A tela das chaves passa a listá-las.
- Durante o ciclo de transição, o token `ops_` continua conferido nas tabelas do Ops (a fonte). As duas
  andam juntas (`src/lib/chaves-api/ops.ts`): gerar, trocar ou revogar no Ops revoga a cópia antiga e
  cria a nova; revogar a cópia na tela da API derruba o `ops_`. A cópia não se "troca" pela tela da API
  (o token é do Ops).
- A chave `c41k_` nova com o escopo **Ops Center** (`ops:*`) vale no `/api/ops` (os robôs, a fila do
  SPED), como a credencial compartilhada: a trava confere a revogação e o vencimento na hora, e a lista
  de IPs da chave vale.
- Os tokens por automação (`ops_watchers`) não entram na cópia. As tabelas antigas saem depois de um
  ciclo, em outra migration.

## O erro do Ops

O erro do `/api/ops` (07/12/2026, FUN-1160) continua com o `error` em texto — o agente do motor e
os robôs leem assim — e ganha ao lado o `code` e o `requestId`, com o mesmo id no cabeçalho
`X-Request-Id`. Na fase 5, com as chaves do Ops migradas para a chave do escritório, passa ao
formato da v1.

## Onde está no código

- Chave: `src/lib/chaves-api/` (`regras.ts` sem banco, `servidor.ts` com a autenticação e o
  ciclo), tela em `src/app/(app)/admin/integracoes/api` e `src/components/admin/ChavesDeApi.tsx`.
- Rotas: `src/app/api/v1/{empresas,documentos-fiscais,arquivos,chamados}`, com
  `responderComChave` (`src/lib/api-v1/comChave.ts`), o limite (`limite.ts`), o log
  (`registroDeChamadas.ts`), a paginação (`paginacao.ts`) e o contrato e a leitura em `onda1/`.
- Escrita (fase 2): `onda2/` (contrato, regras sem banco, chamados, arquivos, tarefas), com o acesso
  do usuário técnico "Integração" (`src/lib/usuarios/integracao*.ts`) e a `Idempotency-Key` em
  `escrita.ts`, e a chave na Auditoria por
  `chamadaEmCurso.ts`. Rota de escrita nova entra também em `DA_ESCRITA` (`auditoria/linhaDaApi.ts`).
- Rota nova da chave: entra em `ROTAS_DA_CHAVE` (`chaves-api/regras.ts`, o proxy deixa passar
  sem sessão), em `OPERACOES` com `soChave` (`openapi.ts`), na frase da Auditoria
  (`auditoria/linhaDaApi.ts`, o teste confere) e no `inventario.json` com caso em `casos.ts`.

## Compatibilidade

Campo novo pode entrar numa resposta; campo existente não muda de nome nem de tipo. Mudança que
quebra vai para `/api/v2`, com a v1 no ar em paralelo.
