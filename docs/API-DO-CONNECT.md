# API do Connect

A API pública do Connect, em `/api/v1`. As decisões de estrutura estão no FUN-1151
(06/12/2026); a implementação segue por fases, cada uma com o seu item no Controle interno.

| Fase | O que entra | Item |
|---|---|---|
| 0 | `X-Request-Id` em toda resposta, `GET /api/v1/eu`, OpenAPI gerado do zod, erro do Ops com `code` | FUN-1160 |
| 1 | Chave do escritório `c41k_`, leitura de empresas, documentos fiscais, arquivos e chamados | FUN-1161 |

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

Além do módulo do escopo, a API pede o módulo **API (leitura)** (`api_leitura`), ligado por padrão
e incluso em todo plano; o escritório pode desligar em Setores e módulos. **API (escrita)**
(`api_escrita`) nasce desligado e fica para os planos de cima: a escrita chega na fase 2.

### Rotas da onda 1

| Rota | Escopo | Filtros |
|---|---|---|
| `GET /api/v1/empresas`, `/{id}` | `empresas:ler` | `status`, `cnpj`, `q` |
| `GET /api/v1/documentos-fiscais`, `/{id}`, `/{id}/xml` | `documentos-fiscais:ler` | `empresa`, `competencia`, `tipo` (nfe, nfce, cte, nfse), `sentido` (com `empresa`) |
| `GET /api/v1/arquivos`, `/{id}/conteudo` | `arquivos:ler` | `empresa`, `pasta` |
| `GET /api/v1/chamados`, `/{id}` | `chamados:ler` | `situacao`, `setor` |

- Sem os dados pessoais (CPF do cliente pessoa física, responsável legal, nomes de quem abriu ou
  atende o chamado): eles entram com escopo próprio na fase 5.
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
- Rota nova da chave: entra em `ROTAS_DA_CHAVE` (`chaves-api/regras.ts`, o proxy deixa passar
  sem sessão), em `OPERACOES` com `soChave` (`openapi.ts`), na frase da Auditoria
  (`auditoria/linhaDaApi.ts`, o teste confere) e no `inventario.json` com caso em `casos.ts`.

## Compatibilidade

Campo novo pode entrar numa resposta; campo existente não muda de nome nem de tipo. Mudança que
quebra vai para `/api/v2`, com a v1 no ar em paralelo.
