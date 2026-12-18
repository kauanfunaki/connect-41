"use client";

import { useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SlideOver } from "@/components/ui/SlideOver";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CampoData } from "@/components/ui/CampoData";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { useToast } from "@/components/ui/Toast";
import type { ActionState } from "@/lib/actionState";
import { CATEGORIAS_DO_IMOBILIZADO, taxaSugerida } from "@/lib/contabil/imobilizado/regras";
import { useAoTerminar } from "./useAoTerminar";

type Acao = (prev: ActionState, form: FormData) => Promise<ActionState>;

export type BemNoFormulario = {
  descricao: string;
  categoria: string;
  contaBem: string;
  contaDepreciacao: string;
  contaDespesa: string;
  dataAquisicao: string;
  /** "1.234,56" */
  valor: string;
  /** "10,00" */
  taxaAnual: string;
  observacao: string | null;
};

const taxaNaTela = (t: number | null) => (t === null ? "" : t.toFixed(2).replace(".", ","));

/** Cadastrar ou editar um bem, num painel ao lado. A taxa vem da categoria e pode ser mudada. */
export function FormularioDoBem({ companyId, bem, action }: { companyId: string; bem?: BemNoFormulario; action: Acao }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const [taxa, setTaxa] = useState(bem?.taxaAnual ?? taxaNaTela(taxaSugerida("computadores")));
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success(bem ? "Bem salvo." : "Bem cadastrado.");
  });
  const novo = !bem;

  return (
    <>
      {novo ? (
        <Button onClick={() => setAberto(true)}>
          <Plus size={14} aria-hidden /> Novo bem
        </Button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setAberto(true)}>
          <Pencil size={13} aria-hidden /> Editar
        </Button>
      )}
      <SlideOver open={aberto} onClose={() => setAberto(false)} title={novo ? "Novo bem do imobilizado" : "Editar bem"} width="max-w-lg">
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <CampoForm label="Descrição" htmlFor="imob-descricao" required>
            <Input id="imob-descricao" name="descricao" defaultValue={bem?.descricao ?? ""} maxLength={180} required />
          </CampoForm>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Categoria" htmlFor="imob-categoria" required dica="Sugere a taxa da Receita (IN RFB 1.700/2017).">
              <Select
                id="imob-categoria"
                name="categoria"
                defaultValue={bem?.categoria ?? "computadores"}
                onChange={(e) => {
                  const t = taxaSugerida(e.target.value);
                  if (t !== null) setTaxa(taxaNaTela(t));
                }}
                required
              >
                {CATEGORIAS_DO_IMOBILIZADO.map((c) => (
                  <option key={c.chave} value={c.chave}>
                    {c.taxa === null ? c.rotulo : `${c.rotulo} (${c.taxa}% ao ano)`}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Taxa anual (%)" htmlFor="imob-taxa" required>
              <Input id="imob-taxa" name="taxaAnual" value={taxa} onChange={(e) => setTaxa(e.target.value)} inputMode="decimal" required />
            </CampoForm>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Data de aquisição" htmlFor="imob-aquisicao" required dica="A depreciação começa no mês seguinte.">
              <CampoData id="imob-aquisicao" name="dataAquisicao" defaultValue={bem?.dataAquisicao ?? ""} required />
            </CampoForm>
            <CampoForm label="Valor" htmlFor="imob-valor" required>
              <Input id="imob-valor" name="valor" defaultValue={bem?.valor ?? ""} inputMode="decimal" placeholder="0,00" prefix="R$" required />
            </CampoForm>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <CampoForm label="Conta do bem" htmlFor="imob-conta-bem" required dica="Código reduzido na Domínio.">
              <Input id="imob-conta-bem" name="contaBem" defaultValue={bem?.contaBem ?? ""} inputMode="numeric" maxLength={10} required />
            </CampoForm>
            <CampoForm label="Depreciação acumulada" htmlFor="imob-conta-dep" required dica="Vai a crédito no lançamento do mês.">
              <Input id="imob-conta-dep" name="contaDepreciacao" defaultValue={bem?.contaDepreciacao ?? ""} inputMode="numeric" maxLength={10} required />
            </CampoForm>
            <CampoForm label="Despesa" htmlFor="imob-conta-desp" required dica="Vai a débito no lançamento do mês.">
              <Input id="imob-conta-desp" name="contaDespesa" defaultValue={bem?.contaDespesa ?? ""} inputMode="numeric" maxLength={10} required />
            </CampoForm>
          </div>
          <CampoForm label="Observações" htmlFor="imob-obs">
            <Textarea id="imob-obs" name="observacao" defaultValue={bem?.observacao ?? ""} rows={3} maxLength={500} />
          </CampoForm>
          <FormFooter pending={isPending} submitLabel={novo ? "Cadastrar" : "Salvar"} pendingLabel="Salvando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

/** Dar baixa num bem (ou desfazer, com a data vazia). */
export function BaixaDoBem({ companyId, dataBaixa, motivoBaixa, action }: { companyId: string; dataBaixa: string | null; motivoBaixa: string | null; action: Acao }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success("Baixa gravada.");
  });
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAberto(true)}>
        {dataBaixa ? "Mudar baixa" : "Dar baixa"}
      </Button>
      <SlideOver open={aberto} onClose={() => setAberto(false)} title="Baixa do bem" width="max-w-md">
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <CampoForm label="Data da baixa" htmlFor="imob-baixa" dica="O mês da baixa ainda deprecia; o seguinte, não. Deixe vazio para desfazer a baixa.">
            <CampoData id="imob-baixa" name="dataBaixa" defaultValue={dataBaixa ?? ""} />
          </CampoForm>
          <CampoForm label="Motivo" htmlFor="imob-motivo">
            <Input id="imob-motivo" name="motivoBaixa" defaultValue={motivoBaixa ?? ""} maxLength={180} placeholder="Venda, perda, sucata…" />
          </CampoForm>
          <FormFooter pending={isPending} submitLabel="Gravar" pendingLabel="Gravando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

export function ExcluirBem({ descricao, action }: { descricao: string; action: () => Promise<ActionState> }) {
  return (
    <ConfirmActionButton
      action={action}
      label="Excluir"
      title={`Excluir “${descricao}”?`}
      description="O bem sai do imobilizado e da depreciação de todos os meses. Para o bem vendido ou perdido, prefira dar baixa."
      confirmLabel="Excluir"
      successMessage="Bem excluído."
      destructive
      variant="ghost"
    />
  );
}
