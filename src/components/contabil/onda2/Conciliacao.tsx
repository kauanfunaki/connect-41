"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus, Scale } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SlideOver } from "@/components/ui/SlideOver";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { FileDropzone, type ArquivoNaFila } from "@/components/ui/FileDropzone";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Aviso } from "@/components/ui/Aviso";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useToast } from "@/components/ui/Toast";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import type { ActionState } from "@/lib/actionState";
import { formatarReaisDeCentavos } from "@/lib/format";
import type { ClienteConciliado, ResultadoDosClientes } from "@/lib/contabil/conciliacao/clientes";
import { useAoTerminar } from "./useAoTerminar";

type Acao = (prev: ActionState, form: FormData) => Promise<ActionState>;

export type ContaNoFormulario = { conta: string; descricao: string; saldoRazao: string; valorSuporte: string; suporte: string | null; observacao: string | null };

/** Incluir ou editar a linha de uma conta patrimonial na competência. */
export function FormularioDaConta({ companyId, competencia, conta, action }: { companyId: string; competencia: string; conta?: ContaNoFormulario; action: Acao }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success(conta ? "Conta salva." : "Conta incluída.");
  });
  const nova = !conta;
  return (
    <>
      {nova ? (
        <Button variant="adicionar" size="sm" onClick={() => setAberto(true)}>
          <Plus size={14} aria-hidden /> Incluir conta
        </Button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setAberto(true)}>
          <Pencil size={13} aria-hidden /> Editar
        </Button>
      )}
      <SlideOver open={aberto} onClose={() => setAberto(false)} title={nova ? "Incluir conta" : "Editar conta"} width="max-w-lg">
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="competencia" value={competencia} />
          <div className="grid gap-4 sm:grid-cols-3">
            <CampoForm label="Conta" htmlFor="conc-conta" required>
              <Input id="conc-conta" name="conta" defaultValue={conta?.conta ?? ""} maxLength={30} required />
            </CampoForm>
            <div className="sm:col-span-2">
              <CampoForm label="Descrição" htmlFor="conc-descricao" required>
                <Input id="conc-descricao" name="descricao" defaultValue={conta?.descricao ?? ""} maxLength={180} required placeholder="Banco, estoque, impostos a recolher…" />
              </CampoForm>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Saldo do Razão" htmlFor="conc-razao" required dica="Credor com sinal de menos.">
              <Input id="conc-razao" name="saldoRazao" defaultValue={conta?.saldoRazao ?? ""} inputMode="decimal" prefix="R$" required />
            </CampoForm>
            <CampoForm label="Valor do suporte" htmlFor="conc-suporte-valor" required>
              <Input id="conc-suporte-valor" name="valorSuporte" defaultValue={conta?.valorSuporte ?? ""} inputMode="decimal" prefix="R$" required />
            </CampoForm>
          </div>
          <CampoForm label="Suporte" htmlFor="conc-suporte">
            <Input id="conc-suporte" name="suporte" defaultValue={conta?.suporte ?? ""} maxLength={180} placeholder="Extrato do banco, relatório de estoque…" />
          </CampoForm>
          <CampoForm label="Observações" htmlFor="conc-obs">
            <Textarea id="conc-obs" name="observacao" defaultValue={conta?.observacao ?? ""} rows={3} maxLength={500} />
          </CampoForm>
          <FormFooter pending={isPending} submitLabel={nova ? "Incluir" : "Salvar"} pendingLabel="Salvando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

export function ExcluirConta({ conta, action }: { conta: string; action: () => Promise<ActionState> }) {
  return <ConfirmActionButton action={action} label="Excluir" title={`Excluir a conta ${conta} desta competência?`} confirmLabel="Excluir" successMessage="Conta excluída." destructive variant="ghost" />;
}

const STATUS: Record<ClienteConciliado["status"], { rotulo: string; tom: TomDoSelo }> = {
  EM_ABERTO: { rotulo: "Em aberto", tom: "atencao" },
  QUITADO: { rotulo: "Quitado", tom: "sucesso" },
  ADIANTADO: { rotulo: "Recebido a mais", tom: "perigo" },
  SEM_MOVIMENTO: { rotulo: "Sem movimento", tom: "neutro" },
};

const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

/** Envia o Razão da conta de clientes e mostra a conciliação FIFO, sem gravar. */
export function ConciliacaoDeClientes({ companyId }: { companyId: string }) {
  const [fila, setFila] = useState<ArquivoNaFila[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [lido, setLido] = useState<{ resultado: ResultadoDosClientes; avisos: string[] } | null>(null);

  async function conciliar() {
    const item = fila[0];
    if (!item) return;
    setEnviando(true);
    setErro(null);
    const corpo = new FormData();
    corpo.set("empresa", companyId);
    corpo.set("arquivo", item.file);
    try {
      const r = await fetch("/api/conciliacao-de-contas/clientes", { method: "POST", body: corpo });
      const json = await r.json().catch(() => null);
      if (!r.ok || !json?.resultado) setErro(json?.error ?? "Não deu para ler o Razão.");
      else setLido(json);
    } catch {
      setErro("Não deu para enviar o arquivo. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ListaComTitulo titulo="Razão da conta de clientes" dica="O Razão analítico das contas de clientes, em PDF, .xlsx ou .xls, no mesmo formato do Razão de fornecedores do ConcilPro. O recebimento abate o título mais antigo em aberto.">
        <div className="space-y-3 p-3">
          <FileDropzone
            accept=".pdf,.xlsx,.xls"
            maxSizeMb={10}
            arquivos={fila}
            desabilitado={enviando}
            onAdicionar={(files) => setFila(files.slice(0, 1).map((file) => ({ id: `${file.name}-${file.size}`, file, progresso: 0, estado: "pendente" })))}
            onRemover={() => setFila([])}
          />
          {erro && <Aviso tom="perigo">{erro}</Aviso>}
          <div className="flex justify-end">
            <Button onClick={conciliar} disabled={fila.length === 0} loading={enviando} loadingLabel="Conciliando…">
              <Scale size={14} aria-hidden /> Conciliar
            </Button>
          </div>
        </div>
      </ListaComTitulo>

      {lido && <ResultadoDosClientesNaTela resultado={lido.resultado} avisos={lido.avisos} />}
    </div>
  );
}

function ResultadoDosClientesNaTela({ resultado, avisos }: { resultado: ResultadoDosClientes; avisos: string[] }) {
  const { totais, clientes, periodo } = resultado;
  return (
    <>
      {avisos.length > 0 && <Aviso tom="atencao">{avisos.join(" ")}</Aviso>}
      <FaixaDeTotais
        className="mb-0"
        itens={[
          { rotulo: "A receber", valor: formatarReaisDeCentavos(totais.aReceber), detalhe: `Razão de ${dataBr(periodo.inicio)} a ${dataBr(periodo.fim)}` },
          { rotulo: "Títulos em aberto", valor: String(totais.titulosEmAberto) },
          { rotulo: "Recebido a mais", valor: formatarReaisDeCentavos(totais.recebidoAMais), tom: totais.recebidoAMais > 0 ? "text-danger" : undefined },
          { rotulo: "Com divergência", valor: String(totais.comDivergencia), tom: totais.comDivergencia > 0 ? "text-warning-fg" : undefined },
        ]}
      />
      <ListaComTitulo titulo="Clientes" contagem={clientes.length}>
        {clientes.length === 0 ? (
          <EmptyState icon={<Scale />} title="Nenhum cliente no Razão" />
        ) : (
          <TabelaPadrao className="rounded-t-none border-0">
            <table className="w-full">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Saldo anterior</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Débitos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Créditos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                </tr>
              </thead>
              <tbody>
                {clientes.map((c, i) => (
                  <tr key={`${c.conta}-${i}`}>
                    <td>
                      <TextoDaCelula linhas={2}>{c.nome}</TextoDaCelula>
                      <span className="block text-helper text-fg-muted">Conta {c.conta}</span>
                      {c.divergencias.map((d) => (
                        <span key={d} className="block text-helper text-warning-fg">
                          {d}
                        </span>
                      ))}
                      {c.emAberto.length > 0 && (
                        <BlocoRecolhivel titulo={`${c.emAberto.length} título(s) em aberto`}>
                          <ul className="divide-y divide-border text-helper">
                            {c.emAberto.map((t, k) => (
                              <li key={k} className="flex flex-wrap justify-between gap-2 py-1">
                                <span>
                                  {dataBr(t.data)} · {t.documento ? `NF ${t.documento}` : t.historico}
                                </span>
                                <span className="tabular-nums">
                                  {formatarReaisDeCentavos(t.saldo)} de {formatarReaisDeCentavos(t.valor)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </BlocoRecolhivel>
                      )}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(c.saldoAnterior)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(c.totalDebito)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(c.totalCredito)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(c.saldoFinal)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={STATUS[c.status].tom}>{STATUS[c.status].rotulo}</Selo>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </ListaComTitulo>
    </>
  );
}
