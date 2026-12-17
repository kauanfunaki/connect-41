import Link from "next/link";
import { ArrowRightLeft, Clock, History, Inbox, Plus, Send, User, UserPlus } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import type { HandoffPriority, HandoffSectorStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Selo } from "@/components/ui/Selo";
import { Prioridade } from "@/components/ui/Prioridade";
import { NIVEL_DAS_TRANSFERENCIAS } from "@/lib/prioridade";
import { EmptyState } from "@/components/ui/EmptyState";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { Pagination } from "@/components/shared/Pagination";
import { PageContainer } from "@/components/shared/PageContainer";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { RotaDosSetores } from "@/components/transferencias/RotaDosSetores";
import { BotaoDaLegenda } from "@/components/transferencias/LegendaDosSinais";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps } from "@/lib/sectors";
import { podeAdministrarModelos } from "@/lib/transferencias/modelosServidor";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { scopedCompanyWhere, scopedHandoffWhere, scopedPersonWhere } from "@/lib/auth/scope";
import { nomeExibicao } from "@/lib/companyName";
import { formatInstantDate } from "@/lib/format";
import { endereco } from "@/lib/enderecoCurto";
import { aggregateHandoffStatus } from "@/lib/handoffs";
import { prazoBR, seloDoPrazo } from "@/lib/handoffPrazo";
import type { TomDoSelo } from "@/components/ui/Selo";
import {
  abertaHa,
  assuntoDaTransferencia,
  transferenciaParada,
  HANDOFF_PARADA_DIAS,
  HANDOFF_PRIORITY_LABEL,
  HANDOFF_PRIORITY_OPTIONS,
  HANDOFF_STATUS_LABEL,
  HANDOFF_STATUS_TOM,
  ORIGEM_ACESSORIAS,
  SEM_ASSUNTO,
  SITUACOES_COM_O_SETOR,
} from "@/lib/handoffs";
import {
  abaDaVisao,
  abasVisiveis,
  digitosDaBusca,
  lerVisao,
  quemVeAsTransferencias,
  recortePadrao,
  recortesVisiveis,
  rotuloDaAba,
  setoresDaCaixa,
  whereDaBusca,
  whereDaVisao,
  whereDosFiltros,
  type AbaDaTransferencia,
  type QuemVeAsTransferencias,
  type RecorteDaTransferencia,
  type VisaoDaTransferencia,
} from "@/lib/handoffAbas";

/** Transferências por página — a lista pagina no servidor desde 10/11/2026. */
const POR_PAGINA = 50;
/** Quantas empresas ou pessoas a busca por nome/CNPJ leva para o filtro. */
const TETO_DA_BUSCA = 500;

const ICONE_DA_ABA: Record<AbaDaTransferencia, React.ReactNode> = {
  setor: <Inbox size={14} aria-hidden />,
  distribuir: <UserPlus size={14} aria-hidden />,
  comigo: <User size={14} aria-hidden />,
  enviadas: <Send size={14} aria-hidden />,
  finalizadas: <History size={14} aria-hidden />,
};

// O vazio de cada recorte (e da aba Finalizadas) diz o que entra nele, para a
// lista vazia não parecer erro.
const VAZIO: Record<RecorteDaTransferencia | "finalizadas" | "todosOsSetores", { titulo: string; texto: string }> = {
  setor: {
    titulo: "Nada esperando o seu setor",
    texto: "Quando outro setor pedir ao seu para acompanhar uma empresa ou um colaborador, a transferência aparece aqui, e o setor é avisado no sino.",
  },
  // "Para o meu setor" de quem tem visão geral em "Todos os setores" (melhoria-958).
  todosOsSetores: {
    titulo: "Nada esperando os setores",
    texto: "Aqui ficam as transferências que chegaram a algum setor e ainda estão com ele, novas ou resolvendo.",
  },
  distribuir: {
    titulo: "Nada para distribuir",
    texto: "Aqui ficam as partes sem responsável dos setores que você coordena, até alguém ser escolhido para cuidar.",
  },
  comigo: {
    titulo: "Nenhuma transferência com você",
    texto: "Aqui ficam as transferências em que você é responsável por um setor que ainda não finalizou a parte dele.",
  },
  enviadas: {
    titulo: "Nenhuma transferência enviada em aberto",
    texto: "O que você ou o seu setor pediu a outros setores fica aqui até todos finalizarem. A devolvida para você responder também aparece aqui.",
  },
  finalizadas: {
    titulo: "Nenhuma transferência finalizada",
    texto: "Quando todos os setores finalizam a parte deles, a transferência vem para cá.",
  },
};

// A dica de cada aba: o que entra nela, já que o rótulo é curto.
const DICA_DA_ABA: Record<AbaDaTransferencia, string> = {
  setor: "O que chegou para o setor e ainda está com ele: nova ou resolvendo",
  distribuir: "As partes dos setores que você coordena ainda sem responsável",
  comigo: "As partes em que você é responsável e que o setor ainda não finalizou",
  enviadas: "O que você ou o seu setor pediu, até todos finalizarem; a devolvida espera a sua resposta",
  finalizadas: "As transferências em que todos os setores finalizaram a parte deles",
};

type Parametros = {
  aba?: string;
  /** O endereço de quando o recorte era o seletor da barra (02/12 a 04/12/2026); abre a aba. */
  recorte?: string;
  q?: string;
  prioridade?: string;
  setor?: string;
  responsavel?: string;
  pagina?: string;
};

/**
 * A caixa de entrada das transferências (10/11/2026, escolha "B · Caixa de
 * entrada em tabela" do Kauan), com a tabela padrão.
 *
 * Desde 04/12/2026 (Ajustes Gerais 2, ponto 12, alternativa A) os recortes
 * são abas logo abaixo do título, como as situações dos Chamados: "Para o meu
 * setor", "A distribuir", "Comigo" e "Enviadas", com a contagem no ícone, e
 * "Finalizadas" por último. A barra da tabela fica com a busca, o Filtros, a
 * Legenda e a contagem. Isso desfaz a melhoria-958 (02/12/2026), que tinha
 * levado os recortes para um seletor na barra, abaixo de duas abas ("Em
 * aberto" e "Finalizadas"): o Kauan achou confuso o recorte ao lado da busca e
 * dos filtros. Cada perfil abre na mesma aba de antes, e os endereços do
 * seletor (`?recorte=comigo`) abrem a aba. As regras moram em
 * src/lib/handoffAbas.ts.
 */
export default async function HandoffsPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const canCreate = isFullWrite(ctx.role) || (ctx.role === "SECTOR_ADMIN" && ctx.sectors.length > 0);
  const administraModelos = await podeAdministrarModelos(ctx);
  const quem = quemVeAsTransferencias(ctx);
  const recortes = recortesVisiveis(quem);
  const visao = lerVisao(params, quem);
  const abaAtiva = abaDaVisao(visao);
  const prisma = getPrisma();
  const agora = new Date();

  const [{ labels: sectorLabels, colors: sectorColors, options: sectorOptions }, responsaveisPossiveis] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    // O filtro de responsável oferece quem já respondeu por alguma transferência
    // do escritório — a lista de todo mundo teria gente que nunca aparece aqui.
    prisma.user.findMany({
      where: { tenantId: ctx.tenantId, handoffSectorAssignees: { some: {} } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  const prioridade =
    params.prioridade && params.prioridade in HANDOFF_PRIORITY_LABEL ? (params.prioridade as HandoffPriority) : null;
  const setor = params.setor && params.setor in sectorLabels ? params.setor : null;
  const responsavel = params.responsavel && responsaveisPossiveis.some((u) => u.id === params.responsavel) ? params.responsavel : null;
  const termo = (params.q ?? "").trim().slice(0, 100);
  const pedida = Math.max(1, Number.parseInt(params.pagina ?? "1", 10) || 1);

  // A busca acha a empresa ou a pessoa pelo nome ou pelo CNPJ/CPF primeiro: a
  // transferência guarda só o id dela, sem relação para o Prisma seguir.
  const achados = termo ? await idsDaBusca(ctx, termo) : null;

  // O mesmo filtro de base para a lista e para a contagem de cada recorte, como
  // nos Chamados: o número do recorte é o que ele mostraria com a busca e os
  // filtros.
  const base: Prisma.HandoffWhereInput[] = [
    scopedHandoffWhere(ctx),
    ...whereDosFiltros({ prioridade, setor, responsavel }),
    ...(achados ? [whereDaBusca(termo, achados)] : []),
  ];
  const whereDa = (v: VisaoDaTransferencia): Prisma.HandoffWhereInput => ({ AND: [...base, whereDaVisao(v, quem)] });

  const buscarPagina = (p: number) =>
    prisma.handoff.findMany({
      where: whereDa(visao),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (p - 1) * POR_PAGINA,
      take: POR_PAGINA,
      select: {
        id: true,
        number: true,
        subject: true,
        origin: true,
        fromSector: true,
        entityType: true,
        entityId: true,
        priority: true,
        createdAt: true,
        prazo: true,
        // Só a visualização de quem olha: sem ela, o ponto azul de "ainda não aberta".
        views: { where: { userId: ctx.userId || "__none__" }, select: { id: true }, take: 1 },
        sectors: {
          orderBy: { createdAt: "asc" },
          select: {
            sectorCode: true,
            status: true,
            createdAt: true,
            assignees: { orderBy: { createdAt: "asc" }, select: { user: { select: { id: true, name: true, photoUrl: true } } } },
          },
        },
      },
    });

  // Conta a aba de cada recorte, com a busca e os filtros, como nos Chamados.
  // Finalizadas não leva contador (o histórico só cresce): conta-se só quando
  // é ela a aberta, para a paginação.
  const [contagens, totalFinalizadas, primeira] = await Promise.all([
    Promise.all(recortes.map((r) => prisma.handoff.count({ where: whereDa({ aba: "aberto", recorte: r }) }))),
    visao.aba === "finalizadas" ? prisma.handoff.count({ where: whereDa(visao) }) : Promise.resolve(0),
    buscarPagina(pedida),
  ]);
  const contagem = Object.fromEntries(recortes.map((r, i) => [r, contagens[i]])) as Partial<Record<RecorteDaTransferencia, number>>;
  const total = (visao.aba === "aberto" ? contagem[visao.recorte] : totalFinalizadas) ?? 0;
  const ultima = Math.max(1, Math.ceil(total / POR_PAGINA));
  // Página além do fim (link antigo, a última esvaziou): mostra a última que existe.
  const pagina = Math.min(pedida, ultima);
  const handoffs = pagina === pedida ? primeira : await buscarPagina(pagina);

  // Nomes das empresas e pessoas — só as da página aberta.
  const companyIds = handoffs.filter((h) => h.entityType === "COMPANY").map((h) => h.entityId);
  const personIds = handoffs.filter((h) => h.entityType === "PERSON").map((h) => h.entityId);
  const [companies, people] = await Promise.all([
    companyIds.length > 0
      ? prisma.company.findMany({ where: { tenantId: ctx.tenantId, id: { in: companyIds } }, select: { id: true, name: true, displayName: true } })
      : Promise.resolve([]),
    personIds.length > 0
      ? prisma.person.findMany({ where: { tenantId: ctx.tenantId, id: { in: personIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);
  const entityNames: Record<string, string> = {};
  companies.forEach((c) => (entityNames[c.id] = nomeExibicao(c)));
  people.forEach((p) => (entityNames[p.id] = p.name));

  // O endereço guarda a aba só quando não é a padrão de quem olha; o
  // `?recorte=` do seletor antigo sai daqui já como `?aba=`.
  const padrao = recortePadrao(quem);
  const abaNaUrl = (aba: AbaDaTransferencia) => (aba === padrao ? null : aba);
  function href(mudancas: Partial<Record<keyof Parametros, string | null>>) {
    const atual: Record<string, string | null | undefined> = {
      aba: abaNaUrl(abaAtiva),
      recorte: null,
      q: termo || null,
      prioridade,
      setor,
      responsavel,
      ...mudancas,
    };
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(atual)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/transferencias?${s}` : "/transferencias";
  }

  const filtrando = Boolean(termo || prioridade || setor || responsavel);
  const vazio =
    visao.aba === "finalizadas"
      ? VAZIO.finalizadas
      : visao.recorte === "setor" && setoresDaCaixa(quem) === null
        ? VAZIO.todosOsSetores
        : VAZIO[visao.recorte];
  const semResponsavel = visao.aba === "finalizadas" ? "Sem responsável" : "A coordenação decide";
  const linhas = handoffs.map((h) => {
    const assunto = assuntoDaTransferencia(h);
    const pessoas = responsaveisDaLinha(visao.recorte, h.sectors, quem);
    return {
      id: h.id,
      // O endereço curto (10/11/2026, pedido do Kauan): /transferencias/transferencia-8.
      href: endereco("transferencia", h.number),
      assunto,
      // O histórico trazido do Acessórias não acende o ponto de "ainda não aberta" (MIG-1440).
      naoLida: h.views.length === 0 && h.origin === null,
      doAcessorias: h.origin === ORIGEM_ACESSORIAS,
      entidade: entityNames[h.entityId] ?? null,
      fromSector: h.fromSector,
      sectors: h.sectors,
      responsaveis: pessoas,
      priority: h.priority,
      abertaHa: abertaHa(h.createdAt, agora),
      abertaEm: formatInstantDate(h.createdAt, { day: "2-digit", month: "long", year: "numeric" }),
      parada: transferenciaParada(h.sectors, agora),
      devolvida: h.sectors.some((s) => s.status === "RETURNED"),
      // O prazo de verdade (02/12/2026, melhoria-959): a data e o selo quando pede atenção.
      prazo: h.prazo ? prazoBR(h.prazo) : null,
      seloDoPrazo: seloDoPrazo(h.prazo, agora, aggregateHandoffStatus(h.sectors.map((s) => s.status)) === "DONE"),
    };
  });

  return (
    <PageContainer>
      <PageHeader
        title="Transferências"
        subtitle="Pedidos de acompanhamento entre setores"
        action={
          canCreate || administraModelos ? (
            <div className="flex flex-wrap items-center gap-2">
              {/* Os modelos são da Controladoria e do administrador (17/12/2026, FUN-1439). */}
              {administraModelos && (
                <Button href="/controladoria/modelos" variant="secondary">
                  Modelos
                </Button>
              )}
              {canCreate && (
                <Button href="/transferencias/novo" variant="primary">
                  <Plus size={14} aria-hidden /> Nova transferência
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {/* Os recortes como abas, com a contagem no ícone, e Finalizadas por
          último (04/12/2026, ponto 12, alternativa A) — como nos Chamados: a
          aba troca o que a lista mostra, e o Filtros recorta dentro dela. */}
      <AbasDeLink
        aria-label="Transferências por situação"
        ativa={abaAtiva}
        abas={abasVisiveis(quem).map((a) => ({
          chave: a,
          rotulo: rotuloDaAba(a, quem),
          href: href({ aba: abaNaUrl(a), pagina: null }),
          icone: ICONE_DA_ABA[a],
          contagem: a === "finalizadas" ? undefined : (contagem[a] ?? 0),
          dica: DICA_DA_ABA[a],
        }))}
      />

      <CascoDaTabela
        buscaAEsquerda
        contagem={contarItens(total, "transferência", "transferências")}
        busca={<DebouncedSearchInput paramName="q" placeholder="Buscar por assunto, empresa ou CNPJ" aria-label="Buscar transferência por assunto, empresa ou CNPJ" className="w-full" />}
        filtros={
          <FiltrosDaTela
            naBarra
            // A legenda dos sinais (26/11/2026, melhoria-811): era uma linha
            // embaixo da tabela, sempre à vista; virou o botão ao lado do Filtros.
            aoLado={<BotaoDaLegenda />}
            campos={[
              {
                chave: "prioridade",
                rotulo: "Prioridade",
                vazioLabel: "Todas",
                opcoes: HANDOFF_PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label })),
              },
              { chave: "setor", rotulo: "Setor que recebe", vazioLabel: "Todos", opcoes: sectorOptions },
              {
                chave: "responsavel",
                rotulo: "Responsável",
                vazioLabel: "Todos",
                opcoes: responsaveisPossiveis.map((u) => ({ value: u.id, label: u.name })),
              },
            ]}
          />
        }
      >
        {linhas.length === 0 ? (
          <EmptyState
            icon={<ArrowRightLeft />}
            title={filtrando ? "Nenhuma transferência encontrada" : vazio.titulo}
            description={filtrando ? "Tente outra busca ou tire um filtro." : vazio.texto}
          />
        ) : (
          <>
            <CartoesNoCelular>
              {linhas.map((l) => (
                <Cartao key={l.id} className="relative hover:bg-surface-hover">
                  <Assunto linha={l} />
                  <InfoDoCartao className="mt-0.5">{l.entidade ?? "(removido)"}</InfoDoCartao>
                  <RotaDosSetores de={l.fromSector} para={l.sectors} rotulos={sectorLabels} cores={sectorColors} className="mt-2" />
                  <PeDoCartao>
                    {/* A prioridade pelo `ui/Prioridade` (05/12/2026, MEL-1067); no cartão a Média, o padrão, fica de fora. */}
                    {l.priority !== "MEDIUM" && <Prioridade nivel={NIVEL_DAS_TRANSFERENCIAS[l.priority]} />}
                    {l.prazo &&<PrazoDaLinha prazo={l.prazo} selo={l.seloDoPrazo} />}
                    <AbertaHa linha={l} />
                    <span className="text-ui text-fg-muted">·</span>
                    <Responsaveis pessoas={l.responsaveis} vazio={semResponsavel} />
                  </PeDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>

            <TabelaNoDesktop padrao>
              <table className="w-full min-w-[960px]">
                <thead>
                  <tr>
                    {/* Centralizado como as outras colunas (26/11/2026,
                        melhoria-811). Era à esquerda, com o espaço do ponto de
                        "ainda não aberta" (bug-708) para alinhar com o texto. */}
                    <th className="px-3">Assunto</th>
                    <th className="px-3">Empresa</th>
                    <th className="px-3">Setores</th>
                    <th className="px-3">Responsável</th>
                    <th className="px-3">Prioridade</th>
                    <th className="px-3">Prazo</th>
                    <th className="px-3">Aberta há</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => (
                    // A linha inteira abre a transferência: o link do assunto se
                    // estica sobre ela (o mesmo jeito do Controle interno).
                    <tr key={l.id} className="relative border-b border-border-soft">
                      <td className="px-3">
                        <Assunto linha={l} naTabela />
                      </td>
                      <td className="px-3 text-fg-secondary">{l.entidade ?? <span className="text-fg-muted">(removido)</span>}</td>
                      <td className="px-3">
                        <RotaDosSetores de={l.fromSector} para={l.sectors} rotulos={sectorLabels} cores={sectorColors} className="justify-center" />
                      </td>
                      <td className="px-3">
                        <Responsaveis pessoas={l.responsaveis} vazio={semResponsavel} />
                      </td>
                      <td className="px-3">
                        {/* Bandeira e nome (05/12/2026, MEL-1067): na tabela, a Média inclusive. */}
                        <Prioridade nivel={NIVEL_DAS_TRANSFERENCIAS[l.priority]} />
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        {l.prazo ? <PrazoDaLinha prazo={l.prazo} selo={l.seloDoPrazo} /> : <span className="text-ui text-fg-muted">Sem prazo</span>}
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        <AbertaHa linha={l} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>

      <Pagination page={pagina} totalPages={ultima} buildHref={(p) => href({ pagina: p > 1 ? String(p) : null })} total={total} rotulo="transferências" />
    </PageContainer>
  );
}

type Linha = {
  href: string;
  assunto: string | null;
  naoLida: boolean;
  abertaHa: string;
  abertaEm: string;
  parada: boolean;
  /** Algum setor devolveu a parte a quem pediu (10/11/2026). */
  devolvida: boolean;
  /** Solicitação finalizada trazida do Acessórias (17/12/2026, MIG-1440). */
  doAcessorias: boolean;
};

/**
 * O assunto como link esticado sobre a linha (ou o cartão), com o ponto de
 * "ainda não aberta" e, quando um setor devolveu a parte, o selo "Devolvida"
 * (10/11/2026): em "Enviadas" é o que pede resposta de quem pediu.
 *
 * Na tabela (26/11/2026, melhoria-811) o assunto é centralizado como as outras
 * colunas e fica numa linha só: o texto longo corta com reticências e mostra o
 * assunto inteiro na dica, e o selo vem colado ao texto, sem cortar. Antes a
 * coluna era à esquerda e quebrava em linhas — o selo descia para a linha de
 * baixo e começava antes do texto, na altura do espaço do ponto. No cartão do
 * celular o assunto continua inteiro, à esquerda, e o selo quebra junto com o
 * texto, alinhado a ele.
 */
function Assunto({ linha, naTabela = false }: { linha: Linha; naTabela?: boolean }) {
  const ponto = linha.naoLida ? (
    <span aria-hidden className="size-[7px] flex-shrink-0 rounded-full bg-brand" title="Ainda não aberta por você" />
  ) : null;
  const link = (
    <Link
      href={linha.href}
      title={linha.assunto ?? undefined}
      className={`min-w-0 hover:text-brand after:absolute after:inset-0 after:content-[''] ${naTabela ? "truncate" : "break-words"} ${
        linha.naoLida ? "font-bold text-fg" : "font-medium text-fg"
      }`}
    >
      {linha.naoLida && <span className="sr-only">Ainda não aberta por você: </span>}
      {linha.assunto ?? <span className="font-normal text-fg-muted">{SEM_ASSUNTO}</span>}
      {linha.devolvida && <span className="sr-only"> (devolvida: espera resposta de quem pediu)</span>}
    </Link>
  );
  const selo = linha.devolvida ? (
    <span aria-hidden className="relative z-10 inline-flex flex-shrink-0" title="Um setor devolveu a parte dele: espera a resposta de quem pediu">
      <Selo tom={HANDOFF_STATUS_TOM.RETURNED}>{HANDOFF_STATUS_LABEL.RETURNED}</Selo>
    </span>
  ) : linha.doAcessorias ? (
    <span className="relative z-10 inline-flex flex-shrink-0" title="Solicitação finalizada trazida do Acessórias">
      <Selo tom="neutro">Acessórias</Selo>
    </span>
  ) : null;

  if (naTabela) {
    // `max-w-xs` no próprio bloco, e não na célula: largura máxima em <td> não
    // vale na tabela automática, e o texto sem quebra alargaria a coluna.
    return (
      <span className="inline-flex max-w-xs min-w-0 items-center justify-center gap-2 align-middle">
        {ponto}
        {link}
        {selo}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-start gap-2">
      {/* O ponto (ou o espaço dele) na altura da primeira linha do texto. */}
      <span aria-hidden className="flex h-[1lh] w-[7px] flex-shrink-0 items-center">
        {ponto}
      </span>
      <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {link}
        {selo}
      </span>
    </span>
  );
}

/** "Aberta há": em âmbar com o relógio quando um setor está sem finalizar há 3 dias ou mais. */
function AbertaHa({ linha }: { linha: Linha }) {
  if (!linha.parada) {
    return (
      <span className="text-ui text-fg-secondary tabular-nums" title={`Aberta em ${linha.abertaEm}`}>
        {linha.abertaHa}
      </span>
    );
  }
  return (
    <span
      className="relative z-10 inline-flex items-center gap-1 text-ui font-semibold text-warning-fg tabular-nums"
      title={`Parada: um setor está sem finalizar há ${HANDOFF_PARADA_DIAS} dias ou mais. Aberta em ${linha.abertaEm}.`}
    >
      <Clock size={13} aria-hidden />
      {linha.abertaHa}
      <span className="sr-only">, parada: um setor está sem finalizar há {HANDOFF_PARADA_DIAS} dias ou mais</span>
    </span>
  );
}

/**
 * O prazo da linha (02/12/2026, melhoria-959): a data e, quando pede atenção,
 * o selo — "Vence em 2 dias" em atenção, "Venceu ontem" em perigo — com a data
 * na dica e para o leitor de tela.
 */
function PrazoDaLinha({ prazo, selo }: { prazo: string; selo: { rotulo: string; tom: TomDoSelo } | null }) {
  if (!selo) return <span className="text-ui text-fg-secondary tabular-nums">{prazo}</span>;
  return (
    <span className="relative z-10 inline-flex" title={`Prazo: ${prazo}`}>
      <Selo tom={selo.tom}>
        {selo.rotulo}
        <span className="sr-only"> (prazo: {prazo})</span>
      </Selo>
    </span>
  );
}

type Pessoa = { id: string; name: string; photoUrl: string | null };

function Responsaveis({ pessoas, vazio }: { pessoas: Pessoa[]; vazio: string }) {
  if (pessoas.length === 0) return <span className="text-ui text-fg-muted">{vazio}</span>;
  const [primeira, ...outras] = pessoas;
  return (
    <span className="inline-flex items-center gap-1.5 text-ui text-fg-secondary" title={pessoas.map((p) => p.name).join(", ")}>
      <AvatarImage src={primeira.photoUrl} name={primeira.name} size={22} fontSize={9} />
      <span className="whitespace-nowrap">{primeira.name}</span>
      {outras.length > 0 && (
        <span className="text-fg-muted">
          +{outras.length}
          <span className="sr-only"> ({outras.map((p) => p.name).join(", ")})</span>
        </span>
      )}
    </span>
  );
}

type SetorDaLinha = {
  sectorCode: string;
  status: HandoffSectorStatus;
  assignees: { user: Pessoa }[];
};

/**
 * Quem aparece em "Responsável": em "Para o meu setor" e "Comigo", os
 * responsáveis da parte que cabe a quem olha (o setor da caixa, ou o setor em
 * que a pessoa responde); em "Enviadas" e na aba Finalizadas (`recorte`
 * null), os da transferência inteira, na ordem dos setores. Sem repetir quem
 * responde por dois setores.
 */
function responsaveisDaLinha(
  recorte: RecorteDaTransferencia | null,
  setores: SetorDaLinha[],
  quem: QuemVeAsTransferencias
): Pessoa[] {
  let daVez = setores;
  // A parte que está com o setor (nova ou resolvendo) — a mesma regra dos
  // recortes; a devolvida está com quem pediu (10/11/2026).
  if (recorte === "setor") {
    const caixa = setoresDaCaixa(quem);
    daVez = setores.filter((s) => SITUACOES_COM_O_SETOR.includes(s.status) && (caixa === null || caixa.includes(s.sectorCode)));
  } else if (recorte === "distribuir") {
    // A parte que está para distribuir não tem responsável.
    daVez = [];
  } else if (recorte === "comigo") {
    daVez = setores.filter((s) => SITUACOES_COM_O_SETOR.includes(s.status) && s.assignees.some((a) => a.user.id === quem.userId));
  }
  const vistos = new Map<string, Pessoa>();
  for (const s of daVez) for (const a of s.assignees) if (!vistos.has(a.user.id)) vistos.set(a.user.id, a.user);
  return [...vistos.values()];
}

/** As empresas e pessoas que casam com a busca, pelo nome ou pelo CNPJ/CPF. */
async function idsDaBusca(
  ctx: Awaited<ReturnType<typeof getAuthContext>>,
  termo: string
): Promise<{ empresas: string[]; pessoas: string[] }> {
  const prisma = getPrisma();
  const digitos = digitosDaBusca(termo);
  const [empresas, pessoas] = await Promise.all([
    prisma.company.findMany({
      where: {
        ...(await scopedCompanyWhere(ctx)),
        OR: [
          { name: { contains: termo } },
          { displayName: { contains: termo } },
          ...(digitos ? [{ cnpj: { contains: digitos } }, { cpf: { contains: digitos } }] : []),
        ],
      },
      select: { id: true },
      take: TETO_DA_BUSCA,
    }),
    prisma.person.findMany({
      where: {
        ...(await scopedPersonWhere(ctx)),
        OR: [{ name: { contains: termo } }, ...(digitos ? [{ cpf: { contains: digitos } }] : [])],
      },
      select: { id: true },
      take: TETO_DA_BUSCA,
    }),
  ]);
  return { empresas: empresas.map((e) => e.id), pessoas: pessoas.map((p) => p.id) };
}
