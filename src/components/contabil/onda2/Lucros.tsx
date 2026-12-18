"use client";

import { useActionState, useState } from "react";
import { Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SlideOver } from "@/components/ui/SlideOver";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CampoData } from "@/components/ui/CampoData";
import { CampoMes } from "@/components/ui/CampoMes";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmActionButton } from "@/components/ui/ConfirmActionButton";
import { useToast } from "@/components/ui/Toast";
import type { ActionState } from "@/lib/actionState";
import { BASES_DO_LIMITE } from "@/lib/contabil/lucros/regras";
import { useAoTerminar } from "./useAoTerminar";

type Acao = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** Registrar um pagamento de lucros a um sócio do quadro societário. */
export function NovoPagamento({ companyId, socios, mesPadrao, action }: { companyId: string; socios: { id: string; nome: string }[]; mesPadrao: string; action: Acao }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success("Pagamento registrado.");
  });
  return (
    <>
      <Button onClick={() => setAberto(true)} disabled={socios.length === 0} title={socios.length === 0 ? "Cadastre os sócios no quadro societário da empresa." : undefined}>
        <Plus size={14} aria-hidden /> Registrar pagamento
      </Button>
      <SlideOver open={aberto} onClose={() => setAberto(false)} title="Pagamento de lucros" width="max-w-lg">
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <CampoForm label="Sócio" htmlFor="lucro-socio" required dica="Do quadro societário da empresa.">
            <Select id="lucro-socio" name="partnerId" defaultValue="" required busca={socios.length > 8}>
              <option value="">Escolha…</option>
              {socios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </Select>
          </CampoForm>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Mês do pagamento" htmlFor="lucro-mes" required>
              <CampoMes id="lucro-mes" name="competencia" defaultValue={mesPadrao} required />
            </CampoForm>
            <CampoForm label="Data do pagamento" htmlFor="lucro-data">
              <CampoData id="lucro-data" name="dataPagamento" />
            </CampoForm>
          </div>
          <CampoForm label="Valor" htmlFor="lucro-valor" required>
            <Input id="lucro-valor" name="valor" inputMode="decimal" placeholder="0,00" prefix="R$" required />
          </CampoForm>
          <Checkbox
            id="lucro-transicao"
            name="foraDaRetencao"
            label="Lucro de resultado até 2025, com distribuição aprovada até 31/12/2025"
            helper="Fica fora da retenção (Lei 15.270/2025, art. 6º-A, § 3º) e da soma do mês."
          />
          <CampoForm label="Observações" htmlFor="lucro-obs">
            <Textarea id="lucro-obs" name="observacao" rows={2} maxLength={500} />
          </CampoForm>
          <FormFooter pending={isPending} submitLabel="Registrar" pendingLabel="Registrando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

/** O limite isento do ano, informado pelo Contábil: só dá o aviso. */
export function LimiteDoAno({ companyId, ano, atual, action }: { companyId: string; ano: number; atual: { valor: string; base: string; observacao: string | null } | null; action: Acao }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success("Limite gravado.");
  });
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAberto(true)}>
        {atual ? "Mudar limite isento" : "Informar limite isento"}
      </Button>
      <SlideOver open={aberto} onClose={() => setAberto(false)} title={`Limite isento de ${ano}`} width="max-w-md">
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="companyId" value={companyId} />
          <input type="hidden" name="ano" value={ano} />
          <CampoForm label="Base" htmlFor="limite-base" required>
            <Select id="limite-base" name="base" defaultValue={atual?.base ?? "PRESUMIDO"} required>
              {Object.entries(BASES_DO_LIMITE).map(([v, r]) => (
                <option key={v} value={v}>
                  {r}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Valor do limite" htmlFor="limite-valor" dica="Deixe vazio para tirar o limite do ano.">
            <Input id="limite-valor" name="valor" defaultValue={atual?.valor ?? ""} inputMode="decimal" placeholder="0,00" prefix="R$" />
          </CampoForm>
          <CampoForm label="Como foi calculado" htmlFor="limite-obs">
            <Textarea id="limite-obs" name="observacao" defaultValue={atual?.observacao ?? ""} rows={3} maxLength={500} />
          </CampoForm>
          <FormFooter pending={isPending} submitLabel="Gravar" pendingLabel="Gravando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

/** Os parâmetros da retenção do escritório: o limite do mês e a alíquota (os da lei como padrão). */
export function ParametrosDaRetencao({ limite, aliquota, action }: { limite: string; aliquota: string; action: Acao }) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  useAoTerminar(isPending, state, () => {
    setAberto(false);
    toast.success("Parâmetros gravados.");
  });
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAberto(true)}>
        <Settings2 size={14} aria-hidden /> Parâmetros
      </Button>
      <SlideOver open={aberto} onClose={() => setAberto(false)} title="Parâmetros da retenção" width="max-w-md">
        <form action={formAction} className="flex flex-col gap-4">
          <p className="text-helper text-fg-muted">Valem para todas as empresas do escritório. Os da Lei 15.270/2025 são R$ 50.000,00 no mês e 10% sobre o total pago.</p>
          <CampoForm label="Limite do mês por sócio" htmlFor="param-limite" required>
            <Input id="param-limite" name="limiteMensal" defaultValue={limite} inputMode="decimal" prefix="R$" required />
          </CampoForm>
          <CampoForm label="Alíquota (%)" htmlFor="param-aliquota" required>
            <Input id="param-aliquota" name="aliquota" defaultValue={aliquota} inputMode="decimal" required />
          </CampoForm>
          <FormFooter pending={isPending} submitLabel="Gravar" pendingLabel="Gravando…" onCancel={() => setAberto(false)} erro={state?.error} />
        </form>
      </SlideOver>
    </>
  );
}

export function EnviarInforme({ socio, ano, action }: { socio: string; ano: number; action: () => Promise<ActionState> }) {
  return (
    <ConfirmActionButton
      action={action}
      label="Enviar pelo portal"
      title={`Enviar o informe de ${ano} de ${socio}?`}
      description="O informe em PDF vai para Envios no portal da empresa, como os documentos enviados ao cliente. Cada clique manda um envio novo."
      confirmLabel="Enviar"
      successMessage="Informe enviado pelo portal."
    />
  );
}

export function ExcluirPagamento({ action }: { action: () => Promise<ActionState> }) {
  return (
    <ConfirmActionButton action={action} label="Excluir" title="Excluir este pagamento?" description="Sai da soma do mês, da retenção e do informe." confirmLabel="Excluir" successMessage="Pagamento excluído." destructive variant="ghost" />
  );
}
