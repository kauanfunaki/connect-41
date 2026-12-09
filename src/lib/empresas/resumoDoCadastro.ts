// O resumo na linha de cada bloco do cadastro da empresa na Visão geral
// (09/12/2026, MEL-1283, opção B): o bloco começa fechado, e o resumo responde
// o que mais se procura sem abrir — CNPJ, regime e cidade; e-mail e telefone.
// Puro: a tela monta os blocos, aqui só o texto.

import { formatDocumento, formatPhone, formatInstantDate } from "@/lib/format";
import { ehSituacaoDaIE, ROTULO_DA_SITUACAO_DA_IE } from "@/lib/societario/inscricaoEstadual";

/** O que o resumo diz quando a parte não tem nada preenchido. */
export const SEM_DADOS = "Não informado";

const juntar = (partes: readonly (string | null | undefined | false)[]) => partes.filter((p): p is string => !!p && p.trim() !== "").join(" · ") || SEM_DADOS;

export type CadastroParaResumo = {
  kind: "PESSOA_JURIDICA" | "PESSOA_FISICA";
  cnpj: string | null;
  cpf: string | null;
  taxRegime: string | null;
  city: string | null;
  stateCode: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  stateRegistration: string | null;
  stateRegistrationStatus: string | null;
  municipalRegistration: string | null;
  cnaePrincipal: string | null;
  source: string | null;
  createdAt: Date;
};

/** "12.345.678/0001-90 · Simples Nacional · São Paulo — SP". */
export function resumoDoCadastro(c: CadastroParaResumo): string {
  const documento = (c.kind === "PESSOA_FISICA" ? c.cpf : c.cnpj) ? formatDocumento(c.kind, c.cnpj, c.cpf) : null;
  const cidade = [c.city, c.stateCode].filter(Boolean).join(" — ");
  return juntar([documento, c.taxRegime, cidade]);
}

/** "contato@exemplo.com.br · (11) 3456-7890"; sem os dois, o site. */
export function resumoDoContato(c: CadastroParaResumo): string {
  const telefone = c.phone ? formatPhone(c.phone) : null;
  if (!c.email && !telefone) return juntar([c.website]);
  return juntar([c.email, telefone]);
}

/** "IE ativa · CNAE 1091-1/02"; para pessoa física, a inscrição municipal. */
export function resumoDoFiscal(c: CadastroParaResumo): string {
  if (c.kind === "PESSOA_FISICA") return juntar([c.municipalRegistration && `IM ${c.municipalRegistration}`]);
  const situacao = ehSituacaoDaIE(c.stateRegistrationStatus) ? c.stateRegistrationStatus : null;
  const ie = c.stateRegistration ? (situacao ? `IE ${ROTULO_DA_SITUACAO_DA_IE[situacao]}` : `IE ${c.stateRegistration}`) : null;
  const im = !ie && c.municipalRegistration ? `IM ${c.municipalRegistration}` : null;
  return juntar([ie ?? im, c.cnaePrincipal && `CNAE ${c.cnaePrincipal}`]);
}

/** "Indicação de cliente · criada em 03/2021". */
export function resumoDoCrm(c: CadastroParaResumo): string {
  return juntar([c.source, `criada em ${formatInstantDate(c.createdAt, { month: "2-digit", year: "numeric" })}`]);
}
