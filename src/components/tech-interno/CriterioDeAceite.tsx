"use client";

import { Fragment, useOptimistic, useTransition } from "react";
import { CircleCheck, ListChecks, TriangleAlert } from "lucide-react";
import { Accordion } from "@/components/ui/Accordion";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { useToast } from "@/components/ui/Toast";
import { conferirCriterioTech } from "@/app/(app)/controle-interno/actions";
import { lerCriterioDeAceite, type BlocoDoCriterio, type PontoDeConferencia } from "@/lib/tech-interno/criterioDeAceite";

/** Quem conferiu o ponto e quando, já no texto da tela. */
export type MarcaDoPonto = { por: string; quando: string };
/**
 * Uma conferência que o "Conferir" do PR faz sozinho (11/11/2026): PR mergeado,
 * migration aplicada, no ar. `falta`: o que faltava nela na última
 * conferência, já com a data (03/12/2026, bug-1014).
 */
export type ConferenciaAutomatica = { chave: string; rotulo: string; marca: MarcaDoPonto | null; falta?: string | null };
type Secao = "aprovado" | "antes";
/** As marcas na tela, por "secao:posicao". */
type Marcas = Record<string, MarcaDoPonto | null>;
type Mudanca = { chave: string; marca: MarcaDoPonto | null };
const chaveDoPonto = (secao: Secao, posicao: number) => `${secao}:${posicao}`;

// Enquanto grava, o ponto aparece marcado (ou desmarcado) na hora; se o
// servidor recusar, volta sozinho ao que estava.
const SALVANDO: MarcaDoPonto = { por: "", quando: "" };

/**
 * A seção "Critério de aceite" da visualização do item (10/11/2026): os
 * rótulos (Mudança, Termos, Antes de testar, Onde testar, Observação), os
 * passos numerados e o "Aprovado quando" como lista de conferência. A marca de
 * cada ponto fica salva no item, com quem marcou — a validação costuma
 * atravessar o deploy, e quem volta ao item vê onde parou e quem conferiu o
 * quê. Quem só vê o módulo vê as marcas, sem marcar.
 *
 * Desde 11/11/2026 (funcionalidade-579) o "Antes de testar" também é lista para
 * marcar, com as conferências do "Conferir" do PR no topo — essas o Connect
 * marca sozinho, e ninguém marca à mão.
 *
 * Texto fora do formato aparece como texto simples, sem quebrar a tela.
 */
export function CriterioDeAceite({ itemId, texto, marcas, marcasDoPreparo = {}, automaticas = [], avisosDoConferir = [], podeEditar, editarHref, concluido = false }: {
  itemId: string;
  texto: string | null;
  /** As marcas do "Aprovado quando" que valem, por posição do ponto (a partir de 1). */
  marcas: Record<number, MarcaDoPonto>;
  /** As do "Antes de testar", por posição. */
  marcasDoPreparo?: Record<number, MarcaDoPonto>;
  /** O que o "Conferir" do PR confere, na ordem, com a marca da última conferência. */
  automaticas?: ConferenciaAutomatica[];
  /** A falha do GitHub e a migration citada que não está no PR, da última conferência. */
  avisosDoConferir?: string[];
  podeEditar: boolean;
  /** A edição do item, para escrever o critério que ainda não existe. */
  editarHref?: string;
  /** O item já está Concluído: o "tudo conferido" não manda concluir de novo. */
  concluido?: boolean;
}) {
  const lido = lerCriterioDeAceite(texto);
  const toast = useToast();
  const [, iniciar] = useTransition();
  const iniciais: Marcas = {
    ...Object.fromEntries(Object.entries(marcas).map(([p, m]) => [chaveDoPonto("aprovado", Number(p)), m])),
    ...Object.fromEntries(Object.entries(marcasDoPreparo).map(([p, m]) => [chaveDoPonto("antes", Number(p)), m])),
  };
  const [otimistas, aplicar] = useOptimistic<Marcas, Mudanca>(iniciais, (atuais, { chave, marca }) => ({ ...atuais, [chave]: marca }));
  const pontos = lido?.pontos ?? [];
  const conferidos = pontos.filter(p => otimistas[chaveDoPonto("aprovado", p.posicao)]).length;

  function alternar(ponto: PontoDeConferencia, marcar: boolean, secao: Secao) {
    iniciar(async () => {
      aplicar({ chave: chaveDoPonto(secao, ponto.posicao), marca: marcar ? SALVANDO : null });
      try {
        const r = await conferirCriterioTech(itemId, ponto.posicao, ponto.texto, marcar, secao);
        if ("error" in r) toast.error(r.error);
      } catch { toast.error("Não foi possível confirmar a marca. Atualize a página antes de tentar de novo."); }
    });
  }
  const preparoSolto = automaticas.length > 0 && !lido?.preparo.length;
  const props = { otimistas, podeEditar, alternar, automaticas, avisosDoConferir };

  return <section aria-labelledby="tech-criterio" className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 id="tech-criterio" className="flex items-center gap-2 text-card-title font-semibold text-fg">
        <ListChecks size={16} aria-hidden className="shrink-0 text-brand" />Critério de aceite
      </h2>
      {lido?.data && <span className="text-helper text-fg-muted">Escrito em {lido.data}</span>}
    </div>
    {!lido
      ? <div className="flex flex-col items-start gap-1.5 rounded-md border border-dashed border-border-strong px-4 py-3">
        <p className="text-ui text-fg-secondary">Este item ainda não tem critério de aceite: o que conferir e quando ele está aprovado.</p>
        {podeEditar && editarHref && <Button variant="link" className="text-ui" href={`${editarHref}#tech-criteria`}>Escrever o critério</Button>}
      </div>
      : !lido.estruturado
        ? <TextoComCodigo texto={lido.texto} />
        : <>
          {agrupar(lido.blocos, preparoSolto).map((grupo, i) => grupo.tipo === "campos"
            ? <dl key={i} className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
              {grupo.campos.map((c, j) => <Fragment key={j}>
                <dt className="text-ui font-medium text-fg-secondary sm:pt-0.5">{c.rotulo}</dt>
                {/* "Antes de testar" com algo a fazer virou lista para marcar (Preparo); aqui só o "nada". */}
                <dd className="-mt-2 min-w-0 sm:mt-0"><TextoComCodigo texto={c.texto} /></dd>
              </Fragment>)}
            </dl>
            : <Bloco key={i} bloco={grupo.bloco} {...props} />)}
          {pontos.length > 0 && conferidos === pontos.length && <p className="flex items-center gap-1.5 text-ui font-medium text-success-fg">
            <CircleCheck size={16} aria-hidden className="shrink-0" />{concluido ? "Tudo conferido." : "Tudo conferido. Para fechar o item, mude a situação para Concluído."}
          </p>}
        </>}
    {/* Sem critério, ou em texto livre: as conferências do PR aparecem mesmo assim. */}
    {preparoSolto && (!lido || !lido.estruturado) && <Bloco bloco={{ tipo: "preparo", pontos: [] }} {...props} />}
  </section>;
}

type Grupo = { tipo: "campos"; campos: Extract<BlocoDoCriterio, { tipo: "campo" }>[] } | { tipo: "bloco"; bloco: Exclude<BlocoDoCriterio, { tipo: "campo" }> };
/**
 * Rótulos seguidos viram uma lista só, alinhada; o resto fica na ordem em que
 * foi escrito. `comPreparo`: o critério não tem "Antes de testar" para marcar,
 * mas há conferências do PR — elas entram antes dos passos.
 */
function agrupar(blocos: BlocoDoCriterio[], comPreparo = false): Grupo[] {
  const grupos: Grupo[] = [];
  for (const b of blocos) {
    const ultimo = grupos.at(-1);
    if (b.tipo !== "campo") grupos.push({ tipo: "bloco", bloco: b });
    else if (ultimo?.tipo === "campos") ultimo.campos.push(b);
    else grupos.push({ tipo: "campos", campos: [b] });
  }
  if (comPreparo) {
    const antes = grupos.findIndex(g => g.tipo === "bloco" && (g.bloco.tipo === "passos" || g.bloco.tipo === "conferencia"));
    grupos.splice(antes === -1 ? grupos.length : antes, 0, { tipo: "bloco", bloco: { tipo: "preparo", pontos: [] } });
  }
  return grupos;
}

type PropsDoBloco = {
  otimistas: Marcas; podeEditar: boolean; automaticas: ConferenciaAutomatica[]; avisosDoConferir: string[];
  alternar: (ponto: PontoDeConferencia, marcar: boolean, secao: Secao) => void;
};

function Bloco({ bloco, otimistas, podeEditar, alternar, automaticas, avisosDoConferir }: PropsDoBloco & { bloco: Exclude<BlocoDoCriterio, { tipo: "campo" }> }) {
  if (bloco.tipo === "preparo") return <Preparo pontos={bloco.pontos} otimistas={otimistas} podeEditar={podeEditar} alternar={alternar} automaticas={automaticas} avisosDoConferir={avisosDoConferir} />;
  if (bloco.tipo === "texto") return <TextoComCodigo texto={bloco.texto} />;
  if (bloco.tipo === "contexto") return <Accordion titulo={<span className="text-ui font-medium text-fg-secondary">Contexto anterior</span>} classeDoConteudo="pt-2">
    <TextoComCodigo texto={bloco.texto} apoio />
  </Accordion>;
  if (bloco.tipo === "passos") return <div className="flex flex-col gap-2">
    <h3 className="text-ui font-semibold text-fg-secondary">Passos</h3>
    <ol className="flex flex-col gap-2.5">
      {bloco.itens.map((passo, i) => <li key={i} className="flex gap-3">
        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-helper font-semibold tabular-nums text-fg-secondary">{i + 1}</span>
        <div className="min-w-0 flex-1 pt-0.5"><TextoComCodigo texto={passo} /></div>
      </li>)}
    </ol>
  </div>;
  const conferidos = bloco.pontos.filter(p => otimistas[chaveDoPonto("aprovado", p.posicao)]).length;
  const idDoTitulo = `tech-aprovado-${bloco.pontos[0].posicao}`;
  return <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 id={idDoTitulo} className="text-ui font-semibold text-fg-secondary">Aprovado quando</h3>
      <span className="text-helper tabular-nums text-fg-muted" aria-live="polite">{conferidos} de {bloco.pontos.length} conferido{bloco.pontos.length === 1 ? "" : "s"}</span>
    </div>
    <ul aria-labelledby={idDoTitulo} className="flex flex-col divide-y divide-border overflow-hidden rounded-md border border-border">
      {bloco.pontos.map(ponto => <PontoParaMarcar key={ponto.posicao} secao="aprovado" ponto={ponto} otimistas={otimistas} podeEditar={podeEditar} alternar={alternar} />)}
    </ul>
  </div>;
}

/** Um ponto com a caixa de marcar e, marcado, quem marcou e quando. */
function PontoParaMarcar({ secao, ponto, otimistas, podeEditar, alternar }: Pick<PropsDoBloco, "otimistas" | "podeEditar" | "alternar"> & { secao: Secao; ponto: PontoDeConferencia }) {
  const marca = otimistas[chaveDoPonto(secao, ponto.posicao)] ?? null;
  const id = secao === "aprovado" ? `tech-ponto-${ponto.posicao}` : `tech-preparo-${ponto.posicao}`;
  const salvando = marca === SALVANDO;
  // O nome do ponto é o texto dele; quem conferiu vai como descrição.
  return <li className={`flex gap-3 px-3 py-2.5 ${podeEditar ? "hover:bg-surface-hover" : ""} ${marca ? "bg-success/5" : ""}`.trim()}>
    <span className="flex h-6 shrink-0 items-center">
      <Checkbox id={id} checked={!!marca} disabled={!podeEditar} aria-labelledby={secao === "antes" ? `${id}-texto` : undefined}
        aria-describedby={marca ? `${id}-quem` : undefined} onChange={e => alternar(ponto, e.currentTarget.checked, secao)} />
    </span>
    <div className="min-w-0 flex-1">
      {/* O ponto do "Antes de testar" pode trazer o comando a rodar (bloco de código), que não cabe num <label>. */}
      {secao === "antes"
        ? <div id={`${id}-texto`}><TextoComCodigo texto={ponto.texto} /></div>
        : <label htmlFor={id} className={`block whitespace-pre-wrap break-words text-body text-fg [overflow-wrap:anywhere] ${podeEditar ? "cursor-pointer" : ""}`.trim()}>{ponto.texto}</label>}
      {marca && <p id={`${id}-quem`} className="mt-0.5 text-helper text-fg-muted">{salvando ? "Salvando…" : `${secao === "antes" ? "Feito" : "Conferido"} por ${marca.por} em ${marca.quando}`}</p>}
    </div>
  </li>;
}

/**
 * O "Antes de testar" (11/11/2026, funcionalidade-579): no topo, o que o
 * "Conferir" do PR confere sozinho (a caixa é só leitura); embaixo, os pontos
 * escritos no critério, para a pessoa marcar. Com algo por fazer, a seção fica
 * em destaque de atenção — não pode passar batida.
 */
function Preparo({ pontos, otimistas, podeEditar, alternar, automaticas, avisosDoConferir }: PropsDoBloco & { pontos: PontoDeConferencia[] }) {
  const total = automaticas.length + pontos.length;
  const feitos = automaticas.filter(a => a.marca).length + pontos.filter(p => otimistas[chaveDoPonto("antes", p.posicao)]).length;
  const pendente = feitos < total;
  const contagem = <span className="text-helper tabular-nums text-fg-muted" aria-live="polite">{feitos} de {total} feito{total === 1 ? "" : "s"}</span>;
  const linhas = <>
      {automaticas.map(a => {
        const id = `tech-auto-${a.chave}`;
        return <li key={a.chave} className={`flex gap-3 px-3 py-2.5 ${a.marca ? "bg-success/5" : "bg-warning/5"}`}>
          <span className="flex h-6 shrink-0 items-center">
            <Checkbox id={id} checked={!!a.marca} disabled aria-describedby={`${id}-quem`} />
          </span>
          <div className="min-w-0 flex-1">
            <label htmlFor={id} className="block break-words text-body text-fg [overflow-wrap:anywhere]">{a.rotulo}</label>
            <p id={`${id}-quem`} className="mt-0.5 text-helper text-fg-muted">
              {a.marca ? `Conferido pelo Connect em ${a.marca.quando}, a pedido de ${a.marca.por}` : a.falta ?? "O Connect confere sozinho: use o Conferir, junto ao PR."}
            </p>
          </div>
        </li>;
      })}
      {pontos.map(ponto => <PontoParaMarcar key={ponto.posicao} secao="antes" ponto={ponto} otimistas={otimistas} podeEditar={podeEditar} alternar={alternar} />)}
  </>;
  // Fora da lista, para aparecer também com a seção recolhida (bug-1014).
  const avisos = avisosDoConferir.map(texto => <Aviso key={texto} tom="atencao" icone={<TriangleAlert size={14} aria-hidden />}>{texto}</Aviso>);
  // Tudo feito (25/11/2026, melhoria-826): a seção recolhe numa linha com a
  // contagem e abre num clique. Desmarcar um ponto lá dentro a devolve aberta,
  // em destaque de atenção.
  if (!pendente) return <div className="flex flex-col gap-2">
    <Accordion className="rounded-md border border-border" classeDoCabecalho="w-full px-3 py-2.5" classeDoConteudo="border-t border-border"
      titulo={<span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
        <span className="flex items-center gap-1.5 text-ui font-semibold text-fg-secondary"><CircleCheck size={14} aria-hidden className="shrink-0 text-success-fg" />Antes de testar</span>
        {contagem}
      </span>}>
      <ul aria-label="Antes de testar" className="flex flex-col divide-y divide-border">{linhas}</ul>
    </Accordion>
    {avisos}
  </div>;
  return <div className="flex flex-col gap-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 id="tech-antes-de-testar" className="flex items-center gap-1.5 text-ui font-semibold text-fg-secondary">
        <TriangleAlert size={14} aria-hidden className="shrink-0 text-warning-fg" />Antes de testar
      </h3>
      {contagem}
    </div>
    <ul aria-labelledby="tech-antes-de-testar" className="flex flex-col divide-y divide-warning/20 overflow-hidden rounded-md border border-warning/30">
      {linhas}
    </ul>
    {avisos}
  </div>;
}

/** "- item" (ou "• item") na margem: vira item de lista, sem o marcador. */
const MARCADOR_NA_MARGEM = /^ ?[-•*–]\s+(.*)$/;

/**
 * O texto de um campo, de um passo ou de um parágrafo, com as quebras de linha
 * de quem escreveu. Linhas recuadas (o comando a rodar) saem em bloco de código,
 * e as linhas com "- " na margem saem em lista (10/11/2026: no "Antes de testar"
 * apareciam com o hífen, como texto corrido).
 */
function TextoComCodigo({ texto, apoio = false }: { texto: string; apoio?: boolean }) {
  const partes: { tipo: "codigo" | "lista" | "texto"; linhas: string[] }[] = [];
  for (const linha of texto.split("\n")) {
    const item = MARCADOR_NA_MARGEM.exec(linha);
    const tipo = /^( {2,}|\t)\S/.test(linha) ? "codigo" : item ? "lista" : "texto", ultima = partes.at(-1);
    const conteudo = item ? item[1] : linha;
    if (ultima && ultima.tipo === tipo) ultima.linhas.push(conteudo);
    else partes.push({ tipo, linhas: [conteudo] });
  }
  const classe = apoio ? "text-ui text-fg-secondary" : "text-body text-fg";
  return <div className="flex min-w-0 flex-col gap-1.5">
    {partes.map((p, i) => p.tipo === "codigo"
      ? <pre key={i} className="overflow-x-auto rounded-md bg-surface-2 px-3 py-2 font-mono text-ui text-fg"><code>{recuar(p.linhas).join("\n")}</code></pre>
      : p.tipo === "lista"
        ? <ul key={i} className={`flex list-disc flex-col gap-1 pl-5 marker:text-fg-muted ${classe}`}>
          {p.linhas.map((l, j) => <li key={j} className="break-words [overflow-wrap:anywhere]">{l}</li>)}
        </ul>
        : <p key={i} className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${classe}`}>{p.linhas.join("\n")}</p>)}
  </div>;
}

/** Tira o recuo comum das linhas de código. */
function recuar(linhas: string[]) {
  const menor = Math.min(...linhas.filter(l => l.trim()).map(l => /^\s*/.exec(l)![0].length));
  return linhas.map(l => l.slice(Number.isFinite(menor) ? menor : 0));
}
