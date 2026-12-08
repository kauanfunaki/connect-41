// A consulta da Auditoria em formato de log (06/12/2026, MEL-1112): o recorte
// dos filtros nas fontes — o `AuditLog`, as chamadas de IA do `AgentRun`, que
// entram com o tipo "IA", e as chamadas da API com a chave do escritório
// (`ApiRequestLog`, 07/12/2026, FUN-1161), com o tipo "API" —, a página
// intercalada pela data e os números da faixa. A tela e a exportação usam a
// mesma consulta.

import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps } from "@/lib/sectors";
import { ACOES, AREAS_DA_AUDITORIA, areaDaAcao, codigosDaArea, codigosQueBatemComABusca, descricaoDaAcao, tiposQueBatemComABusca } from "./acoes";
import { chaveDoAlvo, resolverReferencias } from "./alvos";
import { fimDoDia, inicioDoDia } from "./dias";
import { ondeDaPessoa, type AbaDaAuditoria, type FiltrosDaAuditoria } from "./filtros";
import { contagemDasAbas, momentoDoAcesso } from "./acessos";
import { fraseDoEvento } from "./frase";
import { agentesQueBatemComABusca, fraseSemAtor, linhaDaChamadaDeIa, momentos, origemNaLinha, tipoNaLinha, type ChamadaDeIa, type LinhaDoLog } from "./linhaDoLog";
import { empresaNosDetalhes, fatosDoRegistro, mudancasDoRegistro, nomeNosDetalhes, registroCompleto } from "./metadados";
import { opcoesDeArea, pessoasQueAgiram, quantasPessoasAgiram, type ContagemPorAcao, type OpcaoDeArea, type OpcaoDePessoa } from "./metricas";
import { ehClienteDoPortal, linhasDaOrigem } from "./origem";
import { NOME_DO_SISTEMA, PESSOA_DO_SISTEMA, ehRotinaDoSistema } from "./rotinas";
import { codigosDoTipoDeEvento, tipoDoEvento, TIPOS_DE_EVENTO, type TipoDeEvento } from "./tiposDeEvento";
import { areaDaRota, linhaDaChamadaDaApi, rotasDaArea } from "./linhaDaApi";
import { nomeDaIntegracaoComChave } from "@/lib/usuarios/integracao";

type OndeDaAuditoria = Prisma.AuditLogWhereInput;
type OndeDaIa = Prisma.AgentRunWhereInput;
type OndeDaApi = Prisma.ApiRequestLogWhereInput;

/**
 * A busca: nome de quem agiu, a frase e a área da ação, o tipo do cadastro, a
 * empresa (o cadastro da empresa e o que guardou o id dela), o texto que a
 * linha guardou nos detalhes e o IP. O texto dos detalhes é procurado direto no
 * MySQL, só no período escolhido; se falhar, a busca segue sem ele.
 */
async function ondeDaBusca(tenantId: string, busca: string, de: Date, ate: Date): Promise<OndeDaAuditoria> {
  const prisma = getPrisma();
  const empresas = await prisma.company
    .findMany({
      where: { tenantId, OR: [{ name: { contains: busca } }, { displayName: { contains: busca } }, { tradeName: { contains: busca } }] },
      select: { id: true },
      take: 50,
    })
    .catch(() => [] as { id: string }[]);
  const empresaIds = empresas.map((e) => e.id);

  let idsNosDetalhes: string[] = [];
  try {
    const porEmpresa = empresaIds.length
      ? Prisma.sql`OR JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.companyId')) IN (${Prisma.join(empresaIds)})`
      : Prisma.empty;
    const linhas = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM audit_logs
      WHERE tenantId = ${tenantId} AND createdAt >= ${de} AND createdAt < ${ate}
        AND (CAST(metadata AS CHAR) LIKE ${`%${busca}%`} ${porEmpresa})
      LIMIT 5000`;
    idsNosDetalhes = linhas.map((l) => l.id);
  } catch (err) {
    console.error("[auditoria] busca nos detalhes", err);
  }

  const codigos = codigosQueBatemComABusca(busca, Object.keys(ACOES));
  const tipos = tiposQueBatemComABusca(busca);
  const ou: OndeDaAuditoria[] = [
    { actorName: { contains: busca } },
    { user: { is: { name: { contains: busca } } } },
    { action: { contains: busca } },
    { ip: { startsWith: busca } },
  ];
  if (codigos.length) ou.push({ action: { in: codigos } });
  if (tipos.length) ou.push({ entityType: { in: tipos } });
  if (empresaIds.length) ou.push({ entityType: "Company", entityId: { in: empresaIds } });
  if (idsNosDetalhes.length) ou.push({ id: { in: idsNosDetalhes } });
  return { OR: ou };
}

export type ConsultaDoLog = {
  tenantId: string;
  onde: OndeDaAuditoria;
  /** `null` quando o recorte não pode ter chamada de IA (outro tipo, outra área, pessoa excluída…). */
  ondeDaIa: OndeDaIa | null;
  /** As ações do recorte sem tipo, área e resultado: delas saem as opções e as contagens. */
  porAcaoTodas: ContagemPorAcao[];
  /** As chamadas de IA no período e na pessoa (sem tipo e área), para a opção "IA". */
  chamadasDeIaNoPeriodo: number;
  /** O recorte sem a pessoa — para a lista de pessoas do filtro. */
  ondeSemPessoa: OndeDaAuditoria;
  ondeDaIaSemPessoa: OndeDaIa | null;
  /** As chamadas da API no recorte; `null` quando o recorte não pode tê-las (outro tipo, uma pessoa escolhida…). */
  ondeDaApi: OndeDaApi | null;
  /** As chamadas da API no período e na busca, por rota (sem tipo, área e resultado): a opção "API" e as áreas. */
  apiPorRota: { rota: string; total: number }[];
};

/** Monta o recorte dos filtros nas duas fontes. */
export async function montarConsulta(tenantId: string, f: FiltrosDaAuditoria): Promise<ConsultaDoLog> {
  const prisma = getPrisma();
  const de = inicioDoDia(f.periodo.de);
  const ate = fimDoDia(f.periodo.ate);
  const doPeriodo: OndeDaAuditoria = { tenantId, createdAt: { gte: de, lt: ate } };
  const daPessoa: OndeDaAuditoria = ondeDaPessoa(f.pessoa);
  const daBusca: OndeDaAuditoria = f.busca ? await ondeDaBusca(tenantId, f.busca, de, ate) : {};
  const doResultado: OndeDaAuditoria = f.resultado ? { ok: f.resultado === "certo" } : {};

  const porAcaoBruto = await prisma.auditLog.groupBy({
    by: ["action"],
    where: { AND: [doPeriodo, daPessoa, daBusca] },
    _count: { _all: true },
  });
  const porAcaoTodas = porAcaoBruto.map((g) => ({ acao: g.action, total: g._count._all }));
  const codigos = porAcaoTodas.map((p) => p.acao);
  const daArea: OndeDaAuditoria = f.area ? { action: { in: codigosDaArea(codigos, f.area) } } : {};
  // A aba Atividade é tudo o que não é acesso (08/12/2026, tema 3A): sem o
  // filtro de tipo, tira os códigos de acesso. Os Acessos e as Exclusões
  // chegam com o tipo da aba.
  const doTipo: OndeDaAuditoria = f.tipo
    ? { action: { in: codigosDoTipoDeEvento(codigos, f.tipo) } }
    : f.aba === "atividade"
      ? { action: { notIn: codigosDoTipoDeEvento(codigos, "acesso") } }
      : {};

  // A IA entra quando o recorte pode tê-la: tipo e área vazios ou "IA", e pessoa
  // com conta (ou as rotinas, no "sistema"). A busca acha pelo nome do agente.
  const agentesDaBusca = f.busca ? agentesQueBatemComABusca(f.busca) : null;
  const pessoaDaIa: OndeDaIa | null = !f.pessoa
    ? {}
    : f.pessoa === PESSOA_DO_SISTEMA
      ? { userId: null }
      : f.pessoa.startsWith("nome:")
        ? null
        : { userId: f.pessoa };
  const iaPossivel = (!f.tipo || f.tipo === "ia") && (!f.area || f.area === "ia") && (agentesDaBusca === null || agentesDaBusca.length > 0);
  const iaBase: OndeDaIa = { tenantId, startedAt: { gte: de, lt: ate }, ...(agentesDaBusca ? { agentCode: { in: agentesDaBusca } } : {}) };
  const ondeDaIa: OndeDaIa | null =
    iaPossivel && pessoaDaIa ? { ...iaBase, ...pessoaDaIa, ...(f.resultado ? { ok: f.resultado === "certo" } : {}) } : null;
  const ondeDaIaSemPessoa: OndeDaIa | null = iaPossivel ? { ...iaBase, ...(f.resultado ? { ok: f.resultado === "certo" } : {}) } : null;
  const chamadasDeIaNoPeriodo = pessoaDaIa && (agentesDaBusca === null || agentesDaBusca.length > 0)
    ? await prisma.agentRun.count({ where: { ...iaBase, ...pessoaDaIa } }).catch(() => 0)
    : 0;

  // A API entra quando o recorte pode tê-la: tipo vazio ou "API", sem pessoa
  // escolhida (quem age é a chave), e a área de alguma rota. A busca acha pelo
  // nome da chave, pela rota, pelo IP e pelo requestId.
  const apiBase: OndeDaApi = {
    tenantId,
    createdAt: { gte: de, lt: ate },
    ...(f.busca ? { OR: [{ keyName: { contains: f.busca } }, { route: { contains: f.busca } }, { ip: { startsWith: f.busca } }, { requestId: f.busca }] } : {}),
  };
  const apiPorRota = !f.pessoa
    ? (await prisma.apiRequestLog.groupBy({ by: ["route"], where: apiBase, _count: { _all: true } }).catch(() => [])).map((g) => ({ rota: g.route, total: g._count._all }))
    : [];
  const rotasDaAreaEscolhida = f.area ? rotasDaArea(f.area) : null;
  const ondeDaApi: OndeDaApi | null =
    !f.pessoa && (!f.tipo || f.tipo === "api") && (!rotasDaAreaEscolhida || rotasDaAreaEscolhida.length > 0)
      ? {
          ...apiBase,
          ...(rotasDaAreaEscolhida ? { route: { in: rotasDaAreaEscolhida } } : {}),
          ...(f.resultado ? { status: f.resultado === "certo" ? { lt: 400 } : { gte: 400 } } : {}),
        }
      : null;

  return {
    tenantId,
    ondeDaApi,
    apiPorRota,
    onde: { AND: [doPeriodo, daPessoa, daArea, doTipo, daBusca, doResultado] },
    ondeDaIa,
    porAcaoTodas,
    chamadasDeIaNoPeriodo,
    ondeSemPessoa: { AND: [doPeriodo, daArea, doTipo, daBusca, doResultado] },
    ondeDaIaSemPessoa,
  };
}

/** Quantas linhas o recorte tem em cada fonte. */
export async function contarLinhas(c: ConsultaDoLog): Promise<{ auditoria: number; ia: number; api: number }> {
  const prisma = getPrisma();
  const [auditoria, ia, api] = await Promise.all([
    prisma.auditLog.count({ where: c.onde }),
    c.ondeDaIa ? prisma.agentRun.count({ where: c.ondeDaIa }).catch(() => 0) : Promise.resolve(0),
    c.ondeDaApi ? prisma.apiRequestLog.count({ where: c.ondeDaApi }).catch(() => 0) : Promise.resolve(0),
  ]);
  return { auditoria, ia, api };
}

/**
 * As linhas `[inicio, inicio + quantas)` do recorte, da mais nova para a mais
 * antiga, com as duas fontes intercaladas pela data: lê `inicio + quantas` de
 * cada uma e corta depois de juntar. A paginação tem teto (TETO_DE_PAGINAS),
 * então a leitura também tem.
 */
export async function buscarLinhas(c: ConsultaDoLog, inicio: number, quantas: number): Promise<LinhaDoLog[]> {
  const prisma = getPrisma();
  const ate = inicio + quantas;
  const [doLog, daIa, daApi] = await Promise.all([
    prisma.auditLog.findMany({
      where: c.onde,
      orderBy: { createdAt: "desc" },
      take: ate,
      include: { user: { select: { name: true, photoUrl: true, technical: true } } },
    }),
    c.ondeDaIa
      ? prisma.agentRun.findMany({ where: c.ondeDaIa, orderBy: { startedAt: "desc" }, take: ate }).catch(() => [])
      : Promise.resolve([]),
    c.ondeDaApi
      ? prisma.apiRequestLog.findMany({ where: c.ondeDaApi, orderBy: { createdAt: "desc" }, take: ate }).catch(() => [])
      : Promise.resolve([]),
  ]);

  type Fonte = { quando: Date } & (
    | { de: "a"; linha: (typeof doLog)[number] }
    | { de: "ia"; linha: (typeof daIa)[number] }
    | { de: "api"; linha: (typeof daApi)[number] }
  );
  const juntas: Fonte[] = [
    ...doLog.map((linha): Fonte => ({ de: "a", quando: linha.createdAt, linha })),
    ...daIa.map((linha): Fonte => ({ de: "ia", quando: linha.startedAt, linha })),
    ...daApi.map((linha): Fonte => ({ de: "api", quando: linha.createdAt, linha })),
  ]
    .sort((x, y) => y.quando.getTime() - x.quando.getTime())
    .slice(inicio, ate);

  const daAuditoria = juntas.flatMap((j) => (j.de === "a" ? [j.linha] : []));
  const chamadas = juntas.flatMap((j) => (j.de === "ia" ? [j.linha] : []));
  const setores = await getSectorMaps(c.tenantId);
  const resolvidos = await resolverReferencias(
    c.tenantId,
    daAuditoria.map((l) => ({ entityType: l.entityType, entityId: l.entityId, metadata: l.metadata })),
    setores.labels
  );
  const idsDaIa = [...new Set(chamadas.flatMap((ch) => (ch.userId ? [ch.userId] : [])))];
  const quemUsouIa = idsDaIa.length
    ? new Map((await prisma.user.findMany({ where: { id: { in: idsDaIa } }, select: { id: true, name: true, photoUrl: true } })).map((u) => [u.id, u]))
    : new Map<string, { name: string; photoUrl: string | null }>();

  return juntas.map((j): LinhaDoLog => {
    if (j.de === "api") return linhaDaChamadaDaApi(j.linha);
    if (j.de === "ia") {
      const u = j.linha.userId ? quemUsouIa.get(j.linha.userId) : undefined;
      const usuario = u ? { nome: u.name, foto: u.photoUrl } : j.linha.userId ? { nome: "Usuário sem nome", foto: null } : null;
      return linhaDaChamadaDeIa(j.linha as ChamadaDeIa, usuario);
    }
    const l = j.linha;
    const alvo = l.entityType && l.entityId ? (resolvidos.alvos.get(chaveDoAlvo(l.entityType, l.entityId)) ?? null) : null;
    const empresaId = alvo?.empresaId ?? empresaNosDetalhes(l.metadata);
    const empresa = empresaId ? (resolvidos.empresas.get(empresaId) ?? null) : null;
    const rotina = ehRotinaDoSistema(l);
    const portal = ehClienteDoPortal(l);
    const excluido = !l.user && !rotina && !portal;
    const detalhes = l.metadata && typeof l.metadata === "object" && !Array.isArray(l.metadata) ? (l.metadata as Record<string, unknown>) : null;
    // O usuário técnico "Integração" (FUN-1217) aparece com a chave: "Integração (chave ERP)".
    const chaveDaLinha = typeof detalhes?.chaveApi === "string" ? detalhes.chaveApi : null;
    const nomeDoUsuario = l.user ? (l.user.technical ? nomeDaIntegracaoComChave(l.user.name, chaveDaLinha) : l.user.name) : null;
    const nomeDoAtor = nomeDoUsuario ?? l.actorName ?? (rotina ? NOME_DO_SISTEMA : null);
    const descricao = descricaoDaAcao(l.action);
    const nomeNaFrase = descricao.comNome === false ? null : (alvo?.nome ?? nomeNosDetalhes(l.metadata, descricao.chaveDoNome));
    return {
      id: `a:${l.id}`,
      ...momentos(l.createdAt),
      pessoa: { nome: nomeDoAtor?.trim() || "Usuário sem nome", foto: l.user?.photoUrl ?? null, nota: excluido ? "excluído" : rotina ? "rotina" : portal ? "portal" : null },
      frase: fraseSemAtor(
        fraseDoEvento({
          acao: l.action,
          entityType: l.entityType,
          metadata: l.metadata,
          ator: nomeDoAtor,
          atorExcluido: excluido,
          alvo: alvo ? { nome: alvo.nome, href: alvo.href } : null,
          empresa,
        })
      ),
      tipo: tipoNaLinha(tipoDoEvento(l.action)),
      area: AREAS_DA_AUDITORIA[areaDaAcao(l.action)],
      resultado: l.ok,
      ...origemNaLinha(l.ip, l.userAgent),
      viaToken: detalhes?.viaToken === true,
      mudancas: mudancasDoRegistro(l.action, l.metadata, resolvidos.nomes),
      fatos: fatosDoRegistro(l.metadata, resolvidos.nomes, descricao.chaveDoNome ?? null),
      abrir: alvo?.href && !nomeNaFrase ? alvo.href : null,
      registro: [...linhasDaOrigem(l), ...registroCompleto(l.metadata)],
      acesso: momentoDoAcesso(l.action, l.ok),
    };
  });
}

export type NumerosDoLog = {
  eventos: number;
  recusadas: number;
  exclusoes: number;
  pessoas: number;
  /**
   * A contagem de cada aba (08/12/2026, tema 3A): o período, a pessoa e a busca
   * de agora, sem o tipo, o resultado e a área, que são de cada aba — o número
   * é o que a aba mostra ao abrir.
   */
  abas: Record<AbaDaAuditoria, number>;
};
export type OpcoesDosFiltros = {
  pessoas: OpcaoDePessoa[];
  areas: OpcaoDeArea[];
  tipos: { chave: TipoDeEvento; rotulo: string; total: number }[];
};

/** Os números da faixa e as opções dos filtros, sobre o recorte de agora. */
export async function numerosEOpcoes(c: ConsultaDoLog, total: number, pessoaEscolhida: string | null): Promise<{ numeros: NumerosDoLog; opcoes: OpcoesDosFiltros }> {
  const prisma = getPrisma();
  const exclusoes = codigosDoTipoDeEvento(
    c.porAcaoTodas.map((p) => p.acao),
    "exclusoes"
  );
  const [recusadasDoLog, recusadasDaIa, recusadasDaApi, exclusoesNoRecorte, atoresBruto, quemUsouIa] = await Promise.all([
    prisma.auditLog.count({ where: { AND: [c.onde, { ok: false }] } }),
    c.ondeDaIa ? prisma.agentRun.count({ where: { ...c.ondeDaIa, ok: false } }).catch(() => 0) : Promise.resolve(0),
    c.ondeDaApi ? prisma.apiRequestLog.count({ where: { AND: [c.ondeDaApi, { status: { gte: 400 } }] } }).catch(() => 0) : Promise.resolve(0),
    exclusoes.length ? prisma.auditLog.count({ where: { AND: [c.onde, { action: { in: exclusoes } }] } }) : Promise.resolve(0),
    prisma.auditLog.groupBy({ by: ["userId", "actorName"], where: c.ondeSemPessoa, _count: { _all: true } }),
    c.ondeDaIaSemPessoa
      ? prisma.agentRun.groupBy({ by: ["userId"], where: c.ondeDaIaSemPessoa, _count: { _all: true } }).catch(() => [])
      : Promise.resolve([]),
  ]);

  const ids = [...new Set([...atoresBruto, ...quemUsouIa].flatMap((a) => (a.userId ? [a.userId] : [])))];
  const usuarios = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const pessoas = pessoasQueAgiram(
    [
      ...atoresBruto.map((a) => ({ userId: a.userId, nome: a.actorName, total: a._count._all })),
      // As chamadas de IA de quem tem conta somam na pessoa; as de rotina, no "Sistema".
      ...quemUsouIa.map((a) => ({ userId: a.userId, nome: null, total: a._count._all })),
    ],
    new Map(usuarios.map((u) => [u.id, u.name]))
  );

  const porTipo = new Map<TipoDeEvento, number>();
  for (const { acao, total: n } of c.porAcaoTodas) porTipo.set(tipoDoEvento(acao), (porTipo.get(tipoDoEvento(acao)) ?? 0) + n);
  porTipo.set("ia", (porTipo.get("ia") ?? 0) + c.chamadasDeIaNoPeriodo);
  porTipo.set("api", c.apiPorRota.reduce((n, r) => n + r.total, 0));

  const areas = opcoesDeArea(c.porAcaoTodas);
  const somarNaArea = (chave: keyof typeof AREAS_DA_AUDITORIA, total: number) => {
    if (total <= 0) return;
    const achada = areas.find((a) => a.chave === chave);
    if (achada) achada.total += total;
    else areas.push({ chave, total, ...AREAS_DA_AUDITORIA[chave] });
  };
  somarNaArea("ia", c.chamadasDeIaNoPeriodo);
  for (const r of c.apiPorRota) somarNaArea(areaDaRota(r.rota), r.total);

  return {
    numeros: {
      eventos: total,
      recusadas: recusadasDoLog + recusadasDaIa + recusadasDaApi,
      exclusoes: exclusoesNoRecorte,
      // Robô, agendador e o "Sistema" não contam como pessoa.
      pessoas: quantasPessoasAgiram(pessoas, pessoaEscolhida),
      abas: contagemDasAbas(porTipo),
    },
    opcoes: {
      pessoas,
      areas: areas.sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR")),
      tipos: TIPOS_DE_EVENTO.map((t) => ({ ...t, total: porTipo.get(t.chave) ?? 0 })).filter((t) => t.total > 0),
    },
  };
}
