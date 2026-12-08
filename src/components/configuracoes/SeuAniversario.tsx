"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Cake, Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { MESES } from "@/lib/datas/calendario";
import { aniversarioPorExtenso } from "@/lib/home/ocasioes";
import type { AniversarioState } from "@/app/(app)/configuracoes/actions";

type Acao = (prev: AniversarioState, form: FormData) => Promise<AniversarioState>;

type Props = {
  /** "MM-DD" informado aqui, ou nulo. */
  aniversario: string | null;
  /** "MM-DD" da ficha de colaborador ligada à conta, usado quando o de cima é nulo. */
  daFicha: string | null;
  action: Acao;
};

/**
 * Sua conta › Aniversário (07/12/2026, FUN-1066): só dia e mês, para a
 * abertura do dia lembrar o aniversário. A linha mostra a data (ou "Não
 * informado") e o botão abre a janela com Dia e Mês, como a Senha. Sem data
 * aqui, vale a da ficha de colaborador ligada à conta, se houver.
 */
export function SeuAniversario({ aniversario, daFicha, action }: Props) {
  const [aberta, setAberta] = useState(false);
  const [vez, setVez] = useState(0);
  const vale = aniversario ?? daFicha;

  function abrir() {
    setVez((v) => v + 1);
    setAberta(true);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex size-10 flex-shrink-0 items-center justify-center rounded-lg bg-surface-hover text-fg-secondary" aria-hidden>
          <Cake size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium text-fg">{vale ? aniversarioPorExtenso(vale) : "Não informado"}</p>
          <p className="text-helper text-fg-muted">
            {aniversario
              ? "No dia, a abertura do Connect deseja feliz aniversário. Os colegas só veem se você ligar em “O que os colegas veem”."
              : daFicha
                ? "Da sua ficha de colaborador. No dia, a abertura do Connect deseja feliz aniversário. Os colegas só veem se você ligar em “O que os colegas veem”."
                : "Informe dia e mês para a abertura do dia lembrar o seu aniversário. Os colegas só veem se você ligar em “O que os colegas veem”."}
          </p>
        </div>
        <Button variant="secondary" onClick={abrir}>
          <Pencil size={14} aria-hidden /> {aniversario ? "Alterar" : "Informar"}
        </Button>
      </div>

      <Modal open={aberta} onClose={() => setAberta(false)} title="Seu aniversário">
        <FormularioDoAniversario key={vez} action={action} inicial={vale} podeRemover={!!aniversario} fechar={() => setAberta(false)} />
      </Modal>
    </>
  );
}

function FormularioDoAniversario({ action, inicial, podeRemover, fechar }: { action: Acao; inicial: string | null; podeRemover: boolean; fechar: () => void }) {
  const [state, formAction, isPending] = useActionState(action, null);
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const remover = useRef<HTMLInputElement>(null);
  const [mesInicial, diaInicial] = inicial ? inicial.split("-").map(Number) : [null, null];

  useEffect(() => {
    if (!state || !("success" in state)) return;
    toast.success("Aniversário salvo.");
    fechar();
  }, [state, toast, fechar]);

  function removerData() {
    if (remover.current) remover.current.value = "1";
    form.current?.requestSubmit();
  }

  return (
    <form ref={form} action={formAction} className="space-y-4">
      <p className="text-ui text-fg-secondary">Só dia e mês: o ano não é pedido. Os colegas só veem a data se você ligar em “O que os colegas veem”.</p>
      <input ref={remover} type="hidden" name="remover" defaultValue="0" />
      <FieldGrid>
        <CampoForm label="Dia" htmlFor="aniversario-dia" required>
          <Select id="aniversario-dia" name="dia" required defaultValue={diaInicial ? String(diaInicial) : ""}>
            <option value="" disabled>
              Escolha
            </option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={String(i + 1)}>
                {i + 1}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Mês" htmlFor="aniversario-mes" required>
          <Select id="aniversario-mes" name="mes" required defaultValue={mesInicial ? String(mesInicial) : ""}>
            <option value="" disabled>
              Escolha
            </option>
            {MESES.map((nome, i) => (
              <option key={nome} value={String(i + 1)}>
                {nome[0]!.toUpperCase() + nome.slice(1)}
              </option>
            ))}
          </Select>
        </CampoForm>
      </FieldGrid>

      <FormFooter
        pending={isPending}
        onCancel={fechar}
        erro={state && "error" in state ? state.error : null}
        secundaria={podeRemover ? { rotulo: "Remover", variant: "ghost", onClick: removerData } : undefined}
      />
    </form>
  );
}
