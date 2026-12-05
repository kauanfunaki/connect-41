import Link from "next/link";
import { AlarmClock, ArrowRightLeft, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Contador } from "@/components/ui/Contador";
import { Selo, COR_DO_TOM, type TomDoSelo } from "@/components/ui/Selo";
import { Cartao, CartoesNoCelular, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { SEM_ASSUNTO } from "@/lib/handoffs";
import { Prioridade } from "@/components/ui/Prioridade";
import type { NivelDePrioridade } from "@/lib/prioridade";

// As peças do Início desenhadas em 02/12/2026 (MEL-946, Ajustes Gerais 2A):
// "Meu dia" e "Transferências" em tabelinha (escolha B do tema A), o "Ver
// todas" com a contagem e as fichas do cabeçalho (escolha A do tema B).

/** Quantas linhas cada bloco de baixo do Início mostra antes do "Ver todas". */
export const LINHAS_DO_BLOCO = 5;

type Setor = { rotulo: string; cor: string };
type SeloDaLinha = { rotulo: string; tom: TomDoSelo };

export type LinhaDoMeuDiaNaTela = {
  chave: string;
  href: string;
  titulo: string;
  setor: Setor;
  etapa: { nome: string; cor: string | null };
  /** null = sem prazo. */
  prazo: SeloDaLinha | null;
};

function SetorComCor({ setor }: { setor: Setor }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-fg-secondary">
      <span className="size-1.5 flex-shrink-0 rounded-full" style={{ background: setor.cor }} aria-hidden />
      {setor.rotulo}
    </span>
  );
}

// A etapa num selo claro com a bolinha na cor da coluna do quadro (o desenho
// aprovado); quem não é card não tem cor de coluna.
function SeloDaEtapa({ etapa }: { etapa: LinhaDoMeuDiaNaTela["etapa"] }) {
  return (
    <Selo cor="bg-surface text-fg-secondary border-border" className="gap-1.5">
      {etapa.cor && <span className="size-1.5 flex-shrink-0 rounded-full" style={{ background: etapa.cor }} aria-hidden />}
      {etapa.nome}
    </Selo>
  );
}

function SeloDoPrazo({ prazo }: { prazo: SeloDaLinha | null }) {
  return prazo ? <Selo tom={prazo.tom}>{prazo.rotulo}</Selo> : <span className="text-helper text-fg-muted whitespace-nowrap">Sem prazo</span>;
}

// As células com o respiro lateral das outras tabelas padrão (`px-4`, 05/12/2026,
// BUG-1076): sem ele, o setor encostava no selo da etapa e o "Chegou" no
// traço do cabeçalho, no computador de 1366px.
export function TabelaDoMeuDia({ linhas }: { linhas: LinhaDoMeuDiaNaTela[] }) {
  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full">
          <thead>
            <tr>
              <th className="px-4">Tarefa</th>
              <th className="px-4">Setor</th>
              <th className="px-4">Etapa</th>
              <th className="px-4">Prazo</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.chave} className="border-b border-border-soft">
                <td className="px-4">
                  <Link href={l.href} className="font-medium text-fg hover:text-brand transition-colors break-words">
                    {l.titulo}
                  </Link>
                </td>
                <td className="px-4">
                  <SetorComCor setor={l.setor} />
                </td>
                <td className="px-4">
                  <SeloDaEtapa etapa={l.etapa} />
                </td>
                <td className="px-4">
                  <SeloDoPrazo prazo={l.prazo} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
      <CartoesNoCelular>
        {linhas.map((l) => (
          <Cartao key={l.chave}>
            <TopoDoCartao
              nome={
                <Link href={l.href} className="hover:text-brand transition-colors">
                  {l.titulo}
                </Link>
              }
            />
            <PeDoCartao>
              <SetorComCor setor={l.setor} />
              <SeloDaEtapa etapa={l.etapa} />
              <span className="ml-auto">
                <SeloDoPrazo prazo={l.prazo} />
              </span>
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>
    </>
  );
}

export type LinhaDaTransferenciaNaTela = {
  id: string;
  href: string;
  assunto: string | null;
  /** Só Alta e Urgente, na bandeira (`ui/Prioridade`, MEL-1067). */
  prioridade: NivelDePrioridade | null;
  de: string;
  para: string[];
  /** A situação da parte do seu setor: Nova, Resolvendo ou Devolvida. */
  situacao: SeloDaLinha;
  chegou: string;
};

function Assunto({ l }: { l: LinhaDaTransferenciaNaTela }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
      <span className={l.assunto ? "font-medium text-fg" : "text-fg-muted"}>{l.assunto ?? SEM_ASSUNTO}</span>
      {l.prioridade && <Prioridade nivel={l.prioridade} />}
    </span>
  );
}

/** "BPO → Fiscal +2": o primeiro destino e quantos mais. */
function rota(l: LinhaDaTransferenciaNaTela): string {
  const [primeiro, ...outros] = l.para;
  return `${l.de} → ${primeiro ?? "—"}${outros.length ? ` +${outros.length}` : ""}`;
}

export function TabelaDasTransferencias({ linhas }: { linhas: LinhaDaTransferenciaNaTela[] }) {
  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full">
          <thead>
            <tr>
              <th className="px-4">Assunto</th>
              <th className="px-4">De → para</th>
              <th className="px-4">Situação</th>
              <th className="px-4">Chegou</th>
              <th className="px-4">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className="border-b border-border-soft">
                <td className="px-4">
                  <Assunto l={l} />
                </td>
                <td className="px-4 whitespace-nowrap text-fg-secondary" title={[l.de, ...l.para].join(" → ")}>
                  {rota(l)}
                </td>
                <td className="px-4">
                  <Selo tom={l.situacao.tom}>{l.situacao.rotulo}</Selo>
                </td>
                <td className="px-4 whitespace-nowrap text-fg-muted">{l.chegou}</td>
                <td className="px-4">
                  <Button href={l.href} variant="secondary" size="xs">
                    Abrir
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
      <CartoesNoCelular>
        {linhas.map((l) => (
          <Cartao key={l.id}>
            <TopoDoCartao nome={<Assunto l={l} />} valor={<Selo tom={l.situacao.tom}>{l.situacao.rotulo}</Selo>} />
            <InfoDoCartao className="mt-1">
              {rota(l)} · {l.chegou}
            </InfoDoCartao>
            <PeDoCartao>
              <Button href={l.href} variant="secondary" size="xs" className="ml-auto">
                Abrir
              </Button>
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>
    </>
  );
}

/** O pé do bloco quando há mais do que as linhas mostradas: o "Ver todas" com o total. */
export function VerTodas({ href, total, rotulo = "Ver todas" }: { href: string; total: number; rotulo?: string }) {
  return (
    <div className="mt-3 flex justify-end border-t border-border pt-3">
      <Button href={href} variant="secondary" size="xs">
        {rotulo} <Contador valor={total} pequeno teto={Number.MAX_SAFE_INTEGER} />
      </Button>
    </div>
  );
}

export type TipoDaFicha = "atrasadas" | "hoje" | "transferencias";

const FICHA: Record<TipoDaFicha, { tom: TomDoSelo; icone: React.ReactNode; um: string; varios: string }> = {
  atrasadas: { tom: "perigo", icone: <AlarmClock size={14} />, um: "atrasada", varios: "atrasadas" },
  hoje: { tom: "atencao", icone: <CalendarClock size={14} />, um: "vence hoje", varios: "vencem hoje" },
  transferencias: { tom: "marca", icone: <ArrowRightLeft size={14} />, um: "transferência para o setor", varios: "transferências para o setor" },
};

/**
 * Uma ficha do cabeçalho do Início (02/12/2026): o número e o que ele é, na cor
 * do tipo (as do Selo), levando ao recorte.
 */
export function FichaDePendencia({ tipo, valor, href }: { tipo: TipoDaFicha; valor: number; href: string }) {
  const f = FICHA[tipo];
  return (
    <Link
      href={href}
      className={`inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-ui font-semibold transition-colors hover:border-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${COR_DO_TOM[f.tom]}`}
    >
      {f.icone}
      <span className="font-display text-fs-5 font-bold tabular-nums">{valor}</span>
      {valor === 1 ? f.um : f.varios}
    </Link>
  );
}
