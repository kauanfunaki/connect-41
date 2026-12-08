"use client";

import { Fragment, useState } from "react";
import { Check, KeyRound, Minus, PanelRight, X } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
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
import type { LinhaDoLog } from "@/lib/auditoria/linhaDoLog";
import { DetalheDoEvento, fraseEmTexto, SeloDoResultado } from "./DetalheDoEvento";

// A Auditoria em formato de log (06/12/2026, MEL-1112, escolha A da página
// "Auditoria como log"): uma linha por evento — quando, resultado, pessoa,
// evento, tipo, IP e navegador —, o dia numa faixa entre os grupos e o detalhe
// no painel ao lado. Era a linha do tempo de frases longas (escolha B de
// 14/10), onde IP e resultado não tinham onde ficar. No celular, cartões.

function MarcaDoResultado({ resultado }: { resultado: boolean | null }) {
  if (resultado === null)
    return (
      <span className="inline-flex text-fg-muted" title="Sem resultado a dizer">
        <Minus size={14} aria-hidden />
        <span className="sr-only">Sem resultado</span>
      </span>
    );
  return resultado ? (
    <span className="inline-flex size-5 items-center justify-center rounded-full bg-success-bg text-success-fg">
      <Check size={12} aria-hidden />
      <span className="sr-only">Deu certo</span>
    </span>
  ) : (
    <span className="inline-flex size-5 items-center justify-center rounded-full bg-danger-bg text-danger">
      <X size={12} aria-hidden />
      <span className="sr-only">Recusada</span>
    </span>
  );
}

function PontoDoTipo({ tipo }: { tipo: LinhaDoLog["tipo"] }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden className="size-2 rounded-full flex-shrink-0" style={{ background: tipo.cor }} />
      {tipo.rotulo}
    </span>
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

/**
 * A coluna que fica com a largura que sobra e corta o texto (com a dica), em
 * vez de empurrar a tabela para fora do casco: `max-w-0` faz a célula não pedir
 * largura pelo conteúdo. O mínimo legível vem da tabela (`min-w-256`): abaixo
 * dele, a tabela rola dentro do casco, como as outras.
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

export function TabelaDoLog({ linhas, rotuloDoDia }: { linhas: LinhaDoLog[]; rotuloDoDia: Record<string, string> }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const linhaAberta = linhas.find((l) => l.id === aberta) ?? null;
  const grupos = porDia(linhas);

  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full min-w-256 text-ui">
          <thead>
            <tr>
              <th className={COLUNA_PELO_CONTEUDO}>Quando</th>
              <th className={COLUNA_PELO_CONTEUDO}>
                <span className="sr-only">Resultado</span>
              </th>
              <th className={COLUNA_PELO_CONTEUDO}>Pessoa</th>
              {/* O Evento é a coluna que cede (Notion 07/12, ponto 24): fica com o
                  que sobra e corta com a dica. Com o `max-w-96` dela, a tabela
                  passava da largura do casco a 1366 px, e Tipo, IP e Navegador
                  saíam cortados na borda da rolagem. */}
              <th className={COLUNA_QUE_CEDE}>Evento</th>
              <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
              <th className={COLUNA_PELO_CONTEUDO}>IP</th>
              <th className={COLUNA_PELO_CONTEUDO}>Navegador</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.dia}>
                <tr>
                  <th colSpan={8} scope="rowgroup" className="bg-surface-2 px-3 py-1.5 text-fs-2 font-semibold text-fg">
                    {rotuloDoDia[g.dia] ?? g.dia}
                  </th>
                </tr>
                {g.linhas.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => setAberta(l.id)}
                    data-aberta={aberta === l.id ? "" : undefined}
                    className={`cursor-pointer transition-colors ${aberta === l.id ? "bg-brand-subtle" : "hover:bg-surface-hover"}`}
                  >
                    {/* A recusada ganha o fio vermelho à esquerda, além do ícone. */}
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary ${l.resultado === false ? "border-l-4 border-l-danger" : ""}`}>{l.hora}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <MarcaDoResultado resultado={l.resultado} />
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <NomeDaPessoa l={l} />
                    </td>
                    <td className={COLUNA_QUE_CEDE}>
                      <TextoDaCelula largura="max-w-full" className="text-fg">
                        {l.viaToken && <KeyRound size={12} aria-label="Por token" className="inline mr-1 -mt-0.5 text-fg-muted" />}
                        {fraseEmTexto(l.frase)}
                      </TextoDaCelula>
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <PontoDoTipo tipo={l.tipo} />
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <TextoDaCelula largura="max-w-36" className="tabular-nums text-fg-secondary">
                        {l.ip ?? "—"}
                      </TextoDaCelula>
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <TextoDaCelula largura="max-w-40" className="text-fg-secondary">
                        {l.navegador ?? "—"}
                      </TextoDaCelula>
                    </td>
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
                  <MarcaDoResultado resultado={l.resultado} />
                  <div className="min-w-0 flex-1">
                    <p className="text-ui text-fg break-words">
                      <b className="font-semibold">{l.pessoa.nome}</b> {fraseEmTexto(l.frase)}
                    </p>
                    <InfoDoCartao>
                      {l.hora} · {l.tipo.rotulo}
                      {l.ip ? ` · ${l.ip}` : ""}
                    </InfoDoCartao>
                  </div>
                </div>
                <PeDoCartao>
                  <SeloDoResultado resultado={l.resultado} />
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
