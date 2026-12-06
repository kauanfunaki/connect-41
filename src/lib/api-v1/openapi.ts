import { z } from "zod";
import { CODIGOS_DE_ERRO } from "./erros";
import type { Escopo } from "@/lib/tokens-pessoais/regras";
import {
  ID, entradaAtualizar, entradaComentario, entradaCriar, entradaListar, entradaResumo, entradaSituacao,
} from "@/lib/tech-interno/contrato";
import { parametrosDoRankingSchema } from "@/lib/academia/api";

// O contrato da API pública em OpenAPI 3.1 (06/12/2026, FUN-1160), servido em
// `GET /api/v1/openapi.json`. As entradas saem dos mesmos esquemas zod que o
// MCP mostra à IA (tech-interno/contrato.ts) e que a rota confere, para o
// documento não envelhecer calado: o openapi.test.ts falha se uma rota de
// src/app/api/v1 ficar fora daqui, ou se um campo do contrato não for aceito.
//
// As respostas de sucesso estão descritas em texto, sem esquema campo a campo
// (a não ser a /eu): o formato de cada uma está em docs/CONTROLE-INTERNO-API-E-MCP.md
// e docs/ACADEMIA-API.md. Campo novo pode entrar; campo existente não muda.

type Metodo = "get" | "post" | "patch";
type Forma = Record<string, z.ZodType>;

export interface OperacaoDaApi {
  metodo: Metodo;
  /** No formato do OpenAPI: `{id}` no lugar de `[id]`. */
  caminho: string;
  operationId: string;
  tag: string;
  resumo: string;
  descricao?: string;
  /** O escopo do token pessoal; `null` = qualquer token válido; `"publica"` = sem token. */
  escopo: Escopo | null | "publica";
  consulta?: Forma;
  corpo?: Forma;
  /** Corpo em multipart com o arquivo no campo `arquivo` (anexos). */
  multipart?: boolean;
  status: 200 | 201;
  saida?: z.ZodType;
}

const saidaEu = z.object({
  credential: z.object({
    type: z.literal("personal_token").describe("O tipo da credencial. Hoje, o token pessoal; a chave do escritório chega na fase 1."),
    id: z.string(), name: z.string(), hint: z.string().describe("O começo e o fim do token (c41_ab12…f9e0), para reconhecer qual é."),
    scopes: z.array(z.string()), createdAt: z.string(), expiresAt: z.string(),
  }),
  user: z.object({ id: z.string(), name: z.string(), role: z.string(), sectors: z.array(z.string()) }),
  office: z.object({ id: z.string(), name: z.string() }),
});

export const OPERACOES: OperacaoDaApi[] = [
  {
    metodo: "get", caminho: "/api/v1/eu", operationId: "quemSouEu", tag: "Credencial", escopo: null, status: 200, saida: saidaEu,
    resumo: "Quem age pela credencial",
    descricao: "A pessoa, o escritório, os escopos e a validade da credencial. Responde com qualquer token válido, sem escopo próprio: é o teste de conexão do n8n.",
  },
  {
    metodo: "get", caminho: "/api/v1/openapi.json", operationId: "contratoOpenApi", tag: "Credencial", escopo: "publica", status: 200,
    resumo: "Este documento",
    descricao: "O contrato da API em OpenAPI 3.1. Aberto, sem token: só descreve as rotas.",
  },
  {
    metodo: "get", caminho: "/api/v1/controle-interno", operationId: "listarItens", tag: "Controle interno", escopo: "controle-interno:ler", status: 200, consulta: entradaListar,
    resumo: "Listar itens",
    descricao: "50 por página, do mais prioritário para o menos. Sem filtro de situação, traz só os em aberto.",
  },
  {
    metodo: "post", caminho: "/api/v1/controle-interno", operationId: "criarItem", tag: "Controle interno", escopo: "controle-interno:escrever", status: 201, corpo: entradaCriar,
    resumo: "Criar um item",
  },
  {
    metodo: "get", caminho: "/api/v1/controle-interno/{id}", operationId: "verItem", tag: "Controle interno", escopo: "controle-interno:ler", status: 200,
    resumo: "Ver um item", descricao: "Com o critério de aceite, as marcas conferidas, os comentários, o histórico e os anexos.",
  },
  {
    metodo: "patch", caminho: "/api/v1/controle-interno/{id}", operationId: "atualizarItem", tag: "Controle interno", escopo: "controle-interno:escrever", status: 200, corpo: entradaAtualizar,
    resumo: "Atualizar um item", descricao: "Só os campos enviados. Mande a `version` lida para não gravar por cima de outra pessoa (409 conflict).",
  },
  {
    metodo: "post", caminho: "/api/v1/controle-interno/{id}/situacao", operationId: "mudarSituacao", tag: "Controle interno", escopo: "controle-interno:escrever", status: 200, corpo: entradaSituacao,
    resumo: "Mudar a situação",
  },
  {
    metodo: "post", caminho: "/api/v1/controle-interno/{id}/comentarios", operationId: "comentarItem", tag: "Controle interno", escopo: "controle-interno:escrever", status: 201, corpo: entradaComentario,
    resumo: "Comentar num item",
  },
  {
    metodo: "post", caminho: "/api/v1/controle-interno/{id}/anexos", operationId: "anexarArquivo", tag: "Controle interno", escopo: "controle-interno:escrever", status: 201, multipart: true,
    resumo: "Anexar um arquivo", descricao: "Em multipart/form-data, no campo `arquivo`, um por chamada e até 10 MB. Os tipos aceitos são conferidos pelos bytes.",
  },
  {
    metodo: "get", caminho: "/api/v1/controle-interno/opcoes", operationId: "verOpcoes", tag: "Controle interno", escopo: "controle-interno:ler", status: 200,
    resumo: "Opções dos campos", descricao: "Tipos, situações, prioridades, tamanhos, sistemas (key para systemKey), pessoas (id para assigneeId) e entregas recentes.",
  },
  {
    metodo: "get", caminho: "/api/v1/controle-interno/resumo", operationId: "resumoDoPeriodo", tag: "Controle interno", escopo: "controle-interno:ler", status: 200, consulta: entradaResumo,
    resumo: "Resumo do período", descricao: "Concluídos, em andamento, planejados e cancelados no dia, na semana, no mês ou no ano.",
  },
  {
    metodo: "get", caminho: "/api/v1/academia/ranking", operationId: "rankingDaAcademia", tag: "Academia", escopo: "academia:ler", status: 200, consulta: parametrosDoRankingSchema.shape,
    resumo: "Ranking do mês", descricao: "Só entra quem deixou \"Aparecer no ranking\" ligado.",
  },
];

/** O esquema JSON da entrada, sem o `$schema` de topo (no OpenAPI 3.1 ele é o do documento). */
function esquema(tipo: z.ZodType): Record<string, unknown> {
  const resto = { ...(z.toJSONSchema(tipo, { io: "input", unrepresentable: "any" }) as Record<string, unknown>) };
  delete resto.$schema;
  return resto;
}

function parametrosDaConsulta(forma: Forma) {
  const obj = esquema(z.object(forma)) as { properties?: Record<string, Record<string, unknown>>; required?: string[] };
  return Object.entries(obj.properties ?? {}).map(([nome, s]) => {
    const { description, ...schema } = s;
    return { name: nome, in: "query", required: obj.required?.includes(nome) ?? false, ...(description ? { description } : {}), schema };
  });
}

const RESPOSTAS_DE_ERRO: Record<string, string> = {
  "400": "JSON inválido (invalid_json).",
  "401": "Sem credencial, ou credencial inválida, vencida ou revogada.",
  "403": "Sem o escopo (insufficient_scope), escritório indisponível, módulo desligado ou sem permissão.",
  "404": "Não encontrado — também quando o id é de outro escritório.",
  "409": "A version enviada não é a atual: leia de novo e repita.",
  "413": "O corpo passa do limite.",
  "422": "Campo inválido (validation_error); `details` diz qual.",
  "500": "Falha do Connect. Cite o requestId ao pedir ajuda.",
};

function operacaoParaOpenApi(op: OperacaoDaApi) {
  const parametros: unknown[] = [];
  if (op.caminho.includes("{id}")) parametros.push({ name: "id", in: "path", required: true, description: ID.description, schema: { type: "string" } });
  if (op.consulta) parametros.push(...parametrosDaConsulta(op.consulta));
  const corpo = op.multipart
    ? { required: true, content: { "multipart/form-data": { schema: { type: "object", required: ["arquivo"], properties: { arquivo: { type: "string", contentMediaType: "application/octet-stream", description: "O arquivo, até 10 MB." } } } } } }
    : op.corpo
      ? { required: true, content: { "application/json": { schema: { ...esquema(z.object(op.corpo)), additionalProperties: false } } } }
      : undefined;
  const erros = op.escopo === "publica" ? ["500"] : Object.keys(RESPOSTAS_DE_ERRO).filter(c => (op.corpo || op.multipart) || !["400", "409", "413"].includes(c));
  return {
    operationId: op.operationId,
    tags: [op.tag],
    summary: op.resumo,
    ...(op.descricao ? { description: op.descricao } : {}),
    ...(op.escopo === "publica" ? { security: [] } : {}),
    ...(typeof op.escopo === "string" && op.escopo !== "publica" ? { "x-connect-scope": op.escopo } : {}),
    ...(parametros.length ? { parameters: parametros } : {}),
    ...(corpo ? { requestBody: corpo } : {}),
    responses: {
      [String(op.status)]: {
        description: op.status === 201 ? "Criado." : "Sucesso.",
        headers: { "X-Request-Id": { $ref: "#/components/headers/RequestId" } },
        content: { "application/json": { schema: op.saida ? esquema(op.saida) : { type: "object" } } },
      },
      ...Object.fromEntries(erros.map(c => [c, { $ref: `#/components/responses/Erro${c}` }])),
    },
  };
}

/** O documento OpenAPI 3.1, com o endereço público do Connect em `servers`. */
export function documentoOpenApi(base: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of OPERACOES) (paths[op.caminho] ??= {})[op.metodo] = operacaoParaOpenApi(op);
  return {
    openapi: "3.1.0",
    info: {
      title: "API do Connect",
      version: "1.0.0",
      description: "A API pública do Connect. Toda chamada leva `Authorization: Bearer <token>`; toda resposta traz `X-Request-Id`, e todo erro vem como `{ \"error\": { \"code\", \"message\", \"requestId\" } }`. Os dados são sempre os do escritório da credencial.",
    },
    servers: [{ url: base }],
    security: [{ tokenPessoal: [] }],
    tags: [
      { name: "Credencial", description: "Conferir a credencial e o contrato." },
      { name: "Controle interno", description: "Bugs, melhorias, funcionalidades, testes e migrações da equipe Tech." },
      { name: "Academia", description: "O ranking mensal dos testes." },
    ],
    paths,
    components: {
      securitySchemes: {
        tokenPessoal: { type: "http", scheme: "bearer", description: "Token pessoal `c41_…`, criado em Controle interno › Conectar IA, com os escopos da rota." },
      },
      headers: {
        RequestId: { description: "O id da chamada. Se você mandar `X-Request-Id` (8 a 128 caracteres: letras, números e `._:-`), ele volta igual.", schema: { type: "string" } },
      },
      schemas: {
        Erro: {
          type: "object", required: ["error"],
          properties: {
            error: {
              type: "object", required: ["code", "message"],
              properties: {
                code: { type: "string", enum: Object.keys(CODIGOS_DE_ERRO) },
                message: { type: "string", description: "Em português: o que aconteceu e como resolver." },
                details: { description: "Quando há: o campo com problema." },
                requestId: { type: "string" },
              },
            },
          },
        },
      },
      responses: Object.fromEntries(Object.entries(RESPOSTAS_DE_ERRO).map(([c, d]) => [
        `Erro${c}`,
        { description: d, headers: { "X-Request-Id": { $ref: "#/components/headers/RequestId" } }, content: { "application/json": { schema: { $ref: "#/components/schemas/Erro" } } } },
      ])),
    },
  };
}
