/**
 * As solicitações finalizadas do Acessórias, lidas da API e postas em ordem
 * (17/12/2026, MIG-1440). Só regra pura: quem chama a API é
 * `honorarios/servidor/acessoriasClient`, e quem roda é
 * `scripts/acessorias/importar-solicitacoes.ts`.
 *
 * A documentação da API traz exemplos de JSON malformado (as interações vêm
 * como lista dentro de lista), por isso a leitura aceita as duas formas.
 */
import { HANDOFF_TEMPLATES, normalizarTexto } from "@/lib/handoffTemplates";

export type AnexoDeLa = { nome: string; url: string };
export type InteracaoDeLa = { autor: string | null; em: Date | null; privada: boolean; texto: string; anexos: AnexoDeLa[] };

export type PessoaDeLa = { nome: string | null; email: string | null };

export type SolicitacaoDeLa = {
  id: string;
  tipo: "INTERNA" | "EXTERNA" | null;
  assunto: string;
  prioridade: string | null;
  prazo: string | null;
  avaliacao: string | null;
  justificativa: string | null;
  abertaPeloCliente: boolean;
  abertaEm: Date | null;
  finalizadaEm: Date | null;
  atualizadaEm: Date | null;
  quemAbriu: PessoaDeLa;
  quemFinalizou: PessoaDeLa;
  responsaveis: string[];
  contatosDoCliente: string[];
  departamento: { id: string | null; nome: string | null };
  empresa: { id: string | null; nome: string | null; cnpj: string | null };
  interacoes: InteracaoDeLa[];
};

type Cru = Record<string, unknown>;
const objeto = (v: unknown): v is Cru => !!v && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown): string | null => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  return String(v).trim() || null;
};
/** Lista de qualquer forma: array, array de arrays, ou objeto com as posições como chave. */
const emLista = (v: unknown): unknown[] => (Array.isArray(v) ? v.flat(Infinity) : objeto(v) ? Object.values(v).flat(Infinity) : []);

/**
 * "dd/mm/aaaa hh:mm:ss" no horário de Brasília (sem horário de verão desde
 * 2019; antes dele a hora pode sair com uma de diferença, o dia não muda).
 * Nulo quando a data não existe: "00/00/0000", vazio, 31/02.
 */
export function dataDeLa(v: unknown): Date | null {
  const t = texto(v);
  const br = t && /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  const iso = t && /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (!br && !iso) return null;
  const [ano, mes, dia] = br ? [br[3], br[2], br[1]] : [iso![1], iso![2], iso![3]];
  const [, , , , h = "12", m = "00", s = "00"] = (br || iso)!;
  if (Number(ano) < 2000) return null;
  const d = new Date(`${ano}-${mes}-${dia}T${h}:${m}:${s}-03:00`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 10) === `${ano}-${mes}-${dia}` ? d : null;
}

function interacaoDeLa(v: unknown): InteracaoDeLa | null {
  if (!objeto(v)) return null;
  const anexos = emLista(v.CmtAnx)
    .filter(objeto)
    .flatMap((a): AnexoDeLa[] => (texto(a.Url) ? [{ nome: texto(a.Nome) ?? "arquivo", url: texto(a.Url)! }] : []));
  const corpo = texto(v.CmtText) ?? "";
  if (!corpo && anexos.length === 0) return null;
  return { autor: texto(v.CmtUsuario), em: dataDeLa(v.CmtDH), privada: normalizarTexto(texto(v.CmtTipo) ?? "").startsWith("privad"), texto: corpo, anexos };
}

/** A solicitação como a API devolve, ou nulo se não tem nem o id. */
export function lerSolicitacao(v: unknown): SolicitacaoDeLa | null {
  if (!objeto(v) || !texto(v.SolID)) return null;
  const tipo = normalizarTexto(texto(v.SolTipo) ?? "");
  return {
    id: texto(v.SolID)!,
    tipo: tipo.startsWith("i") ? "INTERNA" : tipo.startsWith("e") ? "EXTERNA" : null,
    assunto: texto(v.SolAssunto) ?? "",
    prioridade: texto(v.SolPrioridade),
    prazo: texto(v.SolDTPrazo),
    avaliacao: texto(v.SolAvaliacao),
    justificativa: texto(v.SolJust),
    abertaPeloCliente: normalizarTexto(texto(v.SolTipoUsuario) ?? "").startsWith("extern"),
    abertaEm: dataDeLa(v.SolDHAbertura),
    finalizadaEm: dataDeLa(v.SolDHFinalizacao),
    atualizadaEm: dataDeLa(v.SolDHUAt),
    quemAbriu: { nome: texto(v.SolUsuario), email: texto(v.SolUsuarioEmail)?.toLowerCase() ?? null },
    quemFinalizou: { nome: texto(v.SolUsuarioFinalizador), email: texto(v.SolUsuarioFinalizadorEmail)?.toLowerCase() ?? null },
    responsaveis: emLista(v.SolOfficeResp).map(texto).filter((n): n is string => !!n),
    contatosDoCliente: emLista(v.SolEmpResp).map(texto).filter((n): n is string => !!n),
    departamento: { id: texto(v.DptoID), nome: texto(v.DptoNome) },
    empresa: { id: texto(v.EmpID), nome: texto(v.EmpNome), cnpj: texto(v.EmpCNPJ)?.replace(/\D/g, "") || null },
    interacoes: emLista(v.SolInteracoes).map(interacaoDeLa).filter((i): i is InteracaoDeLa => !!i),
  };
}

export type EmpresaDaqui = { id: string; cnpj: string | null; externalId: string | null };

/** Acha a empresa pelo CNPJ e, sem ele, pelo ID do Acessórias guardado na ficha. */
export function acharEmpresa(empresas: readonly EmpresaDaqui[]): (e: SolicitacaoDeLa["empresa"]) => string | null {
  const porCnpj = new Map(empresas.flatMap((e) => (e.cnpj ? [[e.cnpj.replace(/\D/g, ""), e.id] as const] : [])));
  const porId = new Map(empresas.flatMap((e) => (e.externalId?.trim() ? [[e.externalId.trim(), e.id] as const] : [])));
  return (e) => (e.cnpj && porCnpj.get(e.cnpj)) || (e.id && porId.get(e.id)) || null;
}

const PALAVRAS_DOS_MODELOS = /\b(abertura|baixa|distrato|encerramento|alteracao|contratual|cnae|migracao|setup|novo cliente|cliente novo|empresa nova|nova empresa|constitui|transferencia|regularizacao|filial|parametrizacao)/;
const ROTULOS_DOS_MODELOS = new Set(HANDOFF_TEMPLATES.map((m) => normalizarTexto(m.label)));

/** O assunto lembra um modelo de transferência do Connect. É pista para a medição, não regra da carga. */
export function pareceTransferencia(assunto: string): boolean {
  const a = normalizarTexto(assunto);
  return ROTULOS_DOS_MODELOS.has(a) || PALAVRAS_DOS_MODELOS.test(a);
}

export type Recorte = { total: number; comEmpresa: number; internas: number; externas: number; parecemTransferencia: number; anexos: number };
export type Medicao = {
  geral: Recorte;
  porAno: Record<string, Recorte>;
  porDepartamento: Record<string, Recorte>;
  mensagens: number;
  mensagensPrivadas: number;
  comInteracoes: number;
  semFinalizacao: number;
  semAbertura: number;
  empresasForaDoConnect: number;
  pessoas: { total: number; comUsuario: number };
};

const vazio = (): Recorte => ({ total: 0, comEmpresa: 0, internas: 0, externas: 0, parecemTransferencia: 0, anexos: 0 });

export function medir(lista: readonly SolicitacaoDeLa[], empresas: readonly EmpresaDaqui[], emailsDosUsuarios: ReadonlySet<string>): Medicao {
  const achar = acharEmpresa(empresas);
  const m: Medicao = {
    geral: vazio(), porAno: {}, porDepartamento: {}, mensagens: 0, mensagensPrivadas: 0, comInteracoes: 0,
    semFinalizacao: 0, semAbertura: 0, empresasForaDoConnect: 0, pessoas: { total: 0, comUsuario: 0 },
  };
  const fora = new Set<string>();
  const emails = new Set<string>();
  for (const s of lista) {
    const comEmpresa = achar(s.empresa) !== null;
    if (!comEmpresa) fora.add(s.empresa.cnpj ?? s.empresa.id ?? "sem empresa");
    const anexos = s.interacoes.reduce((n, i) => n + i.anexos.length, 0);
    const fim = s.finalizadaEm ?? s.atualizadaEm ?? s.abertaEm;
    const ano = fim ? new Date(fim.getTime() - 3 * 3_600_000).toISOString().slice(0, 4) : "sem data";
    for (const r of [m.geral, (m.porAno[ano] ??= vazio()), (m.porDepartamento[s.departamento.nome ?? "Sem departamento"] ??= vazio())]) {
      r.total++;
      if (comEmpresa) r.comEmpresa++;
      if (s.tipo === "INTERNA") r.internas++;
      if (s.tipo === "EXTERNA") r.externas++;
      if (pareceTransferencia(s.assunto)) r.parecemTransferencia++;
      r.anexos += anexos;
    }
    m.mensagens += s.interacoes.length;
    m.mensagensPrivadas += s.interacoes.filter((i) => i.privada).length;
    if (s.interacoes.length > 0) m.comInteracoes++;
    if (!s.finalizadaEm) m.semFinalizacao++;
    if (!s.abertaEm) m.semAbertura++;
    for (const e of [s.quemAbriu.email, s.quemFinalizou.email]) if (e) emails.add(e);
  }
  m.empresasForaDoConnect = fora.size;
  m.pessoas = { total: emails.size, comUsuario: [...emails].filter((e) => emailsDosUsuarios.has(e)).length };
  return m;
}

/** Até `quantos` itens espalhados pela lista inteira, para a amostra não pegar só o começo. */
export function espalhar<T>(lista: readonly T[], quantos: number): T[] {
  if (lista.length <= quantos) return [...lista];
  return Array.from({ length: quantos }, (_, i) => lista[Math.floor((i * lista.length) / quantos)]);
}
