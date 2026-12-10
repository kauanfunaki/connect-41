import { z } from "zod";
import { normalizarEnderecoDoPr } from "./conferenciaDaEntrega";

export const MODULO_TECH_INTERNO = "tech_controle_interno";
export const ROTA_TECH_INTERNO = "/controle-interno";
// Clicar em qualquer ponto da linha ou do cartão abre o item (29/10/2026): o
// link do título se estica sobre o contêiner (que precisa ser `relative`). Só a
// situação, uma camada acima, continua mudando ali mesmo.
export const LINK_DO_ITEM = "after:absolute after:inset-0 after:content-['']";
export const TAMANHO_PAGINA = 50;
/**
 * Quantos cartões cada coluna do Kanban carrega (23/11/2026). A contagem do
 * cabeçalho é sempre a real, por situação; o corte vale só para os cartões.
 * Antes, o Kanban buscava 500 itens no total, por prioridade, e contava as
 * colunas sobre eles: com 806 itens, os concluídos de prioridade alta tomavam
 * o lugar dos pendentes de prioridade baixa, que sumiam do quadro.
 */
export const CARTOES_POR_COLUNA = { aberta: 500, fechada: 100 } as const;
export const TIPOS = { BUG: "Bug", IMPROVEMENT: "Melhoria", FEATURE: "Nova funcionalidade", TEST: "Teste", MIGRATION: "Migração" } as const;
export type TipoTech = keyof typeof TIPOS;

/**
 * O endereço curto do item (10/11/2026, pedido do Kauan):
 * /controle-interno/bug-123 no lugar do uuid. O número é do escritório, uma
 * sequência só para todos os tipos; o prefixo vem do tipo de agora. Se o tipo
 * do item muda, o endereço com o prefixo antigo continua achando o item pelo
 * número e passa para o novo. Toda tela, a API e o MCP montam o link por aqui.
 *
 * Desde 25/11/2026 (melhoria-818, alternativa B do Kauan), o prefixo é a sigla
 * de três letras do tipo: FUN-816 na tela, na API e no MCP; /controle-interno/fun-816
 * no endereço. Os prefixos por extenso de antes (melhoria-45,
 * funcionalidade-816…) continuam achando o item, para sempre, e a tela passa
 * para o de agora.
 */
export const PREFIXO_DO_TIPO: Record<TipoTech, string> = { BUG: "bug", IMPROVEMENT: "mel", FEATURE: "fun", TEST: "tes", MIGRATION: "mig" };
/** Os prefixos que um tipo já usou (até 25/11/2026): o endereço velho acha o item e passa para o de agora. */
const PREFIXOS_ANTIGOS_DO_TIPO: Record<TipoTech, readonly string[]> = { BUG: [], IMPROVEMENT: ["melhoria"], FEATURE: ["funcionalidade"], TEST: ["teste"], MIGRATION: ["migracao"] };
const TIPO_DO_PREFIXO: Record<string, TipoTech> = Object.fromEntries((Object.keys(PREFIXO_DO_TIPO) as TipoTech[])
  .flatMap(t => [PREFIXO_DO_TIPO[t], ...PREFIXOS_ANTIGOS_DO_TIPO[t]].map(p => [p, t])));
type NumeroDoItem = { type: TipoTech; number: number };
/** "FUN-816": o id curto, como aparece na tela, na API e no MCP (`shortId`). */
export const idCurtoDoItem = (item: NumeroDoItem) => `${PREFIXO_DO_TIPO[item.type].toUpperCase()}-${item.number}`;
/** "/controle-interno/fun-816": o endereço do item no Connect, em minúsculas. */
export const enderecoDoItem = (item: NumeroDoItem) => `${ROTA_TECH_INTERNO}/${PREFIXO_DO_TIPO[item.type]}-${item.number}`;
/**
 * O pedaço do endereço já é o de agora? Senão, a tela do item passa para ele:
 * o uuid, outra grafia (FUN-816) e o prefixo antigo (funcionalidade-816).
 */
export const ehOEnderecoDeAgora = (segmento: string, item: NumeroDoItem) => `${ROTA_TECH_INTERNO}/${segmento}` === enderecoDoItem(item);
const ID_CURTO = new RegExp(`^(${Object.keys(TIPO_DO_PREFIXO).join("|")})-([1-9][0-9]{0,9})$`, "i");
const MAIOR_NUMERO = 2147483647;
/**
 * Lê "FUN-816", "fun-816" ou o prefixo antigo, "funcionalidade-816" (sem
 * diferença de maiúsculas): o número e o tipo do prefixo, ou null.
 */
export function lerIdCurto(valor: string): { tipo: TipoTech; numero: number } | null {
  const [, prefixo, digitos] = ID_CURTO.exec(valor.trim()) ?? [];
  const numero = Number(digitos);
  if (!prefixo || !Number.isSafeInteger(numero) || numero > MAIOR_NUMERO) return null;
  return { tipo: TIPO_DO_PREFIXO[prefixo.toLowerCase()], numero };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ehUuid = (valor: string) => UUID.test(valor);
export const SITUACOES = { PENDING: "Pendente", IN_PROGRESS: "Em andamento", VALIDATION: "Em validação", DONE: "Concluído", CANCELED: "Cancelado" } as const;
export const PRIORIDADES = ["Baixa", "Média", "Alta", "Urgente"] as const;
export const EM_ABERTO = ["PENDING", "IN_PROGRESS", "VALIDATION"] as const;
/**
 * A situação "Em andamento ou validação" do filtro da lista (10/12/2026,
 * BUG-1301): as duas situações que a coluna Em andamento do Resumo conta.
 */
export const SITUACAO_EM_CURSO = "EM_CURSO";
export const EM_CURSO = ["IN_PROGRESS", "VALIDATION"] as const;
/**
 * O tamanho combinado antes de começar e o peso dele nas entregas (04/11/2026,
 * lote D dos ajustes de 03/11). Quem coordena a Tech define; trava quando o
 * item sai de Pendente.
 */
export const TAMANHOS = { P: "Pequeno", M: "Médio", G: "Grande" } as const;
export const PESO_DO_TAMANHO: Record<keyof typeof TAMANHOS, number> = { P: 1, M: 3, G: 8 };
export const CONFLITO = "Este registro foi alterado por outra pessoa. Atualize a página e confira antes de salvar.";

const opcional = (max: number) => z.string({ error: "Texto inválido." }).trim().max(max, `O campo deve ter até ${max} caracteres.`).nullish().transform(v => v || null);
const idOpcional = opcional(191);
// O PR e o commit da mudança (06/11/2026): o endereço do PR (http/https) e o
// hash do commit, curto ou completo. Opcionais; vazio limpa.
const ENDERECO_DO_PR = /^https?:\/\/[^\s]+$/i, HASH_DO_COMMIT = /^[0-9a-f]{7,64}$/i;
export const entregaNoCodigo = {
  // O PR do GitHub vai normalizado para https://github.com/… (03/12/2026, funcionalidade-1015).
  prUrl: opcional(500).refine(v => !v || ENDERECO_DO_PR.test(v), "Informe o endereço completo do PR (https://…).").transform(v => v && normalizarEnderecoDoPr(v)),
  commitSha: opcional(64).refine(v => !v || HASH_DO_COMMIT.test(v), "Informe o hash do commit (7 a 64 caracteres, só 0-9 e a-f)."),
};
export const entregaSchema = z.object(entregaNoCodigo);
export type EntregaNoCodigo = z.infer<typeof entregaSchema>;
const dia = z.iso.date({ error: "Informe uma data válida." }).refine(v => v >= "1900-01-01" && v <= "9999-12-31", "Data inválida.");
export const itemSchema = z.object({
  title: z.string().trim().min(1, "Informe o título.").max(200, "O título deve ter até 200 caracteres."),
  description: opcional(10000),
  // O critério de aceite num campo próprio (10/11/2026), fora da descrição.
  acceptanceCriteria: opcional(10000),
  type: z.enum(["BUG", "IMPROVEMENT", "FEATURE", "TEST", "MIGRATION"], { error: "Escolha o tipo." }),
  priority: z.coerce.number({ error: "Prioridade inválida." }).int("Prioridade inválida.").min(0, "Prioridade inválida.").max(3, "Prioridade inválida.").default(1),
  status: z.enum(["PENDING", "IN_PROGRESS", "VALIDATION", "DONE", "CANCELED"], { error: "Situação inválida." }).default("PENDING"),
  systemMode: z.enum(["NONE", "EXISTING", "NEW"], { error: "Escolha uma opção de sistema válida." }).default("NONE"),
  systemKey: idOpcional,
  assigneeId: idOpcional,
  dueDate: z.union([dia, z.literal(""), z.null()], { error: "Informe uma data válida." }).optional().transform(v => v || null),
  size: z.union([z.enum(["P", "M", "G"]), z.literal(""), z.null()], { error: "Tamanho inválido." }).optional().transform(v => v || null),
  originItemId: idOpcional,
  ...entregaNoCodigo,
}).superRefine((v, ctx) => {
  if (v.systemMode === "EXISTING" && !vinculoDoSistema(v.systemKey)) ctx.addIssue({ code: "custom", path: ["systemKey"], message: "Escolha um sistema do Orquestrador." });
  if (v.systemMode !== "EXISTING" && v.systemKey) ctx.addIssue({ code: "custom", path: ["systemKey"], message: "Esta opção não permite um sistema cadastrado." });
});
export type DadosItem = z.infer<typeof itemSchema>;
export const versaoSchema = z.coerce.number().int().min(0);
export const comentarioSchema = z.string().trim().min(1, "Escreva o comentário.").max(5000, "O comentário deve ter até 5.000 caracteres.");

// O sistema de um item vem do Ops Center (29/10/2026): o mesmo cadastro de robôs,
// sites e apps, sem um segundo cadastro aqui. A chave diz de onde ele vem; "tool"
// é o cadastro próprio anterior, aceito só para manter um vínculo já gravado.
export const ORIGENS_DO_SISTEMA = { robo: "Robôs", site: "Sites", app: "Apps", tool: "Cadastro anterior" } as const;
export type OrigemDoSistema = keyof typeof ORIGENS_DO_SISTEMA;
export type SistemaTech = { chave: string; nome: string; origem: OrigemDoSistema; ativo: boolean };
export type VinculoDoSistema = { opsWatcherSlug: string | null; opsSiteId: string | null; opsAppId: string | null; toolId: string | null };
export const SEM_VINCULO: VinculoDoSistema = { opsWatcherSlug: null, opsSiteId: null, opsAppId: null, toolId: null };
const COLUNA_DA_ORIGEM = { robo: "opsWatcherSlug", site: "opsSiteId", app: "opsAppId", tool: "toolId" } as const;
export function vinculoDoSistema(chave: string | null | undefined): VinculoDoSistema | null {
  const [, origem, ref] = /^(robo|site|app|tool):(.{1,185})$/.exec(chave ?? "") ?? [];
  return origem ? { ...SEM_VINCULO, [COLUNA_DA_ORIGEM[origem as OrigemDoSistema]]: ref } : null;
}
export function chaveDoSistema(v: VinculoDoSistema): string | null {
  const origem = (Object.keys(COLUNA_DA_ORIGEM) as OrigemDoSistema[]).find(o => v[COLUNA_DA_ORIGEM[o]]);
  return origem ? `${origem}:${v[COLUNA_DA_ORIGEM[origem]]}` : null;
}
export function nomeDoSistema(item: { systemMode: string; tool?: { name: string; active: boolean } | null; opsWatcher?: { name: string; isActive: boolean } | null; opsSite?: { name: string; isActive: boolean } | null; opsApp?: { name: string; isActive: boolean } | null }, marcarInativo = false) {
  if (item.systemMode === "NEW") return "Novo sistema";
  if (item.systemMode === "NONE") return "Sem sistema";
  const ops = item.opsWatcher ?? item.opsSite ?? item.opsApp;
  const nome = ops?.name ?? item.tool?.name, ativo = ops ? ops.isActive : item.tool?.active;
  return nome ? `${nome}${marcarInativo && !ativo ? " (inativo)" : ""}` : "Sistema indisponível";
}

const filtroEnum = <T extends string>(valores: readonly T[], valor: string | undefined): T | undefined => valores.includes(valor as T) ? valor as T : undefined;
export function lerFiltros(params: Record<string, string | string[] | undefined>) {
  const texto = (chave: string) => typeof params[chave] === "string" ? params[chave] as string : undefined;
  const p = Number(texto("page") ?? texto("pagina"));
  return {
    q: (texto("q") ?? "").trim().slice(0, 200),
    status: filtroEnum([...Object.keys(SITUACOES), "ALL", SITUACAO_EM_CURSO], texto("situacao")),
    type: filtroEnum(Object.keys(TIPOS) as (keyof typeof TIPOS)[], texto("tipo")),
    priority: filtroEnum(["0", "1", "2", "3"], texto("prioridade")),
    system: texto("sistema")?.slice(0, 191),
    assignee: texto("responsavel")?.slice(0, 191),
    overdue: texto("atrasados") === "1",
    page: Number.isInteger(p) && p > 0 ? Math.min(p, 1000000) : 1,
    view: filtroEnum(["lista", "kanban", "agenda"] as const, texto("visao")) ?? "lista",
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(texto("mes") ?? "") && Number(texto("mes")?.slice(0, 4)) >= 1900 && Number(texto("mes")?.slice(0, 4)) <= 9998 ? texto("mes")! : hojeEmSaoPaulo().slice(0, 7),
    // O período de conclusão (02/12/2026, melhoria-956): um período pronto ou
    // "AAAA-MM-DD_AAAA-MM-DD" (o do Resumo). Inválido vale sem filtro.
    completed: lerPeriodoDeConclusao(texto("concluido")),
    // Os planejados de um período (04/12/2026, MEL-1051): pendentes que
    // entraram ou vencem nele — o "Ver na lista" da coluna Planejados do
    // Resumo. Mesmo formato do período de conclusão.
    planned: lerPeriodoDeConclusao(texto("planejado")),
    // Os cancelados de um período (10/12/2026, BUG-1301): a última passagem
    // para "Cancelado" caiu nele — a regra da coluna Cancelados do Resumo.
    // Mesmo formato do período de conclusão.
    canceled: lerPeriodoDeConclusao(texto("cancelado")),
  };
}
export type Filtros = ReturnType<typeof lerFiltros>;
/**
 * Os filtros da tela da lista (02/12/2026, melhoria-943): sem o parâmetro do
 * responsável vale "Comigo", e "todos" tira o filtro. Não fica no
 * `lerFiltros`, que a API e o MCP usam com o "sem filtro" de sempre. O
 * Exportar da lista lê os mesmos (melhoria-956).
 */
export function filtrosDaLista(params: Record<string, string | string[] | undefined>) {
  return lerFiltros(params.responsavel === undefined ? { ...params, responsavel: "me" } : params.responsavel === "todos" ? { ...params, responsavel: undefined } : params);
}

// ─── Período de conclusão (02/12/2026, melhoria-956) ───────────────────────
// A aba Entregas saiu do Controle interno: o período em que o item foi
// concluído virou filtro da lista, pela coluna `completedAt`. Os três períodos
// das Entregas continuam valendo, para o endereço antigo cair no mesmo recorte.

export const PERIODOS_DE_CONCLUSAO = [
  { chave: "mes", rotulo: "Este mês" },
  { chave: "mes-anterior", rotulo: "Mês passado" },
  { chave: "trimestre", rotulo: "Este trimestre" },
  { chave: "anterior", rotulo: "Trimestre passado" },
  { chave: "90", rotulo: "Últimos 90 dias" },
  { chave: "ano", rotulo: "Este ano" },
] as const;
export type PeriodoDeConclusao = (typeof PERIODOS_DE_CONCLUSAO)[number]["chave"];
const DIA_CIVIL = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const diaValido = (v: string) => DIA_CIVIL.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v && v >= "1900-01-01" && v <= "9998-12-31";

/** O valor do filtro, se válido: a chave de um período pronto ou "AAAA-MM-DD_AAAA-MM-DD" (de ≤ até). */
export function lerPeriodoDeConclusao(valor: string | undefined): string | undefined {
  if (!valor) return undefined;
  if (PERIODOS_DE_CONCLUSAO.some(p => p.chave === valor)) return valor;
  const [de, ate, sobra] = valor.split("_");
  return sobra === undefined && de && ate && diaValido(de) && diaValido(ate) && de <= ate ? valor : undefined;
}
/**
 * Para onde vai o endereço antigo da aba Entregas (melhoria-956): a lista com
 * todos os responsáveis e os concluídos no período dela (o trimestre, sem ele).
 */
export function enderecoDasEntregas(periodo: unknown): string {
  const p = periodo === "anterior" || periodo === "90" ? periodo : "trimestre";
  return `${ROTA_TECH_INTERNO}?concluido=${p}&responsavel=todos`;
}
/** O valor do filtro para um intervalo de dias ("AAAA-MM-DD", inclusive). */
export const periodoDeConclusaoEntre = (de: string, ate: string) => `${de}_${ate}`;

const somarDias = (diaIso: string, n: number) => new Date(new Date(`${diaIso}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const primeiroDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 1)).toISOString().slice(0, 10);
const brDia = (v: string) => `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;

/**
 * O intervalo do filtro: os dias de São Paulo, do primeiro ao último, e os
 * instantes [inicio, fim) — da meia-noite de São Paulo (UTC−3). Os períodos
 * prontos contam a partir de hoje.
 */
export function intervaloDeConclusao(valor: string, agora = new Date()): { primeiroDia: string; ultimoDia: string; inicio: Date; fim: Date; rotulo: string } | null {
  const lido = lerPeriodoDeConclusao(valor);
  if (!lido) return null;
  const hoje = hojeEmSaoPaulo(agora), ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7)) - 1, tri = Math.floor(mes / 3) * 3;
  const pronto = PERIODOS_DE_CONCLUSAO.find(p => p.chave === lido);
  // [primeiro, depois): o dia seguinte ao último.
  const [primeiro, depois] =
    lido === "mes" ? [primeiroDoMes(ano, mes), primeiroDoMes(ano, mes + 1)]
    : lido === "mes-anterior" ? [primeiroDoMes(ano, mes - 1), primeiroDoMes(ano, mes)]
    : lido === "trimestre" ? [primeiroDoMes(ano, tri), primeiroDoMes(ano, tri + 3)]
    : lido === "anterior" ? [primeiroDoMes(ano, tri - 3), primeiroDoMes(ano, tri)]
    : lido === "90" ? [somarDias(hoje, -89), somarDias(hoje, 1)]
    : lido === "ano" ? [primeiroDoMes(ano, 0), primeiroDoMes(ano + 1, 0)]
    : [lido.slice(0, 10), somarDias(lido.slice(11), 1)];
  const ultimoDia = somarDias(depois, -1);
  return {
    primeiroDia: primeiro, ultimoDia,
    inicio: new Date(`${primeiro}T00:00:00-03:00`), fim: new Date(`${depois}T00:00:00-03:00`),
    rotulo: pronto?.rotulo ?? (primeiro === ultimoDia ? brDia(primeiro) : `${brDia(primeiro)} a ${brDia(ultimoDia)}`),
  };
}

/**
 * A data de conclusão ao mudar de situação (02/12/2026, melhoria-956): entra
 * em Concluído, grava agora; sai de Concluído, limpa; senão, não mexe
 * (`undefined`). Sem situação anterior é a criação.
 */
export function conclusaoAoMudar(antes: keyof typeof SITUACOES | null, depois: keyof typeof SITUACOES, agora = new Date()): Date | null | undefined {
  if (depois === "DONE") return antes === "DONE" ? undefined : agora;
  return antes === "DONE" ? null : undefined;
}

/** "#123" do endereço de um PR do GitHub; outro endereço vira "PR". */
export function rotuloDoPr(prUrl: string): string {
  const numero = /\/pull\/(\d+)(?:[/?#]|$)/.exec(prUrl)?.[1];
  return numero ? `#${numero}` : "PR";
}
// O "Voltar para a lista" volta ao recorte de onde a pessoa saiu — visão, filtros
// e página (26/10/2026). Desde 10/11/2026 o recorte não viaja mais no endereço
// do item (`?voltar=`): a lista o guarda na aba do navegador (`VoltaDaLista`),
// e o Histórico também, que é uma das visões dela — e, desde 16/11/2026
// (melhoria-706), as Entregas. Só aceita essas três telas; o resto cai na
// lista limpa.
export function destinoDeVolta(raw: unknown): string {
  if (typeof raw !== "string" || raw.length > 2000 || /[\\\s]|\/\//.test(raw)) return ROTA_TECH_INTERNO;
  const tela = raw.split("?")[0];
  return tela === ROTA_TECH_INTERNO || tela === `${ROTA_TECH_INTERNO}/historico` || tela === `${ROTA_TECH_INTERNO}/entregas` ? raw : ROTA_TECH_INTERNO;
}
export function hojeEmSaoPaulo(agora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export type Alteracao = { field: string; before: string | null; after: string | null };
/** O nome do campo do critério de aceite no histórico do item (10/11/2026). */
export const CAMPO_DO_CRITERIO = "Critério de aceite";
/** Campos de texto longo: o histórico conta em frase ("editou a descrição"), sem o antes → depois. */
export const CAMPOS_DE_TEXTO_LONGO: readonly string[] = ["Descrição", CAMPO_DO_CRITERIO];
export function diferencas(antes: Record<string, string | null> | null, depois: Record<string, string | null>): Alteracao[] {
  return Object.entries(depois).filter(([campo, valor]) => !antes || antes[campo] !== valor)
    .map(([field, after]) => ({ field, before: antes?.[field] ?? null, after }));
}

// O histórico conta quem fez o quê em frase (26/10/2026): "trocou o responsável
// de Ana para Bruno", em vez de "Responsável: Ana → Bruno".
const ARTIGO: Record<string, string> = { "Situação": "a situação", "Tipo": "o tipo", "Prioridade": "a prioridade", "Sistema": "o sistema" };
export const diaLegivel = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : v;
export function fraseDaAlteracao({ field, before, after }: Alteracao, criacao = false): string {
  const antes = before && diaLegivel(before), depois = after && diaLegivel(after);
  if (criacao) return `${field}: ${field === "Descrição" ? "preenchida" : field === CAMPO_DO_CRITERIO ? "preenchido" : depois ?? "não informado"}`;
  if (field === CAMPO_DO_CRITERIO) return !antes ? "adicionou o critério de aceite" : !depois ? "removeu o critério de aceite" : "editou o critério de aceite";
  if (field === "Vínculo do sistema") return "trocou o sistema por outro com o mesmo nome";
  if (field === "Vínculo do responsável") return "trocou o responsável por outra pessoa com o mesmo nome";
  if (field === "Título") return `renomeou de “${antes ?? ""}” para “${depois ?? ""}”`;
  if (field === "Descrição") return !antes ? "adicionou a descrição" : !depois ? "removeu a descrição" : "editou a descrição";
  if (field === "Responsável") return !antes ? `definiu o responsável: ${depois}` : !depois ? `removeu o responsável (${antes})` : `trocou o responsável de ${antes} para ${depois}`;
  if (field === "PR" || field === "Commit") return !antes ? `informou o ${field}: ${depois}` : !depois ? `removeu o ${field} (${antes})` : `trocou o ${field} de ${antes} para ${depois}`;
  if (field === "Prazo") return !antes ? `definiu o prazo para ${depois}` : !depois ? `removeu o prazo (era ${antes})` : `mudou o prazo de ${antes} para ${depois}`;
  return `mudou ${ARTIGO[field] ?? field.toLowerCase()} de ${antes ?? "não informado"} para ${depois ?? "não informado"}`;
}

// O histórico do módulo agrupa por dia e mostra a hora, no fuso de São Paulo
// (29/10/2026): "Hoje", "Ontem" e, antes disso, o dia por extenso.
const FUSO = "America/Sao_Paulo";
export function diaDoRegistro(quando: Date, agora = new Date()) {
  const dia = hojeEmSaoPaulo(quando), hoje = hojeEmSaoPaulo(agora);
  const ontem = hojeEmSaoPaulo(new Date(new Date(`${hoje}T12:00:00Z`).getTime() - 864e5));
  const rotulo = dia === hoje ? "Hoje" : dia === ontem ? "Ontem" : new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO, weekday: "long", day: "numeric", month: "long", ...(dia.slice(0, 4) !== hoje.slice(0, 4) ? { year: "numeric" } : {}),
  }).format(quando);
  return { chave: dia, rotulo: rotulo.charAt(0).toUpperCase() + rotulo.slice(1) };
}
export const horaDoRegistro = (quando: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(quando);
