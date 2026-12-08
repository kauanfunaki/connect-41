"use client";

import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToast } from "@/components/ui/Toast";
import { ROTULO_DO_LIMITE, resumoDosLimites, type LimitesDaApi } from "@/lib/api-v1/limitesDoPlano";

// Os limites da API no cartão do plano (08/12/2026, fase 4 da API, FUN-1219): a
// linha com o resumo ("60/min · 20 mil/dia · 3 chaves · 0 webhooks") e o botão
// que abre a janela, como o "Escolher módulos" logo acima. "Voltar ao padrão"
// tira os números do plano, e vale o padrão do Connect.

const CAMPOS = ["porMinuto", "porDia", "chaves", "webhooks"] as const;

type Props = {
  planId: string;
  nomeDoPlano: string;
  /** Os limites que valem hoje (os do plano ou o padrão). */
  limites: LimitesDaApi;
  /** O plano tem números próprios; sem, vale o padrão. */
  proprios: boolean;
  action: (planId: string, dados: Record<string, unknown> | null) => Promise<{ error: string } | { ok: true }>;
};

export function LimitesDaApiDoPlano({ planId, nomeDoPlano, limites, proprios, action }: Props) {
  const [aberto, setAberto] = useState(false);
  const [valores, setValores] = useState<Record<(typeof CAMPOS)[number], string>>(() => Object.fromEntries(CAMPOS.map((c) => [c, String(limites[c])])) as Record<(typeof CAMPOS)[number], string>);
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();
  const toast = useToast();

  function abrir() {
    setValores(Object.fromEntries(CAMPOS.map((c) => [c, String(limites[c])])) as Record<(typeof CAMPOS)[number], string>);
    setErro(""); setAberto(true);
  }
  function gravar(dados: Record<string, unknown> | null) {
    setErro("");
    iniciar(async () => {
      const r = await action(planId, dados);
      if ("error" in r) { setErro(r.error); return; }
      toast.success(dados ? "Limites da API salvos." : "O plano voltou ao padrão da API.");
      setAberto(false);
    });
  }

  return (
    <div className="border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <span className="c41-rotulo">API</span>
        <span className="text-fs-2 text-fg-muted">{proprios ? "do plano" : "padrão"}</span>
      </div>
      <p className="mt-1.5 text-ui text-fg tnum">{resumoDosLimites(limites)}</p>
      <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={abrir}>
        <KeyRound size={14} aria-hidden /> Limites da API
      </Button>
      <Modal open={aberto} onClose={() => setAberto(false)} title={`Limites da API · ${nomeDoPlano}`}>
        <form
          className="flex flex-col gap-4"
          aria-label="Limites da API do plano"
          onSubmit={(e) => { e.preventDefault(); gravar(valores); }}
        >
          {CAMPOS.map((c) => (
            <CampoForm key={c} label={ROTULO_DO_LIMITE[c]} htmlFor={`limite-${planId}-${c}`} required>
              <Input
                id={`limite-${planId}-${c}`} type="number" inputMode="numeric" min={c === "chaves" || c === "webhooks" ? 0 : 1} step={1} required
                value={valores[c]} onChange={(e) => setValores((v) => ({ ...v, [c]: e.target.value }))}
              />
            </CampoForm>
          ))}
          {proprios && (
            <Button type="button" variant="link" className="self-start" onClick={() => gravar(null)} disabled={enviando}>
              Voltar ao padrão
            </Button>
          )}
          <FormFooter pending={enviando} submitLabel="Salvar limites" pendingLabel="Salvando…" onCancel={() => setAberto(false)} erro={erro || undefined} />
        </form>
      </Modal>
    </div>
  );
}
