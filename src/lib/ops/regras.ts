import { z } from "zod";

export const MODULO_OPS = "tech_ops_center";
export const STATUS_OPS = ["SUCCESS", "ERROR", "WARNING"] as const;
export const ROTULOS_OPS = { SUCCESS: "Sucesso", ERROR: "Erro", WARNING: "Aviso" };
export const slugSchema = z.string().min(1).max(60).regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
const textoOpcional = (max: number) => z.string().trim().max(max).nullish().transform(v => v || null);

/**
 * O repositório do GitHub de um sistema (03/12/2026, funcionalidade-1015), em
 * "dono/nome". Aceita o endereço colado do navegador (http, www, `.git` ou a
 * barra no fim); qualquer outra coisa é null.
 */
export function lerRepositorio(valor: string | null | undefined): string | null {
  const v = (valor ?? "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(v) ? v : null;
}
/** O campo do repositório: vazio limpa; o resto precisa ser um repositório. */
export const repositorioSchema = z.string().trim().max(300).nullish().transform((v, ctx) => {
  if (!v) return null;
  const repositorio = lerRepositorio(v);
  if (!repositorio) ctx.addIssue({ code: "custom", message: "Informe o repositório do GitHub como dono/nome (ex.: kauanfunaki/connect-41)." });
  return repositorio;
});

// Palavras de ligação que não entram no identificador ("Importar planilhas do
// Domínio" → importar_planilhas_dominio).
const LIGACOES = new Set(["a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "para", "com"]);

/**
 * O identificador do robô gerado do nome (08/12/2026, Notion 07/12, ponto 32,
 * MEL-1209): sem acento, minúsculo, palavras ligadas por "_", sem as palavras
 * de ligação e com até 60 letras — sempre no formato do `slugSchema`. Nome sem
 * letra nem número dá "" (quem cadastra digita o identificador).
 */
export function identificadorDoNome(nome: string): string {
  const palavras = nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const uteis = palavras.filter(p => !LIGACOES.has(p));
  let id = "";
  for (const p of uteis.length ? uteis : palavras) {
    const proximo = id ? `${id}_${p}` : p;
    if (proximo.length > 60) { if (!id) id = p.slice(0, 60); break; }
    id = proximo;
  }
  return id;
}

export const watcherSchema = z.object({
  slug: slugSchema, name: z.string().trim().min(1).max(120),
  ownerId: textoOpcional(191),
  description: textoOpcional(1000), client: textoOpcional(120),
  folderInput: textoOpcional(1000), folderOutput: textoOpcional(1000),
  repository: repositorioSchema,
  isActive: z.boolean().default(true),
});
export const editarWatcherSchema = watcherSchema.omit({ slug: true }).extend({ version: z.number().int().min(0) });
export const eventoSchema = z.object({
  watcherSlug: slugSchema,
  // Identidade da tentativa, preservada em toda retransmissão pelo produtor.
  eventId: z.string().trim().min(1).max(100),
  filename: z.string().trim().min(1).max(1000), filenameRenamed: textoOpcional(1000),
  status: z.enum(STATUS_OPS), errorMessage: textoOpcional(10000), client: textoOpcional(120),
  n8nExecutionId: textoOpcional(120),
  processedAt: z.iso.datetime({ offset: true }).refine(v => new Date(v).getTime() <= Date.now() + 60_000, "Data futura.").optional(),
});
export const instabilidadeSchema = z.object({
  version: z.number().int().min(0), note: z.string().trim().min(3).max(2000), ticketId: textoOpcional(191),
});
export const versaoSchema = z.object({ version: z.number().int().min(0) });
export const filtrosSchema = z.object({
  watcher: slugSchema.optional(), status: z.enum(STATUS_OPS).optional(),
  date: z.iso.date().optional(), page: z.coerce.number().int().min(1).max(100000).default(1),
  mine: z.literal("1").optional(),
});
export type FiltrosOps = z.infer<typeof filtrosSchema>;

export function diaEmSaoPaulo(agora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export function periodoDoDia(dia: string) {
  const inicio = new Date(`${dia}T00:00:00-03:00`);
  return { gte: inicio, lt: new Date(inicio.getTime() + 86_400_000) };
}

export function atividade(lastHeartbeatAt: string | null, ativo: boolean, agora = Date.now()) {
  if (!ativo) return "Desativado";
  if (!lastHeartbeatAt) return "Sem sinal de atividade";
  const idade = agora - new Date(lastHeartbeatAt).getTime();
  return idade >= 0 && idade < 180_000 ? "Em execução" : "Sem comunicação";
}

export function caminhoDoEvento(evento: { filename: string; filenameRenamed: string | null }, watcher?: { folderInput: string | null; folderOutput: string | null }) {
  const destino = evento.filenameRenamed;
  if (destino && /^(?:[a-z]:[\\/]|[\\/]{2}|\/)/i.test(destino)) return destino;
  const nome = destino || evento.filename;
  if (/^(?:[a-z]:[\\/]|[\\/]{2}|\/)/i.test(nome)) return nome;
  const pasta = destino ? watcher?.folderOutput : watcher?.folderInput;
  return pasta ? `${pasta.replace(/[\\/]+$/, "")}${pasta.includes("\\") ? "\\" : "/"}${nome}` : nome;
}

// `tarefas` e `tarefas/<id>` (30/10/2026): o robô do Societário pede e devolve
// trabalho com a mesma chave (src/lib/robo/).
//
// `tarefas/<id>/pacote` (GET) e `tarefas/<id>/partes/<n>` (PUT), 06/11/2026: o
// agente do motor do SPED baixa o pacote da revisão e devolve o TXT em partes.
// Só esses dois métodos nesses dois caminhos; o resto segue exigindo sessão.
//
// `tarefas/<id>/assistencia` e `…/assistencia/fim` (POST) e `tarefas/<id>/tela`
// (PUT), 06/11/2026: o robô parado no captcha pede ajuda, manda a tela e avisa
// quando terminou (src/lib/robo/assistenciaServidor.ts).
//
// `arquivos/empresas` (POST) e `arquivos` (GET), 16/12/2026 (BUG-1368): o robô
// da pasta de rede pergunta a empresa de cada pasta e o limite por arquivo. Rota
// nova com `autenticarWatcher` entra aqui; o teste varre as rotas e cobra.
const WATCHER = String.raw`^\/api\/ops\/watchers\/[a-z0-9]+(?:[-_][a-z0-9]+)*`;
const INGESTAO_POST = new RegExp(String.raw`${WATCHER}\/(?:heartbeat|arquivos|arquivos\/empresas|arquivos\/datas|tarefas|tarefas\/[0-9a-f-]{36}|tarefas\/[0-9a-f-]{36}\/assistencia|tarefas\/[0-9a-f-]{36}\/assistencia\/fim)$`);
const LEITURA_GET = new RegExp(String.raw`${WATCHER}\/(?:arquivos|tarefas\/[0-9a-f-]{36}\/pacote)$`);
const PARTE_PUT = new RegExp(String.raw`${WATCHER}\/tarefas\/[0-9a-f-]{36}\/(?:partes\/\d{1,5}|tela)$`);
export function ehIngestaoOps(method: string, pathname: string) {
  if (method === "POST") return pathname === "/api/ops/events" || INGESTAO_POST.test(pathname);
  if (method === "GET") return LEITURA_GET.test(pathname);
  if (method === "PUT") return PARTE_PUT.test(pathname);
  return false;
}
