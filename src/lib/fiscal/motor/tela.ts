// O que toda tela fiscal no modo real precisa antes de desenhar (22/10/2026):
// o motor do escritório, o recorte conferido contra o alcance, o mapa
// Company ↔ estabelecimento e os módulos que a pessoa abre.
//
// O recorte vem da faixa "Trabalhando em" para quem a usa (06/12/2026,
// MEL-1132): a raiz e o estabelecimento saem da empresa em foco, e a URL não
// escolhe. Quem é de um setor com a faixa desligada segue com a raiz e o
// estabelecimento da URL, como antes.

import "server-only";
import { getAuthContext, canViewSector, type AuthContext } from "@/lib/auth/context";
import { getTenantModuleStates } from "@/lib/modules";
import { ErroDoMotor } from "@/lib/sped/motor";
import { lerEmpresaEmFoco, podeUsarOFoco } from "@/lib/empresas/focoServidor";
import type { FocoNaTela } from "@/lib/empresas/ultimaEmpresa";
import { abrirMotor, empresaDaRaiz, estabelecimentosDaRaiz, type MotorDoEscritorio } from "./servidor";
import {
  contextoDaUrl, contextoDoFoco, pedidaForaDaFaixa, raizDaEmpresaNoMotor, soDigitos,
  type ContextoDoMotor, type EstabelecimentoVisivel, type FaltaNoMotor, type MapaDaRaiz,
} from "./estabelecimentos";
import { param } from "./url";

/** O recorte pela faixa: a empresa em foco e o que falta para a tela abrir nela. */
export type FocoDoMotor = {
  /**
   * A empresa em foco como a fileira da tela a mostra (`FiltroDaEmpresa`): a
   * conferência com a faixa e o aviso do link que pedia outra empresa. `null`
   * sem empresa em foco.
   */
  naTela: FocoNaTela | null;
  /**
   * Por que a tela não abre: sem empresa em foco (`escolher`) ou a empresa
   * fora do motor. `null` quando a tela abre nela.
   */
  falta: "escolher" | FaltaNoMotor | null;
  /** A raiz do CNPJ da empresa em foco, quando ela tem CNPJ. */
  raiz: string | null;
};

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
  /** O recorte pela faixa "Trabalhando em" (06/12/2026). Sem ele, o recorte é o da URL. */
  foco?: FocoDoMotor;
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

type LeituraDoMapa = { mapa: MapaDaRaiz; erro: string | null; codigoDoErro: string | null };

async function lerMapa(tenantId: string, raiz: string): Promise<LeituraDoMapa> {
  try {
    return { mapa: await estabelecimentosDaRaiz(tenantId, raiz), erro: null, codigoDoErro: null };
  } catch (err) {
    if (!(err instanceof ErroDoMotor)) console.error("[fiscal/motor] estabelecimentos", err);
    return {
      mapa: VAZIO,
      erro: err instanceof ErroDoMotor ? err.message : "Não foi possível ler os estabelecimentos no motor SPED.",
      codigoDoErro: err instanceof ErroDoMotor ? err.codigo : null,
    };
  }
}

/**
 * `comFaixa: false`: a tela escolhe a raiz pela URL mesmo para quem usa a
 * faixa — as Configurações do motor, que mostram a raiz inteira e são onde se
 * resolve a empresa que não está no motor.
 */
export async function prepararTelaDoMotor(
  params: Record<string, string | string[] | undefined>,
  opcoes: { comFaixa?: boolean } = {},
): Promise<TelaDoMotor | null> {
  const ctx = await getAuthContext();
  const motor = await abrirMotor(ctx.tenantId);
  if (!motor) return null;
  const estados = await getTenantModuleStates(ctx.tenantId);
  const modulos = estados.filter((m) => m.enabled && canViewSector(ctx, m.sectorCodes)).map((m) => m.code);
  if (opcoes.comFaixa !== false && (await podeUsarOFoco(ctx))) return prepararPelaFaixa(ctx, motor, modulos, params);

  const pedida = param(params, "raiz");
  const raiz = pedida && motor.raizes.includes(pedida) ? pedida : motor.raizes[0];
  const { mapa, erro, codigoDoErro } = raiz ? await lerMapa(ctx.tenantId, raiz) : { mapa: VAZIO, erro: null, codigoDoErro: null };
  const contexto = contextoDaUrl({ raiz, estab: param(params, "estab"), competencia: param(params, "competencia") }, motor.raizes, () => mapa.visiveis);
  const estabelecimento = contexto?.estabelecimentoId ? mapa.visiveis.find((e) => e.id === contexto.estabelecimentoId) ?? null : null;
  return { ctx, motor, contexto, mapa, estabelecimento, modulos, erro, codigoDoErro };
}

/**
 * O recorte pela empresa em foco. A raiz são os 8 primeiros dígitos do CNPJ
 * dela; o estabelecimento, o dela no motor. Sem empresa, ou com a empresa
 * fora do motor, a tela fica sem recorte (`contexto` nulo) e o casco diz o
 * que falta. A URL só serve para a competência e para o aviso do link que
 * pedia outra empresa.
 */
async function prepararPelaFaixa(
  ctx: AuthContext,
  motor: MotorDoEscritorio,
  modulos: string[],
  params: Record<string, string | string[] | undefined>,
): Promise<TelaDoMotor> {
  const base = { ctx, motor, contexto: null, mapa: VAZIO, estabelecimento: null, modulos, erro: null, codigoDoErro: null };
  const foco = await lerEmpresaEmFoco(ctx);
  if (!foco) return { ...base, foco: { naTela: null, falta: "escolher", raiz: null } };

  const daRaiz = raizDaEmpresaNoMotor(foco.cnpj, motor.raizes);
  if ("falta" in daRaiz) {
    return { ...base, foco: { naTela: { ...foco, pedida: null }, falta: daRaiz.falta, raiz: soDigitos(foco.cnpj).slice(0, 8) || null } };
  }
  const { raiz } = daRaiz;
  const { mapa, erro, codigoDoErro } = await lerMapa(ctx.tenantId, raiz);

  const pedida = pedidaForaDaFaixa({ raiz: param(params, "raiz"), estab: param(params, "estab") }, raiz, motor.raizes, mapa.visiveis, foco.grupo);
  let daUrl: FocoNaTela["pedida"] = null;
  if (pedida?.tipo === "empresa") daUrl = { id: pedida.companyId, nome: pedida.nome };
  else if (pedida?.tipo === "raiz") {
    const outra = await empresaDaRaiz(ctx.tenantId, pedida.raiz);
    if (outra && !foco.grupo.includes(outra.id)) daUrl = { id: outra.id, nome: outra.nome };
  }
  const naTela: FocoNaTela = { ...foco, pedida: daUrl };

  const recorte = contextoDoFoco(foco.companyId, raiz, mapa.visiveis, param(params, "competencia"));
  if (recorte) return { ...base, mapa, erro, codigoDoErro, contexto: recorte.contexto, estabelecimento: recorte.estabelecimento, foco: { naTela, falta: null, raiz } };
  // O motor não respondeu: a tela segue com o aviso da falha, como fazia sem a faixa.
  if (erro) {
    const contexto = contextoDaUrl({ raiz, competencia: param(params, "competencia") }, [raiz], () => []);
    return { ...base, mapa, erro, codigoDoErro, contexto, foco: { naTela, falta: null, raiz } };
  }
  return { ...base, mapa, foco: { naTela, falta: "sem_estabelecimento", raiz } };
}

// `doMotor` mora em `./leitura` (sem auth nem banco, para os carregadores das telas serem testáveis).
export { doMotor, type Leitura, type FalhaDaLeitura } from "./leitura";
