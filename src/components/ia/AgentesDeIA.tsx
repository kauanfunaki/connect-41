"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Selo, tomDaVariante } from "@/components/ui/Selo";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { Ceci } from "@/components/ia/Ceci";
import { PainelDoAgente } from "@/components/ia/PainelDoAgente";
import { definirAgenteLigado } from "@/app/(app)/ceci/actions";
import { SAUDE_LABEL, SAUDE_VARIANTE, fracaoDoTeto, moeda, resumoDoGasto } from "@/lib/ia/tela";
import type { LinhaDeAgente } from "@/lib/ia/data";
import type { SaudeDoAgente } from "@/lib/ia/execucao";

// A aba Agentes (era `/admin/ia`; na tela Ceci desde 08/12/2026, tema 18B,
// MEL-1194), alternativa A dos Ajustes Gerais (2) (04/12/2026, MEL-1064): a
// Ceci de cada setor num cartão com rosto, o que ela responde e o interruptor;
// as outras utilizações de IA numa lista por setor.
//
// `podeAjustar` (Administrador e Super Admin, como as actions): sem ele, o
// interruptor fica travado na situação de agora e o "Configurar" vira "Ver",
// que abre o painel sem o formulário.

/** Sem cor de setor (a Ajuda do Connect, o grupo "Geral"): o azul 41. */
const COR_SEM_SETOR = "var(--c41-brand)";

/**
 * Ligado e desligado sem abrir o painel: muda na hora, trava o interruptor
 * enquanto grava e volta se a gravação falhar (com o erro num aviso).
 *
 * Acompanha o servidor: quando o "Salvar" do painel muda o ligado, a linha que
 * chega depois do `revalidatePath` vence o que estava na tela.
 */
function useLigadoDoAgente(linha: LinhaDeAgente) {
  const [ligado, setLigado] = useState(linha.enabled);
  const [doServidor, setDoServidor] = useState(linha.enabled);
  if (doServidor !== linha.enabled) {
    setDoServidor(linha.enabled);
    setLigado(linha.enabled);
  }
  const [gravando, iniciar] = useTransition();
  const toast = useToast();

  function trocar(novo: boolean) {
    setLigado(novo);
    iniciar(async () => {
      const r = await definirAgenteLigado(linha.def.code, novo);
      if (r && "error" in r) {
        setLigado(!novo);
        toast.error(r.error);
      }
    });
  }
  return { ligado, gravando, trocar };
}

/**
 * A situação no selo: só quando pede atenção. "Em dia" não aparece, e o
 * "Desligado" de antes de gravar também não — enquanto a troca grava, a
 * situação que veio do servidor é a velha.
 */
function seloDaSituacao(saude: SaudeDoAgente, ligado: boolean, mostrarDesligado: boolean) {
  if (!ligado) return mostrarDesligado ? <Selo tom="neutro">{SAUDE_LABEL.desligado}</Selo> : null;
  if (saude === "ok" || saude === "desligado") return null;
  return <Selo tom={tomDaVariante(SAUDE_VARIANTE[saude])}>{SAUDE_LABEL[saude]}</Selo>;
}

/** Quanto do teto já foi: azul, âmbar perto do teto e vermelho no teto. O número vai em texto ao lado. */
function BarraDoTeto({ linha, className = "" }: { linha: LinhaDeAgente; className?: string }) {
  const fracao = fracaoDoTeto(linha.gasto, linha.tetoMensalCentavos, linha.tetoMensalChamadas);
  const cor = linha.saude === "no_teto" ? "bg-danger" : linha.saude === "perto_do_teto" ? "bg-warning" : "bg-brand";
  return (
    <span aria-hidden className={`block h-1.5 overflow-hidden rounded-full bg-surface-hover ${className}`.trim()}>
      <span className={`block h-full rounded-full ${cor}`} style={{ width: `${Math.round(fracao * 100)}%` }} />
    </span>
  );
}

function teto(linha: LinhaDeAgente): string {
  return `${moeda(linha.tetoMensalCentavos)} · ${linha.tetoMensalChamadas} chamadas`;
}

/** Um dos três números do cartão: o valor grande e o que ele é embaixo. */
function Numero({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    <div className="min-w-0">
      <p className="font-display text-fs-7 font-semibold leading-tight tabular-nums text-fg">{valor}</p>
      <p className="text-fs-1 text-fg-muted">{rotulo}</p>
    </div>
  );
}

type CartaoProps = {
  linha: LinhaDeAgente;
  /** "Fiscal", "BPO", "Ajuda do Connect". */
  nome: string;
  /** O que ela responde, numa linha. */
  oQueResponde: string;
  /** A cor do setor; sem setor, o azul 41. */
  cor?: string;
  /** Perguntas em 30 dias; `null` quando o painel do chat não está disponível. */
  perguntas: number | null;
  /** "84%" ou "—". */
  util: string;
  podeAjustar?: boolean;
};

/**
 * O cartão da Ceci de um setor: o rosto num quadrado na cor do setor, o nome
 * curto, o que ela responde e o interruptor; embaixo, perguntas em 30 dias,
 * "acharam útil" e o gasto do mês, e a barra do teto com o "Configurar".
 * Desligada, o cartão apaga e a última linha diz onde ela some.
 */
export function CartaoDoAgenteDoChat({ linha, nome, oQueResponde, cor, perguntas, util, podeAjustar = true }: CartaoProps) {
  const { ligado, gravando, trocar } = useLigadoDoAgente(linha);
  const [aberto, setAberto] = useState(false);
  const corDoSetor = cor ?? COR_SEM_SETOR;
  const fracao = fracaoDoTeto(linha.gasto, linha.tetoMensalCentavos, linha.tetoMensalChamadas);
  const apagado = ligado ? "" : "opacity-60";

  return (
    <Card as="section" aria-label={`Ceci · ${nome}`} className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <span
          className={`grid size-11 flex-shrink-0 place-items-center rounded-md border ${apagado}`.trim()}
          style={{
            backgroundColor: `color-mix(in srgb, ${corDoSetor} 13%, var(--c41-surface))`,
            borderColor: `color-mix(in srgb, ${corDoSetor} 32%, transparent)`,
          }}
        >
          <Ceci tamanho={30} />
        </span>
        <div className={`min-w-0 flex-1 ${apagado}`.trim()}>
          <h3 className="flex flex-wrap items-center gap-1.5 text-label font-semibold text-fg">
            <span className="min-w-0 truncate" title={nome}>
              {nome}
            </span>
            {seloDaSituacao(linha.saude, ligado, false)}
          </h3>
          <p className="mt-0.5 text-ui text-fg-secondary">{oQueResponde}</p>
        </div>
        <Switch checked={ligado} onCheckedChange={trocar} disabled={gravando || !podeAjustar} aria-label={`Ceci · ${nome} no chat`} />
      </div>

      <div className={`grid grid-cols-3 gap-2 border-y border-border-soft py-2.5 ${apagado}`.trim()}>
        <Numero valor={perguntas ? String(perguntas) : "—"} rotulo="perguntas em 30 dias" />
        <Numero valor={util} rotulo="acharam útil" />
        <Numero valor={linha.gasto.chamadas > 0 ? moeda(linha.gasto.centavos) : "—"} rotulo="gasto no mês" />
      </div>

      <div className="flex items-center gap-2.5 text-fs-2 text-fg-muted">
        {ligado ? (
          <>
            <BarraDoTeto linha={linha} className="min-w-0 flex-1" />
            <span className="whitespace-nowrap tabular-nums" title={`Teto: ${teto(linha)}`}>
              {Math.round(fracao * 100)}% do teto
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1">
            Desligada: não aparece no chat{linha.def.sectorCode ? ` do ${nome}` : ""}
          </span>
        )}
        <Button variant="link" className="text-fs-2" onClick={() => setAberto(true)}>
          {podeAjustar ? "Configurar" : "Ver"}
        </Button>
      </div>

      <PainelDoAgente linha={linha} aberto={aberto} aoFechar={() => setAberto(false)} podeAjustar={podeAjustar} />
    </Card>
  );
}

export type GrupoDeOutras = { setor: string; linhas: { linha: LinhaDeAgente; cor?: string }[] };

/**
 * As outras utilizações de IA (funções dentro das telas, fora do chat) numa
 * lista agrupada por setor: metade da altura da grade de cartões de antes.
 */
export function ListaDeOutrasUtilizacoes({ grupos, podeAjustar = true }: { grupos: GrupoDeOutras[]; podeAjustar?: boolean }) {
  return (
    <Card className="overflow-hidden">
      {grupos.map((g) => (
        <div key={g.setor}>
          <p className="c41-rotulo px-4 pb-1.5 pt-3">{g.setor}</p>
          <ul>
            {g.linhas.map(({ linha, cor }) => (
              <LinhaDeOutraUtilizacao key={linha.def.code} linha={linha} cor={cor} podeAjustar={podeAjustar} />
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}

/**
 * Uma linha: bolinha do setor, nome e situação; o gasto em texto, a barra do
 * teto, o interruptor e o "Configurar". No celular o nome ocupa a primeira
 * linha e o resto desce para a segunda.
 *
 * Pente fino de 05/12/2026 (BUG-1078): no celular o nome quebra em vez de
 * cortar (a dica do `title` não abre no toque, e dois agentes ficavam com o
 * mesmo "Leitura de comprovante d…"); do `sm` para cima, o gasto cedeu
 * espaço ao nome.
 */
function LinhaDeOutraUtilizacao({ linha, cor, podeAjustar }: { linha: LinhaDeAgente; cor?: string; podeAjustar: boolean }) {
  const { ligado, gravando, trocar } = useLigadoDoAgente(linha);
  const [aberto, setAberto] = useState(false);

  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-border-soft px-4 py-2.5 text-ui">
      <span className="flex min-w-0 basis-full items-center gap-2 font-medium text-fg sm:basis-0 sm:flex-1">
        {cor && <span aria-hidden className="size-2 flex-shrink-0 rounded-full" style={{ background: cor }} />}
        <span className="min-w-0 break-words sm:truncate" title={linha.def.label}>
          {linha.def.label}
        </span>
        <span className="flex-shrink-0">{seloDaSituacao(linha.saude, ligado, true)}</span>
      </span>
      <span className="min-w-0 flex-1 text-fs-2 tabular-nums text-fg-secondary sm:w-44 sm:flex-none sm:text-right">
        {resumoDoGasto(linha.gasto)}
      </span>
      <span className="w-20 sm:w-28" title={`Teto: ${teto(linha)}`}>
        <BarraDoTeto linha={linha} />
      </span>
      <Switch size="sm" checked={ligado} onCheckedChange={trocar} disabled={gravando || !podeAjustar} aria-label={linha.def.label} />
      <Button variant="link" className="text-fs-2" onClick={() => setAberto(true)}>
        {podeAjustar ? "Configurar" : "Ver"}
      </Button>
      <PainelDoAgente linha={linha} aberto={aberto} aoFechar={() => setAberto(false)} podeAjustar={podeAjustar} />
    </li>
  );
}
