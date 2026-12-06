import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ErroApi } from "@/lib/api-v1/erros";
import type { AtorDoToken } from "@/lib/tokens-pessoais/servidor";
import type { Escopo } from "@/lib/tokens-pessoais/regras";
import { ID, entradaAnexarMcp, entradaAtualizar, entradaComentario, entradaCriar, entradaListar, entradaResumo, entradaSituacao } from "@/lib/tech-interno/contrato";
import {
  listarParaApi, verParaApi, opcoesParaApi, criarParaApi, atualizarParaApi, mudarSituacaoParaApi,
  comentarParaApi, anexarParaApi, arquivoDoBase64, resumoParaApi,
} from "@/lib/tech-interno/api";

// O servidor MCP do Connect (05/11/2026, decisão D2): as mesmas ações da API
// do Controle interno como ferramentas para a IA (Claude Code, Codex, Cursor).
// Cada chamada chega com o token pessoal; a ferramenta só aparece se o token
// tem o escopo dela, e age com o acesso de hoje da pessoa dona do token.

// 1.6.0 (25/11/2026, melhoria-818): o shortId passa a vir com a sigla do tipo, "FUN-816".
export const VERSAO_DO_SERVIDOR_MCP = "1.6.0";

const INSTRUCOES = `Servidor do Connect para o Controle interno da equipe Tech: o registro de bugs, melhorias, novas funcionalidades, testes e migrações dos sistemas.
Tudo o que você faz aqui fica no histórico do item e na Auditoria com o nome da pessoa dona do token.
Como trabalhar:
- Antes de criar, procure com listar_itens (campo q) se o item já existe; se existir, comente ou atualize em vez de duplicar.
- Para saber o que já foi feito, o que está em andamento e o que está planejado num dia, semana, mês ou ano, use resumo_do_periodo em vez de ler item por item.
- Para preencher sistema, responsável ou "veio de", consulte ver_opcoes: use a "key" do sistema em systemKey e o "id" da pessoa em assigneeId ("me" é a própria pessoa do token).
- Cada item tem um id curto (shortId): a sigla do tipo em três letras e o número, como "BUG-123", "MEL-45" ou "FUN-816" (BUG = bug, MEL = melhoria, FUN = nova funcionalidade, TES = teste, MIG = migração). É assim que a equipe cita o item; ele é aceito no lugar do id em toda ferramenta, sem diferença de maiúsculas, e o id curto antigo, por extenso ("melhoria-45"), também acha o item. O link do item (url) é o endereço curto: passe esse para as pessoas.
- Para alterar, leia o item com ver_item e envie a "version" que veio nele: se outra pessoa mudou o item nesse meio-tempo, a gravação é recusada (conflict) e você deve ler de novo.
- Ao concluir um item que mudou código, informe o PR (prUrl) e o commit (commitSha) da mudança em mudar_situacao ou atualizar_item.
- O critério de aceite (como testar e quando o item está aprovado) vai no campo acceptanceCriteria, não na descrição. Ao reescrevê-lo, mande o critério inteiro no lugar do anterior, que fica no histórico do item; a descrição continua com o contexto.
- Escreva título e descrição em português, como a equipe escreveria: o que acontece, onde, como reproduzir e o que se espera.`;

function resultado(dados: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(dados, null, 2) }] };
}
function falha(e: unknown): CallToolResult {
  if (e instanceof ErroApi) return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: { code: e.code, message: e.message } }) }] };
  console.error("[mcp] Falha na ferramenta", e instanceof Error ? e.name : "erro");
  return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: { code: "internal_error", message: "O Connect não conseguiu concluir a operação. Tente de novo em instantes." } }) }] };
}
const executar = async (fn: () => Promise<unknown>) => { try { return resultado(await fn()); } catch (e) { return falha(e); } };

export function criarServidorMcp(ator: AtorDoToken, base: string): McpServer {
  const server = new McpServer({ name: "connect", title: "Connect", version: VERSAO_DO_SERVIDOR_MCP }, { instructions: INSTRUCOES });
  const pode = (escopo: Escopo) => ator.escopos.includes(escopo);

  if (pode("controle-interno:ler")) {
    server.registerTool("listar_itens", {
      title: "Listar itens do Controle interno",
      description: "Lista os itens do Controle interno, 50 por página, do mais prioritário para o menos. Sem filtro de situação, traz só os em aberto (Pendente, Em andamento, Em validação). Use q para procurar pelo título ou pela descrição antes de criar um item novo.",
      inputSchema: entradaListar,
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, args => executar(() => listarParaApi(ator, args, base)));

    server.registerTool("ver_item", {
      title: "Ver um item",
      description: "Mostra um item com todos os campos — inclusive o critério de aceite (acceptanceCriteria), os pontos de \"Aprovado quando\" já conferidos, com quem conferiu (acceptanceChecks), os pontos de \"Antes de testar\" já marcados (preTestChecks) e o que o \"Conferir\" do PR conferiu sozinho: pr (mergeado), migration:<pasta> (aplicada) e no-ar (deliveryChecks) —, a version atual, os comentários, o histórico de alterações e os anexos.",
      inputSchema: { id: ID },
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, ({ id }) => executar(() => verParaApi(ator, id, base)));

    server.registerTool("resumo_do_periodo", {
      title: "Resumo do período",
      description: "O que foi concluído, o que está em andamento e o que está planejado no dia, na semana, no mês ou no ano, numa resposta só — da equipe toda ou de uma pessoa (assignee). Use para saber o que a equipe, ou alguém, já fez num período, em vez de ler o histórico item a item. Concluídos e cancelados contam pela data da mudança de situação; em andamento é a foto de agora; planejados são os pendentes que entraram no período ou vencem nele. Com assignee, só os itens de que a pessoa é responsável.",
      inputSchema: entradaResumo,
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, args => executar(() => resumoParaApi(ator, args, base)));

    server.registerTool("ver_opcoes", {
      title: "Ver as opções dos campos",
      description: "Os valores aceitos nos campos: tipos, situações, prioridades, tamanhos, os sistemas do Orquestrador (key para systemKey), as pessoas que podem ser responsáveis (id para assigneeId) e as entregas recentes (id ou shortId para originItemId).",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, () => executar(() => opcoesParaApi(ator)));
  }

  if (pode("controle-interno:escrever")) {
    server.registerTool("criar_item", {
      title: "Criar um item",
      description: "Cria um item no Controle interno (bug, melhoria, nova funcionalidade, teste ou migração) e devolve o item criado, com o id curto (shortId) e o link curto para abrir no Connect (url). Procure antes com listar_itens para não duplicar. O critério de aceite vai em acceptanceCriteria, não na descrição.",
      inputSchema: entradaCriar,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, args => executar(() => criarParaApi(ator, args, base)));

    server.registerTool("atualizar_item", {
      title: "Atualizar um item",
      description: "Altera os campos enviados de um item; os outros ficam como estão. Envie a version lida em ver_item. Cada alteração entra no histórico do item com o nome da pessoa dona do token. O critério de aceite vai em acceptanceCriteria, não na descrição.",
      inputSchema: { id: ID, ...entradaAtualizar },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, ({ id, ...campos }) => executar(() => atualizarParaApi(ator, id, campos, base)));

    server.registerTool("mudar_situacao", {
      title: "Mudar a situação",
      description: "Move o item de situação (ex.: de Pendente para Em andamento, ou para Concluído ao terminar). Ao concluir, informe o PR e o commit da mudança. Envie a version lida em ver_item.",
      inputSchema: { id: ID, ...entradaSituacao },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, ({ id, status, version, prUrl, commitSha }) => executar(() => mudarSituacaoParaApi(ator, id, { status, version, prUrl, commitSha }, base)));

    server.registerTool("comentar", {
      title: "Comentar num item",
      description: "Adiciona um comentário ao item: andamento, causa encontrada, o que foi feito, link do PR. Não muda a version do item.",
      inputSchema: { id: ID, ...entradaComentario },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, ({ id, body }) => executar(() => comentarParaApi(ator, id, { body })));

    server.registerTool("anexar", {
      title: "Anexar um arquivo",
      description: "Anexa um arquivo ao item (print de tela, PDF, planilha, log em texto), até 10 MB, com o conteúdo em base64. Os tipos aceitos são os mesmos dos Arquivos do Connect, conferidos pelos bytes.",
      inputSchema: entradaAnexarMcp,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, ({ id, fileName, contentBase64, mimeType }) => executar(() => anexarParaApi(ator, id, arquivoDoBase64(fileName, contentBase64, mimeType), base)));
  }
  return server;
}
