// Os números de WhatsApp por uso e o custo por mensagem (02/12/2026, FUN-966).
//
// ─── De onde vem o custo ────────────────────────────────────────────────────
//
// A Meta cobra por mensagem entregue desde 01/07/2025, pela categoria do modelo
// (marketing, utilidade, autenticação) e pelo país de quem recebe. Ela não
// manda o valor: manda, em cada status de envio, o objeto `pricing` — a
// categoria, se a mensagem é cobrável e o tipo (`regular` é cobrada;
// `free_customer_service` e `free_entry_point` são grátis). O Connect guarda
// isso na mensagem e multiplica pela tabela de preço do escritório, em R$.
//
// A Evolution não é oficial e não tem custo por mensagem.
//
// Regra pura: o banco é de `custos-dados.ts`, o relógio entra por parâmetro.

/** As categorias da tabela de preço, na ordem da tela. */
export type CategoriaDeCobranca = "marketing" | "utilidade" | "autenticacao" | "servico";

export const CATEGORIAS: { chave: CategoriaDeCobranca; rotulo: string }[] = [
  { chave: "marketing", rotulo: "Marketing" },
  { chave: "utilidade", rotulo: "Utilidade" },
  { chave: "autenticacao", rotulo: "Autenticação" },
  { chave: "servico", rotulo: "Serviço" },
];

export function rotuloDaCategoria(c: CategoriaDeCobranca): string {
  return CATEGORIAS.find((x) => x.chave === c)?.rotulo ?? c;
}

/**
 * A categoria da Meta, como veio no `pricing.category`, na categoria da tabela.
 * As variantes contam com a família (a autenticação internacional é
 * autenticação; o `marketing_lite`, marketing; a conversa aberta por anúncio,
 * serviço). Categoria desconhecida devolve `null`: entra como "sem preço", em
 * vez de ser cobrada pela categoria errada.
 */
export function categoriaDaMeta(bruta: string | null | undefined): CategoriaDeCobranca | null {
  const c = (bruta ?? "").trim().toLowerCase().replace(/-/g, "_");
  if (c === "marketing" || c === "marketing_lite") return "marketing";
  if (c === "utility") return "utilidade";
  if (c === "authentication" || c === "authentication_international") return "autenticacao";
  if (c === "service" || c === "referral_conversion") return "servico";
  return null;
}

// ─── A leitura do `pricing` ──────────────────────────────────────────────────

export type CobrancaDoStatus = {
  waMessageId: string;
  /** A categoria como a Meta mandou — a tela traduz por `categoriaDaMeta`. */
  categoria: string | null;
  /** `pricing.type`: `regular`, `free_customer_service`, `free_entry_point`. */
  tipo: string | null;
  cobravel: boolean;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/**
 * A cobrança de cada status de envio do webhook da Meta
 * (`entry[].changes[].value.statuses[].pricing`).
 *
 * Status sem `pricing` (o "lida", o "falhou") não entra. O mesmo id duas vezes
 * no lote (enviada e entregue juntas) fica uma vez, com a última leitura.
 * `billable` ausente (a Meta anunciou que vai tirá-lo) vale pelo tipo:
 * `regular` é cobrada. Lixo devolve lista vazia, nunca lança.
 */
export function lerCobrancas(payload: unknown): CobrancaDoStatus[] {
  const porId = new Map<string, CobrancaDoStatus>();
  for (const entrada of arr(obj(payload)?.entry)) {
    for (const mudanca of arr(obj(entrada)?.changes)) {
      for (const status of arr(obj(obj(mudanca)?.value)?.statuses)) {
        const s = obj(status);
        const id = str(s?.id);
        const pricing = obj(s?.pricing);
        if (!id || !pricing) continue;
        const tipo = str(pricing.type);
        const cobravel = typeof pricing.billable === "boolean" ? pricing.billable : tipo === "regular";
        porId.set(id, { waMessageId: id, categoria: str(pricing.category), tipo, cobravel });
      }
    }
  }
  return [...porId.values()];
}

/** A janela de atendimento da Meta: 24 h depois da última mensagem do cliente. */
export const HORAS_DA_JANELA = 24;

/**
 * A mensagem saiu com a janela de 24 h aberta? O `free_customer_service` já diz
 * que sim; fora isso, vale a última mensagem do cliente antes do envio.
 */
export function saiuNaJanela(c: { tipo: string | null; enviadaEm: Date; ultimaEntradaAntes: Date | null }): boolean {
  if (c.tipo === "free_customer_service") return true;
  if (!c.ultimaEntradaAntes) return false;
  const horas = (c.enviadaEm.getTime() - c.ultimaEntradaAntes.getTime()) / 3_600_000;
  return horas >= 0 && horas <= HORAS_DA_JANELA;
}

// ─── A tabela de preço ──────────────────────────────────────────────────────

export type PrecoGravado = {
  categoria: string;
  /** R$ por mensagem, com a janela de 24 h aberta. */
  dentroDaJanela: number;
  foraDaJanela: number;
  vigenteDesde: Date;
};

/** O preço que valia num instante: a linha mais nova da categoria que já tinha começado. */
export function precoVigente(precos: PrecoGravado[], categoria: CategoriaDeCobranca, em: Date): PrecoGravado | null {
  let achado: PrecoGravado | null = null;
  for (const p of precos) {
    if (p.categoria !== categoria || p.vigenteDesde.getTime() > em.getTime()) continue;
    if (!achado || p.vigenteDesde.getTime() > achado.vigenteDesde.getTime()) achado = p;
  }
  return achado;
}

/** A tabela inteira como vale agora, uma linha por categoria (ou `null`, nunca preenchida). */
export function tabelaVigente(precos: PrecoGravado[], agora: Date): Record<CategoriaDeCobranca, PrecoGravado | null> {
  return Object.fromEntries(CATEGORIAS.map((c) => [c.chave, precoVigente(precos, c.chave, agora)])) as Record<
    CategoriaDeCobranca,
    PrecoGravado | null
  >;
}

/**
 * Os trechos do período em que a tabela não muda. Quase sempre um só (o mês
 * inteiro); com um reajuste no meio do mês, dois — e cada trecho é somado com
 * o preço dele, para a mudança de hoje não reescrever o que já saiu.
 */
export function trechosDeVigencia(precos: PrecoGravado[], inicio: Date, fim: Date): { de: Date; ate: Date }[] {
  const viradas = [...new Set(precos.map((p) => p.vigenteDesde.getTime()))]
    .filter((t) => t > inicio.getTime() && t < fim.getTime())
    .sort((a, b) => a - b);
  const marcos = [inicio.getTime(), ...viradas, fim.getTime()];
  return marcos.slice(0, -1).map((de, i) => ({ de: new Date(de), ate: new Date(marcos[i + 1]!) }));
}

/** Um grupo de mensagens cobradas: mesma categoria, mesma janela, no mesmo trecho de preço. */
export type GrupoCobrado = {
  categoria: string | null;
  naJanela: boolean | null;
  quantidade: number;
  /** Um instante do trecho — é por ele que o preço é procurado. */
  em: Date;
};

export type CustoApurado = {
  /** Em centavos, arredondado no fim. */
  centavos: number;
  cobradas: number;
  /** Cobradas sem preço na tabela (categoria nunca preenchida, ou desconhecida). */
  semPreco: number;
  porCategoria: Record<CategoriaDeCobranca, { cobradas: number; centavos: number }>;
};

/** R$ com até 4 casas em décimos de milésimo — inteiro, para a soma não acumular erro. */
const emDecimos = (reais: number) => Math.round(reais * 10_000);

export function custoZerado(): CustoApurado {
  return {
    centavos: 0,
    cobradas: 0,
    semPreco: 0,
    porCategoria: Object.fromEntries(CATEGORIAS.map((c) => [c.chave, { cobradas: 0, centavos: 0 }])) as CustoApurado["porCategoria"],
  };
}

/**
 * O custo de grupos de mensagens cobradas: quantidade × o preço vigente da
 * categoria, dentro ou fora da janela. Janela desconhecida (`null`) paga o de
 * fora — o mais alto, para o gasto não sair menor do que foi.
 */
export function apurarCusto(grupos: GrupoCobrado[], precos: PrecoGravado[]): CustoApurado {
  const saida = custoZerado();
  const decimosPorCategoria = new Map<CategoriaDeCobranca, number>();
  let decimos = 0;
  for (const g of grupos) {
    if (g.quantidade <= 0) continue;
    saida.cobradas += g.quantidade;
    const categoria = categoriaDaMeta(g.categoria);
    const preco = categoria ? precoVigente(precos, categoria, g.em) : null;
    if (!categoria || !preco) {
      saida.semPreco += g.quantidade;
      if (categoria) saida.porCategoria[categoria].cobradas += g.quantidade;
      continue;
    }
    const valor = emDecimos(g.naJanela ? preco.dentroDaJanela : preco.foraDaJanela) * g.quantidade;
    decimos += valor;
    saida.porCategoria[categoria].cobradas += g.quantidade;
    decimosPorCategoria.set(categoria, (decimosPorCategoria.get(categoria) ?? 0) + valor);
  }
  saida.centavos = Math.round(decimos / 100);
  for (const [c, d] of decimosPorCategoria) saida.porCategoria[c].centavos = Math.round(d / 100);
  return saida;
}

/** A soma de vários custos (o total do mês, de todos os números). */
export function somarCustos(custos: CustoApurado[]): CustoApurado {
  const saida = custoZerado();
  for (const c of custos) {
    saida.centavos += c.centavos;
    saida.cobradas += c.cobradas;
    saida.semPreco += c.semPreco;
    for (const { chave } of CATEGORIAS) {
      saida.porCategoria[chave].cobradas += c.porCategoria[chave].cobradas;
      saida.porCategoria[chave].centavos += c.porCategoria[chave].centavos;
    }
  }
  return saida;
}

/**
 * O valor digitado, em R$: "0,35", "R$ 0,0625", "1.234,5". Vazio é `null`
 * (nada digitado); texto que não é número, negativo ou acima de R$ 1.000 por
 * mensagem é erro de digitação.
 */
export function lerPrecoDigitado(texto: string): { ok: true; valor: number | null } | { ok: false } {
  const limpo = texto.replace(/R\$/i, "").replace(/\s/g, "");
  if (limpo === "") return { ok: true, valor: null };
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return { ok: false };
  const valor = Number(normalizado);
  if (!Number.isFinite(valor) || valor < 0 || valor > 1000) return { ok: false };
  return { ok: true, valor: Math.round(valor * 10_000) / 10_000 };
}

export type PrecoDigitado = { dentro: string; fora: string };

/**
 * O que salvar da tabela digitada: uma linha nova por categoria que mudou. A
 * que ficou igual não grava nada; a que ficou em branco também não (a tabela
 * não apaga preço — zero é zero). Um dos dois em branco vale zero.
 */
export function precosParaGravar(
  vigente: Record<CategoriaDeCobranca, PrecoGravado | null>,
  digitado: Partial<Record<CategoriaDeCobranca, PrecoDigitado>>
): { ok: true; novas: { categoria: CategoriaDeCobranca; dentroDaJanela: number; foraDaJanela: number }[] } | { ok: false; erro: string } {
  const novas: { categoria: CategoriaDeCobranca; dentroDaJanela: number; foraDaJanela: number }[] = [];
  for (const { chave, rotulo } of CATEGORIAS) {
    const d = digitado[chave];
    if (!d) continue;
    const dentro = lerPrecoDigitado(d.dentro);
    const fora = lerPrecoDigitado(d.fora);
    if (!dentro.ok || !fora.ok) return { ok: false, erro: `${rotulo}: digite o valor em reais, como 0,35.` };
    if (dentro.valor === null && fora.valor === null) continue;
    const nova = { categoria: chave, dentroDaJanela: dentro.valor ?? 0, foraDaJanela: fora.valor ?? 0 };
    const atual = vigente[chave];
    if (atual && emDecimos(atual.dentroDaJanela) === emDecimos(nova.dentroDaJanela) && emDecimos(atual.foraDaJanela) === emDecimos(nova.foraDaJanela)) continue;
    novas.push(nova);
  }
  return { ok: true, novas };
}

/** O preço na tela: "R$ 0,35", "R$ 0,0625" — até 4 casas, nunca menos de 2. */
export function formatarPreco(reais: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(reais);
}

/** O preço no campo, sem o "R$": "0,35". */
export function precoNoCampo(reais: number | null | undefined): string {
  if (reais === null || reais === undefined) return "";
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false }).format(reais);
}

// ─── Os números por uso ─────────────────────────────────────────────────────

/** Para que serve o número. Os quatro códigos de integração seguem no banco; a tela agrupa por isto. */
export type UsoDoNumero = "escritorio" | "recrutamento";
export type ProvedorDoNumero = "meta" | "evolution";

export const USOS: { chave: UsoDoNumero; rotulo: string }[] = [
  { chave: "escritorio", rotulo: "Escritório" },
  { chave: "recrutamento", rotulo: "Recrutamento" },
];

/** Os códigos de WhatsApp, com o uso e o provedor — a Meta antes da Evolution em cada uso. */
export const CODIGOS_DO_WHATSAPP: { codigo: string; uso: UsoDoNumero; provedor: ProvedorDoNumero }[] = [
  { codigo: "whatsapp_atendimento", uso: "escritorio", provedor: "meta" },
  { codigo: "whatsapp_atendimento_evolution", uso: "escritorio", provedor: "evolution" },
  { codigo: "whatsapp_recrutamento", uso: "recrutamento", provedor: "meta" },
  { codigo: "whatsapp_recrutamento_evolution", uso: "recrutamento", provedor: "evolution" },
];

export function codigoDoWhatsapp(codigo: string) {
  return CODIGOS_DO_WHATSAPP.find((c) => c.codigo === codigo) ?? null;
}

/** O número é da Meta (oficial, com custo e `pricing` no status)? */
export function ehDaMeta(codigo: string): boolean {
  return codigoDoWhatsapp(codigo)?.provedor === "meta";
}

/**
 * As conexões de um uso, na ordem do catálogo (a Meta primeiro), e um lugar
 * vazio para cada código sem conexão — é o "Conectar" da tela. Conexão de
 * outro código (não é WhatsApp) não entra.
 */
export function agruparPorUso<T extends { integrationCode: string }>(
  conexoes: T[],
  uso: UsoDoNumero
): ({ codigo: string; provedor: ProvedorDoNumero; conexao: T } | { codigo: string; provedor: ProvedorDoNumero; conexao: null })[] {
  const saida: ({ codigo: string; provedor: ProvedorDoNumero; conexao: T } | { codigo: string; provedor: ProvedorDoNumero; conexao: null })[] = [];
  for (const c of CODIGOS_DO_WHATSAPP) {
    if (c.uso !== uso) continue;
    const doCodigo = conexoes.filter((x) => x.integrationCode === c.codigo);
    if (doCodigo.length === 0) saida.push({ codigo: c.codigo, provedor: c.provedor, conexao: null });
    for (const conexao of doCodigo) saida.push({ codigo: c.codigo, provedor: c.provedor, conexao });
  }
  return saida;
}

/** Os totais do topo: números conectados (ligados), mensagens enviadas, gasto e números com problema. */
export function totaisDoMes(numeros: { ligada: boolean; problema: boolean; enviadas: number; centavos: number }[]) {
  return {
    conectados: numeros.filter((n) => n.ligada).length,
    enviadas: numeros.reduce((s, n) => s + n.enviadas, 0),
    centavos: numeros.reduce((s, n) => s + n.centavos, 0),
    comProblema: numeros.filter((n) => n.problema).length,
  };
}
