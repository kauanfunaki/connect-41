"use client";

// A aba "Esperando remessa" de Contas a receber (08/12/2026, FUN-1263, módulo
// 6 do plano do BPO, caminho A): os boletos gerados ou prorrogados pelo
// Connect que ainda não foram na remessa, por conta corrente, porque é por
// conta que o Omie gera o arquivo CNAB para o banco. O boleto gerado direto
// no Omie não entra: a remessa dele é feita lá (medição de 09/12, decisão D3)
// — só volta para cá se o Connect o prorrogar.
//
// A remessa continua no Omie (a API dele não tem remessa nem retorno), e o
// Omie não diz pela API se o boleto já foi nela: depois de gerar a remessa lá,
// a pessoa marca aqui os boletos que foram, e eles saem da lista.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatarReaisDeCentavos } from "@/lib/format";
import { diaDaChave } from "@/lib/financeiro/paginaDeContas";
import { marcarRemessaGerada } from "@/lib/financeiro/acoesDoBoleto";
import type { GrupoDaRemessa } from "@/lib/integracoes/omie/boletosNoOmie";

function GrupoDeUmaConta({ grupo, hrefDoTitulo, podeMarcar }: { grupo: GrupoDaRemessa; hrefDoTitulo: (entryId: string) => string; podeMarcar: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [pendente, startTransition] = useTransition();
  const todos = marcados.size === grupo.boletos.length;
  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function marcar() {
    startTransition(async () => {
      const r = await marcarRemessaGerada([...marcados]);
      if (!r.ok) return toast.error(r.erro);
      toast.success(r.marcados === 1 ? "1 boleto marcado como enviado na remessa." : `${r.marcados} boletos marcados como enviados na remessa.`);
      setMarcados(new Set());
      router.refresh();
    });
  }

  const titulo = `${grupo.conta}${grupo.banco ? ` · banco ${grupo.banco}` : ""}`;
  return (
    <ListaComTitulo
      titulo={titulo}
      contagem={grupo.boletos.length}
      rotuloDaContagem={grupo.boletos.length === 1 ? "1 boleto" : `${grupo.boletos.length} boletos`}
      acao={
        podeMarcar && (
          <>
            <Button type="button" size="sm" variant="linkMuted" onClick={() => setMarcados(todos ? new Set() : new Set(grupo.boletos.map((b) => b.entryId)))}>
              {todos ? "Desmarcar todos" : "Marcar todos"}
            </Button>
            <Button type="button" size="sm" onClick={marcar} disabled={marcados.size === 0} loading={pendente} loadingLabel="Marcando…">
              <Send size={14} /> Foram na remessa{marcados.size ? ` (${marcados.size})` : ""}
            </Button>
          </>
        )
      }
    >
      <ul className="divide-y divide-border-soft">
        {grupo.boletos.map((b) => (
          <li key={b.entryId} className="flex items-start gap-3 px-3 py-2.5 text-ui">
            {podeMarcar && (
              <span className="flex h-5 shrink-0 items-center">
                <Checkbox checked={marcados.has(b.entryId)} onChange={() => alternar(b.entryId)} aria-label={`Marcar o boleto de ${b.cliente}`} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <Button href={hrefDoTitulo(b.entryId)} variant="link" scroll={false} className="min-w-0 break-words text-left">
                  {b.cliente}
                </Button>
                <span className="shrink-0 font-semibold tabular-nums">{formatarReaisDeCentavos(b.valorCentavos)}</span>
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-helper text-fg-muted">
                <span>{b.vencimentoKey ? `vence ${diaDaChave(b.vencimentoKey)}` : "sem vencimento"}</span>
                {b.numero && <span>· boleto nº {b.numero}</span>}
                {b.numeroBancario && <span>· nosso número {b.numeroBancario}</span>}
                {b.origem === "OMIE" && <Selo tom="neutro">Gerado no Omie</Selo>}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <p className="border-t border-border-soft px-3 py-2 text-right text-helper text-fg-muted tabular-nums">Total {formatarReaisDeCentavos(grupo.totalCentavos)}</p>
    </ListaComTitulo>
  );
}

export function EsperandoRemessa({ grupos, hrefBase, podeMarcar }: { grupos: GrupoDaRemessa[]; hrefBase: string; podeMarcar: boolean }) {
  const hrefDoTitulo = (entryId: string) => {
    const [caminho, consulta = ""] = hrefBase.split("?");
    const q = new URLSearchParams(consulta);
    q.set("titulo", entryId);
    return `${caminho}?${q}`;
  };
  return (
    <div className="flex flex-col gap-4">
      <Aviso tom="info" icone={<Send />}>
        A remessa para o banco continua no Omie: gere a remessa de cobrança de cada conta corrente lá e mande ao banco. Depois, marque aqui os boletos que foram
        nela. O Omie não informa pela API se o boleto já foi na remessa.
      </Aviso>
      {grupos.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface">
          <EmptyState title="Nenhum boleto esperando remessa" description="Os boletos gerados ou prorrogados pelo Connect aparecem aqui até alguém marcar que foram na remessa. O gerado direto no Omie não entra: a remessa dele é feita lá." icon={<Send />} />
        </div>
      ) : (
        grupos.map((g) => <GrupoDeUmaConta key={g.chave || "sem-conta"} grupo={g} hrefDoTitulo={hrefDoTitulo} podeMarcar={podeMarcar} />)
      )}
    </div>
  );
}
