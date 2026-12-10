"use client";

import { useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Check, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { EmpresaNaCelula } from "@/components/shared/EmpresaNaCelula";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";

export type LinhaDaFila = {
  id: string;
  personId: string;
  nome: string;
  /** A ficha da pessoa, na lista de horas extras dela. */
  href: string;
  empresa: { nome: string; href: string; logoUrl: string | null } | null;
  data: string;
  tipoDoDia: string;
  horas: string;
  justificativa: string | null;
  /** Na aba "Aprovadas fora da folha": por que ainda não entrou. */
  motivo?: string | null;
};

/**
 * A fila de Horas extras (09/12/2026, MEL-1280, escolha H1): no casco, com a
 * coluna Empresa (X13), a linha que abre a ficha da pessoa e, nas pendentes,
 * Aprovar e Reprovar na linha e em lote (a barra do casco vira a do lote com
 * linha marcada). Era uma tabela com "Abrir →" em toda linha, sem empresa e
 * sem lote.
 */
export function FilaDeHorasExtras({
  linhas,
  limitada,
  filtros,
  acoes,
  vazio,
  decidir,
  podeDecidir,
  semFolha,
}: {
  linhas: LinhaDaFila[];
  limitada: boolean;
  filtros: ReactNode;
  acoes?: ReactNode;
  vazio: { titulo: string; texto: string };
  /** Só na aba das pendentes. */
  decidir?: (ids: string[], decisao: "APROVAR" | "REPROVAR") => Promise<EstadoDoDp2>;
  podeDecidir: boolean;
  /** Quem entra só pelo "Também em…": vê, sem decidir (BUG-1273). */
  semFolha: string | null;
}) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const marcavel = !!decidir && podeDecidir && !semFolha;
  const [marcadas, setMarcadas] = useSelecaoDasLinhas(marcavel ? linhas.map((l) => l.id) : []);
  const comMotivo = linhas.some((l) => l.motivo);

  const enviar = (ids: string[], decisao: "APROVAR" | "REPROVAR") => {
    if (!decidir) return;
    iniciar(async () => {
      const r = await decidir(ids, decisao);
      if (!r) return;
      if (r.ok) {
        toast.success(r.texto);
        setMarcadas(new Set());
      } else toast.error(r.texto);
    });
  };

  const todas = marcavel && linhas.length > 0 && marcadas.size === linhas.length;
  const alternar = (id: string) =>
    setMarcadas((antes) => {
      const depois = new Set(antes);
      if (depois.has(id)) depois.delete(id);
      else depois.add(id);
      return depois;
    });

  const botoes = (ids: string[], tamanho: "xs" | "sm") =>
    decidir && podeDecidir ? (
      <>
        <Button size={tamanho} variant="secondary" disabled={!!semFolha || pendente} title={semFolha ?? undefined} onClick={() => enviar(ids, "APROVAR")}>
          <Check size={12} aria-hidden="true" /> Aprovar
        </Button>
        <Button size={tamanho} variant="secondary" disabled={!!semFolha || pendente} title={semFolha ?? undefined} onClick={() => enviar(ids, "REPROVAR")}>
          <X size={12} aria-hidden="true" /> Reprovar
        </Button>
      </>
    ) : null;

  return (
    <CascoDaTabela
      contagem={contarItens(linhas.length, "lançamento", "lançamentos", limitada)}
      filtros={filtros}
      acoes={acoes}
      lote={
        marcavel && marcadas.size > 0 ? (
          <>
            <span className="font-semibold text-fg">{contarItens(marcadas.size, "selecionada", "selecionadas")}</span>
            <Button size="sm" variant="ghost" onClick={() => setMarcadas(new Set())}>
              Limpar
            </Button>
            <span className="ml-auto flex flex-wrap gap-2">{botoes([...marcadas], "sm")}</span>
          </>
        ) : undefined
      }
    >
      {linhas.length === 0 ? (
        <EmptyState icon={<Clock />} title={vazio.titulo} description={vazio.texto} />
      ) : (
        <>
          <CartoesNoCelular>
            {linhas.map((l) => (
              <Cartao key={l.id} className="relative">
                <TopoDoCartao
                  nome={
                    <Link href={l.href} className="after:absolute after:inset-0 after:content-['']" aria-label={`Abrir as horas extras de ${l.nome}`}>
                      {l.nome}
                    </Link>
                  }
                  valor={l.horas}
                />
                <InfoDoCartao>
                  {l.data} · {l.tipoDoDia}
                  {l.empresa ? ` · ${l.empresa.nome}` : ""}
                </InfoDoCartao>
                {l.motivo && <InfoDoCartao>{l.motivo}</InfoDoCartao>}
                {decidir && podeDecidir && (
                  <PeDoCartao>
                    <span className="relative z-10 flex flex-wrap gap-2">{botoes([l.id], "xs")}</span>
                  </PeDoCartao>
                )}
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full">
              <thead>
                <tr>
                  {marcavel && (
                    <th className={COLUNA_PELO_CONTEUDO}>
                      <Checkbox
                        aria-label="Selecionar todas as horas extras da lista"
                        checked={todas}
                        onChange={() => setMarcadas(todas ? new Set() : new Set(linhas.map((l) => l.id)))}
                      />
                    </th>
                  )}
                  <th>Colaborador</th>
                  <th>Empresa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Tipo do dia</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Horas extras</th>
                  {comMotivo && <th>Por que está fora da folha</th>}
                  {decidir && podeDecidir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id} className="relative">
                    {marcavel && (
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <Checkbox className="relative z-10" aria-label={`Selecionar ${l.nome} em ${l.data}`} checked={marcadas.has(l.id)} onChange={() => alternar(l.id)} />
                      </td>
                    )}
                    <td>
                      <Link href={l.href} className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']" aria-label={`Abrir as horas extras de ${l.nome}`}>
                        {l.nome}
                      </Link>
                      {l.justificativa && <TextoDaCelula className="text-helper text-fg-muted">{l.justificativa}</TextoDaCelula>}
                    </td>
                    <td>{l.empresa ? <EmpresaNaCelula nome={l.empresa.nome} href={l.empresa.href} logoUrl={l.empresa.logoUrl} className="relative z-10" /> : <span className="text-fg-muted">—</span>}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.data}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{l.tipoDoDia}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.horas}</td>
                    {comMotivo && <td className="text-fg-secondary">{l.motivo ?? "—"}</td>}
                    {decidir && podeDecidir && (
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="relative z-10 flex justify-end gap-1.5">{botoes([l.id], "xs")}</span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
        </>
      )}
    </CascoDaTabela>
  );
}
