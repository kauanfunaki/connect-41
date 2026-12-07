/**
 * A carga dos contatos que já existem espalhados pelo Connect (06/12/2026,
 * MEL-1141) para o cadastro de Contatos: os contatos do contrato dos
 * Honorários (administrativo e financeiro, `HonorarioContato`) e o
 * responsável legal da ficha da empresa (`Company.responsavelLegal*`). O CPF
 * e o RG do responsável legal não vêm: Contatos é cadastro que todo usuário
 * vê. Só regra, sem banco — quem lê e grava é
 * scripts/carregar-contatos-das-empresas.ts.
 *
 * A mesma pessoa em várias empresas (o mesmo nome e o mesmo e-mail, ou o
 * mesmo nome sem e-mail nenhum) vira um contato só, com uma ligação por
 * empresa. A carga pode rodar de novo: o que já existe nos Contatos não se
 * repete.
 */
import { gravarPapeis, lerPapeis, type PapelDoContato } from "./papeis";

export type ContatoDeOrigem = {
  companyId: string;
  nome: string;
  email: string | null;
  telefone: string | null;
  cargo: string | null;
  papel: PapelDoContato;
};

export type ContatoExistente = { id: string; nome: string; email: string | null; empresas: { companyId: string; roles: string }[] };

export type PlanoDaCarga = {
  /** Contatos novos, cada um com as empresas dele. */
  novos: { nome: string; email: string | null; telefone: string | null; vinculos: { companyId: string; roles: string; jobTitle: string | null }[] }[];
  /** Ligações novas (ou papéis a somar) em contatos que já existem. */
  ligacoes: { contactId: string; companyId: string; roles: string; jobTitle: string | null; jaLigado: boolean }[];
  /** O que já estava nos Contatos, igual. */
  iguais: number;
};

function limpo(v: string | null | undefined): string | null {
  const t = v?.trim();
  return t ? t : null;
}

/** A chave de "mesma pessoa": o nome sem caixa nem espaço sobrando, e o e-mail. */
export function chaveDaPessoa(nome: string, email: string | null): string {
  return `${nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR")}|${(email ?? "").trim().toLowerCase()}`;
}

export function planejarCarga(origem: readonly ContatoDeOrigem[], existentes: readonly ContatoExistente[]): PlanoDaCarga {
  const jaTem = new Map(existentes.map((c) => [chaveDaPessoa(c.nome, c.email), c]));
  const novos = new Map<string, PlanoDaCarga["novos"][number]>();
  const ligacoes = new Map<string, PlanoDaCarga["ligacoes"][number]>();
  let iguais = 0;

  for (const o of origem) {
    const nome = limpo(o.nome);
    if (!nome) continue;
    const email = limpo(o.email);
    const chave = chaveDaPessoa(nome, email);
    const existente = jaTem.get(chave);

    if (existente) {
      const ligado = existente.empresas.find((e) => e.companyId === o.companyId);
      const pendente = ligacoes.get(`${existente.id}|${o.companyId}`);
      const antes = pendente?.roles ?? ligado?.roles ?? "";
      const roles = gravarPapeis([...lerPapeis(antes), o.papel]);
      if (ligado && !pendente && roles === gravarPapeis(lerPapeis(ligado.roles))) {
        iguais++;
        continue;
      }
      ligacoes.set(`${existente.id}|${o.companyId}`, { contactId: existente.id, companyId: o.companyId, roles, jobTitle: pendente?.jobTitle ?? limpo(o.cargo), jaLigado: !!ligado });
      continue;
    }

    const novo = novos.get(chave) ?? { nome, email, telefone: null, vinculos: [] };
    novo.telefone ??= limpo(o.telefone);
    const v = novo.vinculos.find((x) => x.companyId === o.companyId);
    if (v) {
      v.roles = gravarPapeis([...lerPapeis(v.roles), o.papel]);
      v.jobTitle ??= limpo(o.cargo);
    } else {
      novo.vinculos.push({ companyId: o.companyId, roles: gravarPapeis([o.papel]), jobTitle: limpo(o.cargo) });
    }
    novos.set(chave, novo);
  }

  return { novos: [...novos.values()], ligacoes: [...ligacoes.values()], iguais };
}

/** O papel do contato dos Honorários: ADMINISTRATIVO ou FINANCEIRO. */
export function papelDoHonorario(papel: string): PapelDoContato | null {
  if (papel === "ADMINISTRATIVO") return "administrativo";
  if (papel === "FINANCEIRO") return "financeiro";
  return null;
}
