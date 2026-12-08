import { z } from "zod";
import { categoriaDoConnect } from "./historico";
import { PRIORIDADES, type Prioridade, type Status } from "./regras";
import { PREFIXO_DA_PESSOA } from "./origem";

// A migração dos chamados do Hub para os chamados do Connect (07/12/2026,
// MIG-1189, Notion 07/12 ponto 9). As regras sem banco e sem rede, para o
// teste conferir; quem lê o arquivo e grava é scripts/chamados/migrar-do-hub.ts.
// O plano inteiro (o que existe, o passo a passo e o que sai depois) está em
// docs/CHAMADOS-MIGRACAO-DO-HUB.md.
//
// - O arquivo vem do banco do Hub (scripts/chamados/exportar-do-hub.sql): os
//   chamados, as mensagens, os anexos, os responsáveis e as pessoas citadas.
// - Os chamados que o próprio Connect mandou ao Hub (a cópia só de ida, de
//   17/11) ficam de fora: já são chamados daqui.
// - Idempotente: o chamado trazido leva a origem "hub" e o id de lá
//   (`origin`/`originId`, únicos no escritório); rodar de novo pula o que já veio.
// - Pessoa do Hub sem usuário no Connect: o chamado grava "hub:<id>" no lugar
//   do usuário e o nome em `originPeople`; a prévia lista quem é.

export { ORIGEM_DO_HUB, PREFIXO_DA_PESSOA } from "./origem";

/** Quem fez, quando o Hub não guardou (pessoa apagada lá, evento sem autor). */
export const PESSOA_DESCONHECIDA = { id: `${PREFIXO_DA_PESSOA}?`, nome: "Alguém no Hub" } as const;

/**
 * A data do Hub. As colunas de lá são `timestamp` sem fuso e guardam UTC
 * (o fix-timezone.sql do Hub, de quando o servidor gravava em Brasília): sem
 * fuso na string, vale UTC. As frações além do milissegundo caem.
 */
export function dataDoHub(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const s = valor.trim().replace(" ", "T").replace(/(\.\d{3})\d+/, "$1");
  const comFuso = /(Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s}Z`;
  const ms = Date.parse(comFuso);
  return Number.isNaN(ms) ? null : new Date(ms);
}

const texto = z.string().nullable().optional().transform((v) => v ?? "");
const textoOuNulo = z.string().nullable().optional().transform((v) => (v && v.trim() ? v : null));
const id = z.string().min(1).max(64);

const chamadoSchema = z.object({
  id,
  titulo: texto,
  descricao: texto,
  situacao: texto,
  prioridade: textoOuNulo,
  categoria: texto,
  setorQuePediu: textoOuNulo,
  setorQueAtende: textoOuNulo,
  autorId: textoOuNulo,
  fechadoPor: textoOuNulo,
  abertoEm: z.string(),
  atualizadoEm: textoOuNulo,
  fechadoEm: textoOuNulo,
  tags: z.array(z.string()).nullable().optional().transform((v) => v ?? []),
  dados: z.record(z.string(), z.unknown()).nullable().optional().transform((v) => v ?? {}),
});
const mensagemSchema = z.object({ id, chamadoId: id, autorId: textoOuNulo, texto, interna: z.boolean().default(false), em: z.string() });
const anexoSchema = z.object({
  id,
  chamadoId: id,
  autorId: textoOuNulo,
  nome: z.string().min(1),
  arquivo: z.string().min(1),
  tipo: texto,
  tamanho: z.number().int().nonnegative(),
  em: z.string(),
});
const responsavelSchema = z.object({ chamadoId: id, pessoaId: id });
const pessoaSchema = z.object({ id, nome: texto, email: textoOuNulo });

export type ChamadoDoHub = z.infer<typeof chamadoSchema>;
export type MensagemDoHub = z.infer<typeof mensagemSchema>;
export type AnexoDoHub = z.infer<typeof anexoSchema>;
export type PessoaDoHub = z.infer<typeof pessoaSchema>;
export type ExportacaoDoHub = {
  geradoEm: string | null;
  chamados: ChamadoDoHub[];
  mensagens: MensagemDoHub[];
  anexos: AnexoDoHub[];
  responsaveis: z.infer<typeof responsavelSchema>[];
  pessoas: PessoaDoHub[];
  /** As linhas que não vieram na forma certa (ficam de fora e a prévia diz quantas). */
  invalidas: number;
};

/** O arquivo do exportar-do-hub.sql. Sem as listas, é erro; a linha fora da forma fica de fora e conta em `invalidas`. */
export function lerExportacaoDoHub(corpo: unknown): ExportacaoDoHub {
  if (typeof corpo !== "object" || corpo === null || !Array.isArray((corpo as { chamados?: unknown }).chamados)) {
    throw new Error("O arquivo não tem a lista de chamados. Gere de novo com scripts/chamados/exportar-do-hub.sql.");
  }
  const c = corpo as Record<string, unknown>;
  let invalidas = 0;
  function lista<T>(chave: string, schema: z.ZodType<T>, valida: (v: T) => boolean = () => true): T[] {
    const bruto = c[chave];
    if (bruto === null || bruto === undefined) return [];
    if (!Array.isArray(bruto)) throw new Error(`No arquivo, "${chave}" não é uma lista.`);
    return bruto.flatMap((linha) => {
      const r = schema.safeParse(linha);
      if (r.success && valida(r.data)) return [r.data];
      invalidas++;
      return [];
    });
  }
  const chamados = lista("chamados", chamadoSchema, (ch) => dataDoHub(ch.abertoEm) !== null);
  const mensagens = lista("mensagens", mensagemSchema, (m) => dataDoHub(m.em) !== null);
  // O nome do arquivo no disco do Hub nunca vira caminho fora da pasta.
  const anexos = lista("anexos", anexoSchema, (a) => dataDoHub(a.em) !== null && !/[\\/]|\.\./.test(a.arquivo));
  const responsaveis = lista("responsaveis", responsavelSchema);
  const pessoas = lista("pessoas", pessoaSchema);
  return { geradoEm: typeof c.geradoEm === "string" ? c.geradoEm : null, chamados, mensagens, anexos, responsaveis, pessoas, invalidas };
}

/** A situação do Hub no Connect. As duas listas têm os mesmos nomes; o que o Connect não leva igual vira o mais próximo. */
const SITUACAO_NO_CONNECT: Record<string, Status> = {
  ABERTO: "ABERTO",
  // A fila do Hub não vem: a ordem dela não vale aqui, o chamado entra como aberto.
  NA_FILA: "ABERTO",
  EM_ANDAMENTO: "EM_ANDAMENTO",
  AGUARDANDO_USUARIO: "AGUARDANDO_USUARIO",
  AGUARDANDO_REQUERENTE: "AGUARDANDO_REQUERENTE",
  // A aprovação do Hub não vem (quem aprova, o ciclo): o chamado entra como aberto, com a equipe.
  AGUARDANDO_APROVACAO: "ABERTO",
  STANDBY: "STANDBY",
  RESOLVIDO: "RESOLVIDO",
  CANCELADO: "CANCELADO",
};
export function situacaoNoConnect(situacaoNoHub: string): { status: Status; conhecida: boolean } {
  const s = SITUACAO_NO_CONNECT[situacaoNoHub.trim().toUpperCase()];
  return s ? { status: s, conhecida: true } : { status: "ABERTO", conhecida: false };
}
export const encerradaNoConnect = (s: Status) => s === "RESOLVIDO" || s === "CANCELADO";

export function prioridadeNoConnect(p: string | null): Prioridade {
  const v = (p ?? "").trim().toUpperCase();
  return (PRIORIDADES as readonly string[]).includes(v) ? (v as Prioridade) : "MEDIA";
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");

export type UsuarioDoConnect = { id: string; name: string; email: string; sectors: string[] };
export type PessoaCasada = { userId: string } | { semUsuario: string };

/**
 * Quem é quem: a pessoa do Hub casa pelo e-mail com o usuário do escritório
 * (sem diferença de maiúscula); sem e-mail que case, pelo nome, se só um
 * usuário tem esse nome. Sem par, fica o nome, para gravar como texto.
 */
export function casarPessoas(pessoas: readonly PessoaDoHub[], usuarios: readonly UsuarioDoConnect[]): Map<string, PessoaCasada> {
  const porEmail = new Map(usuarios.map((u) => [u.email.trim().toLowerCase(), u.id]));
  const porNome = new Map<string, string[]>();
  for (const u of usuarios) porNome.set(semAcento(u.name), [...(porNome.get(semAcento(u.name)) ?? []), u.id]);
  return new Map<string, PessoaCasada>(
    pessoas.map((p): [string, PessoaCasada] => {
      const peloEmail = p.email ? porEmail.get(p.email.trim().toLowerCase()) : undefined;
      if (peloEmail) return [p.id, { userId: peloEmail }];
      const peloNome = p.nome.trim() ? porNome.get(semAcento(p.nome)) : undefined;
      if (peloNome?.length === 1) return [p.id, { userId: peloNome[0] }];
      return [p.id, { semUsuario: p.nome.trim() || "Pessoa do Hub" }];
    })
  );
}

/** O id que o Connect grava para a pessoa do Hub: o do usuário, ou "hub:<id>" com o nome para o `originPeople`. */
export function idDaPessoa(hubId: string | null, casadas: ReadonlyMap<string, PessoaCasada>): { id: string; nome: string | null } {
  if (!hubId) return { id: PESSOA_DESCONHECIDA.id, nome: PESSOA_DESCONHECIDA.nome };
  const c = casadas.get(hubId);
  if (c && "userId" in c) return { id: c.userId, nome: null };
  return { id: `${PREFIXO_DA_PESSOA}${hubId}`, nome: c?.semUsuario ?? PESSOA_DESCONHECIDA.nome };
}

/**
 * O setor do Hub no Connect, pelo nome ou pelo código, sem acento e sem
 * maiúscula. Os do Hub que não têm o mesmo nome aqui são os mesmos de
 * scripts/importar-usuarios-hub.ts (DP e RH num setor só; Sócios na Gestão).
 */
const APELIDOS_DO_SETOR: Record<string, string> = {
  "departamento pessoal": "dp",
  "recursos humanos": "dp",
  socios: "gestao",
};
export function setorDoConnect(nomeNoHub: string | null, setores: readonly { code: string; label: string }[]): string | null {
  if (!nomeNoHub?.trim()) return null;
  const alvo = semAcento(nomeNoHub);
  const direto = setores.find((s) => semAcento(s.label) === alvo || semAcento(s.code) === alvo);
  if (direto) return direto.code;
  const apelido = APELIDOS_DO_SETOR[alvo];
  return apelido && setores.some((s) => s.code === apelido) ? apelido : null;
}

/** A senha ou o token colado no pedido não vêm (só com ":" ou "=" depois, como no histórico da triagem). */
export function omitirSenhas(t: string): string {
  return t.replace(/\b(senha|password|pwd|token|chave|key)\b\s*[:=]\s*\S+/gi, "$1: [omitida]");
}

/** As chaves que a integração gravava no pedido do Hub: não são campo de formulário. */
const CHAVES_DA_INTEGRACAO = new Set(["origem", "connectTicketId", "protocolo", "connectUrl", "solicitante"]);

/**
 * A descrição com os campos do formulário do Hub embaixo: o Connect mostra os
 * campos pela categoria daqui, e os do Hub não têm o mesmo nome. Só texto e
 * número; o resto (lista, objeto) não diz nada solto.
 */
export function descricaoComCampos(descricao: string, dados: Record<string, unknown>): string {
  const campos = Object.entries(dados).flatMap(([k, v]) => {
    if (CHAVES_DA_INTEGRACAO.has(k)) return [];
    const valor = typeof v === "string" ? v.trim() : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
    return valor ? [`- ${k}: ${valor}`] : [];
  });
  const base = descricao.trim();
  return campos.length ? `${base}${base ? "\n\n" : ""}Campos do formulário no Hub:\n${campos.join("\n")}` : base;
}

/** As etiquetas do Hub, sem a marca da integração; até 20, de até 60 letras, como as do Connect. */
export function tagsDoChamado(tags: readonly string[]): string[] {
  const limpas = tags.map((t) => t.trim().toLocaleLowerCase("pt-BR")).filter((t) => t && t.length <= 60 && t !== "connect41");
  return [...new Set(limpas)].slice(0, 20);
}

export type ComoACategoria = "revisada" | "pelo_nome" | "a_classificar";

/**
 * A categoria do chamado trazido: a que a equipe confirmou no histórico da
 * triagem (o caso do mesmo chamado, CONFIRMADO); senão, a de mesmo caminho do
 * Hub; senão, "A classificar".
 */
export function categoriaDoChamado(
  hubId: string,
  caminhoNoHub: string,
  revisadas: ReadonlyMap<string, string>,
  opcoes: readonly { id: string; caminho: string; nome: string }[],
  aClassificarId: string
): { categoryId: string; como: ComoACategoria } {
  const revisada = revisadas.get(hubId);
  if (revisada && opcoes.some((o) => o.id === revisada)) return { categoryId: revisada, como: "revisada" };
  const peloNome = caminhoNoHub.trim() ? categoriaDoConnect(caminhoNoHub, [...opcoes]) : null;
  return peloNome ? { categoryId: peloNome, como: "pelo_nome" } : { categoryId: aClassificarId, como: "a_classificar" };
}

export type MensagemPlanejada = { hubId: string; requestId: string; autorId: string; texto: string; interna: boolean; em: Date };
export type AnexoPlanejado = { hubId: string; autorId: string; nome: string; arquivo: string; tipo: string; tamanho: number; em: Date };
export type ChamadoPlanejado = {
  hubId: string;
  titulo: string;
  descricao: string;
  status: Status;
  situacaoNoHub: string;
  prioridade: Prioridade;
  categoryId: string;
  comoACategoria: ComoACategoria;
  /** A categoria que vale no resolvido (os indicadores usam); nula em "A classificar". */
  closingCategoryId: string | null;
  requesterSectorCode: string;
  handlingSectorCode: string;
  createdById: string;
  abertoEm: Date;
  atualizadoEm: Date;
  closedAt: Date | null;
  /** O resolvido chega fechado: a resposta de quem pediu não reabre o que já acabou no Hub. */
  finalizedAt: Date | null;
  /** Quem resolveu ou cancelou, para o evento da situação. */
  fechadoPorId: string | null;
  tags: string[];
  responsaveis: string[];
  /** "hub:<id>" → o nome, das pessoas sem usuário no Connect que aparecem no chamado. */
  pessoasDoHub: Record<string, string>;
  mensagens: MensagemPlanejada[];
  anexos: AnexoPlanejado[];
};

export type EntradaDoPlano = {
  exportacao: ExportacaoDoHub;
  usuarios: readonly UsuarioDoConnect[];
  setores: readonly { code: string; label: string }[];
  /** O setor dono dos chamados e os que atendem (`configDoHelpdesk`). */
  setorDono: string;
  setoresQueAtendem: readonly string[];
  /** As folhas ativas com o caminho ("Suporte › Treinamento"). */
  categorias: readonly { id: string; caminho: string; nome: string }[];
  aClassificarId: string;
  /** Id do Hub → a categoria confirmada no histórico da triagem. */
  revisadas: ReadonlyMap<string, string>;
  /** Os ids do Hub já trazidos (`originId`). */
  jaImportados: ReadonlySet<string>;
  /** Os ids do Hub das cópias que o Connect mandou para lá (`hubTicketId`). */
  enviadosAoHub: ReadonlySet<string>;
};

export type PessoaSemUsuario = { nome: string; chamados: number; mensagens: number; responsavel: number; anexos: number };
export type PlanoDaMigracao = {
  aImportar: ChamadoPlanejado[];
  totalNoArquivo: number;
  jaImportados: number;
  doConnect: number;
  invalidas: number;
  porSituacao: Record<string, number>;
  aindaAbertos: number;
  situacoesDesconhecidas: string[];
  mensagens: { total: number; internas: number; semChamado: number };
  anexos: { total: number; bytes: number; semChamado: number };
  categorias: Record<ComoACategoria, number>;
  pessoasSemUsuario: PessoaSemUsuario[];
  setoresSemPar: { nome: string; chamados: number }[];
};

const TITULO_PADRAO = "Chamado do Hub";

/** O plano inteiro, sem gravar nada: a prévia imprime, a execução segue. */
export function planejarMigracao(e: EntradaDoPlano): PlanoDaMigracao {
  const casadas = casarPessoas(e.exportacao.pessoas, e.usuarios);
  const usuarioPorId = new Map(e.usuarios.map((u) => [u.id, u]));
  const semUsuario = new Map<string, PessoaSemUsuario>();
  const contar = (hubId: string | null, campo: keyof Omit<PessoaSemUsuario, "nome">) => {
    const p = idDaPessoa(hubId, casadas);
    if (!p.nome) return;
    const chave = hubId ?? PESSOA_DESCONHECIDA.id;
    const atual = semUsuario.get(chave) ?? { nome: p.nome, chamados: 0, mensagens: 0, responsavel: 0, anexos: 0 };
    atual[campo]++;
    semUsuario.set(chave, atual);
  };
  const setoresSemPar = new Map<string, number>();
  const porSituacao: Record<string, number> = {};
  const desconhecidas = new Set<string>();
  const categorias: Record<ComoACategoria, number> = { revisada: 0, pelo_nome: 0, a_classificar: 0 };

  const idsDoArquivo = new Set(e.exportacao.chamados.map((c) => c.id));
  const doConnect = (c: ChamadoDoHub) => typeof c.dados.connectTicketId === "string" || e.enviadosAoHub.has(c.id);
  const candidatos = e.exportacao.chamados.filter((c) => !doConnect(c));
  const novos = candidatos.filter((c) => !e.jaImportados.has(c.id));
  const idsNovos = new Set(novos.map((c) => c.id));

  const mensagensPor = new Map<string, MensagemDoHub[]>();
  for (const m of e.exportacao.mensagens) if (idsNovos.has(m.chamadoId)) mensagensPor.set(m.chamadoId, [...(mensagensPor.get(m.chamadoId) ?? []), m]);
  const anexosPor = new Map<string, AnexoDoHub[]>();
  for (const a of e.exportacao.anexos) if (idsNovos.has(a.chamadoId)) anexosPor.set(a.chamadoId, [...(anexosPor.get(a.chamadoId) ?? []), a]);
  const responsaveisPor = new Map<string, string[]>();
  for (const r of e.exportacao.responsaveis) if (idsNovos.has(r.chamadoId)) responsaveisPor.set(r.chamadoId, [...(responsaveisPor.get(r.chamadoId) ?? []), r.pessoaId]);

  const aImportar = novos
    .map((c): ChamadoPlanejado => {
      const pessoasDoHub: Record<string, string> = {};
      const pessoa = (hubId: string | null) => {
        const p = idDaPessoa(hubId, casadas);
        if (p.nome) pessoasDoHub[p.id] = p.nome;
        return p.id;
      };
      const { status, conhecida } = situacaoNoConnect(c.situacao);
      if (!conhecida) desconhecidas.add(c.situacao || "(vazia)");
      porSituacao[status] = (porSituacao[status] ?? 0) + 1;

      const createdById = pessoa(c.autorId);
      contar(c.autorId, "chamados");
      const autor = usuarioPorId.get(createdById);
      const setorCasado = setorDoConnect(c.setorQuePediu, e.setores);
      if (!setorCasado && c.setorQuePediu) setoresSemPar.set(c.setorQuePediu, (setoresSemPar.get(c.setorQuePediu) ?? 0) + 1);
      // Sem par, fica o nome do Hub como está (a tela mostra o código quando não acha o setor);
      // sem setor no Hub, o primeiro de quem pediu, ou o dono dos chamados.
      const requesterSectorCode = setorCasado ?? (c.setorQuePediu ? c.setorQuePediu.trim().slice(0, 40) : (autor?.sectors[0] ?? e.setorDono));
      const atende = setorDoConnect(c.setorQueAtende, e.setores);
      const handlingSectorCode = atende && e.setoresQueAtendem.includes(atende) ? atende : e.setorDono;

      const { categoryId, como } = categoriaDoChamado(c.id, c.categoria, e.revisadas, e.categorias, e.aClassificarId);
      categorias[como]++;
      const abertoEm = dataDoHub(c.abertoEm)!;
      const atualizadoEm = dataDoHub(c.atualizadoEm) ?? abertoEm;
      const encerrada = encerradaNoConnect(status);
      const closedAt = encerrada ? (dataDoHub(c.fechadoEm) ?? atualizadoEm) : null;

      const mensagens = (mensagensPor.get(c.id) ?? [])
        .map((m) => {
          contar(m.autorId, "mensagens");
          return { hubId: m.id, requestId: `${PREFIXO_DA_PESSOA}${m.id}`, autorId: pessoa(m.autorId), texto: omitirSenhas(m.texto).trim() || "(mensagem vazia no Hub)", interna: m.interna, em: dataDoHub(m.em)! };
        })
        .sort((a, b) => a.em.getTime() - b.em.getTime());
      const anexos = (anexosPor.get(c.id) ?? []).map((a) => {
        contar(a.autorId, "anexos");
        return { hubId: a.id, autorId: pessoa(a.autorId), nome: a.nome, arquivo: a.arquivo, tipo: a.tipo, tamanho: a.tamanho, em: dataDoHub(a.em)! };
      });
      const responsaveis = [
        ...new Set(
          (responsaveisPor.get(c.id) ?? []).flatMap((hubId) => {
            const casada = casadas.get(hubId);
            if (casada && "userId" in casada) return [casada.userId];
            contar(hubId, "responsavel");
            return [];
          })
        ),
      ];
      const titulo = omitirSenhas(c.titulo).trim().slice(0, 255);
      const descricao = descricaoComCampos(omitirSenhas(c.descricao), c.dados);
      return {
        hubId: c.id,
        titulo: titulo.length >= 3 ? titulo : TITULO_PADRAO,
        descricao: descricao || titulo || TITULO_PADRAO,
        status,
        situacaoNoHub: c.situacao,
        prioridade: prioridadeNoConnect(c.prioridade),
        categoryId,
        comoACategoria: como,
        closingCategoryId: status === "RESOLVIDO" && como !== "a_classificar" ? categoryId : null,
        requesterSectorCode,
        handlingSectorCode,
        createdById,
        abertoEm,
        atualizadoEm: atualizadoEm < abertoEm ? abertoEm : atualizadoEm,
        closedAt,
        finalizedAt: status === "RESOLVIDO" ? closedAt : null,
        fechadoPorId: encerrada ? pessoa(c.fechadoPor) : null,
        tags: tagsDoChamado(c.tags),
        responsaveis,
        pessoasDoHub,
        mensagens,
        anexos,
      };
    })
    // Em ordem de abertura: o número do Connect (CHA-N) sai na mesma ordem.
    .sort((a, b) => a.abertoEm.getTime() - b.abertoEm.getTime() || a.hubId.localeCompare(b.hubId));

  const todasMensagens = aImportar.flatMap((c) => c.mensagens);
  const todosAnexos = aImportar.flatMap((c) => c.anexos);
  return {
    aImportar,
    totalNoArquivo: e.exportacao.chamados.length,
    jaImportados: candidatos.length - novos.length,
    doConnect: e.exportacao.chamados.length - candidatos.length,
    invalidas: e.exportacao.invalidas,
    porSituacao,
    aindaAbertos: aImportar.filter((c) => !encerradaNoConnect(c.status)).length,
    situacoesDesconhecidas: [...desconhecidas],
    mensagens: { total: todasMensagens.length, internas: todasMensagens.filter((m) => m.interna).length, semChamado: e.exportacao.mensagens.filter((m) => !idsDoArquivo.has(m.chamadoId)).length },
    anexos: { total: todosAnexos.length, bytes: todosAnexos.reduce((s, a) => s + a.tamanho, 0), semChamado: e.exportacao.anexos.filter((a) => !idsDoArquivo.has(a.chamadoId)).length },
    categorias,
    pessoasSemUsuario: [...semUsuario.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    setoresSemPar: [...setoresSemPar.entries()].map(([nome, chamados]) => ({ nome, chamados })).sort((a, b) => b.chamados - a.chamados),
  };
}
