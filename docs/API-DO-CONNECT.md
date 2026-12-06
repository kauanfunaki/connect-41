# API do Connect

A API pública do Connect, em `/api/v1`. As decisões de estrutura estão no FUN-1151
(06/12/2026); a implementação segue por fases, cada uma com o seu item no Controle interno.

| Fase | O que entra | Item |
|---|---|---|
| 0 | `X-Request-Id` em toda resposta, `GET /api/v1/eu`, OpenAPI gerado do zod, erro do Ops com `code` | FUN-1160 |
| 1 | Chave do escritório `c41k_`, leitura de empresas, documentos fiscais, arquivos e chamados | FUN-1161 |

## Como chamar

- Endereço: `https://app.useconnect.com.br/api/v1/…`.
- Credencial: `Authorization: Bearer <token>`. Hoje, o token pessoal `c41_…`, criado em
  Controle interno › Conectar IA, com os escopos da rota. A chave do escritório chega na fase 1.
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

Responde com qualquer token válido, sem escopo próprio e sem pedir módulo, e não devolve dado de
nenhum módulo. É o "testar conexão" do n8n.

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

## Compatibilidade

Campo novo pode entrar numa resposta; campo existente não muda de nome nem de tipo. Mudança que
quebra vai para `/api/v2`, com a v1 no ar em paralelo.
