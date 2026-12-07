"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { FormFooter } from "@/components/ui/FormFooter";
import { PAPEIS_DO_CONTATO, type PapelDoContato } from "@/lib/contatos/papeis";
import { LIMITES_DO_CONTATO } from "@/lib/contatos/formulario";
import type { ActionState } from "@/lib/actionState";

export type EmpresaDaEscolha = { id: string; nome: string };

export type ContatoEmEdicao = {
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  empresas: { companyId: string; papeis: PapelDoContato[]; cargo: string | null }[];
};

type Vinculo = { chave: number; companyId: string; roles: PapelDoContato[]; jobTitle: string };

type Props = {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  empresas: EmpresaDaEscolha[];
  inicial?: ContatoEmEdicao;
  /** A empresa que já vem escolhida no contato novo (o filtro de empresa da lista). */
  empresaInicial?: string | null;
  submitLabel: string;
  onSucesso: () => void;
  onCancelar: () => void;
};

/**
 * O formulário do contato (06/12/2026, MEL-1141): nome, e-mail, telefone e as
 * empresas dele, cada uma com os papéis e o cargo. Sem CPF, salário ou dado
 * trabalhista — Contatos é cadastro que todo usuário vê.
 */
export function ContatoForm({ action, empresas, inicial, empresaInicial, submitLabel, onSucesso, onCancelar }: Props) {
  const [proxima, setProxima] = useState(1);
  const [vinculos, setVinculos] = useState<Vinculo[]>(() => {
    const deInicio = inicial?.empresas.map((e, i) => ({ chave: -(i + 1), companyId: e.companyId, roles: e.papeis, jobTitle: e.cargo ?? "" }));
    return deInicio && deInicio.length > 0 ? deInicio : [{ chave: 0, companyId: empresaInicial ?? "", roles: [], jobTitle: "" }];
  });
  const [state, formAction, isPending] = useActionState(async (anterior: ActionState, form: FormData) => {
    const r = await action(anterior, form);
    if (!r) onSucesso();
    return r;
  }, null);

  const mudar = (chave: number, parte: Partial<Vinculo>) => setVinculos((vs) => vs.map((v) => (v.chave === chave ? { ...v, ...parte } : v)));
  const alternarPapel = (v: Vinculo, papel: PapelDoContato) =>
    mudar(v.chave, { roles: v.roles.includes(papel) ? v.roles.filter((p) => p !== papel) : [...v.roles, papel] });
  const acrescentar = () => {
    setVinculos((vs) => [...vs, { chave: proxima, companyId: "", roles: [], jobTitle: "" }]);
    setProxima((n) => n + 1);
  };
  const escolhidas = new Set(vinculos.map((v) => v.companyId).filter(Boolean));
  const json = JSON.stringify(vinculos.map((v) => ({ companyId: v.companyId, roles: v.roles, jobTitle: v.jobTitle })));

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="vinculos" value={json} />
      <FieldGrid columns="sm:grid-cols-2">
        <CampoForm label="Nome" htmlFor="contato-nome" required className="sm:col-span-2">
          <Input id="contato-nome" name="name" defaultValue={inicial?.name ?? ""} maxLength={LIMITES_DO_CONTATO.nome} required autoFocus />
        </CampoForm>
        <CampoForm label="E-mail" htmlFor="contato-email">
          <Input id="contato-email" name="email" type="email" defaultValue={inicial?.email ?? ""} maxLength={LIMITES_DO_CONTATO.email} />
        </CampoForm>
        <CampoForm label="Telefone" htmlFor="contato-telefone">
          <Input id="contato-telefone" name="phone" type="tel" defaultValue={inicial?.phone ?? ""} maxLength={LIMITES_DO_CONTATO.telefone} />
        </CampoForm>
      </FieldGrid>

      <fieldset className="space-y-3">
        <legend className="c41-rotulo mb-2">Empresas e papéis</legend>
        {vinculos.map((v, i) => (
          <div key={v.chave} className="rounded-md border border-border bg-surface-2 p-3 space-y-3">
            <div className="flex items-end gap-2">
              <CampoForm label={`Empresa ${i + 1}`} htmlFor={`contato-empresa-${v.chave}`} required className="flex-1 min-w-0">
                <Select id={`contato-empresa-${v.chave}`} value={v.companyId} onChange={(e) => mudar(v.chave, { companyId: e.target.value })} required>
                  <option value="">Escolha a empresa…</option>
                  {empresas.map((e) => (
                    <option key={e.id} value={e.id} disabled={e.id !== v.companyId && escolhidas.has(e.id)}>
                      {e.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              {vinculos.length > 1 && (
                <IconButton title={`Tirar a empresa ${i + 1}`} onClick={() => setVinculos((vs) => vs.filter((x) => x.chave !== v.chave))}>
                  <Trash2 size={14} />
                </IconButton>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label={`Papéis na empresa ${i + 1}`}>
              {PAPEIS_DO_CONTATO.map((p) => (
                <Checkbox
                  key={p.codigo}
                  id={`contato-papel-${v.chave}-${p.codigo}`}
                  label={p.rotulo}
                  checked={v.roles.includes(p.codigo)}
                  onChange={() => alternarPapel(v, p.codigo)}
                />
              ))}
            </div>
            <CampoForm label="Cargo na empresa" htmlFor={`contato-cargo-${v.chave}`}>
              <Input
                id={`contato-cargo-${v.chave}`}
                value={v.jobTitle}
                onChange={(e) => mudar(v.chave, { jobTitle: e.target.value })}
                maxLength={LIMITES_DO_CONTATO.cargo}
              />
            </CampoForm>
          </div>
        ))}
        {vinculos.length < LIMITES_DO_CONTATO.empresas && (
          <Button type="button" variant="ghost" size="sm" onClick={acrescentar}>
            <Plus size={14} /> Outra empresa
          </Button>
        )}
      </fieldset>

      <CampoForm label="Observações" htmlFor="contato-notas">
        <Textarea id="contato-notas" name="notes" rows={3} defaultValue={inicial?.notes ?? ""} />
      </CampoForm>

      <FormFooter pending={isPending} pendingLabel="Salvando…" submitLabel={submitLabel} onCancel={onCancelar} erro={state?.error} />
    </form>
  );
}
