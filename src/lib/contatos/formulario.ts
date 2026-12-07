/**
 * A leitura do formulário do contato (06/12/2026, MEL-1141): os campos do
 * contato e as empresas dele, cada uma com os papéis e o cargo. Só regra, sem
 * Prisma — a gravação é a action de src/app/(app)/contatos/actions.ts.
 */
import { gravarPapeis } from "./papeis";

export type VinculoDoFormulario = { companyId: string; roles: string; jobTitle: string | null };

export type ContatoDoFormulario = {
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  vinculos: VinculoDoFormulario[];
};

export const LIMITES_DO_CONTATO = { nome: 180, email: 120, telefone: 30, cargo: 80, empresas: 30 } as const;

function texto(form: FormData, chave: string): string {
  const v = form.get(chave);
  return typeof v === "string" ? v.trim() : "";
}

function ouNulo(v: string): string | null {
  return v === "" ? null : v;
}

/** Lê o JSON das empresas que o formulário manda no campo escondido `vinculos`. */
export function lerVinculos(bruto: string): VinculoDoFormulario[] | null {
  if (!bruto) return [];
  let lido: unknown;
  try {
    lido = JSON.parse(bruto);
  } catch {
    return null;
  }
  if (!Array.isArray(lido)) return null;
  const porEmpresa = new Map<string, VinculoDoFormulario>();
  for (const item of lido) {
    if (!item || typeof item !== "object") return null;
    const { companyId, roles, jobTitle } = item as Record<string, unknown>;
    if (typeof companyId !== "string" || companyId === "") continue;
    const papeis = Array.isArray(roles) ? roles.filter((r): r is string => typeof r === "string") : [];
    const cargo = typeof jobTitle === "string" ? jobTitle.trim() : "";
    // A mesma empresa duas vezes vale uma: a última escolha ganha.
    porEmpresa.set(companyId, { companyId, roles: gravarPapeis(papeis), jobTitle: ouNulo(cargo) });
  }
  return [...porEmpresa.values()];
}

/** O contato do formulário, ou a frase do que falta. */
export function lerContato(form: FormData): { contato: ContatoDoFormulario } | { erro: string } {
  const name = texto(form, "name");
  const email = texto(form, "email");
  const phone = texto(form, "phone");
  const notes = texto(form, "notes");
  if (!name) return { erro: "Informe o nome do contato." };
  if (name.length > LIMITES_DO_CONTATO.nome) return { erro: `O nome passa de ${LIMITES_DO_CONTATO.nome} caracteres.` };
  if (email.length > LIMITES_DO_CONTATO.email) return { erro: `O e-mail passa de ${LIMITES_DO_CONTATO.email} caracteres.` };
  if (email && !/^[^\s@]+@[^\s@]+$/.test(email)) return { erro: "Confira o e-mail: falta o @ ou há espaço." };
  if (phone.length > LIMITES_DO_CONTATO.telefone) return { erro: `O telefone passa de ${LIMITES_DO_CONTATO.telefone} caracteres.` };

  const vinculos = lerVinculos(texto(form, "vinculos"));
  if (vinculos === null) return { erro: "Não deu para ler as empresas do contato. Recarregue a página e tente de novo." };
  if (vinculos.length === 0) return { erro: "Escolha ao menos uma empresa do contato." };
  if (vinculos.length > LIMITES_DO_CONTATO.empresas) return { erro: `Um contato fica em até ${LIMITES_DO_CONTATO.empresas} empresas.` };
  if (vinculos.some((v) => (v.jobTitle?.length ?? 0) > LIMITES_DO_CONTATO.cargo)) {
    return { erro: `O cargo passa de ${LIMITES_DO_CONTATO.cargo} caracteres.` };
  }

  return { contato: { name, email: ouNulo(email), phone: ouNulo(phone), notes: ouNulo(notes), vinculos } };
}
