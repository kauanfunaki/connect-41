/**
 * As consultas dos Contatos (06/12/2026, MEL-1141). Todo usuário do escritório
 * vê os contatos: nada aqui é dado trabalhista. Servidor só — a regra pura
 * mora em ./papeis.ts e ./formulario.ts.
 */
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { lerPapeis, type PapelDoContato } from "./papeis";

export type EmpresaDoContato = { companyId: string; number: number; nome: string; logoUrl: string | null; papeis: PapelDoContato[]; cargo: string | null };

export type LinhaDeContato = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  active: boolean;
  empresas: EmpresaDoContato[];
};

export type FiltroDosContatos = {
  busca?: string | null;
  empresa?: string | null;
  papel?: PapelDoContato | null;
  /** Sem isto, só os ativos. */
  situacao?: "ativos" | "todos" | "inativos";
};

/** O `?situacao=` da lista: sem ele, os ativos. */
export function lerSituacao(valor: string | undefined): NonNullable<FiltroDosContatos["situacao"]> {
  return valor === "todos" || valor === "inativos" ? valor : "ativos";
}

/**
 * O papel gravado como lista separada por vírgula: casa com o código inteiro,
 * nunca com um pedaço de outro.
 */
function ondeTemOPapel(papel: string) {
  return { OR: [{ roles: papel }, { roles: { startsWith: `${papel},` } }, { roles: { endsWith: `,${papel}` } }, { roles: { contains: `,${papel},` } }] };
}

function ondeOsContatos(tenantId: string, f: FiltroDosContatos) {
  const vinculo = {
    ...(f.empresa ? { companyId: f.empresa } : {}),
    ...(f.papel ? ondeTemOPapel(f.papel) : {}),
  };
  const busca = f.busca?.trim();
  return {
    tenantId,
    ...(f.situacao === "todos" ? {} : { active: f.situacao !== "inativos" }),
    ...(f.empresa || f.papel ? { companies: { some: vinculo } } : {}),
    ...(busca ? { OR: [{ name: { contains: busca } }, { email: { contains: busca } }, { phone: { contains: busca } }] } : {}),
  };
}

/** Um contato na ficha da empresa: os papéis e o cargo dele nesta empresa. */
export type ContatoDaEmpresa = { id: string; name: string; email: string | null; phone: string | null; papeis: PapelDoContato[]; cargo: string | null };

/**
 * Os contatos ativos de uma empresa, para a aba Contatos da ficha (Notion
 * 07/12/2026, ponto 27, MEL-1204). Todo usuário vê, como na lista de Contatos.
 */
export async function contatosDaEmpresa(tenantId: string, companyId: string): Promise<ContatoDaEmpresa[]> {
  const vinculos = await getPrisma().contactCompany.findMany({
    where: { tenantId, companyId, contact: { active: true } },
    orderBy: { contact: { name: "asc" } },
    select: { roles: true, jobTitle: true, contact: { select: { id: true, name: true, email: true, phone: true } } },
  });
  return vinculos.map((v) => ({ ...v.contact, papeis: lerPapeis(v.roles), cargo: v.jobTitle }));
}

export async function listarContatos(tenantId: string, f: FiltroDosContatos, pagina: { numero: number; tamanho: number }) {
  const prisma = getPrisma();
  const where = ondeOsContatos(tenantId, f);
  const [linhas, total, ativos, inativos] = await Promise.all([
    prisma.contact.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (pagina.numero - 1) * pagina.tamanho,
      take: pagina.tamanho,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        notes: true,
        active: true,
        companies: {
          select: { companyId: true, roles: true, jobTitle: true, company: { select: { number: true, name: true, displayName: true, logoUrl: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    prisma.contact.count({ where }),
    // As abas de situação do painel do Filtros contam as duas (07/12/2026, MEL-1206).
    prisma.contact.count({ where: ondeOsContatos(tenantId, { ...f, situacao: "ativos" }) }),
    prisma.contact.count({ where: ondeOsContatos(tenantId, { ...f, situacao: "inativos" }) }),
  ]);
  return {
    total,
    ativos,
    inativos,
    linhas: linhas.map(
      (c): LinhaDeContato => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        notes: c.notes,
        active: c.active,
        empresas: c.companies.map((v) => ({
          companyId: v.companyId,
          number: v.company.number,
          nome: nomeExibicao(v.company),
          logoUrl: v.company.logoUrl,
          papeis: lerPapeis(v.roles),
          cargo: v.jobTitle,
        })),
      })
    ),
  };
}
