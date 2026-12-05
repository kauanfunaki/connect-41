import { getPrisma } from "@/lib/prisma";

// Conferência das chaves que chegam no pedido (04/12/2026, TES-1028).
//
// O Prisma não filtra por escritório sozinho, e o banco aceita a chave
// estrangeira para a linha de qualquer escritório. Uma action que grava o
// `companyId`, o `cargoId` ou o `responsibleUserId` que veio do formulário sem
// conferir deixa o escritório A apontar para um cadastro do B — e a tela do A
// passa a mostrar o nome da empresa, do cargo ou da pessoa do B pelo join. A
// bateria de isolamento (src/lib/isolamento) achou isso em várias telas.
//
// Use antes de gravar: `const fora = await foraDoEscritorio(ctx.tenantId, {...})`
// e recuse quando vier algo.

/** Os cadastros que um formulário costuma referenciar por id. */
const TABELAS = {
  empresa: "company",
  pessoa: "person",
  usuario: "user",
  cargo: "cargo",
  departamento: "department",
  beneficio: "benefitCatalog",
  turno: "workShift",
  etiqueta: "tag",
  quadro: "pipeline",
  cartao: "pipelineItem",
  vaga: "vaga",
} as const;

export type Cadastro = keyof typeof TABELAS;

type Consulta = { findMany(args: { where: { id: { in: string[] }; tenantId: string }; select: { id: true } }): Promise<{ id: string }[]> };

/**
 * O primeiro cadastro citado que não é do escritório (ou não existe), ou null
 * quando todos são. Valor vazio, nulo ou ausente não conta: o campo é opcional.
 */
export async function foraDoEscritorio(
  tenantId: string,
  refs: Partial<Record<Cadastro, string | null | undefined | readonly string[]>>,
): Promise<Cadastro | null> {
  const prisma = getPrisma() as unknown as Record<(typeof TABELAS)[Cadastro], Consulta>;
  for (const [cadastro, valor] of Object.entries(refs) as [Cadastro, string | null | undefined | readonly string[]][]) {
    const ids = [...new Set((Array.isArray(valor) ? valor : [valor]).filter((v): v is string => typeof v === "string" && v.length > 0))];
    if (!ids.length) continue;
    const achados = await prisma[TABELAS[cadastro]].findMany({ where: { id: { in: ids }, tenantId }, select: { id: true } });
    if (achados.length !== ids.length) return cadastro;
  }
  return null;
}

const NOMES: Record<Cadastro, string> = {
  empresa: "A empresa",
  pessoa: "A pessoa",
  usuario: "O usuário",
  cargo: "O cargo",
  departamento: "O departamento",
  beneficio: "O benefício",
  turno: "O turno",
  etiqueta: "A etiqueta",
  quadro: "A lista",
  cartao: "A tarefa",
  vaga: "A vaga",
};

/** A mensagem para a tela. */
export function mensagemDeForaDoEscritorio(c: Cadastro): string {
  return `${NOMES[c]} escolhid${NOMES[c].startsWith("A ") ? "a" : "o"} não foi encontrad${NOMES[c].startsWith("A ") ? "a" : "o"}.`;
}
