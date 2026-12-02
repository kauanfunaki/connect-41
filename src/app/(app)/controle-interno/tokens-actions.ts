"use server";

import { headers } from "next/headers";
import { getAuthContext } from "@/lib/auth/context";
import { ErroApi } from "@/lib/api-v1/erros";
import { podeNoModulo } from "@/lib/auth/modulo";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_TECH_INTERNO } from "@/lib/tech-interno/regras";
import { MODULO_ACADEMIA } from "@/lib/academia/regras";
import { baseDomain, hostSuffix, sectorHost } from "@/lib/auth/activeSector";
import { origemDoComando } from "@/lib/tokens-pessoais/regras";
import { criarTokenPessoal, listarMeusTokens, listarTokensDoEscritorio, revogarTokenPessoal, type TokenListado } from "@/lib/tokens-pessoais/servidor";

// Os tokens de acesso pelo painel "Conectar IA" do Controle interno
// (02/12/2026, melhoria-957; eram uma seção de Configurações › Sua conta desde
// 05/11/2026). O token em claro volta só na resposta de criar, uma vez; não vai
// para log nem para a URL. Sem `revalidatePath`: o painel guarda a lista no
// próprio estado, e recarregar a lista de itens a cada token não serviria a nada.

type Falha = { error: string };

function mensagem(e: unknown): Falha {
  if (e instanceof ErroApi) return { error: e.message };
  console.error("[tokens-pessoais] Falha na operação", e instanceof Error ? e.name : "erro");
  return { error: "Não foi possível concluir. Atualize a página para conferir antes de tentar de novo." };
}

export type DadosDosTokens = {
  meus: TokenListado[];
  /** Só para o administrador: os ativos de todo o escritório. */
  doEscritorio: TokenListado[] | null;
  podeEscrever: boolean;
  /** A Academia está ligada: aparece a opção do token só do ranking. */
  academiaLigada: boolean;
  /** Quem trocou de escritório (o Super Admin) cria só no de origem. */
  noEscritorioDeOrigem: boolean;
  /** O endereço do Connect, para o comando de cada ferramenta. */
  origem: string;
  /** A hora do servidor, para o "usado há" e o "vence em breve". */
  agora: string;
};

/**
 * O que o painel mostra ao abrir. Lido só quando a pessoa abre o painel, e não
 * a cada visita à lista de itens. A régua é a de criar o token: ver o Controle
 * interno (`criarTokenPessoal` confere de novo).
 */
export async function carregarTokensAction(): Promise<{ ok: true; dados: DadosDosTokens } | Falha> {
  try {
    const ctx = await getAuthContext();
    if (!await podeNoModulo(ctx, MODULO_TECH_INTERNO, "ver")) return { error: "O Controle interno não está disponível para você." };
    const [meus, doEscritorio, podeEscrever, h, academiaLigada] = await Promise.all([
      listarMeusTokens(ctx), listarTokensDoEscritorio(ctx), podeNoModulo(ctx, MODULO_TECH_INTERNO, "agir"), headers(),
      // O token só do ranking da Academia (10/11/2026), para o post do Slack.
      isModuleEnabled(ctx.tenantId, MODULO_ACADEMIA),
    ]);
    const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host") || "localhost:3000";
    const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" || host.startsWith("localhost") ? "http" : "https";
    // O endereço neutro (`app.`), e não o do setor da página (05/11/2026).
    const origem = origemDoComando(`${proto}://${host}`, sectorHost(null, baseDomain(), hostSuffix()));
    return {
      ok: true,
      dados: { meus, doEscritorio, podeEscrever, academiaLigada, noEscritorioDeOrigem: ctx.tenantId === ctx.homeTenantId, origem, agora: new Date().toISOString() },
    };
  } catch (e) { return mensagem(e); }
}

export async function criarTokenAction(dados: { name: string; scopes: string[]; days: number }): Promise<{ ok: true; token: string; registro: TokenListado } | Falha> {
  try {
    const r = await criarTokenPessoal(await getAuthContext(), dados);
    return { ok: true, ...r };
  } catch (e) { return mensagem(e); }
}

export async function revogarTokenAction(id: string): Promise<{ ok: true; registro: TokenListado } | Falha> {
  try {
    const registro = await revogarTokenPessoal(await getAuthContext(), id);
    return { ok: true, registro };
  } catch (e) { return mensagem(e); }
}
