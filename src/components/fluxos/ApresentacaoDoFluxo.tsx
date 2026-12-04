"use client";

import { useMemo, useState } from "react";
import { Workflow } from "lucide-react";
import { ModoApresentacao } from "@/components/shared/ModoApresentacao";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { COR_DO_EXECUTOR, ehVolta, nomeCurtoDaEtapa, rotuloDoExecutor, saidasDasEtapas, type Etapa } from "@/lib/fluxos/etapas";
import { passosDoFluxo } from "@/lib/fluxos/apresentacao";
import { DesenhoDoFluxo } from "./DesenhoDoFluxo";

type Props = {
  titulo: string;
  /** Setor e versão, para a barra do topo. */
  subtitulo: string;
  etapas: Etapa[];
  rotulosDosSetores: Record<string, string>;
  voltarHref: string;
};

/**
 * O fluxo no modo Expandir (03/12/2026, funcionalidade-1016, alternativa
 * A): o passo 1 é o desenho inteiro, grande; do 2 em diante, cada etapa (e
 * decisão) na ordem da lista — a mesma do Anterior/Próxima do
 * `PainelDaEtapa` —, acesa no desenho à esquerda e com os campos dela ao lado,
 * em letra grande. Início e Fim não viram passo: não têm o que mostrar além
 * do desenho.
 */
export function ApresentacaoDoFluxo({ titulo, subtitulo, etapas, rotulosDosSetores, voltarHref }: Props) {
  const { numeros, etapas: doPasso, passos } = useMemo(() => passosDoFluxo(etapas), [etapas]);
  const rotuloDoSetor = useMemo(() => (codigo: string) => rotulosDosSetores[codigo] ?? codigo, [rotulosDosSetores]);
  const [passo, setPasso] = useState(0);
  const etapa = passo > 0 ? doPasso[passo - 1] : null;
  // Clicar numa caixa do desenho vai ao passo dela (Início e Fim, à visão geral).
  const irPara = (id: string) => setPasso(doPasso.findIndex((e) => e.id === id) + 1);

  return (
    <ModoApresentacao titulo={titulo} tipo="Fluxo" subtitulo={subtitulo} icone={<Workflow />} passos={passos} passo={passo} aoMudarDePasso={setPasso} voltarHref={voltarHref}>
      {etapas.length === 0 ? (
        <div className="flex size-full items-center justify-center">
          <EmptyState icon={<Workflow />} title="Este fluxo ainda não tem etapas" />
        </div>
      ) : !etapa ? (
        <div className="size-full p-6">
          <DesenhoDoFluxo encaixar etapas={etapas} titulo={titulo} rotuloDoSetor={rotuloDoSetor} aoEscolher={irPara} prefixoDoId="apresentar-etapa-" />
        </div>
      ) : (
        <div className="grid size-full grid-cols-1 grid-rows-[minmax(0,1fr)] gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)]">
          {/* O desenho com a etapa acesa; no celular, só o cartão. */}
          <div className="min-h-0 max-lg:hidden">
            <DesenhoDoFluxo encaixar etapas={etapas} titulo={titulo} rotuloDoSetor={rotuloDoSetor} selecionada={etapa.id} aoEscolher={irPara} prefixoDoId="apresentar-etapa-" />
          </div>
          <CartaoDaEtapa key={etapa.id} etapa={etapa} etapas={etapas} numeros={numeros} rotuloDoSetor={rotuloDoSetor} />
        </div>
      )}
    </ModoApresentacao>
  );
}

/** Os campos da etapa em letra grande: o que o `PainelDaEtapa` mostra, para ler de longe. */
function CartaoDaEtapa({ etapa, etapas, numeros, rotuloDoSetor }: { etapa: Etapa; etapas: Etapa[]; numeros: Map<string, number>; rotuloDoSetor: (codigo: string) => string }) {
  const campos: [string, string | undefined][] = [
    ["Prazo", etapa.prazo],
    ["Entra", etapa.entra],
    ["Sai", etapa.sai],
    ["Se der erro", etapa.seDerErro],
  ];
  const preenchidos = campos.filter(([, v]) => v?.trim());
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const saidas = (saidasDasEtapas(etapas).get(etapa.id) ?? []).filter((s) => porId.has(s.para));
  const rotuloDaSaida = (tipo: string, para: string) => (tipo === "sim" ? "Sim" : tipo === "nao" ? "Não" : ehVolta(etapas, etapa.id, para) ? "Volta para" : "Depois");

  return (
    <Card as="section" aria-labelledby="apresentacao-etapa-titulo" className="flex min-h-0 flex-col gap-6 overflow-y-auto scroll-y p-6">
      <div className="flex flex-col gap-2">
        <span className="c41-rotulo">{nomeCurtoDaEtapa(etapa, numeros)} de {numeros.size}</span>
        <h2 id="apresentacao-etapa-titulo" className="text-title font-semibold leading-tight tracking-[-0.02em] text-fg">
          {etapa.titulo || "Sem nome"}
        </h2>
      </div>

      <dl className="flex flex-col gap-5">
        {etapa.executor && (
          <Campo rotulo="Quem faz">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: COR_DO_EXECUTOR[etapa.executor.tipo] }} />
              {rotuloDoExecutor(etapa.executor, rotuloDoSetor)}
            </span>
          </Campo>
        )}
        {preenchidos.map(([rotulo, valor]) => (
          <Campo key={rotulo} rotulo={rotulo}>
            <span className="whitespace-pre-line">{valor}</span>
          </Campo>
        ))}
        {saidas.map((s) => (
          <Campo key={s.tipo} rotulo={rotuloDaSaida(s.tipo, s.para)}>
            {nomeCurtoDaEtapa(porId.get(s.para)!, numeros)} · {porId.get(s.para)!.titulo}
          </Campo>
        ))}
      </dl>
      {!etapa.executor && preenchidos.length === 0 && <p className="text-section text-fg-muted">Sem quem faz, prazo, entrada ou saída escritos para esta etapa.</p>}
    </Card>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="c41-rotulo">{rotulo}</dt>
      <dd className="text-section text-fg">{children}</dd>
    </div>
  );
}
