import type { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import type { Prisma } from "@/generated/prisma/client";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { consultaDeEmpresas, saidaDaEmpresa } from "./contrato";
import { cpfNaApi, temDadosPessoais } from "../dadosPessoais";
import { ORDEM_DA_PAGINA, lerConsulta, lerPaginacao, montarPagina, ondeDaPagina } from "../paginacao";

// `GET /api/v1/empresas` e `/{id}` (07/12/2026, FUN-1161, leitura da onda 1):
// o cadastro das empresas do escritório da chave. Sem os dados pessoais (o CPF
// do cliente pessoa física, o responsável legal, o contabilista): eles entram
// com escopo próprio na fase 5.

const campos = {
  id: true, number: true, name: true, displayName: true, tradeName: true, kind: true, cnpj: true, status: true, taxRegime: true,
  cnaePrincipal: true, foundationDate: true, city: true, stateCode: true, codMunicipioIbge: true, stateRegistration: true,
  municipalRegistration: true, email: true, phone: true, website: true, parentCompanyId: true, externalId: true, createdAt: true, updatedAt: true,
} as const satisfies Prisma.CompanySelect;
type Linha = Prisma.CompanyGetPayload<{ select: typeof campos }>;

const soData = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** `comDadosPessoais`: a chave tem dados-pessoais:ler (fase 5, FUN-1220) — o CPF do cliente pessoa física sai inteiro. */
export function empresaNaApi(e: Linha, comDadosPessoais = false): z.infer<typeof saidaDaEmpresa> {
  return {
    id: e.id, number: e.number, name: nomeExibicao(e), legalName: e.name, tradeName: e.tradeName, kind: e.kind,
    cnpj: e.kind === "PESSOA_JURIDICA" ? e.cnpj : null, cpf: e.kind === "PESSOA_FISICA" ? cpfNaApi(e.cnpj, comDadosPessoais) : null, status: e.status, taxRegime: e.taxRegime, mainCnae: e.cnaePrincipal,
    foundationDate: soData(e.foundationDate),
    address: { city: e.city, state: e.stateCode, ibgeCode: e.codMunicipioIbge },
    stateRegistration: e.stateRegistration, municipalRegistration: e.municipalRegistration,
    email: e.email, phone: e.phone, website: e.website, parentCompanyId: e.parentCompanyId, externalId: e.externalId,
    createdAt: e.createdAt.toISOString(), updatedAt: e.updatedAt.toISOString(),
  };
}

export async function listarEmpresas(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeEmpresas, params);
  const pagina = lerPaginacao(c);
  const cnpj = c.cnpj?.replace(/\D/g, "");
  const onde: Prisma.CompanyWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.status ? [{ status: c.status }] : []),
      ...(cnpj ? [{ cnpj }] : []),
      ...(c.q ? [{ OR: [{ name: { contains: c.q } }, { tradeName: { contains: c.q } }, { displayName: { contains: c.q } }] }] : []),
      ...(ondeDaPagina(pagina) as Prisma.CompanyWhereInput[]),
    ],
  };
  const linhas = await getPrisma().company.findMany({ where: onde, select: campos, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const comDados = temDadosPessoais(ator.escopos);
  const corpo = montarPagina(linhas, pagina.limite, (e) => empresaNaApi(e, comDados));
  return { corpo, registros: corpo.data.length };
}

export async function verEmpresa(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const e = await getPrisma().company.findFirst({ where: { id, tenantId: ator.tenantId }, select: campos });
  if (!e) naoEncontrado("Empresa não encontrada.");
  return { corpo: empresaNaApi(e, temDadosPessoais(ator.escopos)), registros: 1 };
}
