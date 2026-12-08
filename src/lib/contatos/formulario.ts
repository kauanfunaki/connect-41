/**
 * A leitura do formulário do contato (06/12/2026, MEL-1141): os campos do
 * contato e as empresas dele, cada uma com os papéis e o cargo. Só regra, sem
 * Prisma — a gravação é a action de src/app/(app)/contatos/actions.ts.
 */
import { gravarPapeis } from "./papeis";
import { emailValido, telefoneGravado, telefoneValido } from "@/lib/validation/contato";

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
  const erroDosDados = erroDoEmailEDoTelefone(email, phone);
  if (erroDosDados) return { erro: erroDosDados };

  const vinculos = lerVinculos(texto(form, "vinculos"));
  if (vinculos === null) return { erro: "Não deu para ler as empresas do contato. Recarregue a página e tente de novo." };
  if (vinculos.length === 0) return { erro: "Escolha ao menos uma empresa do contato." };
  if (vinculos.length > LIMITES_DO_CONTATO.empresas) return { erro: `Um contato fica em até ${LIMITES_DO_CONTATO.empresas} empresas.` };
  if (vinculos.some((v) => (v.jobTitle?.length ?? 0) > LIMITES_DO_CONTATO.cargo)) {
    return { erro: `O cargo passa de ${LIMITES_DO_CONTATO.cargo} caracteres.` };
  }

  return { contato: { name, email: ouNulo(email), phone: phone ? telefoneGravado(phone) : null, notes: ouNulo(notes), vinculos } };
}

/**
 * O e-mail e o telefone de um contato (Notion 07/12/2026, ponto 7): o
 * formulário avisava nada — telefone com letra, e-mail sem @. O navegador
 * confere antes pelo `pattern` dos campos; aqui é a mesma regra, no servidor.
 */
export function erroDoEmailEDoTelefone(email: string, phone: string, quem = ""): string | null {
  const de = quem ? ` de ${quem}` : "";
  if (email.length > LIMITES_DO_CONTATO.email) return `O e-mail${de} passa de ${LIMITES_DO_CONTATO.email} caracteres.`;
  if (email && !emailValido(email)) return `Confira o e-mail${de}: use o formato nome@empresa.com.br.`;
  if (phone.length > LIMITES_DO_CONTATO.telefone) return `O telefone${de} passa de ${LIMITES_DO_CONTATO.telefone} caracteres.`;
  if (phone && !telefoneValido(phone)) return `Confira o telefone${de}: só números, com o DDD — 10 ou 11 dígitos.`;
  return null;
}

/** Um contato novo do cadastro da empresa, já lido e conferido. */
export type ContatoNovoDaEmpresa = { name: string; email: string | null; phone: string | null; roles: string; jobTitle: string | null };

/** Até quantos contatos o cadastro da empresa cria de uma vez. */
export const CONTATOS_POR_CADASTRO = 20;

/**
 * Os contatos que o cadastro da empresa cria junto com ela (Notion 07/12/2026,
 * ponto 7): o JSON do campo escondido `contatosNovos`, uma linha por contato.
 * Linha toda vazia sai; linha com algo e sem nome é erro, como o resto.
 */
export function lerContatosDaEmpresa(bruto: string): { contatos: ContatoNovoDaEmpresa[] } | { erro: string } {
  if (!bruto.trim()) return { contatos: [] };
  let lido: unknown;
  try {
    lido = JSON.parse(bruto);
  } catch {
    return { erro: "Não deu para ler os contatos. Recarregue a página e tente de novo." };
  }
  if (!Array.isArray(lido)) return { erro: "Não deu para ler os contatos. Recarregue a página e tente de novo." };

  const contatos: ContatoNovoDaEmpresa[] = [];
  for (const [i, item] of lido.entries()) {
    if (!item || typeof item !== "object") return { erro: "Não deu para ler os contatos. Recarregue a página e tente de novo." };
    const campo = (k: string) => {
      const v = (item as Record<string, unknown>)[k];
      return typeof v === "string" ? v.trim() : "";
    };
    const rolesBrutos = (item as Record<string, unknown>).roles;
    const papeis = Array.isArray(rolesBrutos) ? rolesBrutos.filter((r): r is string => typeof r === "string") : [];
    const name = campo("name");
    const email = campo("email");
    const phone = campo("phone");
    const jobTitle = campo("jobTitle");
    if (!name && !email && !phone && !jobTitle && papeis.length === 0) continue;

    const quem = name || `o contato ${i + 1}`;
    if (!name) return { erro: `Informe o nome do contato ${i + 1}.` };
    if (name.length > LIMITES_DO_CONTATO.nome) return { erro: `O nome de ${quem} passa de ${LIMITES_DO_CONTATO.nome} caracteres.` };
    const erro = erroDoEmailEDoTelefone(email, phone, quem);
    if (erro) return { erro };
    if (jobTitle.length > LIMITES_DO_CONTATO.cargo) return { erro: `O cargo de ${quem} passa de ${LIMITES_DO_CONTATO.cargo} caracteres.` };
    contatos.push({ name, email: ouNulo(email), phone: phone ? telefoneGravado(phone) : null, roles: gravarPapeis(papeis), jobTitle: ouNulo(jobTitle) });
  }
  if (contatos.length > CONTATOS_POR_CADASTRO) return { erro: `O cadastro cria até ${CONTATOS_POR_CADASTRO} contatos de uma vez.` };
  return { contatos };
}
