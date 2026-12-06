import { z } from "zod";

// O contrato de entrada do Controle interno pela API e pelo MCP (06/12/2026,
// FUN-1160): os campos, com a descrição que a IA lê nas ferramentas do MCP e
// que o TI lê no OpenAPI da /api/v1. Um lugar só, para as duas portas não
// descreverem o mesmo campo de dois jeitos. A validação de verdade continua
// em api.ts e no servidor: estes esquemas descrevem, não decidem.

export const TIPO = z.enum(["BUG", "IMPROVEMENT", "FEATURE", "TEST", "MIGRATION"]).describe("BUG = Bug; IMPROVEMENT = Melhoria (inclui redesign de tela); FEATURE = Nova funcionalidade; TEST = Teste; MIGRATION = Migração.");
export const SITUACAO = z.enum(["PENDING", "IN_PROGRESS", "VALIDATION", "DONE", "CANCELED"]).describe("PENDING = Pendente; IN_PROGRESS = Em andamento; VALIDATION = Em validação; DONE = Concluído; CANCELED = Cancelado.");
export const PRIORIDADE = z.number().int().min(0).max(3).describe("0 = Baixa, 1 = Média (padrão), 2 = Alta, 3 = Urgente.");
export const ID = z.string().describe("O id do item: o curto (shortId, ex.: \"FUN-816\" ou \"BUG-123\", sem diferença de maiúsculas) ou o UUID (id), como vieram de listar_itens ou ver_item. O número é o que vale: o prefixo de um tipo anterior do item e o id curto antigo, por extenso (\"funcionalidade-816\"), também acham o item.");
export const VERSAO = z.number().int().min(0).describe("A version do item lida em ver_item. Recomendado: protege contra gravar por cima de outra pessoa. Sem ela, vale a versão atual.");

export const entregaNoCodigo = {
  prUrl: z.string().max(500).nullable().optional().describe("O endereço do PR da mudança (https://github.com/...). Informe ao concluir. null limpa."),
  commitSha: z.string().max(64).nullable().optional().describe("O hash do commit da mudança (7 a 40 caracteres hexadecimais). Informe ao concluir. null limpa."),
};
export const camposEditaveis = {
  description: z.string().max(10000).nullable().optional().describe("Descrição em texto: o que acontece, onde, passos para reproduzir, o esperado. O critério de aceite não vai aqui: vai em acceptanceCriteria. null limpa."),
  acceptanceCriteria: z.string().max(10000).nullable().optional().describe(
    "O critério de aceite, em campo próprio (não na descrição): o que se confere para dar o item por aprovado. A tela mostra numa seção à parte, com os passos numerados e cada linha de \"Aprovado quando\" como um ponto para marcar. "
    + "Formato, um rótulo por linha: \"CRITÉRIO DE ACEITE (dd/mm/aaaa)\" (opcional, a data em que foi escrito); \"Mudança: …\" (PR, se tem migration); \"Termos: …\" (opcional); \"Antes de testar: …\"; \"Onde testar: …\"; "
    + "\"Passos:\" e, nas linhas seguintes, \"1. …\", \"2. …\"; \"Aprovado quando:\" e, nas linhas seguintes, \"- …\"; \"Observação: …\" (opcional). "
    + "Sem repetir (melhoria-826): os Passos dizem só o que fazer, sem o resultado; o \"Aprovado quando\" diz só o resultado que se confere, sem refazer o passo. Quando os pontos já dizem onde e o que olhar, deixe os Passos de fora. "
    + "Ao reescrever, mande o critério inteiro: o anterior fica no histórico do item, e as marcas dos pontos reescritos deixam de valer. null limpa."),
  priority: PRIORIDADE.optional(),
  systemKey: z.string().max(191).nullable().optional().describe("A key de um sistema do Orquestrador, de ver_opcoes (ex.: \"robo:...\", \"site:...\", \"app:...\"). null = sem sistema."),
  systemMode: z.enum(["NONE", "EXISTING", "NEW"]).optional().describe("NONE = sem sistema; EXISTING = um sistema do Orquestrador (use systemKey); NEW = um sistema que ainda não existe. Opcional: mandar systemKey já basta."),
  assigneeId: z.string().max(191).nullable().optional().describe("O id de uma pessoa de ver_opcoes, ou \"me\" para a pessoa dona do token. null = sem responsável."),
  dueDate: z.string().nullable().optional().describe("Prazo no formato AAAA-MM-DD. null limpa."),
  size: z.enum(["P", "M", "G"]).nullable().optional().describe("Tamanho combinado: P, M ou G. Só quem coordena a Tech define, e só enquanto o item está Pendente."),
  ...entregaNoCodigo,
  originItemId: z.string().max(191).nullable().optional().describe("\"Veio de\": o id ou o id curto (ex.: \"MEL-45\") de uma entrega concluída (ver recentDeliveries em ver_opcoes), quando o item nasce dela — por exemplo, um bug de algo já entregue."),
};

/** `listar_itens` e os parâmetros de `GET /api/v1/controle-interno`. */
export const entradaListar = {
  status: z.enum(["PENDING", "IN_PROGRESS", "VALIDATION", "DONE", "CANCELED", "OPEN", "ALL"]).optional().describe("Situação. OPEN (padrão) = em aberto; ALL = todas."),
  type: TIPO.optional(),
  priority: PRIORIDADE.optional(),
  system: z.string().max(191).optional().describe("A key de um sistema (de ver_opcoes), NONE (sem sistema) ou NEW (sistema novo)."),
  assignee: z.string().max(191).optional().describe("O id de uma pessoa, \"me\" (a dona do token) ou \"none\" (sem responsável)."),
  q: z.string().max(200).optional().describe("Busca no título, na descrição e no critério de aceite; um id curto (\"BUG-123\", \"fun-816\" ou o antigo \"melhoria-45\") acha também o item desse número."),
  overdue: z.boolean().optional().describe("true = só os em aberto com prazo vencido."),
  page: z.number().int().min(1).optional().describe("Página, a partir de 1."),
};
/** `resumo_do_periodo` e os parâmetros de `GET /api/v1/controle-interno/resumo`. */
export const entradaResumo = {
  period: z.enum(["day", "week", "month", "year"]).optional().describe("day, week (segunda a domingo; padrão), month ou year."),
  date: z.string().optional().describe("Uma data dentro do período, AAAA-MM-DD. Padrão: hoje, em São Paulo."),
  assignee: z.string().max(191).optional().describe("Só os itens desta pessoa: o id de ver_opcoes (people) ou \"me\" para a pessoa dona do token. Sem ele, a equipe toda."),
};
/** `criar_item` e o corpo de `POST /api/v1/controle-interno`. */
export const entradaCriar = {
  title: z.string().min(1).max(200).describe("Título curto e específico, em português."),
  type: TIPO,
  status: SITUACAO.optional().describe("Situação inicial. Padrão: PENDING."),
  ...camposEditaveis,
};
/** `atualizar_item` sem o id, que na API vai no caminho: o corpo de `PATCH /api/v1/controle-interno/{id}`. */
export const entradaAtualizar = {
  version: VERSAO.optional(),
  title: z.string().min(1).max(200).optional(), type: TIPO.optional(), status: SITUACAO.optional(),
  ...camposEditaveis,
};
/** `mudar_situacao` sem o id: o corpo de `POST /api/v1/controle-interno/{id}/situacao`. */
export const entradaSituacao = { status: SITUACAO, version: VERSAO.optional(), ...entregaNoCodigo };
/** `comentar` sem o id: o corpo de `POST /api/v1/controle-interno/{id}/comentarios`. */
export const entradaComentario = { body: z.string().min(1).max(5000).describe("O texto do comentário, até 5.000 caracteres.") };
/** `anexar` pelo MCP (base64). Na API o arquivo vai em multipart, no campo `arquivo`. */
export const entradaAnexarMcp = {
  id: ID,
  fileName: z.string().min(1).max(255).describe("Nome do arquivo com a extensão, ex.: erro-na-tela.png."),
  contentBase64: z.string().min(1).describe("O conteúdo do arquivo em base64."),
  mimeType: z.string().max(120).optional().describe("Tipo do arquivo, ex.: image/png. Opcional: o Connect confere pelos bytes."),
};
