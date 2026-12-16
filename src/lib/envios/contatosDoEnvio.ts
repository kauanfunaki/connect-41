// Os contatos da empresa como destinatários do envio (16/12/2026, MEL-1389).
//
// O contato já está cadastrado na empresa, então o envio não pede o e-mail de
// novo: a ficha lista os contatos, e quem tem o papel "Recebe guias" já vem
// marcado — é também quem recebe no "Publicar e enviar".

import { getPrisma } from "@/lib/prisma";
import { lerPapeis } from "@/lib/contatos/papeis";
import { emailValido } from "@/lib/validation/contato";
import { emailDoDestinatario } from "./regras";

export type ContatoDoEnvio = { id: string; nome: string; email: string; recebeGuias: boolean };

type Vinculo = { roles: string; contact: { id: string; name: string; email: string | null } };

/** Um por endereço (o que recebe guias ganha do que não recebe); quem recebe guias vem primeiro. */
export function contatosDoEnvio(vinculos: readonly Vinculo[]): ContatoDoEnvio[] {
  const porEmail = new Map<string, ContatoDoEnvio>();
  for (const v of vinculos) {
    const email = emailDoDestinatario(v.contact.email ?? "");
    if (!emailValido(email)) continue;
    const recebeGuias = lerPapeis(v.roles).includes("recebe_guias");
    const atual = porEmail.get(email);
    if (!atual || (recebeGuias && !atual.recebeGuias)) porEmail.set(email, { id: v.contact.id, nome: v.contact.name, email, recebeGuias });
  }
  return [...porEmail.values()].sort((a, b) => Number(b.recebeGuias) - Number(a.recebeGuias) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Os contatos ativos da empresa, com e-mail que serve. Quem chama já conferiu o acesso à empresa. */
export async function buscarContatosDoEnvio(tenantId: string, companyId: string): Promise<ContatoDoEnvio[]> {
  const vinculos = await getPrisma().contactCompany.findMany({
    where: { tenantId, companyId, contact: { tenantId, active: true } },
    select: { roles: true, contact: { select: { id: true, name: true, email: true } } },
    orderBy: { contactId: "asc" },
  });
  return contatosDoEnvio(vinculos);
}
