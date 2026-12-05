// O que a bateria de isolamento (TES-1028) procura na resposta: o texto
// marcado do outro escritório, ou um id dele que não foi o pedido. A resposta
// vira texto aqui — valor de Server Action, Response de rota (corpo e cabeçalhos),
// árvore do React de página, mensagem de erro.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const CUID = /\bc[a-z0-9]{24}\b/g;
const LIMITE = 4 * 1024 * 1024;

/** Junta em texto tudo o que dá para ler de um valor, sem seguir função nem ciclo. */
export async function textoDaResposta(valor: unknown): Promise<string> {
  const partes: string[] = [];
  let tamanho = 0;
  const vistos = new WeakSet<object>();
  const add = (s: string) => {
    if (tamanho > LIMITE) return;
    partes.push(s);
    tamanho += s.length;
  };
  const andar = async (v: unknown, fundo: number): Promise<void> => {
    if (v === null || v === undefined || fundo > 60 || tamanho > LIMITE) return;
    if (typeof v === "string") return add(v);
    if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") return add(String(v));
    if (typeof v !== "object") return;
    if (vistos.has(v)) return;
    vistos.add(v);
    if (v instanceof Response) {
      add(`status ${v.status}`);
      v.headers.forEach((valor, nome) => add(`${nome}: ${valor}`));
      try {
        const buf = Buffer.from(await v.clone().arrayBuffer());
        add(buf.subarray(0, LIMITE).toString("latin1"));
        add(buf.subarray(0, LIMITE).toString("utf8"));
      } catch {
        /* corpo já lido ou em fluxo que não fecha */
      }
      return;
    }
    if (v instanceof Error) {
      add(v.message);
      const d = (v as { digest?: unknown }).digest;
      if (typeof d === "string") add(d);
      if (v.cause) await andar(v.cause, fundo + 1);
      return;
    }
    if (Buffer.isBuffer(v) || v instanceof Uint8Array) return add(Buffer.from(v).subarray(0, LIMITE).toString("latin1"));
    if (v instanceof Date) return add(v.toISOString());
    if (v instanceof Map) {
      for (const [k, x] of v) {
        await andar(k, fundo + 1);
        await andar(x, fundo + 1);
      }
      return;
    }
    if (v instanceof Set || Array.isArray(v)) {
      for (const x of v) await andar(x, fundo + 1);
      return;
    }
    if (typeof FormData !== "undefined" && v instanceof FormData) {
      for (const [k, x] of v.entries()) add(`${k}=${typeof x === "string" ? x : "[arquivo]"}`);
      return;
    }
    if (typeof (v as { then?: unknown }).then === "function") {
      try {
        await andar(await (v as Promise<unknown>), fundo + 1);
      } catch (e) {
        await andar(e, fundo + 1);
      }
      return;
    }
    for (const [k, x] of Object.entries(v)) {
      if (k === "_owner" || k === "_store" || k === "$$typeof") continue;
      if (typeof x === "function") continue;
      add(k);
      await andar(x, fundo + 1);
    }
  };
  await andar(valor, 0);
  return partes.join("\n");
}

export interface Vazamento {
  /** O marcador do outro escritório apareceu. */
  marcador: boolean;
  /** Ids do outro escritório na resposta, fora os que foram pedidos. */
  ids: string[];
}

export function procurarVazamento(texto: string, marcador: string, idsDoOutro: ReadonlySet<string>, pedidos: ReadonlySet<string>): Vazamento {
  const achados = new Set<string>();
  for (const re of [UUID, CUID]) {
    for (const m of texto.matchAll(re)) {
      const id = re === UUID ? m[0].toLowerCase() : m[0];
      if (idsDoOutro.has(id) && !pedidos.has(id)) achados.add(id);
    }
  }
  return { marcador: texto.includes(marcador), ids: [...achados] };
}

/** Os ids que foram para a chamada (argumentos, URL, corpo), para não contar eco do pedido como vazamento. */
export function idsPedidos(...valores: unknown[]): Set<string> {
  const s = new Set<string>();
  const andar = (v: unknown, fundo: number) => {
    if (v === null || v === undefined || fundo > 8) return;
    if (typeof v === "string") {
      for (const m of v.matchAll(UUID)) s.add(m[0].toLowerCase());
      for (const m of v.matchAll(CUID)) s.add(m[0]);
      return;
    }
    if (typeof FormData !== "undefined" && v instanceof FormData) {
      for (const [, x] of v.entries()) andar(x, fundo + 1);
      return;
    }
    if (Array.isArray(v)) return v.forEach((x) => andar(x, fundo + 1));
    if (typeof v === "object") for (const x of Object.values(v)) andar(x, fundo + 1);
  };
  for (const v of valores) andar(v, 0);
  return s;
}
