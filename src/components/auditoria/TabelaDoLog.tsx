"use client";

import { Fragment, useState } from "react";
import { KeyRound, PanelRight } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Selo } from "@/components/ui/Selo";
import { SlideOver } from "@/components/ui/SlideOver";
import {
  CabecalhoDeAcoes,
  Cartao,
  CartoesNoCelular,
  COLUNA_PELO_CONTEUDO,
  InfoDoCartao,
  PeDoCartao,
  TabelaNoDesktop,
  TextoDaCelula,
} from "@/components/shared/ListaResponsiva";
import { ROTULO_DO_MOMENTO, type MomentoDoAcesso } from "@/lib/auditoria/acessos";
import type { LinhaDoLog } from "@/lib/auditoria/linhaDoLog";
import { DetalheDoEvento, fraseEmTexto } from "./DetalheDoEvento";

// A Auditoria em formato de log (06/12/2026, MEL-1112), em abas desde
// 08/12/2026 (Notion 07/12, pontos 13 e 24, tema 3A): cada aba com as colunas
// que importam para ela.
//
// - Atividade (e Exclusões): Quando, Pessoa com o avatar e "O que fez" com o
//   selo do tipo. IP e navegador saíram da tabela — cortavam o Quando e a
//   Pessoa (ponto 24) — e ficam no detalhe ao lado.
// - Acessos: Quando, Pessoa, Acesso (Entrou, Saiu ou Recusada), IP e Navegador.
//   O local aproximado não entrou: o Connect não grava a localização do IP.
//
// A linha inteira abre o detalhe no painel ao lado. O dia numa faixa entre os
// grupos. No celular, cartões.

export type FormatoDaTabela = "atividade" | "acessos";

const TOM_DO_MOMENTO: Record<MomentoDoAcesso, "sucesso" | "neutro" | "perigo"> = {
  entrou: "sucesso",
  saiu: "neutro",
  recusada: "perigo",
};

/** O tipo do evento: o selo com o ponto na cor do tipo. */
function SeloDoTipo({ tipo }: { tipo: LinhaDoLog["tipo"] }) {
  return (
    <Badge variant="neutral" className="gap-1.5">
      <span aria-hidden className="size-1.5 rounded-full flex-shrink-0" style={{ background: tipo.cor }} />
      {tipo.rotulo}
    </Badge>
  );
}

function NomeDaPessoa({ l }: { l: LinhaDoLog }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <AvatarImage src={l.pessoa.foto} name={l.pessoa.nome} size={20} bordered={false} />
      <TextoDaCelula largura="max-w-48">
        {l.pessoa.nome}
        {l.pessoa.nota && l.pessoa.nota !== "portal" && <span className="text-fg-muted"> ({l.pessoa.nota})</span>}
      </TextoDaCelula>
    </span>
  );
}

/** "O que fez": a frase, cortada com a dica, e o selo do tipo; a recusada ganha o selo dela. */
function OQueFez({ l }: { l: LinhaDoLog }) {
  const texto = fraseEmTexto(l.frase);
  return (
    <span className="flex items-center gap-2 min-w-0">
      <TextoDaCelula largura="min-w-0 max-w-full" className="text-fg" title={texto}>
        {l.viaToken && <KeyRound size={12} aria-label="Por token" className="inline mr-1 -mt-0.5 text-fg-muted" />}
        {texto}
      </TextoDaCelula>
      <SeloDoTipo tipo={l.tipo} />
      {l.resultado === false && <Selo tom="perigo">Recusada</Selo>}
    </span>
  );
}

/** A coluna Acesso: Entrou, Saiu ou Recusada; o resto dos eventos de acesso, a frase. */
function Acesso({ l }: { l: LinhaDoLog }) {
  if (l.acesso)
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <Selo tom={TOM_DO_MOMENTO[l.acesso]}>{ROTULO_DO_MOMENTO[l.acesso]}</Selo>
        {l.pessoa.nota === "portal" && <span className="text-fs-2 text-fg-muted">no portal</span>}
      </span>
    );
  const texto = fraseEmTexto(l.frase);
  return (
    <TextoDaCelula largura="max-w-72" className="text-fg-secondary" title={texto}>
      {texto}
    </TextoDaCelula>
  );
}

/**
 * A coluna que fica com a largura que sobra e corta o texto (com a dica), em
 * vez de empurrar a tabela para fora do casco: `max-w-0` faz a célula não pedir
 * largura pelo conteúdo. O mínimo legível vem da tabela: abaixo dele, a tabela
 * rola dentro do casco, como as outras.
 */
const COLUNA_QUE_CEDE = "w-full max-w-0";

/** Os dias com o rótulo da faixa ("Hoje, sexta 5/12 · 142 eventos"), na ordem das linhas. */
function porDia(linhas: LinhaDoLog[]): { dia: string; linhas: LinhaDoLog[] }[] {
  const grupos: { dia: string; linhas: LinhaDoLog[] }[] = [];
  for (const l of linhas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === l.dia) ultimo.linhas.push(l);
    else grupos.push({ dia: l.dia, linhas: [l] });
  }
  return grupos;
}

export function TabelaDoLog({
  linhas,
  rotuloDoDia,
  formato = "atividade",
}: {
  linhas: LinhaDoLog[];
  rotuloDoDia: Record<string, string>;
  formato?: FormatoDaTabela;
}) {
  const [aberta, setAberta] = useState<string | null>(null);
  const linhaAberta = linhas.find((l) => l.id === aberta) ?? null;
  const grupos = porDia(linhas);
  const acessos = formato === "acessos";
  const colunas = acessos ? 6 : 4;

  return (
    <>
      <TabelaNoDesktop padrao>
        <table className={`w-full ${acessos ? "min-w-200" : "min-w-160"} text-ui`}>
          <thead>
            <tr>
              <th className={COLUNA_PELO_CONTEUDO}>Quando</th>
              {acessos ? (
                <>
                  <th className={COLUNA_PELO_CONTEUDO}>Pessoa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Acesso</th>
                  <th className={COLUNA_PELO_CONTEUDO}>IP</th>
                  {/* O navegador cede: é o texto mais longo da linha. */}
                  <th className={COLUNA_QUE_CEDE}>Navegador</th>
                </>
              ) : (
                <>
                  <th className={COLUNA_PELO_CONTEUDO}>Pessoa</th>
                  <th className={COLUNA_QUE_CEDE}>O que fez</th>
                </>
              )}
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.dia}>
                {/* A linha do dia mantém as colunas (regra `linha-na-largura-toda`):
                    o dia na primeira célula e as outras vazias. O rótulo tem
                    largura zero e transborda por cima das células vazias, para
                    não alargar a coluna Quando ("Quarta, 31 de dezembro de 2025"). */}
                <tr className="bg-surface-2">
                  <th scope="rowgroup" className="c41-a-esquerda px-3 py-1.5 text-fs-2 font-semibold text-fg">
                    <span className="block w-0 whitespace-nowrap">{rotuloDoDia[g.dia] ?? g.dia}</span>
                  </th>
                  {Array.from({ length: colunas - 1 }, (_, i) => (
                    <td key={i} className="py-1.5!" />
                  ))}
                </tr>
                {g.linhas.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setAberta(l.id)}
                    data-aberta={aberta === l.id ? "" : undefined}
                    className={`cursor-pointer transition-colors ${aberta === l.id ? "bg-brand-subtle" : "hover:bg-surface-hover"}`}
                  >
                    {/* A recusada ganha o fio vermelho à esquerda, além do selo. */}
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary ${l.resultado === false ? "border-l-4 border-l-danger" : ""}`}>{l.hora}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <NomeDaPessoa l={l} />
                    </td>
                    {acessos ? (
                      <>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Acesso l={l} />
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <TextoDaCelula largura="max-w-36" className="tabular-nums text-fg-secondary">
                            {l.ip ?? "—"}
                          </TextoDaCelula>
                        </td>
                        <td className={COLUNA_QUE_CEDE}>
                          <TextoDaCelula largura="max-w-full" className="text-fg-secondary" title={l.navegadorCompleto ?? undefined}>
                            {l.navegador ?? "—"}
                          </TextoDaCelula>
                        </td>
                      </>
                    ) : (
                      <td className={COLUNA_QUE_CEDE}>
                        <OQueFez l={l} />
                      </td>
                    )}
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <IconButton
                        size="sm"
                        aria-label="Ver o detalhe do evento"
                        title="Ver o detalhe"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAberta(l.id);
                        }}
                      >
                        <PanelRight size={15} />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>

      <CartoesNoCelular>
        {grupos.map((g) => (
          <Fragment key={g.dia}>
            <p className="c41-rotulo px-1 pt-2">{rotuloDoDia[g.dia] ?? g.dia}</p>
            {g.linhas.map((l) => (
              <Cartao key={l.id} className={l.resultado === false ? "border-danger/40" : ""}>
                <div className="flex items-start gap-2">
                  <AvatarImage src={l.pessoa.foto} name={l.pessoa.nome} size={20} bordered={false} />
                  <div className="min-w-0 flex-1">
                    <p className="text-ui text-fg break-words">
                      <b className="font-semibold">{l.pessoa.nome}</b> {fraseEmTexto(l.frase)}
                    </p>
                    <InfoDoCartao>
                      {l.hora}
                      {acessos ? `${l.ip ? ` · ${l.ip}` : ""}${l.navegador ? ` · ${l.navegador}` : ""}` : ""}
                    </InfoDoCartao>
                  </div>
                </div>
                <PeDoCartao>
                  {acessos ? (
                    <Acesso l={l} />
                  ) : (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <SeloDoTipo tipo={l.tipo} />
                      {l.resultado === false && <Selo tom="perigo">Recusada</Selo>}
                    </span>
                  )}
                  <Button variant="link" size="sm" onClick={() => setAberta(l.id)}>
                    Ver o detalhe
                  </Button>
                </PeDoCartao>
              </Cartao>
            ))}
          </Fragment>
        ))}
      </CartoesNoCelular>

      <SlideOver open={Boolean(linhaAberta)} onClose={() => setAberta(null)} title="Detalhe do evento" width="max-w-lg" fundo="leve">
        {linhaAberta && <DetalheDoEvento linha={linhaAberta} />}
      </SlideOver>
    </>
  );
}
