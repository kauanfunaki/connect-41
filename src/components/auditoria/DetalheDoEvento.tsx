import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Accordion } from "@/components/ui/Accordion";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { PedacoDaFrase } from "@/lib/auditoria/frase";
import type { LinhaDoLog } from "@/lib/auditoria/linhaDoLog";
import type { Mudanca } from "@/lib/auditoria/metadados";

// O detalhe de uma linha do log (06/12/2026, MEL-1112, escolha A): o que a
// linha da tabela não mostra — a frase com os links, o "de → para", a origem e
// o registro completo. Abre no painel ao lado da tabela.

export function Frase({ pedacos }: { pedacos: PedacoDaFrase[] }) {
  return (
    <>
      {pedacos.map((p, i) => {
        if (p.tipo === "forte") return <b key={i} className="font-semibold text-fg">{p.texto}</b>;
        if (p.tipo === "link")
          return (
            <Link key={i} href={p.href} className="font-semibold text-brand hover:underline underline-offset-2">
              {p.texto}
            </Link>
          );
        if (p.tipo === "mudo") return <span key={i} className="text-fs-2 text-fg-muted">{p.texto}</span>;
        return <span key={i}>{p.texto}</span>;
      })}
    </>
  );
}

export function fraseEmTexto(pedacos: readonly PedacoDaFrase[]): string {
  return pedacos.map((p) => p.texto).join("");
}

/** O "de → para": o campo, o valor de antes riscado e o de depois. */
export function Mudancas({ mudancas }: { mudancas: Mudanca[] }) {
  return (
    <ul className="rounded-md border border-border overflow-hidden text-fs-2" aria-label="O que mudou">
      {mudancas.map((m, i) => (
        <li
          key={`${m.campo}-${i}`}
          className="grid grid-cols-[1fr_2fr] sm:grid-cols-[1fr_2fr_auto_2fr] gap-x-2 gap-y-0.5 items-center px-2.5 py-1.5 border-t border-border first:border-t-0"
        >
          <span className="min-w-0 text-fg-muted truncate">{m.campo}</span>
          <span className="min-w-0 break-words">
            {m.de === null ? <span className="text-fg-muted">(vazio)</span> : <span className="text-danger line-through decoration-1">{m.de}</span>}
            <span className="sr-only"> passou para </span>
          </span>
          <ArrowRight size={13} aria-hidden className="hidden sm:block text-fg-muted" />
          <span className="min-w-0 break-words col-start-2 sm:col-start-auto">
            {m.para === null ? <span className="text-fg-muted">(vazio)</span> : <span className="text-success-fg font-medium">{m.para}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SeloDoResultado({ resultado }: { resultado: boolean | null }) {
  if (resultado === null) return null;
  return resultado ? <Badge variant="success">Deu certo</Badge> : <Badge variant="danger">Recusada</Badge>;
}

function nomeComNota(l: LinhaDoLog): string {
  return l.pessoa.nota && l.pessoa.nota !== "portal" ? `${l.pessoa.nome} (${l.pessoa.nota})` : l.pessoa.nome;
}

export function DetalheDoEvento({ linha: l }: { linha: LinhaDoLog }) {
  const campos: { rotulo: string; valor: ReactNode }[] = [
    { rotulo: "Quando", valor: <span className="tabular-nums">{l.quando}</span> },
    { rotulo: "Quem", valor: nomeComNota(l) },
    { rotulo: "Tipo", valor: l.tipo.rotulo },
    { rotulo: "Área", valor: l.area.rotulo },
    { rotulo: "IP", valor: l.ip ? <span className="tabular-nums">{l.ip}</span> : <span className="text-fg-muted">não registrado</span> },
    {
      rotulo: "Navegador",
      valor: l.navegador ? (
        <span className="flex flex-col">
          <span>{l.navegador}</span>
          {l.navegadorCompleto && l.navegadorCompleto !== l.navegador && <span className="text-fs-2 text-fg-muted break-all">{l.navegadorCompleto}</span>}
        </span>
      ) : (
        <span className="text-fg-muted">não registrado</span>
      ),
    },
    { rotulo: "Origem", valor: l.viaToken ? "Token (MCP ou API)" : l.ip ? "Tela do Connect" : <span className="text-fg-muted">rotina ou registro antigo</span> },
    ...l.fatos.map((f) => ({ rotulo: f.rotulo.charAt(0).toUpperCase() + f.rotulo.slice(1), valor: f.valor })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-label text-fg-secondary leading-relaxed">
        <b className="font-semibold text-fg">{l.pessoa.nome}</b>
        {l.pessoa.nota === "excluído" && <span className="text-fs-2 text-fg-muted"> (excluído)</span>} <Frase pedacos={l.frase} />
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SeloDoResultado resultado={l.resultado} />
        <Badge variant="neutral">{l.tipo.rotulo}</Badge>
        {l.viaToken && <Badge variant="info">Por token</Badge>}
      </div>
      {l.mudancas.length > 0 && <Mudancas mudancas={l.mudancas} />}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-ui">
        {campos.map((c) => (
          <div key={c.rotulo} className="contents">
            <dt className="c41-rotulo pt-0.5">{c.rotulo}</dt>
            <dd className="min-w-0 break-words text-fg">{c.valor}</dd>
          </div>
        ))}
      </dl>
      {l.abrir && (
        <Button href={l.abrir} variant="secondary" size="sm" className="self-start">
          Abrir o cadastro
        </Button>
      )}
      {l.registro.length > 0 && (
        <Accordion
          classeDoCabecalho="text-fs-2 text-fg-muted hover:text-fg"
          classeDoConteudo="pt-1.5"
          titulo={<span>Registro completo · {l.registro.length} {l.registro.length === 1 ? "campo" : "campos"}</span>}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 rounded-md bg-surface-2 px-2.5 py-2 font-mono text-micro text-fg-secondary">
            {l.registro.map((r) => (
              <div key={r.chave} className="contents">
                <dt className="text-fg-muted truncate max-w-36" title={r.chave}>
                  {r.chave}
                </dt>
                <dd className="min-w-0 break-words">{r.valor}</dd>
              </div>
            ))}
          </dl>
        </Accordion>
      )}
    </div>
  );
}
