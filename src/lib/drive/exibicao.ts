// O modo de exibição dos Arquivos (18/12/2026, MEL-1478, decisão I3): Detalhes
// (a lista com colunas) ou Grade (cartões com miniatura), lembrado por pessoa
// em cada pasta, como o "Exibir" do Explorador. Regras puras — a tela e o
// servidor importam daqui; a gravação está em ./exibicaoServidor.ts.
//
// Tudo numa preferência só (`arquivos.exibicao`), enxuta:
// - `pastas`: o modo escolhido em cada pasta, as mais recentes por último, até
//   `MAXIMO_DE_PASTAS` (a mais antiga sai);
// - `padrao`: o modo das pastas em que a pessoa nunca escolheu. Muda quando ela
//   escolhe no primeiro nível (a lista de pastas da empresa ou do escritório);
// - `tamanho`: P, M ou G, o mesmo em toda a grade;
// - `dispensadas`: as pastas em que a pessoa fechou a sugestão "Ver em grade".

export type ModoDeExibicao = "detalhes" | "grade";
export type TamanhoDaGrade = "p" | "m" | "g";

export const MODOS: readonly ModoDeExibicao[] = ["detalhes", "grade"];
export const TAMANHOS: readonly TamanhoDaGrade[] = ["p", "m", "g"];

/** Quantas pastas guardam o modo, e quantas a sugestão dispensada. */
export const MAXIMO_DE_PASTAS = 200;

export type PreferenciaDeExibicao = {
  padrao: ModoDeExibicao;
  tamanho: TamanhoDaGrade;
  pastas: Record<string, ModoDeExibicao>;
  dispensadas: string[];
};

export const EXIBICAO_DE_SEMPRE: PreferenciaDeExibicao = { padrao: "detalhes", tamanho: "m", pastas: {}, dispensadas: [] };

const ehModo = (v: unknown): v is ModoDeExibicao => v === "detalhes" || v === "grade";
const ehTamanho = (v: unknown): v is TamanhoDaGrade => v === "p" || v === "m" || v === "g";
const ehId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 191;

/** O valor guardado, conferido: o que não tem a forma certa vira o de sempre. */
export function lerExibicao(valor: unknown): PreferenciaDeExibicao {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return { ...EXIBICAO_DE_SEMPRE, pastas: {}, dispensadas: [] };
  const v = valor as Record<string, unknown>;
  const pastas: Record<string, ModoDeExibicao> = {};
  if (v.pastas && typeof v.pastas === "object" && !Array.isArray(v.pastas)) {
    for (const [id, modo] of Object.entries(v.pastas as Record<string, unknown>).slice(-MAXIMO_DE_PASTAS)) if (ehId(id) && ehModo(modo)) pastas[id] = modo;
  }
  const dispensadas = Array.isArray(v.dispensadas) ? [...new Set(v.dispensadas.filter(ehId))].slice(-MAXIMO_DE_PASTAS) : [];
  return { padrao: ehModo(v.padrao) ? v.padrao : "detalhes", tamanho: ehTamanho(v.tamanho) ? v.tamanho : "m", pastas, dispensadas };
}

/** O modo de uma pasta (`null`: o primeiro nível) e se foi a pessoa que escolheu ali. */
export function modoDaPasta(pref: PreferenciaDeExibicao, pastaId: string | null): { modo: ModoDeExibicao; escolhido: boolean } {
  const escolhido = pastaId ? pref.pastas[pastaId] : undefined;
  return escolhido ? { modo: escolhido, escolhido: true } : { modo: pref.padrao, escolhido: false };
}

/**
 * Guarda o modo escolhido. Numa pasta, vale para ela (e a pasta vai para o fim
 * da fila, a última a sair). No primeiro nível, vira o padrão da pessoa.
 */
export function escolherModo(pref: PreferenciaDeExibicao, pastaId: string | null, modo: ModoDeExibicao): PreferenciaDeExibicao {
  if (!pastaId) return { ...pref, padrao: modo };
  const resto = Object.entries(pref.pastas).filter(([id]) => id !== pastaId);
  const pastas = Object.fromEntries([...resto, [pastaId, modo]].slice(-MAXIMO_DE_PASTAS));
  return { ...pref, pastas };
}

export function escolherTamanho(pref: PreferenciaDeExibicao, tamanho: TamanhoDaGrade): PreferenciaDeExibicao {
  return { ...pref, tamanho };
}

/** Fecha a sugestão "Ver em grade" desta pasta, para esta pessoa. */
export function dispensarSugestao(pref: PreferenciaDeExibicao, pastaId: string): PreferenciaDeExibicao {
  return { ...pref, dispensadas: [...pref.dispensadas.filter((id) => id !== pastaId), pastaId].slice(-MAXIMO_DE_PASTAS) };
}

/** A fração dos arquivos que vira miniatura boa de ver na grade. */
export const FRACAO_PARA_SUGERIR = 0.6;
/** Com menos que isto, a lista já mostra tudo: nem sugere. */
export const MINIMO_PARA_SUGERIR = 3;

/** Foto ou PDF, pelo tipo gravado (ou pela extensão, quando o tipo não diz). */
export function ehFotoOuPdf(a: { mime: string; nome: string }): boolean {
  const m = a.mime.toLowerCase();
  if (m === "application/pdf" || m.startsWith("image/")) return true;
  return /\.(pdf|png|jpe?g|gif|webp|bmp|tiff?|heic)$/i.test(a.nome);
}

/**
 * A sugestão discreta "Ver em grade" (I3): numa pasta em que a pessoa nunca
 * escolheu o modo nem fechou a sugestão, está em Detalhes, e pelo menos
 * `FRACAO_PARA_SUGERIR` dos arquivos (os da página aberta) são foto ou PDF.
 * Nunca troca sozinha.
 */
export function sugerirGrade(pref: PreferenciaDeExibicao, pastaId: string | null, arquivos: readonly { mime: string; nome: string }[]): boolean {
  if (!pastaId || arquivos.length < MINIMO_PARA_SUGERIR) return false;
  const { modo, escolhido } = modoDaPasta(pref, pastaId);
  if (escolhido || modo === "grade" || pref.dispensadas.includes(pastaId)) return false;
  return arquivos.filter(ehFotoOuPdf).length / arquivos.length >= FRACAO_PARA_SUGERIR;
}

/** O que a tela recebe: o modo da pasta aberta, o tamanho e a sugestão. */
export type ExibicaoNaTela = { modo: ModoDeExibicao; tamanho: TamanhoDaGrade; sugerirGrade: boolean };

export function exibicaoNaTela(pref: PreferenciaDeExibicao, pastaId: string | null, arquivos: readonly { mime: string; nome: string }[]): ExibicaoNaTela {
  return { modo: modoDaPasta(pref, pastaId).modo, tamanho: pref.tamanho, sugerirGrade: sugerirGrade(pref, pastaId, arquivos) };
}

/** O que a tela pede para guardar. */
export type MudancaDeExibicao =
  | { tipo: "modo"; pastaId: string | null; modo: ModoDeExibicao }
  | { tipo: "tamanho"; tamanho: TamanhoDaGrade }
  | { tipo: "dispensar"; pastaId: string };

/** Aplica o que a tela pediu; `null` quando o pedido não tem a forma certa. */
export function aplicarMudanca(pref: PreferenciaDeExibicao, m: unknown): PreferenciaDeExibicao | null {
  if (!m || typeof m !== "object") return null;
  const x = m as Record<string, unknown>;
  if (x.tipo === "modo" && ehModo(x.modo) && (x.pastaId === null || ehId(x.pastaId))) return escolherModo(pref, x.pastaId, x.modo);
  if (x.tipo === "tamanho" && ehTamanho(x.tamanho)) return escolherTamanho(pref, x.tamanho);
  if (x.tipo === "dispensar" && ehId(x.pastaId)) return dispensarSugestao(pref, x.pastaId);
  return null;
}
