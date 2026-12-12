import { z } from "zod";
import { CODIGOS_DE_ERRO } from "./erros";
import type { Escopo } from "@/lib/tokens-pessoais/regras";
import {
  ID, entradaAtualizar, entradaComentario, entradaCriar, entradaListar, entradaResumo, entradaSituacao,
} from "@/lib/tech-interno/contrato";
import { parametrosDoRankingSchema } from "@/lib/academia/api";
import type { EscopoDaChave } from "@/lib/chaves-api/regras";
import {
  consultaDeArquivos, consultaDeChamados, consultaDeDocumentosFiscais, consultaDeEmpresas,
  saidaDaEmpresa, saidaDoArquivo, saidaDoChamado, saidaDoChamadoDetalhado, saidaDoDocumentoFiscal,
} from "./onda1/contrato";
import { corpoDaSituacaoDaTarefa, corpoDoChamadoNovo, corpoDoComentario, saidaDaTarefa, saidaDoComentario } from "./onda2/contrato";
import {
  consultaDeColaboradores, consultaDeGuias, consultaDePendencias, consultaDeTarefas,
  saidaDaGuia, saidaDaPendencia, saidaDaPendenciaDetalhada, saidaDaTarefaDetalhada, saidaDaTarefaLida, saidaDoColaborador,
} from "./onda5/contrato";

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
  /** O escopo do token pessoal ou da chave; `null` = qualquer credencial válida; `"publica"` = sem credencial. */
  escopo: Escopo | EscopoDaChave | null | "publica";
  /** Só a chave do escritório (`c41k_`), e não o token pessoal: a leitura da onda 1 (07/12/2026, FUN-1161). */
  soChave?: boolean;
  /** A resposta é um arquivo, e não JSON: o tipo dele. */
  arquivo?: string;
  consulta?: Forma;
  corpo?: Forma;
  /** Corpo em multipart com o arquivo no campo `arquivo` (anexos). */
  multipart?: boolean;
  /** Os outros campos de texto do multipart, com a descrição (o `pasta` do envio de arquivo). */
  camposDoMultipart?: Record<string, string>;
  /** A escrita pede o cabeçalho `Idempotency-Key` (08/12/2026, fase 2, FUN-1217). */
  idempotente?: boolean;
  /** A escrita pede o cabeçalho `If-Match` com o ETag (a tarefa, fase 2). */
  ifMatch?: boolean;
  status: 200 | 201;
  saida?: z.ZodType;
}

const saidaEu = z.object({
  credential: z.object({
    type: z.enum(["personal_token", "office_key"]).describe("O token pessoal (c41_) ou a chave do escritório (c41k_, c41t_)."),
    id: z.string(), name: z.string(), hint: z.string().describe("O começo e o fim da credencial (c41k_ab12…f9e0), para reconhecer qual é."),
    environment: z.enum(["producao", "teste"]).optional().describe("Só na chave do escritório."),
    scopes: z.array(z.string()), createdAt: z.string(), expiresAt: z.string().nullable().describe("Nulo: a chave não vence."),
  }),
  user: z.object({ id: z.string(), name: z.string(), role: z.string(), sectors: z.array(z.string()) }).nullable().describe("A pessoa dona do token; nulo na chave do escritório."),
  office: z.object({ id: z.string(), name: z.string() }),
  limits: z.object({
    perMinute: z.number().describe("Chamadas por minuto desta chave, pelo plano."),
    perDay: z.number().describe("Chamadas por dia no escritório, pelo plano."),
    usedToday: z.number().describe("Chamadas do escritório hoje (horário de Brasília)."),
  }).optional().describe("Só na chave do escritório (fase 4)."),
});

/** A página de uma lista da onda 1: os registros e o cursor da próxima. */
const pagina = (item: z.ZodType) => z.object({
  data: z.array(item),
  next_cursor: z.string().nullable().describe("Mande em `cursor` para a próxima página; nulo, acabou."),
});

export const OPERACOES: OperacaoDaApi[] = [
  {
    metodo: "get", caminho: "/api/v1/eu", operationId: "quemSouEu", tag: "Credencial", escopo: null, status: 200, saida: saidaEu,
    resumo: "Quem age pela credencial",
    descricao: "A credencial, o escritório, os escopos e a validade. Responde com qualquer token pessoal ou chave do escritório válidos, sem escopo próprio: é o teste de conexão do n8n.",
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
  // A leitura da onda 1 (07/12/2026, FUN-1161): só com a chave do escritório.
  {
    metodo: "get", caminho: "/api/v1/empresas", operationId: "listarEmpresas", tag: "Empresas", escopo: "empresas:ler", soChave: true, status: 200, consulta: consultaDeEmpresas, saida: pagina(saidaDaEmpresa),
    resumo: "Listar empresas", descricao: "Por (updatedAt, id), com `next_cursor`. Com `updated_since`, só o que mudou: é a sincronização incremental.",
  },
  {
    metodo: "get", caminho: "/api/v1/empresas/{id}", operationId: "verEmpresa", tag: "Empresas", escopo: "empresas:ler", soChave: true, status: 200, saida: saidaDaEmpresa,
    resumo: "Ver uma empresa",
  },
  {
    metodo: "get", caminho: "/api/v1/documentos-fiscais", operationId: "listarDocumentosFiscais", tag: "Documentos fiscais", escopo: "documentos-fiscais:ler", soChave: true, status: 200, consulta: consultaDeDocumentosFiscais, saida: pagina(saidaDoDocumentoFiscal),
    resumo: "Listar documentos fiscais", descricao: "Por (updatedAt, id), com `next_cursor`. A nota que saiu da origem continua, com `removed: true`.",
  },
  {
    metodo: "get", caminho: "/api/v1/documentos-fiscais/{id}", operationId: "verDocumentoFiscal", tag: "Documentos fiscais", escopo: "documentos-fiscais:ler", soChave: true, status: 200, saida: saidaDoDocumentoFiscal,
    resumo: "Ver um documento fiscal",
  },
  {
    metodo: "get", caminho: "/api/v1/documentos-fiscais/{id}/xml", operationId: "baixarXmlDoDocumento", tag: "Documentos fiscais", escopo: "documentos-fiscais:ler", soChave: true, status: 200, arquivo: "application/xml",
    resumo: "Baixar o XML", descricao: "O XML guardado no motor do SPED. Quando `hasXml` é falso, responde 404 dizendo por quê.",
  },
  {
    metodo: "get", caminho: "/api/v1/arquivos", operationId: "listarArquivos", tag: "Arquivos", escopo: "arquivos:ler", soChave: true, status: 200, consulta: consultaDeArquivos, saida: pagina(saidaDoArquivo),
    resumo: "Listar arquivos", descricao: "Por (updatedAt, id), com `next_cursor`. O que foi para a lixeira continua, com `deletedAt`.",
  },
  {
    metodo: "get", caminho: "/api/v1/arquivos/{id}/conteudo", operationId: "baixarArquivo", tag: "Arquivos", escopo: "arquivos:ler", soChave: true, status: 200, arquivo: "application/octet-stream",
    resumo: "Baixar o conteúdo", descricao: "O arquivo como entrou, com o tipo no Content-Type. O da lixeira responde 404.",
  },
  {
    metodo: "get", caminho: "/api/v1/chamados", operationId: "listarChamados", tag: "Chamados", escopo: "chamados:ler", soChave: true, status: 200, consulta: consultaDeChamados, saida: pagina(saidaDoChamado),
    resumo: "Listar chamados", descricao: "Por (updatedAt, id), com `next_cursor`.",
  },
  {
    metodo: "get", caminho: "/api/v1/chamados/{id}", operationId: "verChamado", tag: "Chamados", escopo: "chamados:ler", soChave: true, status: 200, saida: saidaDoChamadoDetalhado,
    resumo: "Ver um chamado", descricao: "Com a descrição.",
  },
  // A escrita da fase 2 (08/12/2026, FUN-1217): só com a chave do escritório, com Idempotency-Key ou If-Match.
  {
    metodo: "post", caminho: "/api/v1/chamados", operationId: "abrirChamado", tag: "Chamados", escopo: "chamados:escrever", soChave: true, idempotente: true, status: 201, corpo: corpoDoChamadoNovo, saida: saidaDoChamadoDetalhado,
    resumo: "Abrir um chamado",
    descricao: "Como a tela Novo chamado: o chamado nasce em AGUARDANDO_TRIAGEM, e a triagem classifica depois. Com Idempotency-Key: repetir o mesmo pedido devolve o mesmo chamado.",
  },
  {
    metodo: "post", caminho: "/api/v1/chamados/{id}/comentarios", operationId: "comentarChamado", tag: "Chamados", escopo: "chamados:escrever", soChave: true, idempotente: true, status: 201, corpo: corpoDoComentario, saida: saidaDoComentario,
    resumo: "Comentar num chamado", descricao: "Com Idempotency-Key. O chamado de outro escritório responde 404.",
  },
  {
    metodo: "post", caminho: "/api/v1/arquivos", operationId: "enviarArquivo", tag: "Arquivos", escopo: "arquivos:escrever", soChave: true, idempotente: true, status: 201, multipart: true, saida: saidaDoArquivo,
    camposDoMultipart: { pasta: "O id da pasta de destino (de /api/v1/arquivos)." },
    resumo: "Enviar um arquivo", descricao: "Em multipart/form-data: o id da pasta em `pasta` e o arquivo em `arquivo`, um por chamada, até 100 MB (10 MB no escritório que guarda os Arquivos no disco do servidor; a recusa 413 diz o limite). Com Idempotency-Key.",
  },
  {
    metodo: "patch", caminho: "/api/v1/tarefas/{id}/situacao", operationId: "moverTarefa", tag: "Tarefas", escopo: "tarefas:escrever", soChave: true, ifMatch: true, status: 200, corpo: corpoDaSituacaoDaTarefa, saida: saidaDaTarefa,
    resumo: "Mudar a coluna de uma tarefa",
    descricao: "Com If-Match: o ETag da tarefa (o da leitura, ou o que volta no 412). Diferente do atual, 412 com o ETag de agora. A tarefa de uma solicitação ou de um processo não se move por aqui (409).",
  },
  // A leitura da fase 5 (08/12/2026, FUN-1220): só com a chave do escritório.
  {
    metodo: "get", caminho: "/api/v1/tarefas", operationId: "listarTarefas", tag: "Tarefas", escopo: "tarefas:ler", soChave: true, status: 200, consulta: consultaDeTarefas, saida: pagina(saidaDaTarefaLida),
    resumo: "Listar tarefas", descricao: "Por (updatedAt, id), com `next_cursor`. Inclui as subtarefas (`parentItemId`).",
  },
  {
    metodo: "get", caminho: "/api/v1/tarefas/{id}", operationId: "verTarefa", tag: "Tarefas", escopo: "tarefas:ler", soChave: true, status: 200, saida: saidaDaTarefaDetalhada,
    resumo: "Ver uma tarefa", descricao: "Com a descrição e o `ETag` no cabeçalho: o If-Match do PATCH da situação.",
  },
  {
    metodo: "get", caminho: "/api/v1/pendencias", operationId: "listarPendencias", tag: "Pendências", escopo: "pendencias:ler", soChave: true, status: 200, consulta: consultaDePendencias, saida: pagina(saidaDaPendencia),
    resumo: "Listar pendências ao cliente", descricao: "Por (updatedAt, id), com `next_cursor`.",
  },
  {
    metodo: "get", caminho: "/api/v1/pendencias/{id}", operationId: "verPendencia", tag: "Pendências", escopo: "pendencias:ler", soChave: true, status: 200, saida: saidaDaPendenciaDetalhada,
    resumo: "Ver uma pendência", descricao: "Com a descrição.",
  },
  {
    metodo: "get", caminho: "/api/v1/guias", operationId: "listarGuias", tag: "Guias", escopo: "guias:ler", soChave: true, status: 200, consulta: consultaDeGuias, saida: pagina(saidaDaGuia),
    resumo: "Listar guias", descricao: "Por (updatedAt, id), com `next_cursor`. O PDF sai em /api/v1/arquivos/{fileId}/conteudo, com arquivos:ler.",
  },
  {
    metodo: "get", caminho: "/api/v1/guias/{id}", operationId: "verGuia", tag: "Guias", escopo: "guias:ler", soChave: true, status: 200, saida: saidaDaGuia,
    resumo: "Ver uma guia",
  },
  {
    metodo: "get", caminho: "/api/v1/dp/colaboradores", operationId: "listarColaboradores", tag: "DP", escopo: "dp:ler", soChave: true, status: 200, consulta: consultaDeColaboradores, saida: pagina(saidaDoColaborador),
    resumo: "Listar colaboradores", descricao: "Os vínculos do DP — só quem tem contrato no DP (quem está \"Sem contrato\" não aparece) —, por (updatedAt, id). O desligado continua na lista, com `dismissalDate` e `employmentStatus: DESLIGADO`. O `updated_since` pega também a mudança na pessoa (nome, rescisão: `personUpdatedAt`). O CPF sai mascarado; inteiro, e com a data de nascimento, só com o escopo dados-pessoais:ler. Sem salário nem conta bancária.",
  },
  {
    metodo: "get", caminho: "/api/v1/dp/colaboradores/{id}", operationId: "verColaborador", tag: "DP", escopo: "dp:ler", soChave: true, status: 200, saida: saidaDoColaborador,
    resumo: "Ver um colaborador",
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
  "409": "A version enviada não é a atual (conflict), ou a Idempotency-Key já foi usada com outro pedido (idempotency_conflict).",
  "412": "O If-Match não é o ETag atual (precondition_failed): leia de novo e repita.",
  "428": "Falta o cabeçalho Idempotency-Key ou If-Match que a escrita pede (precondition_required).",
  "413": "O corpo passa do limite.",
  "422": "Campo inválido (validation_error); `details` diz qual.",
  "429": "Passou do limite por minuto da chave (rate_limited) ou da cota do dia do escritório (quota_exceeded). `Retry-After` diz em quantos segundos tentar de novo.",
  "500": "Falha do Connect. Cite o requestId ao pedir ajuda.",
  "503": "O serviço de que a resposta depende (o motor do SPED) não está ligado ou não respondeu (unavailable).",
};

const CABECALHOS_DO_LIMITE = {
  "RateLimit-Limit": { description: "Chamadas por minuto desta chave.", schema: { type: "integer" } },
  "RateLimit-Remaining": { description: "Quantas ainda cabem neste minuto.", schema: { type: "integer" } },
  "RateLimit-Reset": { description: "Em quantos segundos o minuto recomeça.", schema: { type: "integer" } },
};

function operacaoParaOpenApi(op: OperacaoDaApi) {
  const parametros: unknown[] = [];
  if (op.caminho.includes("{id}")) parametros.push({ name: "id", in: "path", required: true, description: ID.description, schema: { type: "string" } });
  if (op.consulta) parametros.push(...parametrosDaConsulta(op.consulta));
  if (op.idempotente) parametros.push({ name: "Idempotency-Key", in: "header", required: true, description: "Um valor único por pedido (um uuid serve), de 1 a 255 caracteres. Repetir com o mesmo valor e o mesmo corpo devolve a mesma resposta, sem gravar de novo, por 24 horas.", schema: { type: "string", maxLength: 255 } });
  if (op.ifMatch) parametros.push({ name: "If-Match", in: "header", required: true, description: "O ETag da tarefa lido antes. Diferente do atual, 412.", schema: { type: "string" } });
  const extras = op.camposDoMultipart ?? {};
  const corpo = op.multipart
    ? {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object", required: [...Object.keys(extras), "arquivo"],
              properties: {
                ...Object.fromEntries(Object.entries(extras).map(([k, d]) => [k, { type: "string", description: d }])),
                arquivo: { type: "string", contentMediaType: "application/octet-stream", description: "O arquivo (o limite está na descrição da operação)." },
              },
            },
          },
        },
      }
    : op.corpo
      ? { required: true, content: { "application/json": { schema: { ...esquema(z.object(op.corpo)), additionalProperties: false } } } }
      : undefined;
  const escrita = Boolean(op.corpo || op.multipart);
  const erros = op.escopo === "publica" ? ["500"] : Object.keys(RESPOSTAS_DE_ERRO).filter(c => escrita || !["400", "409", "413"].includes(c))
    .filter(c => op.soChave ? c !== "409" || escrita : !["429", "503"].includes(c)).filter(c => c !== "503" || op.arquivo === "application/xml")
    .filter(c => c !== "412" || op.ifMatch).filter(c => c !== "428" || op.idempotente || op.ifMatch);
  return {
    operationId: op.operationId,
    tags: [op.tag],
    summary: op.resumo,
    ...(op.descricao ? { description: op.descricao } : {}),
    ...(op.escopo === "publica" ? { security: [] } : op.soChave ? { security: [{ chaveDoEscritorio: [] }] } : op.escopo === null ? { security: [{ tokenPessoal: [] }, { chaveDoEscritorio: [] }] } : {}),
    ...(typeof op.escopo === "string" && op.escopo !== "publica" ? { "x-connect-scope": op.escopo } : {}),
    ...(parametros.length ? { parameters: parametros } : {}),
    ...(corpo ? { requestBody: corpo } : {}),
    responses: {
      [String(op.status)]: {
        description: op.status === 201 ? "Criado." : "Sucesso.",
        headers: {
          "X-Request-Id": { $ref: "#/components/headers/RequestId" }, ...(op.soChave ? CABECALHOS_DO_LIMITE : {}),
          ...(op.idempotente ? { "Idempotent-Replayed": { description: "\"true\" quando a resposta é a guardada de um pedido anterior com a mesma Idempotency-Key.", schema: { type: "string" } } } : {}),
          ...(op.ifMatch ? { ETag: { description: "A versão da tarefa agora: mande no If-Match da próxima mudança.", schema: { type: "string" } } } : {}),
        },
        content: op.arquivo
          ? { [op.arquivo]: { schema: { type: "string", contentMediaType: op.arquivo } } }
          : { "application/json": { schema: op.saida ? esquema(op.saida) : { type: "object" } } },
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
      description: "A API pública do Connect. Toda chamada leva `Authorization: Bearer <credencial>`: a chave do escritório (`c41k_…`) nas rotas de empresas, documentos fiscais, arquivos, chamados e tarefas, e o token pessoal (`c41_…`) no Controle interno e na Academia. Toda resposta traz `X-Request-Id`, e todo erro vem como `{ \"error\": { \"code\", \"message\", \"requestId\" } }`. Os dados são sempre os do escritório da credencial. As listas paginam por cursor (`limit` até 200, `next_cursor`) e aceitam `updated_since`. A escrita pede `Idempotency-Key` (POST) ou `If-Match` (PATCH).",
    },
    servers: [{ url: base }],
    security: [{ tokenPessoal: [] }],
    tags: [
      { name: "Credencial", description: "Conferir a credencial e o contrato." },
      { name: "Controle interno", description: "Bugs, melhorias, funcionalidades, testes e migrações da equipe Tech." },
      { name: "Academia", description: "O ranking mensal dos testes." },
      { name: "Empresas", description: "O cadastro das empresas do escritório. Chave do escritório." },
      { name: "Documentos fiscais", description: "As notas do acervo, com o XML. Chave do escritório." },
      { name: "Arquivos", description: "Os Arquivos das empresas e do escritório. Chave do escritório." },
      { name: "Chamados", description: "Os chamados. Chave do escritório." },
      { name: "Tarefas", description: "As tarefas dos Quadros. Chave do escritório." },
      { name: "Pendências", description: "Os pedidos de documento, informação e confirmação ao cliente. Chave do escritório." },
      { name: "Guias", description: "As guias emitidas. Chave do escritório." },
      { name: "DP", description: "Os colaboradores do DP, com o dado pessoal à parte (dados-pessoais:ler). Chave do escritório." },
    ],
    paths,
    components: {
      securitySchemes: {
        tokenPessoal: { type: "http", scheme: "bearer", description: "Token pessoal `c41_…`, criado em Controle interno › Conectar IA, com os escopos da rota." },
        chaveDoEscritorio: { type: "http", scheme: "bearer", description: "Chave do escritório `c41k_…` (`c41t_…` no teste), criada pelo administrador em Administração › Integrações › API, com os escopos da rota." },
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
