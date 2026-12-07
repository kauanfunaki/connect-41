// O lado servidor das telas fiscais no modo real (22/10/2026): credencial,
// alcance, ator e o mapa Company ↔ estabelecimento. Nada daqui vai ao
// navegador — a tela recebe dados já resolvidos, nunca o token.

import "server-only";
import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { credenciaisDoSped, type CredenciaisDoMotor } from "@/lib/sped/credenciais";
import { raizesDoAlcance } from "@/lib/sped/raizes";
import { criarClienteDoMotor, type AtorDoMotor, type ClienteDoMotor } from "@/lib/sped/motor";
import { lerEstadoFiscalLocal } from "@/lib/fiscal/local/servidor";
import { alcanceDaEquipe } from "@/app/(app)/documentos-fiscais/alcance";
import { escolherModo, type ModoFiscal } from "./modo";
import { mapearEstabelecimentos, soDigitos, type CompanyFiscal, type MapaDaRaiz } from "./estabelecimentos";

const credenciais = cache((tenantId: string) => credenciaisDoSped(tenantId));

/** A fonte das telas fiscais deste escritório. A prévia local só é lida quando não há motor. */
export async function modoDoFiscal(ctx: AuthContext): Promise<ModoFiscal> {
  if (!ctx.tenantId) return "indisponivel";
  const motorConfigurado = !!(await credenciais(ctx.tenantId));
  if (motorConfigurado) return escolherModo({ motorConfigurado, previaLocal: false });
  return escolherModo({ motorConfigurado, previaLocal: !!(await lerEstadoFiscalLocal(ctx)) });
}

export type MotorDoEscritorio = {
  cliente: ClienteDoMotor;
  /** Há token de escrita gravado. Sem ele, as ações aparecem desabilitadas. */
  escrita: boolean;
  /** As raízes que o escritório pode consultar — do alcance da equipe, nunca da URL. */
  raizes: string[];
};

export const abrirMotor = cache(async (tenantId: string): Promise<MotorDoEscritorio | null> => {
  if (!tenantId) return null;
  const creds: CredenciaisDoMotor | null = await credenciais(tenantId);
  if (!creds) return null;
  const raizes = [...(await raizesDoAlcance(alcanceDaEquipe(tenantId)))].sort();
  return { cliente: criarClienteDoMotor(creds), escrita: !!creds.tokenEscrita, raizes };
});

const companiesDoEscritorio = cache(async (tenantId: string): Promise<CompanyFiscal[]> => {
  const linhas = await getPrisma().company.findMany({
    where: { tenantId, cnpj: { not: null } },
    select: { id: true, name: true, displayName: true, cnpj: true, taxRegime: true },
  });
  return linhas.map((c) => ({ id: c.id, nome: c.displayName?.trim() || c.name, cnpj: soDigitos(c.cnpj), regime: c.taxRegime }));
});

/**
 * Uma empresa do escritório com esta raiz — a de menor CNPJ, em geral a
 * matriz —, para o aviso do link que pedia outra raiz a quem usa a faixa
 * (06/12/2026). `null` sem empresa cadastrada nela.
 */
export async function empresaDaRaiz(tenantId: string, raiz: string): Promise<CompanyFiscal | null> {
  const daRaiz = (await companiesDoEscritorio(tenantId)).filter((c) => c.cnpj.length === 14 && c.cnpj.startsWith(raiz));
  return daRaiz.sort((a, b) => a.cnpj.localeCompare(b.cnpj))[0] ?? null;
}

/**
 * Quanto a lista de estabelecimentos de uma raiz vale entre uma requisição e
 * outra (MEL-1133, 07/12/2026). Toda tela do Fiscal no modo motor começa por
 * ela (o recorte), e ela muda pouco: o cadastro novo de estabelecimento no
 * motor aparece em até um minuto; a edição pelas Configurações joga a lista
 * fora na hora (`esquecerEstabelecimentos`).
 */
const VALIDADE_DOS_ESTABELECIMENTOS_MS = 60_000;

type EmpresasDoMotor = Awaited<ReturnType<ClienteDoMotor["listarEmpresas"]>>;
const estabelecimentosGuardados = new Map<string, { ate: number; empresas: Promise<EmpresasDoMotor> }>();

function empresasDoMotor(tenantId: string, motor: MotorDoEscritorio, raiz: string): Promise<EmpresasDoMotor> {
  const chave = `${tenantId}:${raiz}`;
  const agora = Date.now();
  const guardada = estabelecimentosGuardados.get(chave);
  if (guardada && guardada.ate > agora) return guardada.empresas;
  for (const [k, v] of estabelecimentosGuardados) if (v.ate <= agora) estabelecimentosGuardados.delete(k);
  // A promessa fica guardada: duas telas abertas juntas fazem uma leitura só. A que falha sai.
  const empresas = motor.cliente.listarEmpresas(raiz, true);
  estabelecimentosGuardados.set(chave, { ate: agora + VALIDADE_DOS_ESTABELECIMENTOS_MS, empresas });
  empresas.catch(() => {
    if (estabelecimentosGuardados.get(chave)?.empresas === empresas) estabelecimentosGuardados.delete(chave);
  });
  return empresas;
}

/** Joga fora a lista guardada da raiz: depois de uma escrita no cadastro do estabelecimento. */
export function esquecerEstabelecimentos(tenantId: string, raiz: string): void {
  estabelecimentosGuardados.delete(`${tenantId}:${raiz}`);
}

/** Os estabelecimentos da raiz, já cruzados com as empresas do escritório. A lista do motor vem de `empresasDoMotor`. */
export const estabelecimentosDaRaiz = cache(async (tenantId: string, raiz: string): Promise<MapaDaRaiz> => {
  const motor = await abrirMotor(tenantId);
  if (!motor || !motor.raizes.includes(raiz)) return { visiveis: [], semCadastro: [], semMotor: [] };
  const [empresas, companies] = await Promise.all([empresasDoMotor(tenantId, motor, raiz), companiesDoEscritorio(tenantId)]);
  return mapearEstabelecimentos(raiz, empresas.itens, companies);
});

/**
 * Quem age, para o `X-Connect-Ator`: sempre da sessão do servidor (§8.2),
 * nunca de campo de formulário. `null` quando o usuário não existe mais.
 */
export async function atorDaSessao(ctx: AuthContext): Promise<AtorDoMotor | null> {
  if (!ctx.userId) return null;
  const u = await getPrisma().user.findUnique({ where: { id: ctx.userId }, select: { id: true, name: true, email: true } });
  if (!u) return null;
  return { id: u.id, nome: u.name, email: u.email, tenant: ctx.tenantId };
}
