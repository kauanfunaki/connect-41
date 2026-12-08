// Os erros da API pública do Connect (`/api/v1`) e do servidor MCP (05/11/2026).
// Toda resposta de erro tem o mesmo formato — `{ "error": { "code", "message" } }`
// —, com um código estável (para o script e a IA decidirem o que fazer) e uma
// mensagem em português que diz o que aconteceu e como resolver.

export const CODIGOS_DE_ERRO = {
  unauthenticated: 401,
  invalid_token: 401,
  expired_token: 401,
  revoked_token: 401,
  insufficient_scope: 403,
  // A lista de IPs da chave do escritório (07/12/2026, FUN-1161).
  ip_not_allowed: 403,
  office_unavailable: 403,
  module_disabled: 403,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  // A escrita pela chave do escritório (08/12/2026, FUN-1217): a mesma Idempotency-Key
  // com outro pedido (ou com o primeiro ainda em andamento) é 409; o If-Match da
  // tarefa que não é o atual, 412; a escrita sem o cabeçalho que ela pede, 428.
  idempotency_conflict: 409,
  precondition_failed: 412,
  precondition_required: 428,
  payload_too_large: 413,
  validation_error: 422,
  // O limite por minuto da chave e a cota por dia do escritório (07/12/2026, FUN-1161), com Retry-After.
  rate_limited: 429,
  quota_exceeded: 429,
  invalid_json: 400,
  internal_error: 500,
  // O serviço de fora de que a resposta depende (o motor do SPED, para o XML) não está ligado ou não respondeu.
  unavailable: 503,
} as const;
export type CodigoDeErro = keyof typeof CODIGOS_DE_ERRO;

export class ErroApi extends Error {
  readonly status: number;
  /** `cabecalhos`: o que vai junto na resposta do erro (o `Retry-After` do 429). */
  constructor(public readonly code: CodigoDeErro, message: string, public readonly details?: unknown, public readonly cabecalhos?: Record<string, string>) {
    super(message);
    this.status = CODIGOS_DE_ERRO[code];
  }
}
