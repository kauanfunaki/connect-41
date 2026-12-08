import { z } from "zod";

// A chave de API do escritório (07/12/2026, FUN-1161, fase 1 da API do Connect,
// decisão C do FUN-1151): a credencial de uma integração — o n8n, o Power BI,
// o ERP do cliente —, e não de uma pessoa. Se quem criou sai, a integração
// continua. O token pessoal (`c41_`) fica para a IA de cada pessoa e o MCP.
//
// Este arquivo é a regra sem banco: o proxy, a tela (componente cliente) e os
// testes importam daqui, e nenhum deles pode carregar o Prisma.

/** O começo da chave: reconhecível num vazamento (a varredura de segredos do GitHub) e no cabeçalho. */
export const PREFIXO_DA_CHAVE = { producao: "c41k_", teste: "c41t_" } as const;
export type Ambiente = keyof typeof PREFIXO_DA_CHAVE;
export const AMBIENTES: readonly Ambiente[] = ["producao", "teste"];
export const ROTULO_DO_AMBIENTE: Record<Ambiente, string> = { producao: "Produção", teste: "Teste" };
export const FORMATO_DA_CHAVE = /^c41[kt]_[a-f0-9]{64}$/;

/** O módulo que libera a leitura pela API (incluso em todo plano) e o da escrita (plano de cima). */
export const MODULO_API_LEITURA = "api_leitura";
export const MODULO_API_ESCRITA = "api_escrita";

/**
 * O que uma chave pode fazer, por módulo. A leitura da onda 1 (empresas,
 * documentos fiscais, arquivos e chamados); a escrita chega na fase 2, com o
 * `Idempotency-Key`. `modulo` é o módulo do Connect que precisa estar ligado
 * no escritório, além do `api_leitura` — `null`, o cadastro de empresas, que
 * não é módulo.
 */
export const ESCOPOS_DA_CHAVE = {
  "empresas:ler": { rotulo: "Empresas", descricao: "O cadastro das empresas", modulo: null, escrita: false },
  "documentos-fiscais:ler": { rotulo: "Documentos fiscais", descricao: "As notas e o XML", modulo: "fiscal_documentos", escrita: false },
  "arquivos:ler": { rotulo: "Arquivos", descricao: "Os arquivos das empresas, com o conteúdo", modulo: "arquivos", escrita: false },
  "chamados:ler": { rotulo: "Chamados", descricao: "Os chamados", modulo: "helpdesk", escrita: false },
  // A escrita da fase 2 (08/12/2026, FUN-1217): pede o módulo API (escrita), além
  // do módulo do escopo, e o Idempotency-Key (ou o If-Match, na tarefa).
  "chamados:escrever": { rotulo: "Abrir e comentar chamados", descricao: "Abre chamados e comenta neles, no nome da Integração", modulo: "helpdesk", escrita: true },
  "arquivos:escrever": { rotulo: "Enviar arquivos", descricao: "Guarda arquivos nas pastas dos Arquivos, no nome da Integração", modulo: "arquivos", escrita: true },
  "tarefas:escrever": { rotulo: "Mover tarefas", descricao: "Muda a coluna (a situação) das tarefas dos Quadros, no nome da Integração", modulo: null, escrita: true },
  // A leitura da fase 5 (08/12/2026, FUN-1220).
  "tarefas:ler": { rotulo: "Tarefas", descricao: "As tarefas dos Quadros, com o ETag para mover", modulo: null, escrita: false },
  "pendencias:ler": { rotulo: "Pendências ao cliente", descricao: "Os pedidos de documento, informação e confirmação", modulo: "bpo_pendencias", escrita: false },
  "guias:ler": { rotulo: "Guias", descricao: "As guias emitidas, com o vencimento e a linha digitável", modulo: null, escrita: false },
  "dp:ler": { rotulo: "DP: colaboradores", descricao: "Os colaboradores do DP, com o CPF mascarado", modulo: "dp2_colaboradores", escrita: false },
  "dados-pessoais:ler": {
    rotulo: "Dados pessoais", descricao: "O CPF inteiro e a data de nascimento de quem aparece nas outras leituras (LGPD: só se a integração precisa)",
    modulo: null, escrita: false,
  },
  // A chave única (fase 5): os robôs e as automações do Ops Center, no /api/ops.
  "ops:*": { rotulo: "Ops Center", descricao: "Os robôs e as automações do Ops Center (/api/ops)", modulo: "tech_ops_center", escrita: false },
} as const satisfies Record<string, { rotulo: string; descricao: string; modulo: string | null; escrita: boolean }>;
/** Os escopos que a tela mostra em destaque, com o aviso: dado pessoal (LGPD). */
export const ESCOPOS_EM_DESTAQUE: ReadonlySet<string> = new Set(["dados-pessoais:ler"]);
/** A cópia de uma chave do Ops Center (fase 5): a pista não mostra nada do token `ops_`. */
export const PISTA_DA_COPIA_DO_OPS = "ops_…";
export type EscopoDaChave = keyof typeof ESCOPOS_DA_CHAVE;
export const LISTA_DE_ESCOPOS_DA_CHAVE = Object.keys(ESCOPOS_DA_CHAVE) as EscopoDaChave[];
export const ehEscopoDaChave = (v: string): v is EscopoDaChave => v in ESCOPOS_DA_CHAVE;
/** O escopo grava: pede o módulo API (escrita) ligado, na criação da chave e em cada chamada. */
export const ehEscopoDeEscrita = (e: EscopoDaChave): boolean => ESCOPOS_DA_CHAVE[e].escrita;

/** Validade em dias; 0 é "não vence" (o Power BI que atualiza sozinho não pode cair num dia qualquer). */
export const VALIDADES_DA_CHAVE = [90, 180, 365, 0] as const;
export const VALIDADE_PADRAO_DA_CHAVE = 365;
/** Por quanto tempo a chave antiga continua valendo depois da troca, em dias. */
export const SOBREPOSICOES = [1, 7, 30] as const;
export const SOBREPOSICAO_PADRAO = 7;
/** Teto de chaves ativas por escritório: uma por integração basta. */
export const MAXIMO_DE_CHAVES_ATIVAS = 20;
/** Teto de IPs ou faixas por chave. */
export const MAXIMO_DE_IPS = 20;

// ── A lista de IPs ─────────────────────────────────────────────────────────

const OCTETO = "(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4 = new RegExp(`^${OCTETO}(\\.${OCTETO}){3}$`);
const IPV6 = /^[0-9a-f:]+$/i;

/** O IP como o proxy manda: sem o prefixo `::ffff:` do IPv4 mapeado em IPv6, em minúsculas. */
export function normalizarIp(ip: string): string {
  const s = ip.trim().toLowerCase();
  return s.startsWith("::ffff:") && IPV4.test(s.slice(7)) ? s.slice(7) : s;
}

/** Um item da lista: IPv4, faixa IPv4 em CIDR (`200.10.0.0/24`) ou IPv6 exato. `null` se não é nenhum. */
export function itemDeIp(bruto: string): string | null {
  const s = normalizarIp(bruto);
  const [ip, mascara, ...resto] = s.split("/");
  if (resto.length) return null;
  if (IPV4.test(ip)) {
    if (mascara === undefined) return ip;
    if (!/^\d{1,2}$/.test(mascara) || Number(mascara) > 32) return null;
    return `${ip}/${Number(mascara)}`;
  }
  // IPv6: só o endereço exato, com no máximo um "::" e de 2 a 8 grupos.
  if (mascara === undefined && IPV6.test(ip) && ip.includes(":") && (ip.match(/::/g) ?? []).length <= 1 && ip.split(":").length <= 8) return ip;
  return null;
}

/** O texto do campo (um por linha, ou separados por vírgula ou espaço) como lista; o que não é IP volta em `invalidos`. */
export function lerListaDeIps(texto: string): { ips: string[]; invalidos: string[] } {
  const partes = texto.split(/[\s,;]+/).map((p) => p.trim()).filter(Boolean);
  const ips: string[] = [];
  const invalidos: string[] = [];
  for (const p of partes) {
    const item = itemDeIp(p);
    if (!item) invalidos.push(p);
    else if (!ips.includes(item)) ips.push(item);
  }
  return { ips, invalidos };
}

const comoNumero = (ip: string) => ip.split(".").reduce((n, o) => n * 256 + Number(o), 0);

/** O IP de quem chamou está na lista? Lista vazia: qualquer IP. IP desconhecido com lista: não. */
export function ipPermitido(ip: string | null, lista: readonly string[]): boolean {
  if (lista.length === 0) return true;
  if (!ip) return false;
  const alvo = normalizarIp(ip);
  return lista.some((item) => {
    const [base, mascara] = item.split("/");
    if (mascara === undefined) return base === alvo;
    if (!IPV4.test(alvo)) return false;
    const bits = Number(mascara);
    if (bits === 0) return true;
    const corte = 2 ** (32 - bits);
    return Math.floor(comoNumero(alvo) / corte) === Math.floor(comoNumero(base) / corte);
  });
}

export const gravarIps = (ips: readonly string[]) => (ips.length ? ips.join(",") : null);
export const lerIps = (gravado: string | null) => (gravado ? gravado.split(",").map((s) => s.trim()).filter(Boolean) : []);

// ── O formulário ───────────────────────────────────────────────────────────

export const novaChaveSchema = z.object({
  name: z.string({ error: "Dê um nome à chave." }).trim().min(1, "Dê um nome à chave.").max(120, "Use até 120 caracteres."),
  scopes: z
    .array(z.enum(LISTA_DE_ESCOPOS_DA_CHAVE as [EscopoDaChave, ...EscopoDaChave[]], { error: "Escopo inválido." }), { error: "Escolha o que a chave pode fazer." })
    .min(1, "Escolha o que a chave pode fazer.")
    .transform((lista) => LISTA_DE_ESCOPOS_DA_CHAVE.filter((e) => lista.includes(e))),
  environment: z.enum(AMBIENTES as [Ambiente, ...Ambiente[]], { error: "Escolha o ambiente." }).default("producao"),
  days: z.coerce.number({ error: "Escolha a validade." }).refine((d) => (VALIDADES_DA_CHAVE as readonly number[]).includes(d), "Escolha a validade."),
  ips: z
    .string()
    .max(2000, "A lista de IPs está longa demais.")
    .default("")
    .transform((texto, ctx) => {
      const { ips, invalidos } = lerListaDeIps(texto);
      if (invalidos.length) ctx.addIssue({ code: "custom", message: `Não é IP: ${invalidos.slice(0, 3).join(", ")}.` });
      if (ips.length > MAXIMO_DE_IPS) ctx.addIssue({ code: "custom", message: `Use até ${MAXIMO_DE_IPS} IPs ou faixas.` });
      return ips;
    }),
});
export type NovaChave = z.infer<typeof novaChaveSchema>;

export const trocaSchema = z.object({
  days: z.coerce.number({ error: "Escolha a sobreposição." }).refine((d) => (SOBREPOSICOES as readonly number[]).includes(d), "Escolha a sobreposição."),
});

// ── A chave em si ──────────────────────────────────────────────────────────

export const lerEscoposDaChave = (gravado: string): EscopoDaChave[] => {
  const lista = gravado.split(",").map((s) => s.trim());
  return LISTA_DE_ESCOPOS_DA_CHAVE.filter((e) => lista.includes(e));
};
export const gravarEscoposDaChave = (escopos: readonly EscopoDaChave[]) => LISTA_DE_ESCOPOS_DA_CHAVE.filter((e) => escopos.includes(e)).join(",");

/** O começo e o fim da chave, para reconhecer qual é sem ver a chave: `c41k_ab12…f9e0`. */
export const pistaDaChave = (chave: string) => `${chave.slice(0, 9)}…${chave.slice(-4)}`;

/** A chave do cabeçalho `Authorization: Bearer …`, se tem o formato. */
export function chaveDoCabecalho(authorization: string | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization?.trim() ?? "");
  return m && FORMATO_DA_CHAVE.test(m[1]) ? m[1] : null;
}

/** O cabeçalho traz uma chave do escritório (mesmo malformada): a rota responde pela régua da chave, e não pela do token pessoal. */
export function pareceChaveDoEscritorio(authorization: string | null): boolean {
  return /^Bearer\s+c41[kt]_/i.test(authorization?.trim() ?? "");
}

export type SituacaoDaChave = "ativa" | "em_troca" | "vencida" | "revogada";
export const ROTULO_DA_SITUACAO: Record<SituacaoDaChave, string> = { ativa: "Ativa", em_troca: "Em troca", vencida: "Vencida", revogada: "Revogada" };

/** `trocada`: outra chave nasceu desta na troca — enquanto não vence, ela está "em troca". */
export function situacaoDaChave(c: { expiresAt: Date | null; revokedAt: Date | null }, trocada: boolean, agora = new Date()): SituacaoDaChave {
  if (c.revokedAt) return "revogada";
  if (c.expiresAt && c.expiresAt.getTime() <= agora.getTime()) return "vencida";
  return trocada ? "em_troca" : "ativa";
}

/** O que a tela mostra de uma chave. Nunca o hash. */
export type ChaveListada = {
  id: string; name: string; hint: string; scopes: EscopoDaChave[]; environment: Ambiente; situacao: SituacaoDaChave;
  expiresAt: string | null; lastUsedAt: string | null; lastUsedIp: string | null; createdAt: string; revokedAt: string | null;
  allowedIps: string[]; createdByName: string | null;
  /** O nome da chave que nasceu desta na troca (a "nova"). */
  trocadaPor: string | null;
};

/** As rotas que só aceitam a chave do escritório: a leitura da onda 1 e a escrita da fase 2 (as tarefas). */
export const ROTAS_DA_CHAVE = [
  "/api/v1/empresas", "/api/v1/documentos-fiscais", "/api/v1/arquivos", "/api/v1/chamados", "/api/v1/tarefas",
  // A leitura da fase 5 (08/12/2026, FUN-1220).
  "/api/v1/pendencias", "/api/v1/guias", "/api/v1/dp",
] as const;
export function ehRotaDaChave(pathname: string): boolean {
  return ROTAS_DA_CHAVE.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}
