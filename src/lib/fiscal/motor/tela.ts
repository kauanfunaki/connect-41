// O que toda tela fiscal no modo real precisa antes de desenhar (22/10/2026):
// o motor do escritório, o recorte da URL conferido contra o alcance, o mapa
// Company ↔ estabelecimento e os módulos que a pessoa abre.

import "server-only";
import { getAuthContext, canViewSector, type AuthContext } from "@/lib/auth/context";
import { getTenantModuleStates } from "@/lib/modules";
import { ErroDoMotor } from "@/lib/sped/motor";
import { abrirMotor, estabelecimentosDaRaiz, type MotorDoEscritorio } from "./servidor";
import { contextoDaUrl, type ContextoDoMotor, type EstabelecimentoVisivel, type MapaDaRaiz } from "./estabelecimentos";
import { param } from "./url";

export type TelaDoMotor = {
  contabil?: { empresaId: string };
  ctx: AuthContext;
  motor: MotorDoEscritorio;
  contexto: ContextoDoMotor | null;
  mapa: MapaDaRaiz;
  estabelecimento: EstabelecimentoVisivel | null;
  modulos: string[];
  /** Falha ao ler os estabelecimentos (motor fora, raiz não liberada...). */
  erro: string | null;
  /** O código do motor dessa falha (`integracao_desligada`...), quando veio um. */
  codigoDoErro?: string | null;
};

/**
 * Falhas que valem para toda leitura da tela (05/12/2026, Ajustes Connect
 * ponto 20): com a integração desligada, o token recusado ou o motor fora, as
 * leituras da tela falham pelo mesmo motivo. O casco mostra o aviso uma vez e
 * não desenha o conteúdo, que repetia a mesma frase (duas vezes em
 * Importações, três em Recusados).
 */
export const FALHAS_DA_TELA_INTEIRA: ReadonlySet<string> = new Set([
  "integracao_desligada", "nao_autenticado", "raiz_nao_permitida", "banco_indisponivel", "falha_de_rede", "tempo_esgotado",
]);

const VAZIO: MapaDaRaiz = { visiveis: [], semCadastro: [], semMotor: [] };

export async function prepararTelaDoMotor(params: Record<string, string | string[] | undefined>): Promise<TelaDoMotor | null> {
  const ctx = await getAuthContext();
  const motor = await abrirMotor(ctx.tenantId);
  if (!motor) return null;
  const estados = await getTenantModuleStates(ctx.tenantId);
  const modulos = estados.filter((m) => m.enabled && canViewSector(ctx, m.sectorCodes)).map((m) => m.code);
  const pedida = param(params, "raiz");
  const raiz = pedida && motor.raizes.includes(pedida) ? pedida : motor.raizes[0];
  let mapa = VAZIO;
  let erro: string | null = null;
  let codigoDoErro: string | null = null;
  if (raiz) {
    try {
      mapa = await estabelecimentosDaRaiz(ctx.tenantId, raiz);
    } catch (err) {
      erro = err instanceof ErroDoMotor ? err.message : "Não foi possível ler os estabelecimentos no motor SPED.";
      codigoDoErro = err instanceof ErroDoMotor ? err.codigo : null;
      if (!(err instanceof ErroDoMotor)) console.error("[fiscal/motor] estabelecimentos", err);
    }
  }
  const contexto = contextoDaUrl({ raiz, estab: param(params, "estab"), competencia: param(params, "competencia") }, motor.raizes, () => mapa.visiveis);
  const estabelecimento = contexto?.estabelecimentoId ? mapa.visiveis.find((e) => e.id === contexto.estabelecimentoId) ?? null : null;
  return { ctx, motor, contexto, mapa, estabelecimento, modulos, erro, codigoDoErro };
}

// `doMotor` mora em `./leitura` (sem auth nem banco, para os carregadores das telas serem testáveis).
export { doMotor, type Leitura, type FalhaDaLeitura } from "./leitura";
