"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, MessageCircle } from "lucide-react";
import { CaixaDeConversas, CartaoDeConversa, ColunaDaLista, Iniciais, PainelVazio, RecortesDaCaixa } from "@/components/conversas/caixa/Caixa";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { quandoCurto } from "@/lib/conversas/caixa";
import { horaDeAtualizar } from "@/lib/whatsapp/caixa";
import { marcaDoAtendimentoAction } from "@/app/(app)/atendimento/contagem-actions";
import { maisEncerradasAction } from "@/app/(app)/atendimento/actions";
import { Button } from "@/components/ui/Button";
import type { CartaoDaLista, CursorDasEncerradas, ListaDoAtendimento } from "@/lib/atendimento/consultas";
import { DIAS_DAS_ENCERRADAS, ROTULO_DO_RECORTE, noRecorte, outrosRecortes, pilulasDaCaixa, recorteValido, type Recorte } from "@/lib/atendimento/regras";

type Valor = ListaDoAtendimento & {
  recorte: Recorte;
  abertaId: string | null;
  hrefDoCiclo: (id: string) => string;
  hrefDaLista: string;
  /** O "Carregar mais" das encerradas: de onde continuar, se carrega agora e o erro da última tentativa. */
  maisEncerradas: { proximo: CursorDasEncerradas | null; carregando: boolean; erro: string | null; carregar: () => void };
};
const Contexto = createContext<Valor | null>(null);

export function useCaixaDoAtendimento(): Valor {
  const v = useContext(Contexto);
  if (!v) throw new Error("Fora da caixa do Atendimento.");
  return v;
}

const CHAVE_DA_LISTA = "atendimento:lista-recolhida";
const ouvintesDaLista = new Set<() => void>();
function assinarLista(avisar: () => void) {
  ouvintesDaLista.add(avisar);
  window.addEventListener("storage", avisar);
  return () => {
    ouvintesDaLista.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}
function lerLista(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_DA_LISTA) === "1";
  } catch {
    return false;
  }
}

/**
 * A caixa do Atendimento, no layout de /atendimento. Como no WhatsApp do
 * Recrutamento, a lista não remonta ao abrir outra conversa: só o painel da
 * direita (a página) muda, e trocar de recorte é só a URL.
 *
 * A lista em cartões do WhatsApp do Recrutamento desde 07/12/2026 (MEL-1190,
 * ver `ListaDoAtendimentoNaCaixa`); de 17/11 a 07/12 foi uma tabela
 * (melhoria-728). As conversas com a pessoa ficam no topo. A lista recolhe numa
 * faixa estreita pela alça da borda, a mesma do menu lateral, e a escolha fica
 * guardada neste navegador.
 */
export function CaixaDoAtendimento({ dados, cabecalho, children }: { dados: ListaDoAtendimento; cabecalho: ReactNode; children: ReactNode }) {
  const params = useParams<{ id?: string }>();
  const abertaId = typeof params.id === "string" ? params.id : null;
  const recorte = recorteValido(useSearchParams().get("ver"), dados.recortes);
  // Lida como loja externa: o servidor desenha a lista aberta, e o navegador
  // traz a escolha guardada sem um efeito a mais (o mesmo jeito da FaixaDoFoco).
  const recolhida = useSyncExternalStore(assinarLista, () => lerLista(), () => false);
  function alternarLista(v: boolean) {
    try {
      window.localStorage.setItem(CHAVE_DA_LISTA, v ? "1" : "0");
    } catch {
      // Sem armazenamento (janela anônima): vale só até recarregar.
    }
    for (const avisar of ouvintesDaLista) avisar();
  }

  // As encerradas carregadas pelo "Carregar mais" (18/12/2026, MEL-1480). A
  // lista se atualiza sozinha (router.refresh) e volta com a primeira leva: o
  // que já foi carregado fica, e o cartão que veio de novo do servidor vale.
  const [extras, setExtras] = useState<{ cartoes: CartaoDaLista[]; proximo: CursorDasEncerradas | null } | null>(null);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [erroMais, setErroMais] = useState<string | null>(null);
  const proximo = extras ? extras.proximo : dados.encerradas.proximo;
  const carregarMais = useCallback(async () => {
    if (!proximo || carregandoMais) return;
    setCarregandoMais(true);
    setErroMais(null);
    try {
      const r = await maisEncerradasAction(proximo);
      if (!r.ok) setErroMais(r.erro);
      else setExtras((x) => ({ cartoes: [...(x?.cartoes ?? []), ...r.cartoes], proximo: r.proximo }));
    } catch {
      setErroMais("Não deu para falar com o servidor. Confira a conexão e tente de novo.");
    } finally {
      setCarregandoMais(false);
    }
  }, [proximo, carregandoMais]);

  const valor = useMemo<Valor>(() => {
    const sufixo = recorte === dados.recortes[0] ? "" : `?ver=${recorte}`;
    const doServidor = new Set(dados.cartoes.map((c) => c.cicloId));
    return {
      ...dados,
      cartoes: extras ? [...dados.cartoes, ...extras.cartoes.filter((c) => !doServidor.has(c.cicloId))] : dados.cartoes,
      recorte,
      abertaId,
      hrefDoCiclo: (id) => `/atendimento/${id}${sufixo}`,
      hrefDaLista: `/atendimento${sufixo}`,
      maisEncerradas: { proximo, carregando: carregandoMais, erro: erroMais, carregar: () => void carregarMais() },
    };
  }, [dados, recorte, abertaId, extras, proximo, carregandoMais, erroMais, carregarMais]);

  useAtualizacaoPeriodica();

  return (
    <Contexto.Provider value={valor}>
      <div className={abertaId ? "hidden lg:block" : undefined}>{cabecalho}</div>
      <CaixaDeConversas
        aberta={!!abertaId}
        listaRecolhida={recolhida}
        lista={
          <>
            {/* Recolher só vale no computador: na tela estreita a lista ocupa a largura toda, e a faixa esticada parecia quebrada. */}
            {recolhida && <FaixaDaLista />}
            <div className={recolhida ? "contents lg:hidden" : "contents"}>
              <ListaDoAtendimentoNaCaixa />
            </div>
            <AlcaDaLista recolhida={recolhida} aoAlternar={() => alternarLista(!recolhida)} />
          </>
        }
        painel={children}
      />
    </Contexto.Provider>
  );
}

/** A cada quantos ms a tela confere a marca da caixa (só com a aba visível). */
const CONFERIR_A_CADA_MS = 5_000;

/**
 * A lista e a conversa aberta se atualizam sozinhas. A cada 5 s (aba visível),
 * uma consulta barata diz se chegou mensagem ou se algum atendimento mudou de
 * situação; só então a tela recarrega. Além disso, recarrega a cada 30 s, para
 * o que a marca não pega (nome do contato, responsável trocado no mesmo setor).
 */
function useAtualizacaoPeriodica() {
  const router = useRouter();
  useEffect(() => {
    let ultimaEm = Date.now();
    let marca: string | null = null;
    let conferindo = false;
    function recarregar() {
      ultimaEm = Date.now();
      router.refresh();
    }
    async function conferir() {
      if (document.visibilityState !== "visible" || conferindo) return;
      conferindo = true;
      try {
        const nova = await marcaDoAtendimentoAction();
        if (nova && marca !== null && nova !== marca) recarregar();
        if (nova) marca = nova;
      } catch {
        // Sem rede por um instante: a próxima conferência tenta de novo.
      } finally {
        conferindo = false;
      }
      if (horaDeAtualizar(ultimaEm, Date.now(), document.visibilityState === "visible")) recarregar();
    }
    void conferir();
    const intervalo = window.setInterval(conferir, CONFERIR_A_CADA_MS);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, [router]);
}

/**
 * A alça na borda da lista (17/11/2026, melhoria-728): a mesma do menu lateral
 * do Connect (melhoria-697), um traço que vira seta ao passar o mouse. Só no
 * computador: no celular a lista e a conversa já se revezam na tela.
 */
function AlcaDaLista({ recolhida, aoAlternar }: { recolhida: boolean; aoAlternar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoAlternar}
      aria-label={recolhida ? "Mostrar a lista de conversas" : "Recolher a lista de conversas"}
      data-dica={recolhida ? "Mostrar a lista" : "Recolher a lista"}
      aria-expanded={!recolhida}
      className="group/alca hidden lg:grid absolute -right-1.5 top-1/2 z-20 translate-x-1/2 -translate-y-1/2 place-items-center h-9 w-1.5 rounded-full bg-brand opacity-55 text-on-brand cursor-pointer transition-[width,border-radius,opacity,background-color] duration-150 motion-reduce:transition-none before:absolute before:-inset-x-2.5 before:-inset-y-1 before:content-[''] hover:w-6 hover:rounded-lg hover:opacity-100 hover:bg-brand-solid focus-visible:w-6 focus-visible:rounded-lg focus-visible:opacity-100 focus-visible:bg-brand-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <ChevronLeft
        size={14}
        strokeWidth={2.6}
        aria-hidden
        className={`opacity-0 transition-[opacity,rotate] duration-150 motion-reduce:transition-none group-hover/alca:opacity-100 group-focus-visible/alca:opacity-100 ${recolhida ? "rotate-180" : ""}`}
      />
    </button>
  );
}

/** A conversa é de quem está vendo: com ela, ou passada para ela esperando que assuma. */
const ehMinha = (c: CartaoDaLista, userId: string) => c.assignedToId === userId || c.transferidaParaMim;

/** O filete e o selo de quem ainda não tem setor: cinza-escuro, para o setor colorido se destacar. */
const COR_SEM_SETOR = "var(--c41-fg-secondary)";

/**
 * "com quem" da segunda linha do cartão, como no WhatsApp do Recrutamento:
 * com você, com a pessoa, passada para alguém, ou "ninguém assumiu" (em
 * vermelho) na conversa aberta sem dono. Depois, o que pede atenção (o pedido,
 * a espera pelo cliente) e quem é o contato.
 */
function contextoDo(c: CartaoDaLista, userId: string): ReactNode {
  const comQuem = c.transferidaParaMim
    ? { texto: "passada para você", tom: "text-brand font-medium" }
    : c.responsavel
      ? { texto: c.assignedToId === userId ? "com você" : `com ${c.responsavel}`, tom: undefined }
      : c.transferidaPara
        ? { texto: `passada para ${c.transferidaPara}`, tom: undefined }
        : c.situacao !== "ENCERRADO"
          ? { texto: "ninguém assumiu", tom: "text-danger font-medium" }
          : null;
  const resto: string[] = [];
  if (c.pedidoPendente) resto.push("pedido pendente");
  else if (c.situacao === "AGUARDANDO_CLIENTE") resto.push("aguardando o cliente");
  else if (c.situacao === "ENCERRADO") resto.push("encerrada");
  if (c.subtitulo) resto.push(c.subtitulo);
  else if (c.tipoContato === "DESCONHECIDO") resto.push("contato novo");
  else if (c.tipoContato === "NOVO") resto.push("ainda não é cliente");
  return (
    <>
      {comQuem && <span className={comQuem.tom}>{comQuem.texto}</span>}
      {comQuem && resto.length > 0 && " · "}
      {resto.join(" · ")}
    </>
  );
}

/**
 * A coluna esquerda do Atendimento nos cartões do WhatsApp do Recrutamento
 * (07/12/2026, Notion 07/12, ponto 10, MEL-1190, escolha 13 · A, alinhado com o
 * Victor): as pílulas Todas / Sem setor / Minhas e a busca no topo, e um
 * `CartaoDeConversa` por conversa — avatar, nome, selo do setor, hora, com
 * quem está, a prévia e as mensagens sem resposta —, com o filete na cor do
 * setor e cinza-escuro enquanto não tem setor. Era uma tabela (Cliente,
 * Situação, Última mensagem, Desde, melhoria-728). Só a coluna esquerda mudou;
 * o painel da conversa é o mesmo.
 *
 * Os outros recortes da pessoa (Pedidos, Aguardando, Do setor, Encerradas)
 * ficam num seletor ao lado da busca. As conversas da pessoa continuam no
 * topo, no grupo "Com você".
 */
function ListaDoAtendimentoNaCaixa() {
  const v = useCaixaDoAtendimento();
  const [busca, setBusca] = useState("");
  const quem = { userId: v.userId, meus: v.meus, geridos: v.geridos, triagem: v.ehTriagem, veTudo: v.veTudo };
  const geral = v.ehTriagem || v.veTudo;
  const pilulas = pilulasDaCaixa(v.recortes, geral);
  const outros = outrosRecortes(v.recortes, geral);
  // As encerradas vêm aos poucos: o número delas é o total do banco, não o das carregadas.
  const contar = (r: Recorte) => (r === "encerradas" ? Math.max(v.encerradas.total, v.cartoes.filter((c) => noRecorte(c, r, quem)).length) : v.cartoes.filter((c) => noRecorte(c, r, quem)).length);
  const doRecorte = v.cartoes.filter((c) => noRecorte(c, v.recorte, quem));
  const termo = busca.trim().toLowerCase();
  const visiveis = termo ? doRecorte.filter((c) => `${c.titulo} ${c.subtitulo ?? ""} ${c.previa}`.toLowerCase().includes(termo)) : doRecorte;
  // As da pessoa sobem para o topo, num grupo próprio; a passada para ela vem primeiro.
  const minhas = visiveis.filter((c) => ehMinha(c, v.userId)).sort((a, b) => Number(b.transferidaParaMim) - Number(a.transferidaParaMim));
  const outras = visiveis.filter((c) => !ehMinha(c, v.userId));
  const agora = new Date();
  const hrefDoRecorte = (r: Recorte) => {
    const q = r === v.recortes[0] ? "" : `?ver=${r}`;
    return v.abertaId ? `/atendimento/${v.abertaId}${q}` : `/atendimento${q}`;
  };
  // Só a URL muda: a lista inteira já está aqui, e o painel não recarrega.
  const irPara = (href: string) => window.history.pushState(null, "", href);

  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!v.abertaId) return;
    raiz.current?.querySelector(`[data-cartao="${CSS.escape(v.abertaId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [v.abertaId]);

  const cartao = (c: CartaoDaLista) => {
    const novas = c.situacao !== "ENCERRADO" ? c.semResposta : 0;
    return (
      <CartaoDeConversa
        key={c.cicloId}
        href={v.hrefDoCiclo(c.cicloId)}
        nome={c.titulo}
        nomeDasIniciais={c.tipoContato === "DESCONHECIDO" ? null : c.titulo}
        selo={c.setor ? { tom: "marca", texto: c.setor.label } : { tom: "neutro", texto: "Sem setor" }}
        quando={quandoCurto(c.quando ? new Date(c.quando) : null, agora)}
        contexto={contextoDo(c, v.userId)}
        previa={c.previa}
        naoLidas={novas}
        rotuloDasNaoLidas={novas === 1 ? "mensagem sem resposta" : "mensagens sem resposta"}
        selecionada={c.cicloId === v.abertaId}
        destaque={c.transferidaParaMim}
        faixa={c.setor ? { cor: c.setor.cor, rotulo: `Setor: ${c.setor.label}` } : { cor: COR_SEM_SETOR, rotulo: `Sem setor (na ${v.triagem.label})` }}
        ancora={c.cicloId}
      />
    );
  };

  const grupo = (texto: string, n: number, destaque = false) => (
    <p className={`px-1 pt-1 text-micro font-semibold uppercase tracking-wide ${destaque ? "text-grupo-fg" : "text-fg-muted"}`}>
      {texto} · {n}
    </p>
  );

  const topo = (
    <>
      <RecortesDaCaixa
        itens={pilulas.map((r) => ({
          rotulo: ROTULO_DO_RECORTE[r],
          n: contar(r),
          href: hrefDoRecorte(r),
          ativo: r === v.recorte,
          tom: r === "triagem" || r === "sem_responsavel" ? "atencao" : undefined,
        }))}
        aoEscolher={irPara}
      />
      <div className="flex items-center gap-2">
        <CampoDeBusca compact value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, empresa ou mensagem" aria-label="Buscar conversa" className="flex-1 min-w-0" />
        {outros.length > 0 && (
          <Select
            compact
            aria-label="Outros recortes"
            className="w-40 shrink-0"
            value={outros.includes(v.recorte) ? v.recorte : ""}
            onChange={(e) => irPara(hrefDoRecorte((e.target.value || v.recortes[0]) as Recorte))}
          >
            <option value="">Mais recortes</option>
            {outros.map((r) => (
              <option key={r} value={r}>
                {ROTULO_DO_RECORTE[r]} ({contar(r)})
              </option>
            ))}
          </Select>
        )}
      </div>
    </>
  );

  // O pé da lista: nas encerradas, quantas estão na tela de quantas e o
  // "Carregar mais"; nas abertas, o aviso se passaram do teto de segurança.
  const carregadasEncerradas = v.cartoes.filter((c) => c.situacao === "ENCERRADO").length;
  const rodape =
    v.recorte === "encerradas" && v.encerradas.total > 0 ? (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-helper text-fg-muted tabular-nums">
            {v.maisEncerradas.proximo
              ? `${carregadasEncerradas} de ${v.encerradas.total} encerradas`
              : `${v.encerradas.total} ${v.encerradas.total === 1 ? "encerrada" : "encerradas"} nos últimos ${DIAS_DAS_ENCERRADAS} dias`}
          </span>
          {v.maisEncerradas.proximo && (
            <Button size="xs" variant="secondary" disabled={v.maisEncerradas.carregando} onClick={v.maisEncerradas.carregar}>
              {v.maisEncerradas.carregando ? "Carregando…" : "Carregar mais"}
            </Button>
          )}
        </div>
        {v.maisEncerradas.erro && <p className="text-helper text-danger">{v.maisEncerradas.erro}</p>}
      </div>
    ) : v.recorte !== "encerradas" && v.abertasCortadas ? (
      <p className="text-helper text-fg-muted">Mostrando as conversas abertas mais recentes: há mais do que cabe na lista. Encerre as resolvidas para a fila andar.</p>
    ) : undefined;

  return (
    // `contents`: a caixa não existe para o layout, só para achar o cartão aberto.
    <div ref={raiz} data-grupo="atendimento" className="contents">
      <ColunaDaLista topo={topo} rodape={rodape}>
        {visiveis.length === 0 ? (
          <EmptyState
            icon={<MessageCircle />}
            title={termo ? "Nada com essa busca" : "Nada por aqui"}
            description={
              termo
                ? "Tente outro nome ou parte da mensagem."
                : v.recorte === "triagem" || v.recorte === "todas"
                  ? "Quando um cliente escrever no WhatsApp do escritório, a conversa aparece aqui."
                  : "As conversas deste recorte aparecem aqui."
            }
          />
        ) : (
          <>
            {minhas.length > 0 && (
              <section aria-label="Com você" className="flex flex-col gap-2">
                {grupo("Com você", minhas.length, true)}
                {minhas.map(cartao)}
              </section>
            )}
            {outras.length > 0 && (
              <section aria-label={minhas.length > 0 ? "Outras conversas" : "Conversas"} className="flex flex-col gap-2">
                {minhas.length > 0 && grupo(geral ? "Fila" : "Do setor", outras.length)}
                {outras.map(cartao)}
              </section>
            )}
          </>
        )}
      </ColunaDaLista>
    </div>
  );
}

/** A lista recolhida: só as iniciais, com a cor do setor e a marca de quem espera resposta. */
function FaixaDaLista() {
  const v = useCaixaDoAtendimento();
  const quem = { userId: v.userId, meus: v.meus, geridos: v.geridos, triagem: v.ehTriagem, veTudo: v.veTudo };
  const doRecorte = v.cartoes.filter((c) => noRecorte(c, v.recorte, quem));
  const visiveis = [...doRecorte.filter((c) => ehMinha(c, v.userId)), ...doRecorte.filter((c) => !ehMinha(c, v.userId))].slice(0, 40);
  return (
    <nav aria-label="Conversas recolhidas" className="flex-1 min-h-0 hidden lg:flex flex-col items-center gap-2 py-3 rounded-lg border border-border bg-surface">
      <div className="flex-1 min-h-0 overflow-y-auto scroll-y flex flex-col items-center gap-2 px-1">
        {visiveis.map((c) => (
          <Link
            key={c.cicloId}
            href={v.hrefDoCiclo(c.cicloId)}
            scroll={false}
            title={c.titulo}
            aria-label={`${c.titulo}${c.esperandoResposta ? ", esperando resposta" : ""}`}
            aria-current={c.cicloId === v.abertaId ? "page" : undefined}
            className={`relative rounded-md p-0.5 ${c.cicloId === v.abertaId ? "ring-2 ring-brand" : ehMinha(c, v.userId) ? "ring-2 ring-[var(--c41-grupo-atendimento)]" : "hover:bg-surface-hover"}`}
          >
            <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r-sm" style={{ background: c.setor?.cor ?? COR_SEM_SETOR }} aria-hidden />
            <Iniciais nome={c.tipoContato === "DESCONHECIDO" ? null : c.titulo} tamanho={32} />
            {c.esperandoResposta && c.situacao !== "ENCERRADO" && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-danger border-2 border-surface" aria-hidden />
            )}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** O painel sem conversa escolhida. */
export function PainelSemConversa() {
  const v = useCaixaDoAtendimento();
  const quem = { userId: v.userId, meus: v.meus, geridos: v.geridos, triagem: v.ehTriagem, veTudo: v.veTudo };
  const esperando = v.recortes
    .filter((r) => r === "triagem" || r === "pedidos" || r === "sem_responsavel")
    .reduce((n, r) => n + v.cartoes.filter((c) => noRecorte(c, r, quem)).length, 0);
  return (
    <PainelVazio
      icone={<MessageCircle />}
      titulo="Escolha uma conversa"
      texto={
        esperando > 0
          ? `${esperando === 1 ? "1 conversa espera" : `${esperando} conversas esperam`} alguém assumir. Abra à esquerda para ver as mensagens.`
          : "Ninguém esperando agora. Abra uma conversa à esquerda para ver as mensagens e responder."
      }
    />
  );
}
