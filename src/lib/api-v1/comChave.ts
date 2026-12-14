import { autenticarChave, type AtorDaChave, type ChaveIdentificada } from "@/lib/chaves-api/servidor";
import type { EscopoDaChave } from "@/lib/chaves-api/regras";
import { ipDosCabecalhos } from "@/lib/auditoria/origem";
import { ErroApi } from "./erros";
import { SEM_CACHE, comId, idDaChamada, origemPublica, respostaDeErro } from "./http";
import { cabecalhosDaFolga, conferirLimite, type Folga } from "./limite";
import { registrarChamada } from "./registroDeChamadas";
import { comChamadaEmCurso } from "./chamadaEmCurso";

// As rotas da chave do escritório (07/12/2026, FUN-1161): o mesmo desenho da
// `responderApi` do token pessoal — JSON, sem cache, `X-Request-Id`, erro em
// `{ "error": { "code", "message", "requestId" } }` —, com o limite por minuto
// e por dia (`RateLimit-*` em toda resposta, `Retry-After` no 429) e a linha
// no log de chamadas. A chave é o ator: nenhuma pessoa age por ela, e todo
// dado sai do escritório dela, nunca de um id da URL.
//
// A escrita (08/12/2026, fase 2, FUN-1217) passa por aqui também: a rota roda
// dentro da "chamada em curso" (`chamadaEmCurso.ts`), e o que ela gravar na
// Auditoria leva o nome da chave e o requestId.

/** O que a rota devolve: o JSON (com quantos registros saíram) ou um arquivo. */
export type SaidaDaRota =
  | {
      corpo: unknown;
      registros: number | null;
      /** 200 por padrão; 201 na criação (fase 2). */
      status?: number;
      /** Cabeçalhos a mais: o `ETag` da tarefa, o `Idempotent-Replayed` da repetição. */
      cabecalhos?: Record<string, string>;
    }
  | { arquivo: { bytes: Uint8Array; tipo: string; nome: string } }
  /**
   * O arquivo em fluxo (12/12/2026, MIG-1120): os Arquivos têm até 100 MB, e o
   * corpo sai aos pedaços em vez de juntar tudo na memória. O log da chamada é
   * gravado quando a resposta começa, então a duração não conta a transferência.
   */
  | { arquivo: { stream: ReadableStream<Uint8Array>; tamanho: number | null; tipo: string; nome: string } };

/** O nome do arquivo no `Content-Disposition`, em ASCII e em UTF-8. */
function disposicao(nome: string): string {
  const ascii = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}

export async function responderComChave(
  request: Request,
  opcoes: { escopo: EscopoDaChave | null; rota: string },
  fn: (ator: AtorDaChave, base: string, requestId: string) => Promise<SaidaDaRota>,
): Promise<Response> {
  const inicio = Date.now();
  const requestId = idDaChamada(request);
  const ip = ipDosCabecalhos(request.headers);
  let identificada: ChaveIdentificada | null = null;
  let folga: Folga | null = null;
  let registros: number | null = null;
  let resposta: Response;
  let erro: string | null = null;
  try {
    const ator = await autenticarChave(request, opcoes.escopo, ip, (c) => { identificada = c; });
    folga = await conferirLimite(ator.tenantId, ator.chave.id);
    const saida = await comChamadaEmCurso({ chaveId: ator.chave.id, chaveNome: ator.chave.nome, requestId }, () => fn(ator, origemPublica(request), requestId));
    const cabecalhos = { ...comId(requestId, SEM_CACHE), ...cabecalhosDaFolga(folga) };
    if ("arquivo" in saida) {
      registros = 1;
      const a = saida.arquivo;
      const doArquivo: Record<string, string> = { "Content-Type": a.tipo, "Content-Disposition": disposicao(a.nome), "X-Content-Type-Options": "nosniff" };
      if ("stream" in a && a.tamanho !== null) doArquivo["Content-Length"] = String(a.tamanho);
      resposta = new Response("stream" in a ? a.stream : new Uint8Array(a.bytes), { headers: { ...cabecalhos, ...doArquivo } });
    } else {
      registros = saida.registros;
      resposta = Response.json(saida.corpo, { status: saida.status ?? 200, headers: { ...cabecalhos, ...saida.cabecalhos } });
    }
  } catch (e) {
    erro = e instanceof ErroApi ? e.code : "internal_error";
    resposta = respostaDeErro(e, requestId);
    if (folga && !(e instanceof ErroApi && e.status === 429)) for (const [k, v] of Object.entries(cabecalhosDaFolga(folga))) resposta.headers.set(k, v);
  }
  // A chamada com chave achada entra no log, mesmo recusada (revogada, sem escopo, no limite).
  const chave = identificada as ChaveIdentificada | null;
  if (chave) {
    await registrarChamada({
      tenantId: chave.tenantId, apiKeyId: chave.id, keyName: chave.nome, method: request.method, route: opcoes.rota,
      status: resposta.status, errorCode: erro, durationMs: Date.now() - inicio, records: erro ? null : registros,
      ip, userAgent: request.headers.get("user-agent"), requestId,
    });
  }
  return resposta;
}

/** O 404 de sempre: o id que não existe e o de outro escritório respondem igual. */
export function naoEncontrado(mensagem: string): never {
  throw new ErroApi("not_found", `${mensagem} O id pode não existir ou ser de outro escritório.`);
}
