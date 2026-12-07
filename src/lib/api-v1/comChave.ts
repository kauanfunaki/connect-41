import { autenticarChave, type AtorDaChave, type ChaveIdentificada } from "@/lib/chaves-api/servidor";
import type { EscopoDaChave } from "@/lib/chaves-api/regras";
import { ipDosCabecalhos } from "@/lib/auditoria/origem";
import { ErroApi } from "./erros";
import { SEM_CACHE, comId, idDaChamada, origemPublica, respostaDeErro } from "./http";
import { cabecalhosDaFolga, conferirLimite, type Folga } from "./limite";
import { registrarChamada } from "./registroDeChamadas";

// As rotas da chave do escritório (07/12/2026, FUN-1161): o mesmo desenho da
// `responderApi` do token pessoal — JSON, sem cache, `X-Request-Id`, erro em
// `{ "error": { "code", "message", "requestId" } }` —, com o limite por minuto
// e por dia (`RateLimit-*` em toda resposta, `Retry-After` no 429) e a linha
// no log de chamadas. A chave é o ator: nenhuma pessoa age por ela, e todo
// dado sai do escritório dela, nunca de um id da URL.

/** O que a rota devolve: o JSON (com quantos registros saíram) ou um arquivo. */
export type SaidaDaRota =
  | { corpo: unknown; registros: number | null }
  | { arquivo: { bytes: Uint8Array; tipo: string; nome: string } };

/** O nome do arquivo no `Content-Disposition`, em ASCII e em UTF-8. */
function disposicao(nome: string): string {
  const ascii = nome.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}

export async function responderComChave(
  request: Request,
  opcoes: { escopo: EscopoDaChave | null; rota: string },
  fn: (ator: AtorDaChave, base: string) => Promise<SaidaDaRota>,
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
    const saida = await fn(ator, origemPublica(request));
    const cabecalhos = { ...comId(requestId, SEM_CACHE), ...cabecalhosDaFolga(folga) };
    if ("arquivo" in saida) {
      registros = 1;
      resposta = new Response(new Uint8Array(saida.arquivo.bytes), {
        headers: { ...cabecalhos, "Content-Type": saida.arquivo.tipo, "Content-Disposition": disposicao(saida.arquivo.nome), "X-Content-Type-Options": "nosniff" },
      });
    } else {
      registros = saida.registros;
      resposta = Response.json(saida.corpo, { headers: cabecalhos });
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
