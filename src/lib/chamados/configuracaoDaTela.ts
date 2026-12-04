// As regras puras da tela Configurar chamados (02/12/2026, melhoria-964): as
// abas Categorias · Prazos · Acesso (era Setores até 04/12/2026). Sem Prisma: o componente cliente importa
// daqui. Quem guarda continua sendo o servidor (configuracao.ts).
import { A_CLASSIFICAR, CATALOGO_DE_CHAMADOS } from "./catalogo";

// ── Prazos: o banco guarda minutos úteis, a tela mostra horas úteis ─────────
/** Os minutos úteis em horas, com até duas casas (90 → 1,5). */
export function minutosParaHoras(minutos: number): number {
  return Math.round((minutos / 60) * 100) / 100;
}
/** As horas em minutos úteis, arredondadas ao minuto (1,5 → 90). */
export function horasParaMinutos(horas: number): number {
  return Math.round(horas * 60);
}
/** O texto do campo de horas ("1,5" ou "1.5"); nulo quando não é um número maior que zero. */
export function lerHoras(texto: string): number | null {
  const limpo = texto.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(limpo)) return null;
  const n = Number(limpo);
  return n > 0 ? n : null;
}
/** As horas no campo, em português (1.5 → "1,5"). */
export const horasNoCampo = (minutos: number) => String(minutosParaHoras(minutos)).replace(".", ",");
/** O limite de `salvarPolitica`: um ano de minutos. */
export const MAXIMO_DE_MINUTOS = 525600;

// ── Categorias ──────────────────────────────────────────────────────────────
export type CategoriaDaLista = { id: string; name: string; parentId: string | null; active: boolean };
export type GrupoDaTabela<T extends CategoriaDaLista> = { grupo: T | null; categorias: T[] };

const porNome = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "pt-BR");

/**
 * A tabela agrupada pelo grupo (a categoria-pai): os grupos (as raízes com
 * filhas) em ordem de nome e, dentro, as categorias em ordem de nome. Uma
 * árvore mais funda vai para o grupo da raiz. As raízes sem filhas ("A
 * classificar", uma categoria criada sem grupo) vão no fim, em `grupo: null`.
 */
export function agruparCategorias<T extends CategoriaDaLista>(categorias: T[]): GrupoDaTabela<T>[] {
  const porId = new Map(categorias.map(c => [c.id, c]));
  const raizDe = (c: T): T => {
    let raiz = c; const vistos = new Set([c.id]);
    while (raiz.parentId && !vistos.has(raiz.parentId)) {
      const pai = porId.get(raiz.parentId); if (!pai) break;
      vistos.add(pai.id); raiz = pai;
    }
    return raiz;
  };
  const grupos = new Map<string, GrupoDaTabela<T>>(), avulsas: T[] = [];
  for (const c of categorias) {
    const raiz = raizDe(c);
    if (raiz.id === c.id) {
      if (categorias.some(f => f.parentId === c.id)) grupos.set(c.id, grupos.get(c.id) ?? { grupo: c, categorias: [] });
      else avulsas.push(c);
      continue;
    }
    const grupo = grupos.get(raiz.id) ?? { grupo: raiz, categorias: [] };
    grupo.categorias.push(c);
    grupos.set(raiz.id, grupo);
  }
  const lista = [...grupos.values()].sort((a, b) => porNome(a.grupo!, b.grupo!));
  for (const g of lista) g.categorias.sort(porNome);
  return avulsas.length ? [...lista, { grupo: null, categorias: avulsas.sort(porNome) }] : lista;
}
/** Os grupos que o seletor do painel oferece: as raízes com filhas, menos "A classificar". */
export function gruposEscolhiveis<T extends CategoriaDaLista>(categorias: T[]): T[] {
  return categorias.filter(c => !c.parentId && c.name !== A_CLASSIFICAR && categorias.some(f => f.parentId === c.id)).sort(porNome);
}

const NOMES_DOS_GRUPOS = new Set<string>(Object.keys(CATALOGO_DE_CHAMADOS));
const NOMES_DAS_FILHAS = new Set<string>(Object.values(CATALOGO_DE_CHAMADOS).flat());
/**
 * A categoria nasce da lista padrão (`catalogo.ts`) e é recriada pelo nome no
 * próximo rascunho: trocar o nome dela, ou tirar a filha do grupo, faria a
 * lista padrão voltar ao lado da editada. O nome fica travado e a filha não
 * fica sem grupo.
 */
export const daListaPadrao = (nome: string) => nome === A_CLASSIFICAR || NOMES_DOS_GRUPOS.has(nome) || NOMES_DAS_FILHAS.has(nome);
export const filhaDaListaPadrao = (nome: string) => NOMES_DAS_FILHAS.has(nome);

/** O total por categoria somado no grupo: o do grupo mais o das filhas. */
export function somaDoGrupo(grupo: GrupoDaTabela<CategoriaDaLista>, contagem: Record<string, number>): number {
  return (grupo.grupo ? contagem[grupo.grupo.id] ?? 0 : 0) + grupo.categorias.reduce((s, c) => s + (contagem[c.id] ?? 0), 0);
}

// ── Grupos recolhíveis (04/12/2026, Ajustes Gerais 2, ponto 13, MEL-1070) ──
/** A chave do grupo na tela: o id do grupo, ou "sem-grupo" para as avulsas. */
export const chaveDoGrupo = (g: GrupoDaTabela<CategoriaDaLista>) => g.grupo?.id ?? "sem-grupo";

/** Sem acento e em minúsculas, para a busca achar "credito" em "Crédito". */
const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/**
 * A busca das categorias: o grupo cujo nome casa vem inteiro; nos outros, só
 * as categorias que casam, e o grupo sem nenhuma sai. Sem termo, a lista volta
 * como veio. A tela abre os grupos que a busca devolve.
 */
export function filtrarGrupos<T extends CategoriaDaLista>(grupos: GrupoDaTabela<T>[], termo: string): GrupoDaTabela<T>[] {
  const alvo = semAcento(termo);
  if (!alvo) return grupos;
  const casa = (c: CategoriaDaLista) => semAcento(c.name).includes(alvo);
  return grupos.flatMap(g => {
    if (g.grupo && casa(g.grupo)) return [g];
    const categorias = g.categorias.filter(casa);
    return categorias.length ? [{ ...g, categorias }] : [];
  });
}

/** O resumo na linha do grupo: "10 categorias" e, quando há, "· 1 desligada". */
export function resumoDoGrupo(g: GrupoDaTabela<CategoriaDaLista>): string {
  const n = g.categorias.length, desligadas = g.categorias.filter(c => !c.active).length;
  const base = `${n} ${n === 1 ? "categoria" : "categorias"}`;
  return desligadas ? `${base} · ${desligadas} ${desligadas === 1 ? "desligada" : "desligadas"}` : base;
}

// ── O que a IA pergunta (`formSchema`) ──────────────────────────────────────
export type CampoDaCategoria = { key: string; label: string; type: "text" | "textarea" | "email" | "number" | "select"; required: boolean; options: string[] };
export const TIPOS_DE_CAMPO: { valor: CampoDaCategoria["type"]; rotulo: string }[] = [
  { valor: "text", rotulo: "Texto" }, { valor: "textarea", rotulo: "Texto longo" }, { valor: "number", rotulo: "Número" },
  { valor: "email", rotulo: "E-mail" }, { valor: "select", rotulo: "Lista" },
];
/** Os rótulos dos campos, resumidos para a coluna: até três e "+N". */
export function resumoDasPerguntas(campos: { label: string }[], ate = 3): string {
  const rotulos = campos.map(c => c.label.trim()).filter(Boolean);
  if (!rotulos.length) return "—";
  const resto = rotulos.length - ate;
  return resto > 0 ? `${rotulos.slice(0, ate).join(", ")} +${resto}` : rotulos.join(", ");
}
/** As opções da lista, separadas por ponto e vírgula, sem repetir. */
export function opcoesDoTexto(texto: string): string[] {
  return [...new Set(texto.split(";").map(o => o.trim()).filter(Boolean))];
}
/**
 * A chave nova de um campo, a partir do rótulo ("Número da nota" →
 * "numero_da_nota"), sem repetir as que existem. A chave de um campo que já
 * existe não muda: as respostas dos chamados antigos estão gravadas nela.
 */
export function chaveNova(rotulo: string, existentes: string[]): string {
  const base = rotulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "campo";
  const usadas = new Set(existentes);
  if (!usadas.has(base)) return base;
  for (let i = 2; ; i++) if (!usadas.has(`${base}_${i}`)) return `${base}_${i}`;
}

// ── Aprovação ───────────────────────────────────────────────────────────────
export type ModoDaAprovacao = "NENHUMA" | "REQUESTER_COORDINATOR" | "SPECIFIC_USERS";
export const ROTULOS_DA_APROVACAO: Record<ModoDaAprovacao, string> = { NENHUMA: "Nenhuma", REQUESTER_COORDINATOR: "Coordenação de quem pede", SPECIFIC_USERS: "Pessoas específicas" };
export const modoDaAprovacao = (c: { requiresApproval: boolean; approvalMode: string }): ModoDaAprovacao =>
  !c.requiresApproval ? "NENHUMA" : c.approvalMode === "SPECIFIC_USERS" ? "SPECIFIC_USERS" : "REQUESTER_COORDINATOR";
/** A aprovação numa linha: "Nenhuma", "Coordenação de quem pede", "Ana", "Ana e Bruno" ou "Ana e mais 2". */
export function resumoDaAprovacao(c: { requiresApproval: boolean; approvalMode: string; approvalUserIds: string[] }, nome: (id: string) => string | undefined): string {
  const modo = modoDaAprovacao(c);
  if (modo !== "SPECIFIC_USERS") return ROTULOS_DA_APROVACAO[modo];
  const nomes = c.approvalUserIds.map(id => nome(id) ?? "Pessoa sem acesso");
  if (!nomes.length) return ROTULOS_DA_APROVACAO.SPECIFIC_USERS;
  if (nomes.length === 1) return nomes[0];
  return nomes.length === 2 ? `${nomes[0]} e ${nomes[1]}` : `${nomes[0]} e mais ${nomes.length - 1}`;
}

// ── O que o painel confere antes de enviar ──────────────────────────────────
// Os blocos recolhíveis escondem campos: um `required` do navegador num campo
// fechado barraria o envio sem dizer onde. A conferência é esta, com a frase.
export type CategoriaDoPainel = {
  name: string;
  campos: { label: string; type: CampoDaCategoria["type"]; opcoes: string }[];
  anexos: { label: string }[];
  aprovacao: ModoDaAprovacao;
  aprovadores: string[];
};
export function problemaDaCategoria(c: CategoriaDoPainel): string | null {
  if (!c.name.trim()) return "Informe o nome da categoria.";
  if (c.campos.some(f => !f.label.trim())) return "Dê um rótulo a cada pergunta.";
  const semOpcoes = c.campos.find(f => f.type === "select" && !opcoesDoTexto(f.opcoes).length);
  if (semOpcoes) return `Informe as opções de ${semOpcoes.label.trim()}.`;
  if (c.anexos.some(a => !a.label.trim())) return "Dê um rótulo a cada anexo.";
  if (c.aprovacao === "SPECIFIC_USERS" && !c.aprovadores.length) return "Escolha quem aprova.";
  return null;
}
