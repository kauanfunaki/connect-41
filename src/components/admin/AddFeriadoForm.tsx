"use client";

import { useActionState, useState } from "react";
import { ArrowLeftRight, CalendarOff, Landmark, Palmtree } from "lucide-react";
import type { HolidayState } from "@/app/(app)/admin/feriados/actions";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { FormFooter } from "@/components/ui/FormFooter";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { MAXIMO_DE_FERIAS_COLETIVAS, ROTULO_DO_TIPO, type TipoDoDia } from "@/lib/datas/diasSemExpediente";

/** O "+ Novo dia" do cabeçalho de /admin/feriados. */
export function NovoFeriado({ action }: { action: Props["action"] }) {
  return (
    <JanelaDeCadastro rotulo="Novo dia">
      {(fechar) => <AddFeriadoForm action={action} onSucesso={fechar} onCancelar={fechar} />}
    </JanelaDeCadastro>
  );
}

type Props = {
  action: (prev: HolidayState, form: FormData) => Promise<HolidayState>;
  /** Fecha a janela quando o cadastro dá certo. */
  onSucesso: () => void;
  onCancelar: () => void;
};

const OPCOES: { valor: TipoDoDia; icone: React.ReactNode; descricao: string }[] = [
  { valor: "FERIADO", icone: <Landmark />, descricao: "Estadual ou municipal. Vale também para vencimento e data legal." },
  { valor: "SEM_EXPEDIENTE", icone: <CalendarOff />, descricao: "Ponte ou outro dia em que o escritório não abre." },
  { valor: "TROCA", icone: <ArrowLeftRight />, descricao: "O escritório trabalha no feriado e folga em outro dia." },
  { valor: "FERIAS_COLETIVAS", icone: <Palmtree />, descricao: `Um período, de até ${MAXIMO_DE_FERIAS_COLETIVAS} dias.` },
];

const NOME_SUGERIDO: Record<TipoDoDia, string> = {
  FERIADO: "",
  SEM_EXPEDIENTE: "Ponte",
  TROCA: "Troca de feriado",
  FERIAS_COLETIVAS: "Férias coletivas",
};

// Na janela do "+ Novo dia", no cabeçalho da tela (escolha 5A, 08/10/2026).
// Desde 07/12/2026 (FUN-1192) o cadastro guarda também os dias sem expediente
// do escritório: o tipo vem primeiro e troca os campos de data.
export function AddFeriadoForm({ action, onSucesso, onCancelar }: Props) {
  const [tipo, setTipo] = useState<TipoDoDia>("FERIADO");
  const [state, formAction, isPending] = useActionState(async (anterior: HolidayState, form: FormData) => {
    const r = await action(anterior, form);
    if (!r) onSucesso();
    return r;
  }, null);

  return (
    <form action={formAction} className="space-y-4">
      <RadioGroup<TipoDoDia>
        name="kind"
        legenda="Tipo"
        colunas="sm:grid-cols-2"
        valor={tipo}
        onChange={setTipo}
        opcoes={OPCOES.map((o) => ({ ...o, rotulo: ROTULO_DO_TIPO[o.valor] }))}
      />

      {tipo === "FERIAS_COLETIVAS" ? (
        <FieldGrid columns="sm:grid-cols-2">
          <CampoForm label="Primeiro dia" htmlFor="date" required>
            <CampoData id="date" name="date" required />
          </CampoForm>
          <CampoForm label="Último dia" htmlFor="endDate" required>
            <CampoData id="endDate" name="endDate" required />
          </CampoForm>
        </FieldGrid>
      ) : tipo === "TROCA" ? (
        <FieldGrid columns="sm:grid-cols-2">
          <CampoForm label="Folga em" htmlFor="date" required>
            <CampoData id="date" name="date" required />
          </CampoForm>
          <CampoForm label="No lugar do feriado de" htmlFor="workedDate" required helper="Nesse dia o escritório trabalha.">
            <CampoData id="workedDate" name="workedDate" required />
          </CampoForm>
        </FieldGrid>
      ) : (
        <CampoForm label="Data" htmlFor="date" required>
          <CampoData id="date" name="date" required />
        </CampoForm>
      )}

      {/* A chave troca com o tipo: o nome sugerido entra de novo ao trocar. */}
      <CampoForm label="Nome" htmlFor="name" required>
        <Input key={tipo} id="name" name="name" type="text" required maxLength={120} defaultValue={NOME_SUGERIDO[tipo]} />
      </CampoForm>

      <FormFooter
        pending={isPending}
        pendingLabel="Cadastrando…"
        submitLabel="Cadastrar"
        onCancel={onCancelar}
        erro={state?.error}
      />
    </form>
  );
}
