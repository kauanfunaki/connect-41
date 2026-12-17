"use client";

import { useState } from "react";
import { CalendarClock, CircleCheck, SearchX, TrendingUp, TriangleAlert } from "lucide-react";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, Cartao, CartoesNoCelular, COLUNA_PELO_CONTEUDO, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TextoDaCelula, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Selo } from "@/components/ui/Selo";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { gravarReajustes } from "@/app/(app)/controladoria/actions";
import { diaBR, mesCurto } from "@/lib/controladoria/datas";
import { ganhoDosReajustes, type ReajustePendente } from "@/lib/controladoria/reajustes";
import { formatarNumero } from "@/lib/format";
import { ROTULO_INDICE } from "@/lib/honorarios/contrato/regras";
import { moeda } from "@/lib/honorarios/rotulos";

const n0 = (n: number) => formatarNumero(n, 0);
const dias = (n: number) => `${n0(n)} ${n === 1 ? "dia" : "dias"}`;
const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Prazo({ r }: { r: ReajustePendente }) {
  return r.situacao === "vencido" ? <Selo tom="perigo">Venceu há {dias(r.dias)}</Selo> : <Selo tom="atencao">Vence em {dias(r.dias)}</Selo>;
}

/**
 * A lista dos reajustes (17/12/2026, FUN-1428). Grava só o que tem índice
 * fechado; o resto diz o motivo na própria linha. O vencido não cobra para
 * trás: o valor novo vale a partir do mês que vem, e a coluna diz a data.
 */
export function ReajustesPendentes({ lista, podeGravar }: { lista: ReajustePendente[]; podeGravar: boolean }) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [busca, setBusca] = useState("");
  const vistas = lista.filter((r) => semAcento(r.nome).includes(semAcento(busca.trim())));
  const gravaveis = podeGravar ? lista.filter((r) => r.impedimento === null) : [];
  const gravavel = new Set(gravaveis.map((r) => r.companyId));
  const [selecionadas, setSelecionadas] = useSelecaoDasLinhas(gravaveis.map((r) => r.companyId));
  const escolhidas = gravaveis.filter((r) => selecionadas.has(r.companyId));
  const vencidos = lista.filter((r) => r.situacao === "vencido");
  const marcaveis = vistas.filter((r) => gravavel.has(r.companyId));
  const todas = marcaveis.length > 0 && marcaveis.every((r) => selecionadas.has(r.companyId));

  const alternar = (id: string) =>
    setSelecionadas((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  function gravar() {
    const de = escolhidas.reduce((s, r) => s + r.atual.valor, 0);
    const para = escolhidas.reduce((s, r) => s + (r.novo ?? 0), 0);
    requestConfirm(
      {
        title: `Gravar ${escolhidas.length === 1 ? "1 reajuste" : `${escolhidas.length} reajustes`}?`,
        description: `De ${moeda(de)} para ${moeda(para)} por mês, somados os clientes escolhidos. Cada valor vale a partir da data da coluna “Vale desde”. O Acessórias recebe pelo “Atualizar” da tela Honorários.`,
        confirmLabel: "Gravar reajustes",
      },
      async () => {
        const r = await gravarReajustes(escolhidas.map((x) => x.companyId));
        if (!r.ok) return { error: r.erro };
        setSelecionadas(new Set());
        toast.success(r.mensagem ?? "Reajustes gravados.");
      },
    );
  }

  const marcar = (r: ReajustePendente) =>
    gravavel.has(r.companyId) ? <Checkbox checked={selecionadas.has(r.companyId)} onChange={() => alternar(r.companyId)} aria-label={`Selecionar ${r.nome}`} /> : null;
  const contrato = (r: ReajustePendente) => (
    <Button href={`/honorarios/empresa/${r.companyId}`} variant="secondary" size="xs" aria-label={`Contrato de ${r.nome}`}>
      Contrato
    </Button>
  );
  const indice = (r: ReajustePendente) => `${ROTULO_INDICE[r.indice]}${r.percentual !== null ? ` ${formatarNumero(r.percentual, 2)}%` : ""}`;

  return (
    <>
      <FaixaDeTotais
        className="mb-5"
        itens={[
          { rotulo: "Vencidos", valor: n0(vencidos.length), icone: <TriangleAlert />, tom: vencidos.length > 0 ? "text-danger" : undefined, detalhe: "passaram da data-base" },
          { rotulo: "A vencer", valor: n0(lista.length - vencidos.length), icone: <CalendarClock />, detalhe: "nos próximos 60 dias" },
          { rotulo: "A mais por mês", valor: moeda(ganhoDosReajustes(lista)), icone: <TrendingUp />, tom: "text-success-fg", detalhe: "se gravar todos os que já têm índice" },
        ]}
      />
      <CascoDaTabela
        contagem={contarItens(vistas.length, "reajuste", "reajustes")}
        busca={<CampoDeBusca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome do cliente" aria-label="Buscar cliente" className="w-72 max-w-full" />}
        acoes={
          gravaveis.length > 0 ? (
            <Button variant="secondary" size="sm" onClick={() => setSelecionadas(new Set(gravaveis.map((r) => r.companyId)))}>
              {gravaveis.length === 1 ? "Selecionar o que já tem índice" : `Selecionar os ${gravaveis.length} que já têm índice`}
            </Button>
          ) : undefined
        }
        lote={
          escolhidas.length > 0 ? (
            <>
              <span aria-live="polite" className="font-semibold text-fg">
                {escolhidas.length} {escolhidas.length === 1 ? "selecionado" : "selecionados"}
              </span>
              <Button variant="ghost" size="xs" onClick={() => setSelecionadas(new Set())}>
                Limpar
              </Button>
              <span className="ml-auto">
                <Button size="sm" onClick={gravar}>
                  Gravar {escolhidas.length === 1 ? "1 reajuste" : `${escolhidas.length} reajustes`}
                </Button>
              </span>
            </>
          ) : undefined
        }
      >
        {lista.length === 0 ? (
          <EmptyState icon={<CircleCheck />} title="Nenhum reajuste pendente" description="Entram os contratos com índice de reajuste e data-base que passou ou vence em 60 dias." />
        ) : vistas.length === 0 ? (
          <EmptyState icon={<SearchX />} title="Nenhum cliente com esse nome" description="Confira o nome ou limpe a busca." />
        ) : (
          <>
            <CartoesNoCelular className="p-2">
              {vistas.map((r) => (
                <Cartao key={r.companyId}>
                  <TopoDoCartao nome={r.nome} valor={r.novo === null ? "—" : moeda(r.novo)} />
                  <InfoDoCartao>
                    Hoje {moeda(r.atual.valor)}. {indice(r)}, data-base {mesCurto(r.dataBase.slice(0, 7))}.
                  </InfoDoCartao>
                  <InfoDoCartao>{r.impedimento ?? `Vale desde ${diaBR(r.valeDesde)}`}</InfoDoCartao>
                  <PeDoCartao>
                    {marcar(r)}
                    <Prazo r={r} />
                    <span className="ml-auto">{contrato(r)}</span>
                  </PeDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-5xl">
                <thead>
                  <tr>
                    {gravaveis.length > 0 && (
                      <th className="w-11">
                        <Checkbox checked={todas} onChange={() => setSelecionadas(todas ? new Set() : new Set(marcaveis.map((r) => r.companyId)))} aria-label="Selecionar todos os que já têm índice" />
                      </th>
                    )}
                    <th>Cliente</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Prazo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Data-base</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Índice em 12 meses</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Hoje</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Valor novo</th>
                    <th>Vale desde</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {vistas.map((r) => (
                    <tr key={r.companyId} className={selecionadas.has(r.companyId) ? "bg-selected-bg" : undefined}>
                      {gravaveis.length > 0 && <td>{marcar(r)}</td>}
                      <td>
                        <TextoDaCelula linhas={2} title={r.nome}>
                          <span className="font-medium text-fg">{r.nome}</span>
                        </TextoDaCelula>
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <Prazo r={r} />
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{mesCurto(r.dataBase.slice(0, 7))}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{indice(r)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{moeda(r.atual.valor)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} font-semibold tabular-nums`}>{r.novo === null ? <span className="text-fg-muted">—</span> : moeda(r.novo)}</td>
                      <td>
                        {r.impedimento ? (
                          <TextoDaCelula linhas={2} title={r.impedimento}>
                            {r.impedimento}
                          </TextoDaCelula>
                        ) : (
                          diaBR(r.valeDesde)
                        )}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{contrato(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>
      {dialog}
    </>
  );
}
