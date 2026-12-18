"use client";

import { useState, useTransition } from "react";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { reais } from "@/lib/contabil/razao/partidas";
import type { ContaNaTela, HistoricoNaTela, LoteNaTela, PadraoNaTela } from "@/lib/contabil/razao/tipos";
import { excluirLote } from "@/app/(app)/contabil/lancamentos/actions";
import { EditorDeLote, type InicialDoEditor } from "./EditorDeLote";

type Edicao = { titulo: string; inicial?: InicialDoEditor };

const dataBr = (key: string) => key.split("-").reverse().join("/");
const doLote = (l: LoteNaTela, comId: boolean): InicialDoEditor => ({
  ...(comId ? { id: l.id, data: l.dataKey } : {}),
  partidas: l.partidas.map((p) => ({ contaId: p.contaId, natureza: p.natureza, centavos: p.centavos, historicoCodigo: p.historicoCodigo, historico: p.historico, centroCusto: p.centroCusto, filial: p.filial })),
});

/** Os lotes do mês, com o lançamento novo, a edição, o "novo a partir deste" e a exclusão (FUN-893). */
export function LotesDoMes({
  empresaId, mes, lotes, contas, historicos, padroes, podeAgir: podeLancar, permiteExcluir, fechado = false,
}: {
  empresaId: string; mes: string; lotes: LoteNaTela[]; contas: ContaNaTela[]; historicos: HistoricoNaTela[]; padroes: PadraoNaTela[];
  podeAgir: boolean; permiteExcluir: boolean;
  /** O mês está fechado (FUN-896): a lista fica só para consulta. */
  fechado?: boolean;
}) {
  const podeAgir = podeLancar && !fechado;
  const toast = useToast();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [excluir, setExcluir] = useState<LoteNaTela | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const semPlano = !contas.some((c) => c.analitica);

  function confirmarExclusao() {
    if (!excluir) return;
    iniciar(async () => {
      const r = await excluirLote({ empresa: empresaId, id: excluir.id });
      if (!r.ok) { setErro(r.erro); return; }
      toast.success(r.mensagem);
      setExcluir(null);
    });
  }

  const resumoDasContas = (l: LoteNaTela) => {
    const d = l.partidas.filter((p) => p.natureza === "D");
    const c = l.partidas.filter((p) => p.natureza === "C");
    const lado = (ps: typeof d) => (ps.length === 1 ? `${ps[0].classificacao} ${ps[0].descricao}` : `${ps.length} contas`);
    return `D ${lado(d)} · C ${lado(c)}`;
  };

  return (
    <>
      {fechado && <Aviso tom="info" className="mb-3">Este mês está fechado. Para lançar, editar ou excluir, peça a quem gere o Contábil para reabrir na aba Encerramento.</Aviso>}
      <CascoDaTabela
        contagem={contarItens(lotes.length, "lote", "lotes")}
        acoes={podeAgir && !semPlano ? <Button size="sm" onClick={() => setEdicao({ titulo: "Novo lote" })}><Plus size={14} aria-hidden /> Novo lote</Button> : undefined}
      >
        {lotes.length === 0 ? (
          <EmptyState
            title={semPlano ? "Sem plano de contas" : "Nenhum lote neste mês"}
            description={semPlano ? "Carregue o plano de contas da Domínio na aba Plano de contas antes de lançar." : podeAgir ? "Clique em “Novo lote” para lançar." : "Os lotes lançados no mês aparecem aqui."}
          />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Lote</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  <th>Contas</th>
                  <th>Histórico</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Valor</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {lotes.map((l) => (
                  <tr key={l.id}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.numero}{l.origem === "zeramento" && <> <Selo tom="neutro">Zeramento</Selo></>}{l.origem === "cmv" && <> <Selo tom="neutro">CMV/CPV</Selo></>}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{dataBr(l.dataKey)}</td>
                    <td><TextoDaCelula linhas={2} largura="max-w-96">{resumoDasContas(l)}</TextoDaCelula></td>
                    <td><TextoDaCelula linhas={2} largura="max-w-96">{l.partidas[0]?.historico ?? "—"}</TextoDaCelula></td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{reais(l.debitos)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      {podeAgir && (l.origem === "zeramento" || l.origem === "cmv") && permiteExcluir ? (
                        <Button variant="secondary" size="xs" onClick={() => { setErro(null); setExcluir(l); }}><Trash2 size={11} aria-hidden /> Excluir</Button>
                      ) : podeAgir && l.origem !== "zeramento" && l.origem !== "cmv" ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Button variant="secondary" size="xs" onClick={() => setEdicao({ titulo: `Lote ${l.numero}`, inicial: doLote(l, true) })}><Pencil size={11} aria-hidden /> Editar</Button>
                          <MenuDeMaisAcoes>
                            {({ close }) => (
                              <>
                                <ItemDoMenu icone={<Copy />} onClick={() => { close(); setEdicao({ titulo: `Novo lote a partir do ${l.numero}`, inicial: doLote(l, false) }); }}>Novo a partir deste</ItemDoMenu>
                                {permiteExcluir && <ItemDoMenu icone={<Trash2 />} danger onClick={() => { close(); setErro(null); setExcluir(l); }}>Excluir</ItemDoMenu>}
                              </>
                            )}
                          </MenuDeMaisAcoes>
                        </span>
                      ) : <span className="text-fg-muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>

      <Modal open={!!edicao} onClose={() => setEdicao(null)} title={edicao?.titulo ?? ""} maxWidth="max-w-7xl">
        {edicao && <EditorDeLote empresaId={empresaId} contas={contas} historicos={historicos} padroes={padroes} inicial={edicao.inicial} mesPadrao={mes} fechar={() => setEdicao(null)} />}
      </Modal>
      <ConfirmDialog
        open={!!excluir}
        title={`Excluir o lote ${excluir?.numero ?? ""}?`}
        description="As partidas saem do razão e dos saldos. Se o lote já foi para a Domínio, exclua lá também."
        confirmLabel="Excluir lote"
        destructive
        pending={pendente}
        error={erro}
        onConfirm={confirmarExclusao}
        onCancel={() => setExcluir(null)}
      />
    </>
  );
}
