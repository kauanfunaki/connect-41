// A aba SPED da ficha da empresa (04/12/2026, MIG-1056 fase 4, Empresas A):
// os campos que o arquivo da EFD pede, num lugar só, sem segundo cadastro.
// Regra pura — sem Prisma —, usada pela aba e pela action.
//
// Duas fontes, as que o SPED já lê (`perfilDaEmpresa`):
// - o cadastro da empresa (`companies`): perfil, IE, município IBGE, código na
//   Domínio e o contabilista (0000, 0005, 0100);
// - o perfil fiscal guardado no SPED (`sped_fiscal_profiles`): o código de
//   receita e o dia de vencimento do ICMS (E116), o mesmo do "Editar perfil
//   fiscal" da tela do SPED.
//
// Só vai para a action o campo que a pessoa pode editar (o desabilitado não
// entra no formulário); o campo ausente não é tocado.

import { contabilistaDoFormulario, erroDoContabilista, PERFIS } from "@/lib/empresas/camposSped";
import { perfilSchema } from "@/lib/fiscal/sped/local/dominio";

export const CAMPOS_DO_CADASTRO = ["spedIndPerfil", "stateRegistration", "codMunicipioIbge", "dominioBranchCode", "contabilistaNome", "contabilistaCpf", "contabilistaCrc"] as const;
export const CAMPOS_DO_PERFIL = ["icmsCodReceita", "icmsDiaVencimento"] as const;

export type CadastroDaAbaSped = Record<(typeof CAMPOS_DO_CADASTRO)[number], string | null>;
export type PerfilDaAbaSped = Record<(typeof CAMPOS_DO_PERFIL)[number], string>;

/** O que a aba mostra: o cadastro e o perfil guardado, já como texto. */
export type ValoresDaAbaSped = { [K in keyof CadastroDaAbaSped]: string } & PerfilDaAbaSped;

function texto(v: FormDataEntryValue | null): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Os campos que vieram no formulário, normalizados como no cadastro da empresa. Sem nenhum do grupo, `null`. */
export function lerAbaSped(form: FormData): { cadastro: Partial<CadastroDaAbaSped> | null; perfil: PerfilDaAbaSped | null } {
  const veio = (k: string) => form.has(k);
  const cadastro: Partial<CadastroDaAbaSped> = {};
  if (veio("spedIndPerfil")) cadastro.spedIndPerfil = texto(form.get("spedIndPerfil"))?.toUpperCase() ?? null;
  if (veio("stateRegistration")) cadastro.stateRegistration = texto(form.get("stateRegistration"));
  if (veio("codMunicipioIbge")) cadastro.codMunicipioIbge = texto(form.get("codMunicipioIbge"))?.replace(/\D/g, "") || null;
  if (veio("dominioBranchCode")) cadastro.dominioBranchCode = texto(form.get("dominioBranchCode"));
  // O contabilista vai inteiro: o arquivo nunca mistura o nome de um com o CRC de outro.
  if (veio("contabilistaNome") || veio("contabilistaCpf") || veio("contabilistaCrc")) Object.assign(cadastro, contabilistaDoFormulario(form));
  const perfil = CAMPOS_DO_PERFIL.some(veio)
    ? { icmsCodReceita: texto(form.get("icmsCodReceita")) ?? "", icmsDiaVencimento: texto(form.get("icmsDiaVencimento")) ?? "" }
    : null;
  return { cadastro: Object.keys(cadastro).length ? cadastro : null, perfil };
}

/** Confere o formato do que veio; vazio é válido (o SPED diz o que falta na hora de gerar). */
export function erroDaAbaSped({ cadastro, perfil }: ReturnType<typeof lerAbaSped>): string | null {
  if (cadastro) {
    if (cadastro.spedIndPerfil && !(PERFIS as readonly string[]).includes(cadastro.spedIndPerfil)) return "O perfil é A, B ou C.";
    if (cadastro.stateRegistration && cadastro.stateRegistration.length > 40) return "Inscrição estadual com mais de 40 caracteres.";
    if (cadastro.codMunicipioIbge && !/^\d{7}$/.test(cadastro.codMunicipioIbge)) return "O código IBGE do município tem 7 dígitos.";
    if (cadastro.dominioBranchCode && !/^\d{1,20}$/.test(cadastro.dominioBranchCode)) return "O código na Domínio é só número (ex.: 11301).";
    const contabilista = erroDoContabilista({ contabilistaNome: cadastro.contabilistaNome ?? null, contabilistaCpf: cadastro.contabilistaCpf ?? null, contabilistaCrc: cadastro.contabilistaCrc ?? null });
    if (contabilista) return contabilista;
  }
  if (perfil) {
    const r = perfilSchema.pick({ icmsCodReceita: true, icmsDiaVencimento: true }).safeParse(perfil);
    if (!r.success) return r.error.issues[0]?.path[0] === "icmsCodReceita" ? "Código de receita do ICMS com mais de 10 caracteres." : r.error.issues[0]?.message ?? "Dado do ICMS inválido.";
  }
  return null;
}

/**
 * O perfil guardado com o código de receita e o vencimento novos. O resto do
 * que estava lá (as obrigações, os campos dos perfis antigos) fica como estava.
 */
export function perfilComOIcms(guardado: unknown, icms: PerfilDaAbaSped): Record<string, unknown> {
  const antes = guardado && typeof guardado === "object" && !Array.isArray(guardado) ? guardado as Record<string, unknown> : {};
  return { ...antes, obrigacoes: Array.isArray(antes.obrigacoes) ? antes.obrigacoes : [], ...icms };
}
