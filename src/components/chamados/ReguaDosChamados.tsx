"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormFooter } from "@/components/ui/FormFooter";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { Input } from "@/components/ui/Input";
import { regua as salvarRegua } from "@/app/(app)/chamados/actions";
import type { Regua } from "@/lib/chamados/regua";
import { CampoForm } from "@/components/ui/CampoForm";

const CAMPOS: { chave: keyof Regua; rotulo: string; dica: string }[] = [
  { chave: "primeiroLembrete", rotulo: "1º lembrete", dica: "dias úteis esperando quem pediu" },
  { chave: "segundoLembrete", rotulo: "2º lembrete", dica: "dias úteis esperando quem pediu" },
  { chave: "encerrarNoDia", rotulo: "Encerrar sem retorno", dica: "dias úteis esperando quem pediu" },
  { chave: "diasParaFechar", rotulo: "Fechar o resolvido", dica: "dias úteis em que a resposta reabre" },
];

/**
 * A régua do chamado, na aba Prazos (02/12/2026, funcionalidade-980): os dias
 * úteis dos lembretes e do encerramento do chamado que espera quem pediu, e da
 * janela do Resolvido antes de Fechado. Padrão: 2 e 4; 5; 3.
 *
 * Desde 04/12/2026 (Ajustes Gerais 2, ponto 13, MEL-1070) é um cartão no
 * padrão das telas de configuração, ao lado do cartão dos prazos.
 */
export function ReguaDosChamados({ regua }: { regua: Regua }) {
  const router = useRouter();
  const [valores, setValores] = useState<Record<keyof Regua, string>>(() => Object.fromEntries(CAMPOS.map((c) => [c.chave, String(regua[c.chave])])) as Record<keyof Regua, string>);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState(false);
  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setOk(false);
    setBusy(true);
    void salvarRegua(Object.fromEntries(CAMPOS.map((c) => [c.chave, Number(valores[c.chave])])))
      .then((r) => {
        if (!r.ok) setErro(r.error);
        else {
          setOk(true);
          router.refresh();
        }
      })
      .catch(() => setErro("Falha ao salvar."))
      .finally(() => setBusy(false));
  }
  // Um cartão ao lado do de prazos, na mesma altura (04/12/2026, MEL-1070): os
  // quatro campos em duas colunas e o rodapé no pé do cartão.
  return (
    <SecaoDeConfiguracao
      id="lembretes"
      titulo="Lembretes e fechamento"
      descricao="Em dias úteis. O chamado que espera quem pediu recebe dois lembretes e, sem resposta, é resolvido por falta de retorno. O resolvido aceita a resposta de quem pediu (que o reabre) por alguns dias e depois fica fechado."
      className="h-full"
    >
      <form onSubmit={salvar} className="flex flex-1 flex-col">
        <fieldset disabled={busy} className="flex flex-1 flex-col gap-3">
          <legend className="sr-only">Lembretes e fechamento, em dias úteis</legend>
          {/* No CampoForm (02/12/2026, melhoria-977): era um <label> à mão, com a ajuda em 11px. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CAMPOS.map((c) => (
              <CampoForm key={c.chave} label={c.rotulo} htmlFor={`regua-${c.chave}`} helper={c.dica}>
                <Input
                  id={`regua-${c.chave}`}
                  compact
                  inputMode="numeric"
                  suffix="dias"
                  className="tabular-nums [&_input]:text-right"
                  value={valores[c.chave]}
                  onChange={(e) => {
                    setOk(false);
                    setValores((v) => ({ ...v, [c.chave]: e.target.value }));
                  }}
                />
              </CampoForm>
            ))}
          </div>
          <div className="mt-auto">
            <FormFooter
              pending={busy}
              size="sm"
              submitLabel="Salvar lembretes"
              erro={erro || undefined}
              nota={ok ? <span role="status" className="text-success-fg">Salvo.</span> : undefined}
            />
          </div>
        </fieldset>
      </form>
    </SecaoDeConfiguracao>
  );
}
