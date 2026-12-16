"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  CalendarCheck,
  Command,
  Filter,
  LayoutGrid,
  Pin,
  Play,
  SearchX,
  Send,
  SunMoon,
  Bell,
} from "lucide-react";
import { Accordion } from "@/components/ui/Accordion";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { VideoDoYouTube } from "@/components/ajuda/VideoDoYouTube";
import { casaComABusca } from "@/lib/ajuda/texto";
import type { ArtigoAchado } from "@/lib/ajuda/busca";
import { videoDoPrimeiroPasso } from "@/lib/ajuda/videos";

export type TelaDaAjuda = {
  chave: string;
  titulo: string;
  caminho: string;
  descricao: string;
  codigo?: string;
  /** Ícone próprio, quando a tela não usa o do módulo (no portal: Relatório e Exigências). */
  icone?: React.ReactNode;
  /** O passo a passo da tela (`/ajuda/<chave>`), quando existe: o cartão abre ele, e não a tela. */
  artigo?: string;
  /** O vídeo do passo a passo (link do YouTube, de `lib/ajuda/videos.ts`). */
  video?: string;
};
export type SetorDaAjuda = { code: string; rotulo: string; cor: string; telas: TelaDaAjuda[] };

export type PassoDaAjuda = {
  chave: string;
  titulo: string;
  resumo: string;
  icone: React.ReactNode;
  passos: string[];
  /** O vídeo do passo (link do YouTube): toca dentro dele, aberto. */
  video?: string;
};
type Passo = PassoDaAjuda;

/**
 * Os primeiros passos: o que vale em qualquer tela. Escritos a partir do que o
 * Connect faz hoje (30/09) — quando uma destas telas mudar, o texto muda junto.
 * O vídeo de cada um vem do arquivo dos links (`lib/ajuda/videos.ts`, 06/10/2026).
 */
const PRIMEIROS_PASSOS: Passo[] = [
  {
    chave: "meu-dia",
    video: videoDoPrimeiroPasso("meu-dia") ?? undefined,
    titulo: "Começar o dia pelo Meu dia",
    resumo: "O que é seu para hoje, de todos os setores, numa tela só.",
    icone: <CalendarCheck />,
    passos: [
      "Abra Meu dia, logo abaixo de Início na barra lateral.",
      "No topo estão os números: o que venceu, o que vence em breve, o que parou e o que está andando.",
      "A lista \"Pede você agora\" vem na ordem do que é mais urgente; clique no item para abrir.",
      "Quem coordena um setor troca para \"Meu time\" e vê o trabalho de todos, com a carga de cada pessoa.",
    ],
  },
  {
    chave: "busca",
    video: videoDoPrimeiroPasso("busca") ?? undefined,
    titulo: "Achar qualquer coisa com Ctrl+K",
    resumo: "Telas, empresas e pessoas pelo nome, de qualquer lugar.",
    icone: <Command />,
    passos: [
      "Aperte Ctrl+K, ou clique na busca no alto da barra lateral — com o menu recolhido, ela é a lupa.",
      "Antes de digitar, aparecem as telas que você abriu por último.",
      "Digite parte do nome — sem acento funciona — e aperte Enter para abrir o primeiro resultado.",
    ],
  },
  {
    chave: "setor",
    video: videoDoPrimeiroPasso("setor") ?? undefined,
    titulo: "Trabalhar dentro de um setor",
    resumo: "O menu passa a mostrar só as telas do setor escolhido.",
    icone: <LayoutGrid />,
    passos: [
      "Clique no nome do escritório e do setor, na barra do topo, e escolha o setor na janela “Trocar de setor ou escritório”.",
      "Em \"Todos os setores\", clique no nome do setor em \"Meus setores\" para entrar nele.",
      "Clique em Cadastros ou num grupo do setor (como Contas), ou pare o mouse sobre ele, para ver as telas dele ao lado; o número antes do “›” diz quantas são. Com o menu recolhido em ícones, o clique também abre a lista.",
    ],
  },
  {
    chave: "fixar",
    video: videoDoPrimeiroPasso("fixar") ?? undefined,
    titulo: "Fixar as telas que você mais usa",
    resumo: "Elas ficam no topo da barra lateral, em qualquer setor.",
    icone: <Pin />,
    passos: [
      "Abra a lista de telas do setor (o link \"Todas as telas\" desta central, ou a aba \"Tudo\" de um grupo).",
      "Passe o mouse no cartão da tela e clique no alfinete.",
      "Para soltar, clique no alfinete de novo.",
    ],
  },
  {
    chave: "filtros",
    video: videoDoPrimeiroPasso("filtros") ?? undefined,
    titulo: "Filtrar uma lista",
    resumo: "O botão Filtros e o funil de cada coluna, como no Excel.",
    icone: <Filter />,
    passos: [
      "O botão Filtros, acima da tabela, abre os filtros da tela com busca dentro de cada um.",
      "O funil ao lado do título de uma coluna filtra só por ela: marque os valores que quer ver.",
      "Os filtros ativos aparecem como etiquetas; o X de cada uma tira o filtro.",
    ],
  },
  {
    chave: "transferir",
    video: videoDoPrimeiroPasso("transferir") ?? undefined,
    titulo: "Passar um assunto para outro setor",
    resumo: "A transferência leva a empresa, o prazo e a prioridade.",
    icone: <Send />,
    passos: [
      "No Início, use o botão Criar → Transferência, ou abra Transferências na barra lateral.",
      "Escolha a empresa ou o colaborador, os setores que recebem, a prioridade e escreva o que precisa ser feito.",
      "O setor que recebe vê a transferência no Meu dia e no Início, e você acompanha a resposta por lá.",
    ],
  },
  {
    chave: "avisos",
    video: videoDoPrimeiroPasso("avisos") ?? undefined,
    titulo: "Receber avisos",
    resumo: "O sino do topo e as notificações no celular.",
    icone: <Bell />,
    passos: [
      "O sino do topo mostra as últimas notificações; o número é o que você ainda não leu.",
      "Em Configurações → Notificações, ative os avisos no celular e no navegador.",
    ],
  },
  {
    chave: "tema",
    video: videoDoPrimeiroPasso("tema") ?? undefined,
    titulo: "Tema claro, escuro ou do aparelho",
    resumo: "O interruptor do topo, e mais opções em Configurações.",
    icone: <SunMoon />,
    passos: [
      "O interruptor ao lado do sino troca entre claro e escuro; a bolinha azul fica no tema que está valendo.",
      "Em Configurações → Aparência, \"Padrão do sistema\" segue o tema do seu computador ou celular.",
    ],
  },
];

/** A pausa antes de procurar nos artigos, no servidor — a das outras buscas do app. */
const PAUSA_DA_BUSCA_MS = 250;

/**
 * A central de ajuda: primeiros passos, telas gerais e as telas de cada setor
 * que a pessoa enxerga, com uma busca que filtra tudo junto.
 *
 * O portal do cliente usa a mesma central (01/10), com os passos e os textos
 * dele e sem setores — por isso passos, títulos e rodapé vêm de fora, com os do
 * Connect como padrão.
 */
export function CentralDeAjuda({
  gerais,
  setores,
  passos: primeirosPassos = PRIMEIROS_PASSOS,
  tituloDasTelas = "Telas de todos os setores",
  introducao = "Procure uma tela, um assunto ou uma dúvida. A busca vale para os primeiros passos, para todas as telas que você enxerga e para o passo a passo de cada uma.",
  exemploDeBusca = "Ex.: conciliação, fixar tela, férias…",
  focarBusca = true,
  buscarArtigos,
  rodape,
}: {
  gerais: TelaDaAjuda[];
  setores: SetorDaAjuda[];
  passos?: PassoDaAjuda[];
  tituloDasTelas?: string;
  introducao?: string;
  exemploDeBusca?: string;
  /** No celular, focar a busca abre o teclado por cima da página — o portal desliga. */
  focarBusca?: boolean;
  /**
   * Procura também no passo a passo de cada tela (16/12/2026, BUG-1401). O portal
   * não passa: os textos dele já estão todos na página.
   */
  buscarArtigos?: (termo: string) => Promise<ArtigoAchado[]>;
  rodape?: React.ReactNode;
}) {
  const [busca, setBusca] = useState("");
  const termo = busca.trim();
  // O que os artigos responderam, e a que termo: a resposta de um termo velho
  // não aparece embaixo do novo. Falha vira lista vazia — as telas seguem.
  const [respostaDosArtigos, setRespostaDosArtigos] = useState<{ termo: string; achados: ArtigoAchado[] }>({ termo: "", achados: [] });
  useEffect(() => {
    if (!buscarArtigos || !termo) return;
    let vale = true;
    const espera = setTimeout(() => {
      buscarArtigos(termo)
        .catch(() => [])
        .then((achados) => {
          if (vale) setRespostaDosArtigos({ termo, achados });
        });
    }, PAUSA_DA_BUSCA_MS);
    return () => {
      vale = false;
      clearTimeout(espera);
    };
  }, [buscarArtigos, termo]);
  const procurandoNosArtigos = Boolean(buscarArtigos && termo && respostaDosArtigos.termo !== termo);
  const artigos = termo && !procurandoNosArtigos ? respostaDosArtigos.achados : [];

  const filtrado = useMemo(() => {
    if (!termo) return { passos: primeirosPassos, gerais, setores };
    return {
      passos: primeirosPassos.filter((p) => casaComABusca(termo, [p.titulo, p.resumo, ...p.passos])),
      gerais: gerais.filter((t) => casaComABusca(termo, [t.titulo, t.descricao])),
      setores: setores
        .map((s) => ({ ...s, telas: s.telas.filter((t) => casaComABusca(termo, [t.titulo, t.descricao, s.rotulo])) }))
        .filter((s) => s.telas.length > 0),
    };
  }, [termo, primeirosPassos, gerais, setores]);

  const semTelas = filtrado.passos.length === 0 && filtrado.gerais.length === 0 && filtrado.setores.length === 0;
  // "Nada encontrado" só depois de procurar nos artigos também.
  const nada = semTelas && artigos.length === 0 && !procurandoNosArtigos;

  // Os passos abertos. Com busca, todos abrem (o achado pode estar em qualquer
  // um); sem busca, todos fecham — e no meio vale o clique da pessoa: guarda-se
  // só o que ela trocou em relação a essa regra, zerado quando a busca começa
  // ou acaba. Era o `open={Boolean(termo)}` do `<details>`. O vídeo de dentro
  // só existe com o passo aberto, para não seguir tocando escondido.
  const comBusca = Boolean(termo);
  const [trocados, setTrocados] = useState<ReadonlySet<string>>(() => new Set());
  const [comBuscaAntes, setComBuscaAntes] = useState(comBusca);
  if (comBusca !== comBuscaAntes) {
    setComBuscaAntes(comBusca);
    setTrocados(new Set());
  }
  const passoAberto = (chave: string) => comBusca !== trocados.has(chave);
  function alternarPasso(chave: string) {
    setTrocados((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(chave)) proximo.delete(chave);
      else proximo.add(chave);
      return proximo;
    });
  }

  return (
    <div className="space-y-10">
      {/* Busca: a primeira coisa da tela, larga, como a de uma central de ajuda.
          Sem brilho próprio (15/10/2026): o brilho mora só no fundo do casco. */}
      <div className="rounded-lg border border-border bg-surface px-5 py-7 sm:px-8 sm:py-9 shadow-xs">
        <p className="font-display text-title font-semibold text-fg leading-tight">Como podemos ajudar?</p>
        <p className="mt-1.5 text-body text-fg-muted max-w-[60ch]">{introducao}</p>
        <div className="mt-5 max-w-xl">
          {/* A caixa de busca do Connect, com o "limpar" próprio (15/10/2026). */}
          <CampoDeBusca compact={false}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={exemploDeBusca}
            aria-label="Buscar na ajuda"
            autoFocus={focarBusca}
          />
        </div>
      </div>

      {/* No `EmptyState` (15/10/2026): era um parágrafo solto. */}
      {nada && (
        <Card>
          <EmptyState
            icon={<SearchX />}
            title="Nada encontrado"
            description={busca.trim() ? `Nenhum assunto com “${busca.trim()}”. Tente outra palavra, ou o nome da tela.` : undefined}
          />
        </Card>
      )}

      {semTelas && procurandoNosArtigos && (
        <p role="status" className="text-helper text-fg-muted">
          Procurando no passo a passo das telas…
        </p>
      )}

      {artigos.length > 0 && (
        <section aria-labelledby="ajuda-nos-artigos">
          <h2 id="ajuda-nos-artigos" className="font-display text-section font-semibold text-fg mb-3">
            No passo a passo
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {artigos.map((a) => (
              <li key={a.chave}>
                <Card href={a.href} className="group h-full flex items-start gap-3 p-3.5">
                  <span className="inline-flex size-8 flex-shrink-0 items-center justify-center rounded-md bg-surface-hover text-brand [&>svg]:size-4">
                    <BookOpenText />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-card-title font-semibold text-fg">{a.secao}</span>
                    <span className="block text-fs-2 text-fg-muted mt-0.5 leading-snug">{a.tela}</span>
                  </span>
                  <ArrowUpRight size={15} className="mt-0.5 flex-shrink-0 text-fg-muted group-hover:text-brand transition-colors" />
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* O vídeo de cada assunto toca só dentro dele: no passo aberto aqui e no
          artigo da tela (`/ajuda/<chave>`). A seção "Vídeos" que ficava aqui no
          topo repetia os mesmos vídeos — saiu a pedido do Kauan (08/10/2026). */}

      {filtrado.passos.length > 0 && (
        <section>
          <h2 className="font-display text-section font-semibold text-fg mb-3">Primeiros passos</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
            {filtrado.passos.map((p) => (
              <Accordion
                key={p.chave}
                id={`passo-${p.chave}`}
                aberto={passoAberto(p.chave)}
                onAbertoChange={() => alternarPasso(p.chave)}
                chevron="fim"
                className={`scroll-mt-6 rounded-lg border bg-surface shadow-[var(--c41-shadow-xs)] transition-colors ${
                  passoAberto(p.chave) ? "border-border-strong" : "border-border"
                }`}
                classeDoCabecalho="w-full p-4"
                titulo={
                  <span className="flex items-start gap-3">
                    <span className="inline-flex size-9 flex-shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand [&>svg]:size-[17px]">
                      {p.icone}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-fs-4 font-semibold text-fg">{p.titulo}</span>
                      <span className="block text-helper text-fg-muted mt-0.5">{p.resumo}</span>
                    </span>
                  </span>
                }
              >
                {p.video && passoAberto(p.chave) && (
                  <div className="px-4 pb-3 sm:pl-[3.75rem]">
                    <VideoDoYouTube link={p.video} titulo={p.titulo} />
                  </div>
                )}
                <ol className="px-4 pb-4 pl-[3.75rem] space-y-1.5 list-decimal marker:text-fg-muted marker:text-fs-2">
                  {p.passos.map((passo) => (
                    <li key={passo} className="text-fs-3 text-fg-secondary leading-relaxed pl-1">
                      {passo}
                    </li>
                  ))}
                </ol>
              </Accordion>
            ))}
          </div>
        </section>
      )}

      {filtrado.gerais.length > 0 && (
        <section>
          <h2 className="font-display text-section font-semibold text-fg mb-3">{tituloDasTelas}</h2>
          <ListaDeTelas telas={filtrado.gerais} />
        </section>
      )}

      {filtrado.setores.map((s) => (
        <section key={s.code}>
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="flex items-center gap-2 font-display text-section font-semibold text-fg">
              <span className="size-2.5 rounded-full flex-shrink-0" style={{ background: s.cor }} aria-hidden />
              {s.rotulo}
            </h2>
            <Link
              href={`/setor/${s.code}/telas`}
              className="inline-flex items-center gap-1 text-fs-2 font-medium text-fg-secondary hover:text-brand transition-colors"
            >
              Todas as telas <ArrowRight size={13} />
            </Link>
          </div>
          <ListaDeTelas telas={s.telas} cor={s.cor} />
        </section>
      ))}

      {rodape}

    </div>
  );
}

function ListaDeTelas({ telas, cor }: { telas: TelaDaAjuda[]; cor?: string }) {
  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch">
      {telas.map((t) => {
        const destino = t.artigo ?? t.caminho;
        const navegavel = destino.startsWith("/");
        const conteudo = (
          <>
            <span
              className="inline-flex size-8 flex-shrink-0 items-center justify-center rounded-md bg-surface-hover [&>svg]:size-4"
              style={{ color: cor ?? "var(--c41-brand)" }}
            >
              {t.icone ?? (t.codigo ? <ModuleIcon code={t.codigo} /> : <LayoutGrid />)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-card-title font-semibold text-fg">
                {t.titulo}
                {!navegavel && <kbd className="rounded border border-border px-1 text-micro font-medium text-fg-muted">{t.caminho}</kbd>}
                {/* "Passo a passo" e "Vídeo" são categoria: o `Badge` (15/10/2026),
                    e não pílulas de 10,5px montadas aqui. */}
                {t.artigo && <Badge variant="info">Passo a passo</Badge>}
                {t.video && (
                  <Badge variant="info" className="gap-1">
                    <Play size={9} fill="currentColor" aria-hidden /> Vídeo
                  </Badge>
                )}
              </span>
              <span className="block text-fs-2 text-fg-muted mt-0.5 leading-snug">{t.descricao}</span>
            </span>
            {navegavel && <ArrowUpRight size={15} className="mt-0.5 flex-shrink-0 text-fg-muted group-hover:text-brand transition-colors" />}
          </>
        );
        // O cartão do app; o que leva a uma tela é o cartão-atalho (`Card
        // href`: borda azul, sobe 2px) — era um hover só na borda (15/10/2026).
        const cls = "group h-full flex items-start gap-3 p-3.5";
        return (
          <li key={t.chave}>
            {navegavel ? (
              <Card href={destino} className={cls}>
                {conteudo}
              </Card>
            ) : (
              <Card className={cls}>{conteudo}</Card>
            )}
          </li>
        );
      })}
    </ul>
  );
}
