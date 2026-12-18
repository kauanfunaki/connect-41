"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { VARIAVEIS_DO_HISTORICO } from "@/lib/contabil/razao/partidas";
import type { ContaNaTela, HistoricoNaTela, PadraoNaTela } from "@/lib/contabil/razao/tipos";
import { excluirHistorico, excluirLancamentoPadrao, salvarHistorico, type ResultadoDoRazao } from "@/app/(app)/contabil/lancamentos/actions";
import { EditorDeLote } from "./EditorDeLote";

const VARIAVEIS = VARIAVEIS_DO_HISTORICO.map((v) => `{${v}}`).join(", ");

/** A exclusão com confirmação, comum aos dois cadastros. */
function useExclusao(acao: (id: string) => Promise<ResultadoDoRazao>) {
  const toast = useToast();
  const [alvo, setAlvo] = useState<{ id: string; nome: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const dialogo = (titulo: string, descricao: string) => (
    <ConfirmDialog
      open={!!alvo}
      title={`${titulo} ${alvo?.nome ?? ""}?`}
      description={descricao}
      confirmLabel="Excluir"
      destructive
      pending={pendente}
      error={erro}
      onConfirm={() => alvo && iniciar(async () => {
        const r = await acao(alvo.id);
        if (!r.ok) { setErro(r.erro); return; }
        toast.success(r.mensagem);
        setAlvo(null);
      })}
      onCancel={() => setAlvo(null)}
    />
  );
  return { pedir: (id: string, nome: string) => { setErro(null); setAlvo({ id, nome }); }, dialogo };
}

/** Históricos padrão (FUN-893): código e texto, com as variáveis que a partida troca. */
export function HistoricosPadrao({ empresaId, historicos, podeAgir }: { empresaId: string; historicos: HistoricoNaTela[]; podeAgir: boolean }) {
  const [editando, setEditando] = useState<HistoricoNaTela | "novo" | null>(null);
  const exclusao = useExclusao((id) => excluirHistorico({ empresa: empresaId, id }));
  const proximo = historicos.reduce((m, h) => Math.max(m, h.codigo), 0) + 1;
  return (
    <>
      <CascoDaTabela
        contagem={contarItens(historicos.length, "histórico", "históricos")}
        acoes={podeAgir ? <Button size="sm" onClick={() => setEditando("novo")}><Plus size={14} aria-hidden /> Novo histórico</Button> : undefined}
      >
        {historicos.length === 0 ? (
          <EmptyState title="Nenhum histórico padrão" description={`Cadastre os textos que se repetem. Vale usar ${VARIAVEIS}.`} />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                  <th>Texto</th>
                  {podeAgir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {historicos.map((h) => (
                  <tr key={h.id}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{h.codigo}</td>
                    <td><TextoDaCelula linhas={2} largura="max-w-xl">{h.texto}</TextoDaCelula></td>
                    {podeAgir && (
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-1.5">
                          <Button variant="secondary" size="xs" onClick={() => setEditando(h)}><Pencil size={11} aria-hidden /> Editar</Button>
                          <MenuDeMaisAcoes>
                            {({ close }) => <ItemDoMenu icone={<Trash2 />} danger onClick={() => { close(); exclusao.pedir(h.id, String(h.codigo)); }}>Excluir</ItemDoMenu>}
                          </MenuDeMaisAcoes>
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "novo" ? "Novo histórico" : "Editar histórico"} maxWidth="max-w-xl">
        {editando && <EditorDeHistorico empresaId={empresaId} historico={editando === "novo" ? null : editando} proximo={proximo} fechar={() => setEditando(null)} />}
      </Modal>
      {exclusao.dialogo("Excluir o histórico", "Os lotes já lançados guardam o texto e não mudam.")}
    </>
  );
}

function EditorDeHistorico({ empresaId, historico, proximo, fechar }: { empresaId: string; historico: HistoricoNaTela | null; proximo: number; fechar: () => void }) {
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [codigo, setCodigo] = useState(String(historico?.codigo ?? proximo));
  const [texto, setTexto] = useState(historico?.texto ?? "");
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      setErro(null);
      iniciar(async () => {
        const r = await salvarHistorico({ empresa: empresaId, id: historico?.id, codigo: Number(codigo), texto });
        if (!r.ok) { setErro(r.erro); return; }
        toast.success(r.mensagem);
        fechar();
      });
    }}>
      <CampoForm label="Código" htmlFor="historico-codigo" required className="w-32">
        <Input id="historico-codigo" inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} required />
      </CampoForm>
      <CampoForm label="Texto" htmlFor="historico-texto" required helper={`Variáveis: ${VARIAVEIS}. {data} e {mes} saem da data do lote; as outras a pessoa completa na partida.`}>
        <Input id="historico-texto" maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: Pagamento da NF {documento} de {data}" required />
      </CampoForm>
      <FormFooter pending={pendente} submitLabel="Salvar histórico" onCancel={fechar} erro={erro} />
    </form>
  );
}

/** Lançamentos padrão (FUN-893): o modelo de um lote, aplicado no "Novo lote". */
export function LancamentosPadrao({ empresaId, padroes, contas, historicos, podeAgir }: { empresaId: string; padroes: PadraoNaTela[]; contas: ContaNaTela[]; historicos: HistoricoNaTela[]; podeAgir: boolean }) {
  const [editando, setEditando] = useState<PadraoNaTela | "novo" | null>(null);
  const exclusao = useExclusao((id) => excluirLancamentoPadrao({ empresa: empresaId, id }));
  const nomeDaConta = new Map(contas.map((c) => [c.id, c.classificacao]));
  const resumo = (p: PadraoNaTela) => p.partidas.map((x) => `${x.natureza} ${nomeDaConta.get(x.contaId) ?? "conta fora do plano"}`).join(" · ");
  const semPlano = !contas.some((c) => c.analitica);
  return (
    <>
      <CascoDaTabela
        contagem={contarItens(padroes.length, "lançamento padrão", "lançamentos padrão")}
        acoes={podeAgir && !semPlano ? <Button size="sm" onClick={() => setEditando("novo")}><Plus size={14} aria-hidden /> Novo lançamento padrão</Button> : undefined}
      >
        {padroes.length === 0 ? (
          <EmptyState title="Nenhum lançamento padrão" description={semPlano ? "Carregue o plano de contas antes." : "Guarde aqui os lotes que se repetem todo mês (provisões, apropriações)."} />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Partidas</th>
                  {podeAgir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {padroes.map((p) => (
                  <tr key={p.id}>
                    <td><TextoDaCelula linhas={2}>{p.nome}</TextoDaCelula></td>
                    <td><TextoDaCelula linhas={2} largura="max-w-xl">{resumo(p)}</TextoDaCelula></td>
                    {podeAgir && (
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <span className="inline-flex items-center gap-1.5">
                          <Button variant="secondary" size="xs" onClick={() => setEditando(p)}><Pencil size={11} aria-hidden /> Editar</Button>
                          <MenuDeMaisAcoes>
                            {({ close }) => <ItemDoMenu icone={<Trash2 />} danger onClick={() => { close(); exclusao.pedir(p.id, p.nome); }}>Excluir</ItemDoMenu>}
                          </MenuDeMaisAcoes>
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === "novo" ? "Novo lançamento padrão" : "Editar lançamento padrão"} maxWidth="max-w-7xl">
        {editando && (
          <EditorDeLote
            modo="padrao" empresaId={empresaId} contas={contas} historicos={historicos} padroes={[]}
            inicial={editando === "novo" ? undefined : { id: editando.id, nome: editando.nome, partidas: editando.partidas }}
            fechar={() => setEditando(null)}
          />
        )}
      </Modal>
      {exclusao.dialogo("Excluir o lançamento padrão", "Os lotes já lançados a partir dele não mudam.")}
    </>
  );
}
