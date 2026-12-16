/**
 * Trazer os contatos do Acessórias (16/12/2026, FUN-1372, pedido do Kauan): o
 * que a API devolve vira um plano — criar, ligar a mais uma empresa, completar
 * o que está vazio — sem nunca trocar o que a equipe já preencheu. Só regra,
 * sem banco: quem lê e grava é ./acessoriasServidor.ts.
 *
 * A mesma pessoa se acha pelo e-mail. Sem e-mail, pelo telefone com o mesmo
 * nome: o telefone do escritório do cliente é de várias pessoas, e juntar só
 * por ele misturaria gente. O papel não vem da API e não é adivinhado: entra
 * vazio, e a equipe marca "Recebe guias" em lote, em Contatos.
 */
import { eEmailDoBpo, motivoDaRecusaDoContato } from "@/lib/importAcessorias";
import { emailValido, telefoneGravado } from "@/lib/validation/contato";
import { LIMITES_DO_CONTATO } from "./formulario";

export type ContatoLido = {
  nome: string;
  email: string | null;
  telefone: string | null;
  /** Do BPO, com a caixa marcada na confirmação: a gravação, que corre depois, inclui. */
  incluir?: true;
};
/**
 * O cadastro da empresa no Connect pedido na prévia (16/12/2026, FUN-1388). Fica
 * na própria empresa lida: a passada que cai no meio retoma pelos "pedido".
 */
export type CadastroPedido = {
  estado: "pedido" | "feito" | "erro";
  /** Quem pediu: é o nome que vai na Auditoria, e pode não ser quem começou a leitura. */
  por?: string;
  /** Por que não entrou, ou o que falta conferir na que entrou. */
  nota?: string;
};
export type EmpresaLida = { cnpj: string; nome: string; contatos: ContatoLido[]; cadastro?: CadastroPedido };

const texto = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v).trim().replace(/\s+/g, " ") : "");

/** A chave da ficha, sem diferenciar maiúscula, traço nem espaço ("E-mail", "email"). */
function campo(o: Record<string, unknown>, ...nomes: string[]): unknown {
  const limpa = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const chave = Object.keys(o).find((k) => nomes.includes(limpa(k)));
  return chave === undefined ? undefined : o[chave];
}

/** O primeiro e-mail que serve: o Acessórias aceita vários no mesmo campo. */
function primeiroEmail(v: unknown): string | null {
  const achado = texto(v)
    .split(/[\s;,]+/)
    .find((e) => e.length <= LIMITES_DO_CONTATO.email && emailValido(e));
  return achado ? achado.toLowerCase() : null;
}

/** A ficha do Acessórias no formato daqui. `null`: sem CNPJ (cliente pessoa física). */
export function empresaDaFicha(ficha: Record<string, unknown>): EmpresaLida | null {
  const cnpj = texto(ficha.Identificador).replace(/\D/g, "");
  if (cnpj.length !== 14) return null;
  const brutos = campo(ficha, "contatosnaempresa", "contatos");
  const contatos = (Array.isArray(brutos) ? brutos : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object" && !Array.isArray(c))
    .map((c) => ({
      nome: texto(campo(c, "nome")).slice(0, LIMITES_DO_CONTATO.nome),
      email: primeiroEmail(campo(c, "email")),
      telefone: telefoneGravado(texto(campo(c, "celular", "telefone", "fone")).replace(/^\+?55(?=\d{10,11}$)/, "")),
    }));
  return { cnpj, nome: texto(ficha.Razao) || texto(ficha.Fantasia) || cnpj, contatos };
}

/** A API devolveu o campo dos contatos em alguma ficha? Sem ele em nenhuma, o pedido não foi atendido. */
export function temOCampoDosContatos(ficha: Record<string, unknown>): boolean {
  return campo(ficha, "contatosnaempresa", "contatos") !== undefined;
}

/** O que ficou gravado na importação, conferido de novo na leitura. */
export function lerEmpresasLidas(v: unknown): EmpresaLida[] {
  if (!Array.isArray(v)) return [];
  return v.filter((e): e is EmpresaLida => !!e && typeof e === "object" && typeof (e as EmpresaLida).cnpj === "string" && Array.isArray((e as EmpresaLida).contatos));
}

export type ContatoNoConnect = { id: string; nome: string; email: string | null; telefone: string | null; empresas: string[] };
export type EmpresaNoConnect = { id: string; nome: string };

export type MotivoDoDescarte = "fora_do_connect" | "bpo" | "da_casa" | "sem_nome" | "nome_generico" | "sem_dados";

export const ROTULO_DO_DESCARTE: Record<MotivoDoDescarte, string> = {
  fora_do_connect: "Empresa que não está no Connect",
  bpo: "E-mail do BPO",
  da_casa: "E-mail do escritório",
  sem_nome: "Sem nome",
  nome_generico: "Nome só de função ou sem sobrenome",
  sem_dados: "Sem e-mail nem telefone que sirva",
};

export type PlanoDosContatos = {
  criar: { nome: string; email: string | null; telefone: string | null; empresas: EmpresaNoConnect[] }[];
  ligar: { contactId: string; nome: string; empresa: EmpresaNoConnect }[];
  completar: { contactId: string; nome: string; email: string | null; telefone: string | null }[];
  /** Já estavam nos Contatos, ligados à empresa e sem nada a completar. */
  iguais: number;
  descartados: { nome: string; email: string | null; empresa: string; motivo: MotivoDoDescarte }[];
  /** Dos de nome genérico, quantos têm e-mail: são os que "trazer também" inclui. */
  genericosComEmail: number;
  /** As pessoas do BPO nas empresas do Connect, uma por e-mail: são as que a outra caixa inclui. */
  doBpo: number;
};

const nomeIgual = (a: string, b: string) => normal(a) === normal(b);
const normal = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
const digitos = (s: string | null) => (s ?? "").replace(/\D/g, "");

type Registro = { id: string | null; nome: string; email: string | null; telefone: string | null; empresas: Set<string>; novas: EmpresaNoConnect[]; email2: string | null; telefone2: string | null };

/**
 * O nome de cada pessoa do BPO, pelo e-mail. A mesma aparece em várias empresas,
 * ora com o nome, ora como "BPO": vale o primeiro nome de gente; sem nenhum, o
 * que houver; sem nada, o próprio e-mail.
 */
function nomesDoBpo(lidas: readonly EmpresaLida[]): Map<string, string> {
  const nomes = new Map<string, string>();
  for (const c of lidas.flatMap((e) => e.contatos)) {
    if (!c.email || !eEmailDoBpo(c.email)) continue;
    const atual = nomes.get(c.email);
    // Sem o e-mail, a regra diz só se o nome é de gente.
    const ehDeGente = (nome: string) => motivoDaRecusaDoContato(nome, null) === null;
    if (atual === undefined || atual === c.email || (!ehDeGente(atual) && ehDeGente(c.nome))) nomes.set(c.email, c.nome || atual || c.email);
  }
  return nomes;
}

/** Marca os contatos do BPO para entrarem na gravação. */
export function comOsDoBpo(lidas: readonly EmpresaLida[]): EmpresaLida[] {
  return lidas.map((e) => ({ ...e, contatos: e.contatos.map((c) => (eEmailDoBpo(c.email) ? { ...c, incluir: true as const } : c)) }));
}

export function planejarContatos(
  lidas: readonly EmpresaLida[],
  empresasPorCnpj: ReadonlyMap<string, EmpresaNoConnect>,
  existentes: readonly ContatoNoConnect[],
  opcoes: { comGenericos: boolean; comBpo?: boolean }
): PlanoDosContatos {
  const registros: Registro[] = [];
  const porEmail = new Map<string, Registro[]>();
  const porTelefone = new Map<string, Registro[]>();
  const semEmailPorNome = new Map<string, Registro[]>();
  const guardar = (mapa: Map<string, Registro[]>, chave: string, r: Registro) => {
    if (!chave) return;
    const lista = mapa.get(chave);
    if (lista) lista.push(r);
    else mapa.set(chave, [r]);
  };
  const indexar = (r: Registro) => {
    registros.push(r);
    guardar(porEmail, (r.email ?? "").trim().toLowerCase(), r);
    guardar(porTelefone, digitos(r.telefone), r);
    if (!r.email) guardar(semEmailPorNome, normal(r.nome), r);
  };
  for (const c of existentes) {
    indexar({ id: c.id, nome: c.nome, email: c.email, telefone: c.telefone, empresas: new Set(c.empresas), novas: [], email2: null, telefone2: null });
  }

  const descartados: PlanoDosContatos["descartados"] = [];
  const bpo = nomesDoBpo(lidas);
  const pessoasDoBpo = new Set<string>();
  let genericosComEmail = 0;
  let iguais = 0;

  for (const e of lidas) {
    const empresa = empresasPorCnpj.get(e.cnpj);
    for (const lido of e.contatos) {
      const doBpo = eEmailDoBpo(lido.email);
      const c = doBpo ? { ...lido, nome: bpo.get(lido.email!) ?? lido.nome } : lido;
      const descartar = (motivo: MotivoDoDescarte) => descartados.push({ nome: c.nome, email: c.email, empresa: empresa?.nome ?? e.nome, motivo });
      if (!empresa) {
        descartar("fora_do_connect");
        continue;
      }
      if (doBpo) pessoasDoBpo.add(c.email!);
      if (doBpo && !opcoes.comBpo && !c.incluir) {
        descartar("bpo");
        continue;
      }
      const recusa = doBpo ? null : motivoDaRecusaDoContato(c.nome, c.email);
      if (recusa === "nome_generico" && c.email) genericosComEmail++;
      if (recusa && !(recusa === "nome_generico" && c.email && opcoes.comGenericos)) {
        descartar(recusa);
        continue;
      }
      if (!c.email && !c.telefone) {
        descartar("sem_dados");
        continue;
      }

      const r = acharRegistro(c, empresa.id);
      if (!r) {
        indexar({ id: null, nome: c.nome, email: c.email, telefone: c.telefone, empresas: new Set([empresa.id]), novas: [empresa], email2: null, telefone2: null });
        continue;
      }
      let mudou = false;
      if (!r.empresas.has(empresa.id)) {
        r.empresas.add(empresa.id);
        r.novas.push(empresa);
        mudou = true;
      }
      // Só o que está vazio: o preenchido pela equipe nunca é trocado.
      if (c.email && !r.email) {
        r.email = c.email;
        r.email2 = c.email;
        guardar(porEmail, c.email, r);
        mudou = true;
      }
      if (c.telefone && !r.telefone) {
        r.telefone = c.telefone;
        r.telefone2 = c.telefone;
        mudou = true;
      }
      if (!mudou) iguais++;
    }
  }

  /**
   * Pelo e-mail: o de mesmo nome, senão o que já é da empresa, senão o primeiro.
   * Sem achar, um contato da mesma empresa e do mesmo nome ainda sem e-mail é a
   * mesma pessoa, e ganha o e-mail. Sem e-mail na API, telefone e nome juntos.
   */
  function acharRegistro(c: ContatoLido, companyId: string): Registro | null {
    if (c.email) {
      const iguaisNoEmail = porEmail.get(c.email) ?? [];
      const achado = iguaisNoEmail.find((r) => nomeIgual(r.nome, c.nome)) ?? iguaisNoEmail.find((r) => r.empresas.has(companyId)) ?? iguaisNoEmail[0];
      if (achado) return achado;
      return (semEmailPorNome.get(normal(c.nome)) ?? []).find((r) => !r.email && r.empresas.has(companyId)) ?? null;
    }
    return (porTelefone.get(digitos(c.telefone)) ?? []).find((r) => nomeIgual(r.nome, c.nome)) ?? null;
  }

  return {
    criar: registros.filter((r) => r.id === null).map((r) => ({ nome: r.nome, email: r.email, telefone: r.telefone, empresas: r.novas })),
    ligar: registros.flatMap((r) => (r.id === null ? [] : r.novas.map((empresa) => ({ contactId: r.id!, nome: r.nome, empresa })))),
    completar: registros.filter((r) => r.id !== null && (r.email2 || r.telefone2)).map((r) => ({ contactId: r.id!, nome: r.nome, email: r.email2, telefone: r.telefone2 })),
    iguais,
    descartados,
    genericosComEmail,
    doBpo: pessoasDoBpo.size,
  };
}
