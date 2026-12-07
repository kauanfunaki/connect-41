// Casos escritos à mão da bateria de isolamento (TES-1028): além do genérico,
// para a entrada que recebe o id de um jeito que os nomes não dizem, ou que
// teve vazamento corrigido e precisa do pedido exato que o reproduzia.
//
// Cada caso dá uma ou mais variantes: o pedido (para não contar eco do id como
// vazamento) e a chamada, com o módulo já carregado e a sessão do escritório A.

import type { IdsPorModelo } from "./chamadas";

export interface Variante {
  nome: string;
  pedido: unknown[];
  chamar: (mod: Record<string, unknown>) => unknown;
}

/** O que o caso recebe além dos ids: os tokens das integrações do escritório A (fixture.ts). */
export interface ContextoDoCaso {
  tokenPessoal: string;
  tokenDoOps: string;
  /** A chave de API do escritório A (`c41k_…`, 07/12/2026, FUN-1161), com todos os escopos de leitura. */
  chaveDoEscritorio: string;
}

export interface CasoExplicito {
  variantes: (idsDoB: IdsPorModelo, idsDoA: IdsPorModelo, ctx: ContextoDoCaso) => Variante[];
  /**
   * Por que o id do B não chega ao banco nem com o pedido certo (TES-1117): a
   * conferência é em memória (ex.: o responsável procurado na lista dos
   * responsáveis do escritório). O caso continua valendo para a escrita; a
   * entrada sai da lista do alcance.
   */
  semAlcance?: string;
}

const form = (campos: Record<string, string | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v !== undefined) f.set(k, v);
  return f;
};
const fn = (mod: Record<string, unknown>, nome: string) => mod[nome] as (...a: unknown[]) => unknown;


const pdf = () => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a])], "teste.pdf", { type: "application/pdf" });
const g = (ids: IdsPorModelo, modelo: string) => ids.get(modelo) ?? `sem-${modelo}`;

/** A rota de imagem pedida com o arquivo do registro do outro escritório (o dono é o nome do arquivo). */
function imagemDoOutro(modelo: string): CasoExplicito {
  return {
    variantes: (b) => {
      const filename = `${g(b, modelo)}.png`;
      return [{
        nome: `imagem de ${modelo} do outro`,
        pedido: [g(b, modelo)],
        chamar: async (mod) => {
          const { NextRequest } = await import("next/server");
          return fn(mod, "GET")(new NextRequest(`http://localhost:3000/api/x/${filename}`), { params: Promise.resolve({ filename }) });
        },
      }];
    },
  };
}

/** Uma Server Action com os argumentos dados. */
function action(nome: string, rotulo: string, args: (b: IdsPorModelo, a: IdsPorModelo) => unknown[]): CasoExplicito["variantes"] {
  return (b, a) => {
    const pedido = args(b, a);
    return [{ nome: rotulo, pedido, chamar: (mod) => fn(mod, nome)(...pedido) }];
  };
}

/**
 * Uma rota da API com o token do escritório A no cabeçalho (TES-1117): a chamada
 * que a integração faz. `corpo` em objeto vai como JSON; em FormData, multipart.
 */
function rotaComToken(metodo: string, caminho: string, token: string, params: Record<string, string>, corpo?: Record<string, unknown> | FormData) {
  return async (mod: Record<string, unknown>) => {
    const { NextRequest } = await import("next/server");
    const headers = new Headers({ authorization: `Bearer ${token}` });
    let body: BodyInit | undefined;
    if (corpo instanceof FormData) body = corpo;
    else if (corpo) {
      headers.set("content-type", "application/json");
      body = JSON.stringify(corpo);
    }
    return fn(mod, metodo)(new NextRequest(`http://localhost:3000${caminho}`, { method: metodo, headers, body }), { params: Promise.resolve(params) });
  };
}

/** Uma chamada da API v1 do Controle interno, com o token pessoal do administrador do A. */
function apiV1(metodo: string, rotulo: string, montar: (b: IdsPorModelo, a: IdsPorModelo) => { id?: string; corpo?: Record<string, unknown> | FormData; pedido: unknown[] }): CasoExplicito["variantes"] {
  return (b, a, ctx) => {
    const { id, corpo, pedido } = montar(b, a);
    const params: Record<string, string> = id ? { id } : {};
    return [{ nome: rotulo, pedido, chamar: rotaComToken(metodo, `/api/v1/controle-interno${id ? `/${id}` : ""}`, ctx.tokenPessoal, params, corpo) }];
  };
}

/** Uma rota de robô, com a credencial do Ops do A: o id do B vai no caminho (`id`). */
function rotaDeRobo(metodo: string, rotulo: string, modelo: string, caminho: (id: string) => string, extras: (id: string) => Record<string, string>, corpo?: (b: IdsPorModelo) => Record<string, unknown>, bruto?: { tipo: string; bytes: Uint8Array<ArrayBuffer> }): CasoExplicito["variantes"] {
  return (b, _a, ctx) => {
    const id = g(b, modelo);
    const params = { id, ...extras(id) };
    if (!bruto) return [{ nome: rotulo, pedido: [id], chamar: rotaComToken(metodo, caminho(id), ctx.tokenDoOps, params, corpo?.(b)) }];
    return [{
      nome: rotulo,
      pedido: [id],
      chamar: async (mod) => {
        const { NextRequest } = await import("next/server");
        const headers = new Headers({ authorization: `Bearer ${ctx.tokenDoOps}`, "content-type": bruto.tipo, "content-length": String(bruto.bytes.length) });
        return fn(mod, metodo)(new NextRequest(`http://localhost:3000${caminho(id)}`, { method: metodo, headers, body: bruto.bytes }), { params: Promise.resolve(params) });
      },
    }];
  };
}

/**
 * Uma rota da leitura da onda 1 com a chave do escritório A (07/12/2026,
 * FUN-1161): o id do B no caminho (`id`) ou na consulta. O registro do B não é
 * achado, e a lista filtrada pelo id do B volta vazia.
 */
function rotaDaChave(rotulo: string, modelo: string, caminho: (id: string) => string, comId = true): CasoExplicito["variantes"] {
  return (b, _a, ctx) => {
    const id = g(b, modelo);
    return [{ nome: rotulo, pedido: [id], chamar: rotaComToken("GET", caminho(id), ctx.chaveDoEscritorio, comId ? { id } : {}) }];
  };
}

/** O slug da automação de teste que a bateria cria nos dois escritórios (fixture.ts). */
export const SLUG_DA_BATERIA = "bateria_isolamento";
const SLUG = SLUG_DA_BATERIA;
const tarefaDoRobo = (resto: string) => (id: string) => `/api/ops/watchers/${SLUG}/tarefas/${id}${resto}`;
const comSlug = () => ({ slug: SLUG });
const varredura = (resto: string) => (id: string) => `/api/audit/robot/jobs/${id}${resto}`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

/** Uma rota do Ops Center com a sessão do A (as telas chamam assim). */
function rotaDaSessao(metodo: string, caminho: string, params: Record<string, string>, corpo?: Record<string, unknown>) {
  return async (mod: Record<string, unknown>) => {
    const { NextRequest } = await import("next/server");
    const { headers } = await import("next/headers");
    const h = new Headers(await headers());
    let body: string | undefined;
    if (corpo) {
      h.set("content-type", "application/json");
      body = JSON.stringify(corpo);
    }
    return fn(mod, metodo)(new NextRequest(`http://localhost:3000${caminho}`, { method: metodo, headers: h, body }), { params: Promise.resolve(params) });
  };
}

/** Os casos de uma rota do Ops Center: cada um com o pedido (os ids do B) e a chamada. */
function opsCenter(metodo: string, montar: (b: IdsPorModelo, a: IdsPorModelo) => { rotulo: string; caminho: string; params?: Record<string, string>; corpo?: Record<string, unknown>; pedido: unknown[] }[]): CasoExplicito["variantes"] {
  return (b, a) => montar(b, a).map((m) => ({ nome: m.rotulo, pedido: m.pedido, chamar: rotaDaSessao(metodo, m.caminho, m.params ?? {}, m.corpo) }));
}

const RESPONSAVEL_EM_MEMORIA = "o responsável é conferido na lista dos responsáveis do escritório (responsaveisOps), em memória";

const anexoDoTeste = () => {
  const f = new FormData();
  f.set("arquivo", pdf());
  return f;
};

/** Os dados de uma vaga, com a empresa, o cargo e o responsável do outro escritório. */
const vagaDoOutro = (b: IdsPorModelo, id?: string) =>
  form({ id, title: "Vaga de teste", sectorCode: "recrutamento", quantity: "1", contractType: "CLT", workMode: "PRESENCIAL", companyId: g(b, "Company"), cargoId: g(b, "Cargo"), responsibleUserId: g(b, "User") });

const pessoaDoOutro = (b: IdsPorModelo, id?: string) =>
  form({ id, name: "Pessoa de teste", currentCompanyId: g(b, "Company"), cargoId: g(b, "Cargo"), departmentId: g(b, "Department") });

export const CASOS_EXPLICITOS: Record<string, CasoExplicito> = {
  // Anexo de documento: a entidade (empresa, cartão) vem do formulário.
  "src/app/api/documents/route.ts#POST": {
    variantes: (b) =>
      (["COMPANY", "PERSON", "PIPELINE_ITEM"] as const).map((tipo) => {
        const modelo = tipo === "COMPANY" ? "Company" : tipo === "PERSON" ? "Person" : "PipelineItem";
        const corpo = new FormData();
        corpo.set("file", pdf());
        corpo.set("entityType", tipo);
        corpo.set("entityId", g(b, modelo));
        corpo.set("category", "OUTRO");
        return {
          nome: `documento em ${tipo} do outro`,
          pedido: [g(b, modelo)],
          chamar: async (mod) => {
            const { NextRequest } = await import("next/server");
            const { headers } = await import("next/headers");
            const req = new NextRequest("http://localhost:3000/api/documents", { method: "POST", headers: new Headers(await headers()), body: corpo });
            return fn(mod, "POST")(req);
          },
        };
      }),
  },
  "src/app/(app)/pessoas/actions.ts#criarPessoa": { variantes: action("criarPessoa", "empresa, cargo e departamento do outro", (b) => [undefined, pessoaDoOutro(b)]) },
  "src/app/(app)/pessoas/actions.ts#atualizarPessoa": { variantes: action("atualizarPessoa", "empresa, cargo e departamento do outro", (b, a) => [undefined, pessoaDoOutro(b, g(a, "Person"))]) },
  "src/app/(app)/pessoas/[id]/beneficios/actions.ts#vincularBeneficio": {
    variantes: action("vincularBeneficio", "benefício do outro", (b, a) => [g(a, "Person"), undefined, form({ benefitId: g(b, "BenefitCatalog"), startDate: "2026-12-01" })]),
  },
  "src/app/(app)/pessoas/[id]/escala/actions.ts#criarEscala": {
    variantes: action("criarEscala", "turno do outro", (b, a) => [g(a, "Person"), undefined, form({ date: "2026-12-01", shiftId: g(b, "WorkShift"), status: "TRABALHO" })]),
  },
  "src/app/(app)/pessoas/[id]/salario/actions.ts#registrarReajuste": {
    variantes: action("registrarReajuste", "cargo do outro", (b, a) => [g(a, "Person"), undefined, form({ newSalary: "3000", effectiveDate: "2026-12-01", reason: "PROMOCAO", cargoId: g(b, "Cargo") })]),
  },
  "src/app/(app)/vagas/actions.ts#criarVaga": { variantes: action("criarVaga", "empresa, cargo e responsável do outro", (b) => [undefined, vagaDoOutro(b)]) },
  "src/app/(app)/vagas/actions.ts#atualizarVaga": { variantes: action("atualizarVaga", "empresa, cargo e responsável do outro", (b, a) => [undefined, vagaDoOutro(b, g(a, "Vaga"))]) },
  "src/app/(app)/treinamentos/[id]/turmas/[classId]/actions.ts#adicionarParticipante": {
    variantes: action("adicionarParticipante", "pessoa do outro na turma", (b, a) => [g(a, "Training"), g(a, "TrainingClass"), undefined, form({ personId: g(b, "Person") })]),
  },
  "src/app/(app)/empresas/[id]/folha/[competencyId]/actions.ts#lancarEvento": {
    variantes: action("lancarEvento", "pessoa do outro na folha", (b, a) => [g(a, "Company"), g(a, "PayrollCompetency"), undefined, form({ personId: g(b, "Person"), grossSalary: "1000" })]),
  },
  "src/app/(app)/admin/usuarios/actions.ts#alternarAtivoEmMassa": { variantes: action("alternarAtivoEmMassa", "desativar usuário do outro", (b) => [[g(b, "User")], false]) },
  "src/app/(app)/apoio/senhas/actions.ts#criarCredencial": {
    variantes: action("criarCredencial", "senha na empresa do outro", (b) => ["bpo", undefined, form({ title: "Acesso de teste", password: "valor-de-teste", companyId: g(b, "Company") })]),
  },
  "src/app/(app)/apoio/senhas/actions.ts#atualizarCredencial": {
    variantes: action("atualizarCredencial", "senha na empresa do outro", (b, a) => [g(a, "BpoCredential"), undefined, form({ title: "Acesso de teste", password: "valor-de-teste", companyId: g(b, "Company") })]),
  },
  "src/app/(app)/kanban/actions.ts#criarItem": {
    variantes: action("criarItem", "etiqueta, responsável e empresa do outro", (b, a) => {
      const f = form({ pipelineId: g(a, "Pipeline"), title: "Tarefa de teste", entityType: "COMPANY", entityId: g(b, "Company") });
      f.append("tags", g(b, "Tag"));
      f.append("assignees", g(b, "User"));
      return [undefined, f];
    }),
  },
  "src/app/(app)/kanban/actions.ts#moverItem": { variantes: action("moverItem", "cartão do A para etapa do outro", (b, a) => [g(a, "PipelineItem"), g(b, "PipelineStage")]) },
  "src/app/(app)/kanban/actions.ts#adicionarNota": {
    variantes: action("adicionarNota", "nota no cartão do outro", (b, a) => [g(a, "Pipeline"), g(b, "PipelineItem"), undefined, form({ content: "Nota de teste" })]),
  },
  // Foto e logo servidas pelo nome do arquivo (<id>.png): o do outro escritório dá 404 (BUG-1101).
  "src/app/api/avatars/[filename]/route.ts#GET": imagemDoOutro("User"),
  "src/app/api/company-logos/[filename]/route.ts#GET": imagemDoOutro("Company"),
  "src/app/(app)/transferencias/actions.ts#registrarVisualizacao": { variantes: action("registrarVisualizacao", "visualização na transferência do outro", (b) => [g(b, "Handoff")]) },
  // Portal (TES-1117): o aceite com nome e consentimento válidos, para a validação
  // não parar antes de procurar o documento; o do outro escritório não é achado.
  // API v1 e MCP do Controle interno (TES-1117): com o token pessoal do A, o item do
  // B não é achado, e o responsável e a entrega de origem do B não são gravados no A.
  "src/app/api/v1/controle-interno/route.ts#GET": {
    variantes: (b, _a, ctx) => [{ nome: "lista filtrada pelo responsável do outro", pedido: [g(b, "User")], chamar: rotaComToken("GET", `/api/v1/controle-interno?assignee=${g(b, "User")}&status=ALL`, ctx.tokenPessoal, {}) }],
  },
  "src/app/api/v1/controle-interno/resumo/route.ts#GET": {
    variantes: (b, _a, ctx) => [{ nome: "resumo filtrado pelo responsável do outro", pedido: [g(b, "User")], chamar: rotaComToken("GET", `/api/v1/controle-interno/resumo?assignee=${g(b, "User")}`, ctx.tokenPessoal, {}) }],
  },
  "src/app/api/v1/controle-interno/route.ts#POST": {
    variantes: apiV1("POST", "item com responsável e origem do outro", (b) => {
      const corpo = { title: "Item de teste", type: "BUG", assigneeId: g(b, "User"), originItemId: g(b, "TechInternalItem") };
      return { corpo, pedido: [corpo] };
    }),
  },
  "src/app/api/v1/controle-interno/[id]/route.ts#PATCH": {
    variantes: (b, a, ctx) => [
      ...apiV1("PATCH", "responsável e origem do outro no item do A", (b2, a2) => {
        const corpo = { assigneeId: g(b2, "User"), originItemId: g(b2, "TechInternalItem") };
        return { id: g(a2, "TechInternalItem"), corpo, pedido: [corpo] };
      })(b, a, ctx),
      ...apiV1("PATCH", "editar o item do outro", (b2) => ({ id: g(b2, "TechInternalItem"), corpo: { title: "Título de teste" }, pedido: [g(b2, "TechInternalItem")] }))(b, a, ctx),
    ],
  },
  "src/app/api/v1/controle-interno/[id]/situacao/route.ts#POST": {
    variantes: apiV1("POST", "situação do item do outro", (b) => ({ id: g(b, "TechInternalItem"), corpo: { status: "IN_PROGRESS" }, pedido: [g(b, "TechInternalItem")] })),
  },
  "src/app/api/v1/controle-interno/[id]/comentarios/route.ts#POST": {
    variantes: apiV1("POST", "comentário no item do outro", (b) => ({ id: g(b, "TechInternalItem"), corpo: { body: "Comentário de teste" }, pedido: [g(b, "TechInternalItem")] })),
  },
  "src/app/api/v1/controle-interno/[id]/anexos/route.ts#POST": {
    variantes: apiV1("POST", "anexo no item do outro", (b) => ({ id: g(b, "TechInternalItem"), corpo: anexoDoTeste(), pedido: [g(b, "TechInternalItem")] })),
  },
  // A leitura da onda 1 com a chave do escritório (07/12/2026, FUN-1161).
  "src/app/api/v1/empresas/[id]/route.ts#GET": { variantes: rotaDaChave("empresa do outro", "Company", (id) => `/api/v1/empresas/${id}`) },
  "src/app/api/v1/documentos-fiscais/route.ts#GET": {
    variantes: rotaDaChave("notas filtradas pela empresa do outro", "Company", (id) => `/api/v1/documentos-fiscais?empresa=${id}&sentido=saida`, false),
  },
  "src/app/api/v1/documentos-fiscais/[id]/route.ts#GET": { variantes: rotaDaChave("nota do outro", "FiscalDocument", (id) => `/api/v1/documentos-fiscais/${id}`) },
  "src/app/api/v1/documentos-fiscais/[id]/xml/route.ts#GET": { variantes: rotaDaChave("XML da nota do outro", "FiscalDocument", (id) => `/api/v1/documentos-fiscais/${id}/xml`) },
  "src/app/api/v1/arquivos/route.ts#GET": {
    variantes: (b, a, ctx) => [
      ...rotaDaChave("arquivos filtrados pela empresa do outro", "Company", (id) => `/api/v1/arquivos?empresa=${id}`, false)(b, a, ctx),
      ...rotaDaChave("arquivos filtrados pela pasta do outro", "DriveFolder", (id) => `/api/v1/arquivos?pasta=${id}`, false)(b, a, ctx),
    ],
  },
  "src/app/api/v1/arquivos/[id]/conteudo/route.ts#GET": { variantes: rotaDaChave("conteúdo do arquivo do outro", "DriveFile", (id) => `/api/v1/arquivos/${id}/conteudo`) },
  "src/app/api/v1/chamados/[id]/route.ts#GET": { variantes: rotaDaChave("chamado do outro", "HelpdeskTicket", (id) => `/api/v1/chamados/${id}`) },
  // A tela das chaves: trocar e revogar a chave do outro escritório não acham a chave.
  "src/app/(app)/admin/integracoes/api/actions.ts#trocarChaveAction": { variantes: action("trocarChaveAction", "troca da chave do outro", (b) => [g(b, "ApiKey"), 7]) },
  "src/app/(app)/admin/integracoes/api/actions.ts#revogarChaveAction": { variantes: action("revogarChaveAction", "revogação da chave do outro", (b) => [g(b, "ApiKey")]) },
  "src/app/api/mcp/route.ts#POST": {
    variantes: (b, _a, ctx) => {
      const item = g(b, "TechInternalItem");
      const ferramentas: [string, Record<string, unknown>][] = [
        ["ver_item", { id: item }],
        ["comentar", { id: item, body: "Comentário de teste" }],
        ["mudar_situacao", { id: item, status: "IN_PROGRESS" }],
        ["atualizar_item", { id: item, title: "Título de teste" }],
        ["criar_item", { title: "Item de teste", type: "BUG", assigneeId: g(b, "User") }],
      ];
      return ferramentas.map(([nome, args], i) => ({
        nome: `MCP ${nome} com o item ou a pessoa do outro`,
        pedido: [args],
        chamar: async (mod: Record<string, unknown>) => {
          const { NextRequest } = await import("next/server");
          const headers = new Headers({ authorization: `Bearer ${ctx.tokenPessoal}`, "content-type": "application/json", accept: "application/json, text/event-stream" });
          const body = JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: "tools/call", params: { name: nome, arguments: args } });
          return fn(mod, "POST")(new NextRequest("http://localhost:3000/api/mcp", { method: "POST", headers, body }));
        },
      }));
    },
  },
  // Robôs (TES-1117): com a credencial do Ops do A, a tarefa e a varredura do B não
  // são achadas; o robô do A não devolve, não pede ajuda nem conclui o que é do B.
  "src/app/api/ops/watchers/[slug]/tarefas/[id]/route.ts#POST": {
    variantes: rotaDeRobo("POST", "devolver a tarefa do outro", "RobotTask", tarefaDoRobo(""), comSlug, () => ({ ok: false, motivo: "Teste de isolamento", recuperavel: true })),
  },
  "src/app/api/ops/watchers/[slug]/tarefas/[id]/assistencia/route.ts#POST": {
    variantes: rotaDeRobo("POST", "pedir ajuda na tarefa do outro", "RobotTask", tarefaDoRobo("/assistencia"), comSlug, () => ({ motivo: "captcha" })),
  },
  "src/app/api/ops/watchers/[slug]/tarefas/[id]/assistencia/fim/route.ts#POST": {
    variantes: rotaDeRobo("POST", "encerrar a ajuda na tarefa do outro", "RobotTask", tarefaDoRobo("/assistencia/fim"), comSlug, () => ({ resultado: "desistiu" })),
  },
  "src/app/api/ops/watchers/[slug]/tarefas/[id]/pacote/route.ts#GET": {
    variantes: rotaDeRobo("GET", "pacote da tarefa do outro", "RobotTask", tarefaDoRobo("/pacote"), comSlug),
  },
  "src/app/api/ops/watchers/[slug]/tarefas/[id]/partes/[n]/route.ts#PUT": {
    variantes: rotaDeRobo("PUT", "parte do arquivo na tarefa do outro", "RobotTask", tarefaDoRobo("/partes/1"), () => ({ slug: SLUG, n: "1" }), undefined, { tipo: "application/octet-stream", bytes: new Uint8Array([1, 2, 3, 4]) }),
  },
  "src/app/api/ops/watchers/[slug]/tarefas/[id]/tela/route.ts#PUT": {
    variantes: rotaDeRobo("PUT", "quadro da tela na tarefa do outro", "RobotTask", tarefaDoRobo("/tela"), comSlug, undefined, { tipo: "image/png", bytes: PNG }),
  },
  "src/app/api/robo/assistencia/[id]/clique/route.ts#POST": {
    variantes: (b) => {
      const id = g(b, "RobotTask");
      return [{
        nome: "clique na tarefa do outro",
        pedido: [id],
        chamar: async (mod) => {
          const { NextRequest } = await import("next/server");
          const { headers } = await import("next/headers");
          const h = new Headers(await headers());
          h.set("content-type", "application/json");
          return fn(mod, "POST")(new NextRequest(`http://localhost:3000/api/robo/assistencia/${id}/clique`, { method: "POST", headers: h, body: JSON.stringify({ x: 0.5, y: 0.5 }) }), { params: Promise.resolve({ id }) });
        },
      }];
    },
  },
  "src/app/api/audit/robot/jobs/[id]/fail/route.ts#POST": {
    variantes: rotaDeRobo("POST", "falha na varredura do outro", "HonorarioSyncJob", varredura("/fail"), () => ({}), () => ({ erro: "Teste de isolamento" })),
  },
  "src/app/api/audit/robot/jobs/[id]/finish/route.ts#POST": {
    variantes: rotaDeRobo("POST", "concluir a varredura do outro", "HonorarioSyncJob", varredura("/finish"), () => ({}), () => ({ totais: { pastas: 0, arquivos: 0 } })),
  },
  "src/app/api/audit/robot/jobs/[id]/folders/route.ts#POST": {
    variantes: rotaDeRobo("POST", "lote de pastas na varredura do outro", "HonorarioSyncJob", varredura("/folders"), () => ({}), () => ({ pastas: [{ nomePasta: "Pasta de teste", subpastasContrato: [], arquivos: [] }] })),
  },
  // Ops Center (TES-1117): o responsável, o chamado, o site, o app e a chave do B.
  "src/app/api/ops/apps/route.ts#POST": {
    semAlcance: RESPONSAVEL_EM_MEMORIA,
    variantes: opsCenter("POST", (b) => [{ rotulo: "app com responsável do outro", caminho: "/api/ops/apps", corpo: { name: "App de teste", ownerId: g(b, "User") }, pedido: [g(b, "User")] }]),
  },
  "src/app/api/ops/apps/[id]/route.ts#PATCH": {
    variantes: opsCenter("PATCH", (b, a) => [
      { rotulo: "responsável do outro no app do A", caminho: `/api/ops/apps/${g(a, "OpsApp")}`, params: { id: g(a, "OpsApp") }, corpo: { name: "App de teste", ownerId: g(b, "User"), version: 0 }, pedido: [g(b, "User")] },
      { rotulo: "editar o app do outro", caminho: `/api/ops/apps/${g(b, "OpsApp")}`, params: { id: g(b, "OpsApp") }, corpo: { name: "App de teste", version: 0 }, pedido: [g(b, "OpsApp")] },
    ]),
  },
  "src/app/api/ops/sites/route.ts#POST": {
    semAlcance: RESPONSAVEL_EM_MEMORIA,
    variantes: opsCenter("POST", (b) => [{ rotulo: "site com responsável do outro", caminho: "/api/ops/sites", corpo: { name: "Site de teste", url: "https://exemplo.com.br", ownerId: g(b, "User") }, pedido: [g(b, "User")] }]),
  },
  "src/app/api/ops/sites/[id]/route.ts#PATCH": {
    variantes: opsCenter("PATCH", (b, a) => [
      { rotulo: "responsável do outro no site do A", caminho: `/api/ops/sites/${g(a, "OpsSite")}`, params: { id: g(a, "OpsSite") }, corpo: { name: "Site de teste", url: "https://exemplo.com.br", ownerId: g(b, "User"), version: 0 }, pedido: [g(b, "User")] },
      { rotulo: "editar o site do outro", caminho: `/api/ops/sites/${g(b, "OpsSite")}`, params: { id: g(b, "OpsSite") }, corpo: { name: "Site de teste", url: "https://exemplo.com.br", version: 0 }, pedido: [g(b, "OpsSite")] },
    ]),
  },
  "src/app/api/ops/watchers/route.ts#POST": {
    semAlcance: RESPONSAVEL_EM_MEMORIA,
    variantes: opsCenter("POST", (b) => [{ rotulo: "automação com responsável do outro", caminho: "/api/ops/watchers", corpo: { slug: "bateria_nova", name: "Automação de teste", ownerId: g(b, "User") }, pedido: [g(b, "User")] }]),
  },
  "src/app/api/ops/watchers/[slug]/route.ts#PATCH": {
    semAlcance: RESPONSAVEL_EM_MEMORIA,
    variantes: opsCenter("PATCH", (b) => [{ rotulo: "responsável do outro na automação do A", caminho: `/api/ops/watchers/${SLUG}`, params: { slug: SLUG }, corpo: { name: "Automação de teste", ownerId: g(b, "User"), version: 0 }, pedido: [g(b, "User")] }]),
  },
  "src/app/api/ops/watchers/[slug]/instability/route.ts#POST": {
    variantes: opsCenter("POST", (b) => [{ rotulo: "instabilidade com chamado do outro", caminho: `/api/ops/watchers/${SLUG}/instability`, params: { slug: SLUG }, corpo: { version: 0, note: "Teste de isolamento", ticketId: g(b, "HelpdeskTicket") }, pedido: [g(b, "HelpdeskTicket")] }]),
  },
  "src/app/api/ops/credentials/[id]/route.ts#POST": {
    variantes: opsCenter("POST", (b) => [{ rotulo: "trocar a chave do outro", caminho: `/api/ops/credentials/${g(b, "OpsApiKey")}`, params: { id: g(b, "OpsApiKey") }, corpo: { version: 0 }, pedido: [g(b, "OpsApiKey")] }]),
  },
  "src/app/api/ops/credentials/[id]/route.ts#DELETE": {
    variantes: opsCenter("DELETE", (b) => [{ rotulo: "revogar a chave do outro", caminho: `/api/ops/credentials/${g(b, "OpsApiKey")}`, params: { id: g(b, "OpsApiKey") }, corpo: { version: 0 }, pedido: [g(b, "OpsApiKey")] }]),
  },
  "src/app/(portal)/portal/(area)/envios/actions.ts#aceitarEnvio": {
    variantes: action("aceitarEnvio", "aceite no documento enviado do outro", (b) => [g(b, "ClientDocument"), form({ signerName: "Cliente de teste", consent: "true" })]),
  },
};
