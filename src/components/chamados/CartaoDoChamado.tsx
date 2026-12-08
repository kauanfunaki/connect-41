import Link from "next/link";
import { BellRing, CircleCheck, Clock3, CirclePause, CircleX, FlaskConical, Hourglass, Inbox, ListOrdered, LoaderCircle, MessageSquareText, ScanSearch, type LucideIcon } from "lucide-react";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Badge } from "@/components/ui/Badge";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { MoverNaFila } from "@/components/chamados/MoverNaFila";
import { CascoDoCartao } from "@/components/chamados/CascoDoCartao";
import { formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { tempoRelativo } from "@/lib/notificacoes/tempo";
import { idadeDaAtividade, prazoRelativo, type Atividade } from "@/lib/chamados/atividade";
import { ROTULOS, fechado, type Prioridade, type Status } from "@/lib/chamados/regras";
import { enderecoDe, idCurto } from "@/lib/enderecoCurto";
import { TOM_DA_SITUACAO } from "@/lib/chamados/tons";
import { Prioridade as SinalDaPrioridade } from "@/components/ui/Prioridade";
import { NIVEL_DOS_CHAMADOS } from "@/lib/prioridade";

// O cartão da lista de chamados (proposta C, escolhida em 03/11/2026): à
// esquerda, a situação e a atividade recente num painel só, na cor da
// situação; à direita, o chamado, quando foi a última atividade e os dados
// (prioridade, prazo, equipe, abertura, fila). O papel de quem agiu
// ("Suporte", "Requerente") entra no lugar do nome; o comentário aparece na
// dica do balão ao lado de "comentou".
//
// Mais baixo desde 03/12/2026 (MEL-1010, alternativa A): o painel fica com a
// situação e só o último acontecimento; "Ver atividade (N)" abre os outros
// numa faixa no pé do cartão (`CascoDoCartao`). A consulta segue trazendo 3.

/**
 * Um acontecimento: o texto, o balão do comentário e a data e a hora. A data
 * vai no texto secundário (07/12/2026, Notion 07/12, ponto 30): no `fg-muted`,
 * sobre a tinta da situação, quase não se lia. Desde a escolha A do tema 9
 * (07/12/2026, MEL-1207), em 13 px (`text-helper`; era o `text-micro`, de
 * 11 px) e com o relógio na frente.
 */
function Acontecimento({ a, destaque }: { a: Atividade; destaque: boolean }) {
  return <span className="flex min-w-0 flex-col gap-px">
    <span className={`flex items-center gap-1.5 text-helper leading-snug ${destaque ? "font-semibold text-fg" : "text-fg-secondary"}`}>
      <span className="min-w-0 break-words">{a.texto}</span>
      {a.comentario && <button type="button" data-dica={a.comentario} aria-label={`Comentário: ${a.comentario}`} className="relative z-10 inline-flex size-5 shrink-0 items-center justify-center rounded text-fg-muted hover:bg-surface hover:text-fg focus-visible:outline-2 focus-visible:outline-brand"><MessageSquareText size={14} aria-hidden /></button>}
    </span>
    <time dateTime={a.quando.toISOString()} className="inline-flex items-center gap-1 text-helper text-fg-secondary tabular-nums"><Clock3 size={13} aria-hidden className="shrink-0" />{formatInstantDateTime(a.quando, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time>
  </span>;
}

const ICONE_DA_SITUACAO: Record<Status, LucideIcon> = {
  AGUARDANDO_TRIAGEM: ScanSearch, ABERTO: Inbox, NA_FILA: ListOrdered, EM_ANDAMENTO: LoaderCircle,
  AGUARDANDO_USUARIO: Hourglass, AGUARDANDO_APROVACAO: Hourglass, AGUARDANDO_REQUERENTE: Hourglass,
  STANDBY: CirclePause, EM_TESTE: FlaskConical, RESOLVIDO: CircleCheck, CANCELADO: CircleX,
};
const PAINEL_DO_TOM: Record<TomDoSelo, string> = {
  marca: "bg-brand/[0.06] border-brand/20 text-brand",
  atencao: "bg-warning/10 border-warning/25 text-warning-fg",
  perigo: "bg-danger/10 border-danger/25 text-danger-fg",
  sucesso: "bg-success/10 border-success/25 text-success-fg",
  neutro: "bg-surface-2 border-border text-fg-muted",
};
const TOM_DA_IDADE = { recente: "sucesso", normal: "neutro", parada: "atencao" } as const;
/**
 * Um dado do pé do cartão (prioridade, prazo, equipe…). O `flex-1` parte do
 * zero (`flex: 1 1 0%`): com espaço, as colunas ficam iguais e ocupam a
 * largura; sem, quebram para a linha de baixo em vez de espremer o texto
 * (`min-w-max`).
 */
const DADO = "flex min-w-max flex-1 flex-col gap-0.5";

type Props = {
  /** `numero`: o link vai pelo endereço curto, /chamados/chamado-45 (10/11/2026). */
  id: string; numero?: number; titulo: string; status: string; prioridade: string; version: number; criadoEm: Date;
  categoria: string; corCategoria: string; setor: { rotulo: string; cor: string };
  responsaveis: { id: string; nome: string; foto?: string | null }[];
  /** O setor que atende, quando mais de um setor administra os chamados (12/11/2026). */
  atende?: string;
  /**
   * O chamado está na lista, mas não é do setor de quem olha (17/11/2026,
   * bug-724): ele só acompanha (encaminhou para outro setor continuar) ou foi
   * quem abriu. O selo diz isso, para não parecer trabalho da própria fila.
   */
  naoEDoMeuSetor?: "acompanha" | "abriu";
  prazo?: { vence: Date; pausado: boolean; atrasado: boolean };
  /** Em teste (26/11/2026, funcionalidade-853): o dia do prazo ("01/12") e se venceu sem retorno. */
  teste?: { ate: string; vencido: boolean };
  fila?: { posicao: number; total: number; reordenar: boolean };
  /** De onde veio o chamado, quando não foi aberto no Connect ("Hub", 07/12/2026, MIG-1189). */
  origem?: string | null;
  /** Do mais novo para o mais antigo. */
  atividades: Atividade[]; ultimaAtividade: Date;
  suaVez: boolean; agora: Date;
};

export function CartaoDoChamado(p: Props) {
  const status = p.status as Status, tom = TOM_DA_SITUACAO[status];
  const Icone = p.suaVez ? (p.teste ? FlaskConical : BellRing) : ICONE_DA_SITUACAO[status];
  const tomDaAtividade = fechado(status) ? "neutro" : TOM_DA_IDADE[idadeDaAtividade(p.ultimaAtividade, p.agora)];
  const painel = p.suaVez ? PAINEL_DO_TOM.atencao : PAINEL_DO_TOM[tom];
  const nomes = p.responsaveis.map(r => r.nome).join(", ");
  const [ultima, ...outras] = p.atividades;
  const painelDaSituacao = <>
    <div className="flex items-center gap-2">
      <Icone size={18} aria-hidden className="shrink-0" />
      <span className="text-ui font-bold">{p.suaVez ? (p.teste ? `Testar até ${p.teste.ate}` : "Aguardando sua resposta") : p.teste ? `Em teste até ${p.teste.ate}` : ROTULOS[status]}</span>
      {p.naoEDoMeuSetor && <span data-dica={p.atende ? `Quem atende é ${p.atende}` : undefined} className="relative z-10"><Selo tom="neutro" className="font-semibold">{p.naoEDoMeuSetor === "acompanha" ? "Acompanhando" : "Você abriu"}</Selo></span>}
      {p.teste?.vencido ? <Selo tom="perigo" className="ml-auto font-semibold">Teste vencido</Selo> : p.prazo?.atrasado && <Selo tom="perigo" className="ml-auto font-semibold">Atrasado</Selo>}
    </div>
    <div aria-label="Último acontecimento" role="group" className="border-t border-current/15 pt-2">
      {ultima ? <Acontecimento a={ultima} destaque /> : <span className="text-helper text-fg-muted">Nenhuma atividade registrada.</span>}
    </div>
  </>;
  const restoDaAtividade = <ol aria-label="Atividade anterior" className="space-y-2">
    {outras.map(a => <li key={a.id} className="grid grid-cols-[10px_minmax(0,1fr)] gap-2.5"><span aria-hidden className="mt-1.5 size-2 rounded-full border-2 border-fg-muted/50" /><Acontecimento a={a} destaque={false} /></li>)}
  </ol>;
  return <CascoDoCartao className={`relative grid overflow-hidden transition-colors hover:bg-surface-hover/40 md:grid-cols-[264px_minmax(0,1fr)] ${p.suaVez ? "ring-2 ring-warning/60" : ""}`}
    classeDoPainel={`flex flex-col gap-2 border-b p-3 md:border-b-0 md:border-r ${painel}`} painel={painelDaSituacao} quantos={outras.length} resto={restoDaAtividade}
    direita={<div className="flex min-w-0 flex-col gap-2 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Link href={enderecoDe("chamado", { id: p.id, number: p.numero })} className="min-w-0 break-words text-label font-semibold text-fg after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] hover:text-brand hover:underline">{p.titulo}</Link>
        <span data-dica={`Última atividade em ${formatInstantDateTime(p.ultimaAtividade)}`} className="relative z-10 shrink-0"><Selo tom={tomDaAtividade} className="font-semibold">{tempoRelativo(p.ultimaAtividade, p.agora)}</Selo></span>
      </div>
      <p className="flex flex-wrap items-center gap-1.5 text-helper">
        {/* O id curto, o mesmo do endereço e da busca (25/11/2026, bug-819). */}
        {typeof p.numero === "number" && <span aria-label="Número do chamado" className="font-mono tabular-nums text-fg-muted">{idCurto("chamado", p.numero)}</span>}
        <span aria-label="Grupo e categoria" className="inline-flex items-center rounded-md border px-2 py-0.5 font-medium" style={{ color: p.corCategoria, borderColor: `color-mix(in srgb, ${p.corCategoria} 32%, transparent)`, backgroundColor: `color-mix(in srgb, ${p.corCategoria} 10%, var(--c41-surface))` }}>{p.categoria}</span>
        <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5" style={{ color: p.setor.cor, backgroundColor: `color-mix(in srgb, ${p.setor.cor} 10%, var(--c41-surface))` }}><span aria-hidden className="size-1.5 rounded-full" style={{ backgroundColor: p.setor.cor }} />{p.setor.rotulo}</span>
        {/* A origem é categoria, não situação: `Badge` neutro, no fim da linha, para não competir com a categoria (MIG-1189). */}
        {p.origem && <span data-dica={`Trazido do ${p.origem}`} className="relative z-10"><Badge variant="neutral"><span className="sr-only">Origem: </span>{p.origem}</Badge></span>}
      </p>
      {/* Os dados ocupam a largura do cartão (07/12/2026, Notion 07/12, ponto
          30): cada um cresce por igual (`flex-1`) sem ficar menor que o
          conteúdo (`min-w-max`). Juntos à esquerda, deixavam metade do cartão
          vazia na tela larga. */}
      <dl className="mt-auto flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-2 text-helper">
        <div className={DADO}>
          <dt className="text-micro text-fg-muted">Prioridade</dt>
          {/* A bandeira e o texto do ui/Prioridade, como no resto do app (05/12/2026, MEL-1083/MEL-1067). */}
          <dd><SinalDaPrioridade nivel={NIVEL_DOS_CHAMADOS[p.prioridade as Prioridade] ?? null} /></dd>
        </div>
        {p.atende && <div className={DADO}>
          <dt className="text-micro text-fg-muted">Setor que atende</dt>
          <dd className="font-semibold text-fg">{p.atende}</dd>
        </div>}
        {p.prazo && <div className={DADO}>
          <dt className="text-micro text-fg-muted">Prazo{p.prazo.pausado ? " · SLA pausado" : ""}</dt>
          <dd className="tabular-nums text-fg">{formatInstantDate(p.prazo.vence)} <span className={`font-semibold ${p.prazo.atrasado ? "text-danger" : "text-fg-secondary"}`}>· {prazoRelativo(p.prazo.vence, p.agora)}</span></dd>
        </div>}
        <div className={DADO}>
          <dt className="text-micro text-fg-muted">Aberto em</dt>
          <dd className="tabular-nums text-fg">{formatInstantDate(p.criadoEm)}</dd>
        </div>
        {p.fila && <div className={DADO}>
          <dt className="text-micro text-fg-muted">Fila</dt>
          <dd className="flex items-center gap-2 tabular-nums text-fg">Posição {p.fila.posicao} de {p.fila.total}{p.fila.reordenar && <span className="relative z-10"><MoverNaFila id={p.id} version={p.version} posicao={p.fila.posicao} total={p.fila.total} titulo={p.titulo} /></span>}</dd>
        </div>}
        {/* A Equipe por último, encostada à direita, embaixo do "há N dias" (escolha A do tema 9, MEL-1207). */}
        <div className={`${DADO} items-end text-right`}>
          <dt className="text-micro text-fg-muted">Equipe</dt>
          <dd>{p.responsaveis.length ? <span role="img" aria-label={`Responsáveis: ${nomes}`} data-dica={nomes} className="relative z-10 flex -space-x-1.5">{p.responsaveis.map(r => <AvatarImage key={r.id} src={r.foto ?? null} name={r.nome} size={22} />)}</span> : <span className="italic text-fg-muted">Sem responsável</span>}</dd>
        </div>
      </dl>
    </div>} />;
}
