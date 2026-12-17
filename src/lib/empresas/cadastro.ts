/**
 * O cadastro de empresa no servidor (16/12/2026, FUN-1388): as conferências e a
 * gravação da Nova empresa, num lugar só. Saiu de `empresas/actions.ts` quando
 * "Trazer do Acessórias" passou a cadastrar também — as duas portas gravam pela
 * mesma regra. Quem confere a permissão é quem chama.
 */
import { registrarTrocaDeSituacao } from "@/lib/controladoria/clientesServidor";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { CompanyKind } from "@/generated/prisma/enums";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { validarMatriz } from "@/lib/companyHierarchyDb";
import { rotuloDoDocumento } from "@/lib/companyTaxId";
import { isValidCNPJ, isValidCPF } from "@/lib/validation/common";
import { logAudit } from "@/lib/audit";
import { erroDosDadosSped } from "./camposSped";
import { erroDaNaturezaJuridica } from "./naturezaJuridica";

export type TxDoCadastro = Parameters<Parameters<typeof criarComNumero>[2]>[0];

type Conferidos = Parameters<typeof erroDosDadosSped>[0] & {
  name: string;
  kind: CompanyKind;
  cnpj: string | null;
  cpf: string | null;
  naturezaJuridica: string | null;
};
export type DadosDaEmpresa = Conferidos & Omit<Prisma.CompanyUncheckedCreateInput, keyof Conferidos | "tenantId" | "number" | "id">;

/**
 * Valida nome e o documento que corresponde ao tipo do cadastro.
 *
 * O unique `(tenantId, cnpj)` e o `(tenantId, cpf)` existem no banco desde
 * 02/09 e 03/09 — esta checagem não está no lugar deles, está antes: a
 * constraint devolveria P2002, e a tela precisa de uma frase que diga qual
 * campo repetiu.
 *
 * Cada tipo olha só o seu documento. O outro é zerado em `normalizarDocumento`
 * antes de gravar, para que um cadastro trocado de PJ para PF não deixe um CNPJ
 * órfão ocupando o índice único.
 */
export async function erroDoCadastro(data: Conferidos, tenantId: string, ignoreId?: string): Promise<string | null> {
  const ehPF = data.kind === CompanyKind.PESSOA_FISICA;
  if (!data.name) return ehPF ? "O nome é obrigatório." : "A razão social é obrigatória.";

  // Nenhum é obrigatório; só o formato do que veio preenchido.
  const erroSped = erroDosDadosSped(data);
  if (erroSped) return erroSped;
  const erroNatureza = erroDaNaturezaJuridica(data.naturezaJuridica);
  if (erroNatureza) return erroNatureza;

  const documento = ehPF ? data.cpf : data.cnpj;
  const rotulo = rotuloDoDocumento(data.kind);

  if (documento) {
    const valido = ehPF ? isValidCPF(documento) : isValidCNPJ(documento);
    if (!valido) return `${rotulo} inválido.`;

    const prisma = getPrisma();
    const dup = await prisma.company.findFirst({
      where: {
        tenantId,
        ...(ehPF ? { cpf: documento } : { cnpj: documento }),
        ...(ignoreId ? { id: { not: ignoreId } } : {}),
      },
      select: { id: true },
    });
    if (dup) return `Já existe um cadastro com este ${rotulo}.`;
  }
  return null;
}

/**
 * Zera o documento que não pertence ao tipo escolhido.
 *
 * Sem isto, trocar um cadastro de PJ para PF guardaria o CNPJ antigo numa linha
 * marcada como pessoa física: ela não seria casável por ele (ver
 * `documentoDaEmpresa`), mas continuaria ocupando o par único `(tenant, CNPJ)` e
 * impediria o cadastro legítimo daquele CNPJ por outra empresa.
 */
export function normalizarDocumento<T extends { kind: CompanyKind; cnpj: string | null; cpf: string | null }>(data: T): T {
  return data.kind === CompanyKind.PESSOA_FISICA ? { ...data, cnpj: null } : { ...data, cpf: null };
}

/**
 * Confere e grava a empresa nova, com o número do endereço curto
 * (/empresas/emp-301) e a linha na Auditoria. `depois` roda na mesma transação:
 * ou tudo entra, ou nada.
 */
export async function cadastrarEmpresa<T = undefined>(p: {
  tenantId: string;
  userId: string;
  data: DadosDaEmpresa;
  /** De onde veio, na Auditoria, quando não foi a tela. */
  origem?: string;
  depois?: (tx: TxDoCadastro, companyId: string) => Promise<T>;
}): Promise<{ error: string } | { id: string; number: number; extra: T | undefined }> {
  const { tenantId } = p;
  const data = normalizarDocumento(p.data);
  const erro = (await erroDoCadastro(data, tenantId)) ?? (await validarMatriz(tenantId, null, data.parentCompanyId ?? null));
  if (erro) return { error: erro };

  let criada: { id: string; number: number; extra: T | undefined };
  try {
    criada = await criarComNumero("empresa", tenantId, async (tx, numero) => {
      const nova = await tx.company.create({ data: { tenantId, number: numero, ...data }, select: { id: true, number: true, status: true } });
      // A carteira (17/12/2026, FUN-1429): a empresa que já nasce Ativa entrou hoje.
      await registrarTrocaDeSituacao(tx, { tenantId, userId: p.userId, companyId: nova.id, antes: null, depois: nova.status });
      return { id: nova.id, number: nova.number, extra: await p.depois?.(tx, nova.id) };
    });
  } catch (err) {
    console.error("[cadastrarEmpresa]", err);
    return { error: "Erro ao criar empresa. Tente novamente." };
  }

  await logAudit({
    tenantId,
    userId: p.userId,
    action: "company.create",
    entityType: "Company",
    entityId: criada.id,
    metadata: { name: data.name, ...(p.origem ? { origem: p.origem } : {}) },
  });
  return criada;
}
