// O cartão de perfil entre colegas (08/12/2026, FUN-1193, desenho A do estudo
// `perfil-entre-usuarios`, aprovado pelo Kauan): clicar no nome ou na foto de
// alguém abre um cartão pequeno com quem é a pessoa e a quem perguntar.
//
// Puro: o servidor (`cartaoServidor.ts`) lê o banco e passa os dados crus;
// aqui se decide o que sai. A regra é a do estudo:
// - sempre: nome, foto, setores (o que já circula no escritório);
// - Academia: as 3 conquistas mais raras, só para quem aparece no ranking
//   (quem saiu do ranking não mostra nada da Academia);
// - só se a própria pessoa ligou em Sua conta: aniversário (dia/mês), "no
//   escritório desde" (mês/ano), cargo (o nome, sem nível) e "pode me
//   perguntar sobre";
// - nunca: salário, CPF, dado da ficha além de cargo e mês/ano de entrada, ano
//   de nascimento, ausências, ofensiva, tarefas e chamados. O tipo do cartão
//   não tem campo para nada disso — o teste confere as chaves que saem.

import { MESES } from "@/lib/datas/calendario";
import { conquistaPorCodigo, type CodigoDaConquista, type Raridade } from "@/lib/academia/conquistas";
import { datasDaPessoa, type CadastroDaPessoa } from "@/lib/home/entradaDoDia";
import { aniversarioPorExtenso } from "@/lib/home/ocasioes";

/** O tamanho do "pode me perguntar sobre". */
export const LIMITE_DAS_PERGUNTAS = 120;
/** Quantas conquistas o cartão mostra. */
export const CONQUISTAS_NO_CARTAO = 3;

/** O que a própria pessoa escolheu mostrar (Sua conta › "O que os colegas veem"). */
export type OpcoesDoPerfil = {
  aniversario: boolean;
  desde: boolean;
  cargo: boolean;
  perguntas: boolean;
  /** O texto fica guardado mesmo desligado: religar devolve o que estava escrito. */
  textoDasPerguntas: string;
};

/** Tudo desligado: o padrão de toda conta, e o de um escritório cliente. */
export const OPCOES_DESLIGADAS: OpcoesDoPerfil = { aniversario: false, desde: false, cargo: false, perguntas: false, textoDasPerguntas: "" };

/** As colunas do usuário, como o Prisma devolve. */
export type ColunasDasOpcoes = {
  perfilMostraAniversario: boolean;
  perfilMostraDesde: boolean;
  perfilMostraCargo: boolean;
  perfilMostraPerguntas: boolean;
  perfilPerguntas: string | null;
};

export function opcoesDasColunas(c: ColunasDasOpcoes): OpcoesDoPerfil {
  return {
    aniversario: c.perfilMostraAniversario,
    desde: c.perfilMostraDesde,
    cargo: c.perfilMostraCargo,
    perguntas: c.perfilMostraPerguntas,
    textoDasPerguntas: c.perfilPerguntas ?? "",
  };
}

export function colunasDasOpcoes(o: OpcoesDoPerfil): ColunasDasOpcoes {
  const texto = o.textoDasPerguntas.trim();
  return {
    perfilMostraAniversario: o.aniversario,
    perfilMostraDesde: o.desde,
    perfilMostraCargo: o.cargo,
    // Ligado sem texto não mostra nada: grava desligado.
    perfilMostraPerguntas: o.perguntas && texto.length > 0,
    perfilPerguntas: texto || null,
  };
}

/** Lê as opções do formulário, ou o erro para a pessoa. */
export function lerOpcoesDoFormulario(form: { get(nome: string): unknown }): { opcoes: OpcoesDoPerfil } | { erro: string } {
  const ligado = (nome: string) => form.get(nome) === "1";
  const bruto = form.get("textoDasPerguntas");
  const texto = (typeof bruto === "string" ? bruto : "").replace(/\s+/g, " ").trim();
  if (texto.length > LIMITE_DAS_PERGUNTAS) return { erro: `"Pode me perguntar sobre" tem até ${LIMITE_DAS_PERGUNTAS} caracteres.` };
  const perguntas = ligado("perguntas");
  if (perguntas && !texto) return { erro: 'Escreva sobre o que podem perguntar, ou desligue "Pode me perguntar sobre".' };
  return { opcoes: { aniversario: ligado("aniversario"), desde: ligado("desde"), cargo: ligado("cargo"), perguntas, textoDasPerguntas: texto } };
}

/** Quais opções mudaram — para a auditoria, sem o conteúdo. */
export function opcoesQueMudaram(antes: OpcoesDoPerfil, depois: OpcoesDoPerfil): string[] {
  const mudou: string[] = [];
  if (antes.aniversario !== depois.aniversario) mudou.push("aniversário");
  if (antes.desde !== depois.desde) mudou.push("no escritório desde");
  if (antes.cargo !== depois.cargo) mudou.push("cargo");
  if (antes.perguntas !== depois.perguntas || antes.textoDasPerguntas.trim() !== depois.textoDasPerguntas.trim()) mudou.push("pode me perguntar sobre");
  return mudou;
}

/** "março de 2021", do dia da admissão ("AAAA-MM-DD"). Nunca o dia. */
export function mesEAnoPorExtenso(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-\d{2}/.exec(iso);
  if (!m) return null;
  const mes = MESES[Number(m[2]) - 1];
  return mes ? `${mes} de ${m[1]}` : null;
}

const ORDEM_DA_RARIDADE: Record<Raridade, number> = { lendaria: 3, epica: 2, rara: 1, comum: 0 };

export type ConquistaNoCartao = { codigo: CodigoDaConquista; titulo: string; raridade: Raridade };

/**
 * As mais raras primeiro (Lendária, Épica, Rara, Comum); no empate, a mais
 * recente. Código que saiu do catálogo não entra.
 */
export function conquistasMaisRaras(gravadas: { codigo: string; dia: string }[], quantas = CONQUISTAS_NO_CARTAO): ConquistaNoCartao[] {
  const vistas = new Set<string>();
  const validas: (ConquistaNoCartao & { dia: string })[] = [];
  for (const g of gravadas) {
    const def = conquistaPorCodigo(g.codigo);
    if (!def || vistas.has(def.codigo)) continue;
    vistas.add(def.codigo);
    validas.push({ codigo: def.codigo, titulo: def.titulo, raridade: def.raridade, dia: g.dia });
  }
  validas.sort((a, b) => ORDEM_DA_RARIDADE[b.raridade] - ORDEM_DA_RARIDADE[a.raridade] || b.dia.localeCompare(a.dia));
  return validas.slice(0, quantas).map(({ codigo, titulo, raridade }) => ({ codigo, titulo, raridade }));
}

/** Um setor no cartão, já com nome e cor. */
export type SetorNoCartao = { code: string; label: string; color: string };

/** O cartão que vai para a tela. Só isto sai do servidor. */
export type CartaoDePerfil = {
  id: string;
  /** O cartão é de quem olha: a tela oferece mudar o que os colegas veem. */
  ehVoce: boolean;
  nome: string;
  fotoUrl: string | null;
  /** O papel, só para o "Todos os setores" de quem vê o escritório inteiro (`SetoresDaPessoa`). */
  papel: string;
  setores: SetorNoCartao[];
  /** "12 de março", se a pessoa ligou. */
  aniversario: string | null;
  /** "março de 2021", se a pessoa ligou. */
  desde: string | null;
  cargo: string | null;
  perguntas: string | null;
  /** Vazio para quem saiu do ranking da Academia. */
  conquistas: ConquistaNoCartao[];
};

/** As chaves do cartão: o teste confere que nada além disto sai. */
export const CHAVES_DO_CARTAO = ["id", "ehVoce", "nome", "fotoUrl", "papel", "setores", "aniversario", "desde", "cargo", "perguntas", "conquistas"] as const;

/** O que o servidor leu da pessoa. */
export type DadosDoCartao = {
  usuario: ColunasDasOpcoes & CadastroDaPessoa & { id: string; name: string; photoUrl: string | null; role: string };
  setores: SetorNoCartao[];
  /** O nome do cargo da ficha ligada à conta, ou nulo. */
  cargo: string | null;
  /** `AcademiaPreferencia.aparecerNoRanking`; sem linha, aparece. */
  aparecerNoRanking: boolean;
  /** As conquistas gravadas da pessoa (`AcademiaAcontecimento` do tipo "conquista"). */
  conquistas: { codigo: string; dia: string }[];
};

export function montarCartao(d: DadosDoCartao, quemOlha: string): CartaoDePerfil {
  const u = d.usuario;
  const opcoes = opcoesDasColunas(u);
  const datas = datasDaPessoa(u);
  const perguntas = opcoes.textoDasPerguntas.trim();
  return {
    id: u.id,
    ehVoce: u.id === quemOlha,
    nome: u.name,
    fotoUrl: u.photoUrl,
    papel: u.role,
    setores: d.setores,
    aniversario: opcoes.aniversario && datas.aniversario ? aniversarioPorExtenso(datas.aniversario) : null,
    desde: opcoes.desde && datas.admissao ? mesEAnoPorExtenso(datas.admissao) : null,
    cargo: opcoes.cargo && d.cargo?.trim() ? d.cargo.trim() : null,
    perguntas: opcoes.perguntas && perguntas ? perguntas.slice(0, LIMITE_DAS_PERGUNTAS) : null,
    conquistas: d.aparecerNoRanking ? conquistasMaisRaras(d.conquistas) : [],
  };
}
