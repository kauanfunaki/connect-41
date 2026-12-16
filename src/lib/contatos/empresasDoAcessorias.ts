/**
 * As empresas do Acessórias que não estão no Connect (16/12/2026, FUN-1388,
 * pedido do Kauan): quais são, e a ficha de lá como cadastro daqui. Só regra,
 * sem banco nem rede; quem lê e grava é ./acessoriasServidor.ts.
 */
import { CompanyKind, CompanyStatus } from "@/generated/prisma/enums";
import { displayNameDaLinha } from "@/lib/importAcessorias";
import { camposDoRegime } from "@/lib/taxRegime";
import { telefoneGravado } from "@/lib/validation/contato";
import type { DadosDaEmpresa } from "@/lib/empresas/cadastro";
import type { CamposDaConsulta } from "@/lib/empresas/consultaDoCnpj";
import type { EmpresaLida } from "./acessorias";

export type EmpresaForaDoConnect = {
  cnpj: string;
  nome: string;
  contatos: number;
  filial: boolean;
  /** O mesmo CNPJ já tem ficha, com outra situação: não se cadastra em dobro. */
  existente: { href: string; situacao: string } | null;
  erro: string | null;
};

/** A que entrou por esta prévia, com o que falta conferir na ficha. */
export type EmpresaCadastrada = { href: string; nome: string; nota: string | null };
export type EmpresasDaPrevia = { fora: EmpresaForaDoConnect[]; cadastradas: EmpresaCadastrada[] };

/** Como a tela chama a ficha que existe e não está em uso. */
export const SITUACAO_PARADA: Partial<Record<CompanyStatus, string>> = { INACTIVE: "inativa", CHURNED: "cancelada" };

export const ehFilial = (cnpj: string) => cnpj.slice(8, 12) !== "0001";

/** Em ordem de nome, com a matriz antes das filiais da mesma raiz. */
export function empresasFora(lidas: readonly EmpresaLida[], noConnect: ReadonlyMap<string, unknown>, paradas: ReadonlyMap<string, { href: string; situacao: string }>): EmpresaForaDoConnect[] {
  return lidas
    .filter((e) => !noConnect.has(e.cnpj))
    .map((e) => ({
      cnpj: e.cnpj,
      nome: e.nome,
      contatos: e.contatos.length,
      filial: ehFilial(e.cnpj),
      existente: paradas.get(e.cnpj) ?? null,
      erro: e.cadastro?.estado === "erro" ? (e.cadastro.nota ?? "Não foi possível cadastrar.") : null,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.cnpj.localeCompare(b.cnpj));
}

/** A ordem de gravação: as matrizes primeiro, para a filial já achar a dela. */
export function ordemDoCadastro<T extends { cnpj: string }>(empresas: readonly T[]): T[] {
  return [...empresas].sort((a, b) => Number(ehFilial(a.cnpj)) - Number(ehFilial(b.cnpj)));
}

const texto = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" || typeof v === "number" ? String(v).trim().replace(/\s+/g, " ") : "";
  return s ? s.slice(0, max) : null;
};

/** A inscrição do estado da empresa; sem ela, a primeira. O Acessórias manda uma por UF. */
function inscricaoEstadual(v: unknown, uf: string | null): string | null {
  const lista = (Array.isArray(v) ? v : []).filter((i): i is Record<string, unknown> => !!i && typeof i === "object");
  const daUf = lista.find((i) => uf && texto(i.UF, 2)?.toUpperCase() === uf && texto(i.IE, 40));
  return texto((daUf ?? lista.find((i) => texto(i.IE, 40)))?.IE, 40);
}

/** A situação que o Acessórias dá à empresa não é de cliente ativo. Sem o campo, vale a lista de ativas. */
export function inativaNoAcessorias(ficha: Record<string, unknown>): boolean {
  const s = texto(ficha.Status, 40)?.toLowerCase();
  return !!s && !s.startsWith("ativ");
}

/**
 * A ficha do Acessórias, completada pela consulta do CNPJ, como cadastro. Vale
 * a do Acessórias, como na carga inicial; a Receita entra no que ela não tem
 * (endereço, abertura, CNAE, natureza).
 */
export function cadastroDaFicha(p: { cnpj: string; nome: string; ficha: Record<string, unknown>; receita: CamposDaConsulta | null; matrizId: string | null }): DadosDaEmpresa {
  const { ficha, cnpj } = p;
  const r = p.receita ?? {};
  const name = texto(ficha.Razao, 180) ?? texto(p.nome, 180) ?? texto(r.name, 180) ?? "";
  const stateCode = (texto(r.stateCode, 2) ?? texto(ficha.UF, 2))?.toUpperCase() ?? null;
  const abertura = texto(r.foundationDate, 10);
  const foundationDate = abertura && /^\d{4}-\d{2}-\d{2}$/.test(abertura) ? new Date(`${abertura}T00:00:00.000Z`) : null;
  const ibge = texto(r.codMunicipioIbge, 7);
  return {
    name,
    displayName: displayNameDaLinha(name, cnpj),
    tradeName: texto(ficha.Fantasia, 180) ?? texto(r.tradeName, 180),
    kind: CompanyKind.PESSOA_JURIDICA,
    cnpj,
    cpf: null,
    externalId: texto(ficha.ID, 60),
    ...camposDoRegime(texto(ficha.Regime, 100)),
    foundationDate: foundationDate && !Number.isNaN(foundationDate.getTime()) ? foundationDate : null,
    cnaePrincipal: texto(r.cnaePrincipal, 20),
    cnaeSecundarios: texto(r.cnaeSecundarios, 5000),
    naturezaJuridica: texto(r.naturezaJuridica, 120),
    zipCode: texto(r.zipCode, 10),
    addressStreet: texto(r.addressStreet, 180),
    addressNumber: texto(r.addressNumber, 20),
    addressComplement: texto(r.addressComplement, 80),
    neighborhood: texto(r.neighborhood, 80),
    city: texto(r.city, 80),
    stateCode,
    stateRegistration: inscricaoEstadual(ficha.InscricoesEstaduais, stateCode),
    email: texto(r.email, 120),
    phone: telefoneGravado(texto(ficha.Telefone, 30) ?? "") ?? texto(r.phone, 30),
    codMunicipioIbge: ibge && /^\d{7}$/.test(ibge) ? ibge : null,
    spedIndPerfil: null,
    spedIndAtividade: texto(r.spedIndAtividade, 1),
    contabilistaNome: null,
    contabilistaCpf: null,
    contabilistaCrc: null,
    spedContaContabilPadrao: null,
    spedCodObservacaoPadrao: null,
    parentCompanyId: p.matrizId,
    status: CompanyStatus.ACTIVE,
    source: "Acessórias",
  };
}
