"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { BotaoDaDica } from "@/components/dre/BotaoDaDica";
import { regua as salvarRegua } from "@/app/(app)/chamados/actions";
import type { Regua } from "@/lib/chamados/regua";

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
  return (
    <form onSubmit={salvar} className="space-y-3">
      {/* Menos texto (MEL-979): como a régua funciona foi para o "?" do título. */}
      <div className="flex items-center gap-1">
        <h2 className="text-fs-4 font-semibold text-fg">Lembretes e fechamento</h2>
        <BotaoDaDica rotulo="os lembretes e o fechamento" dica="O chamado que espera quem pediu recebe dois lembretes e, sem resposta, é resolvido por falta de retorno. O resolvido aceita a resposta de quem pediu (que o reabre) por alguns dias e depois fica fechado." />
      </div>
      <fieldset disabled={busy} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <legend className="sr-only">Lembretes e fechamento, em dias úteis</legend>
        {CAMPOS.map((c) => (
          <label key={c.chave} className="flex flex-col gap-1 text-label font-medium text-fg">
            {c.rotulo}
            <Input
              compact
              inputMode="numeric"
              suffix="dias"
              value={valores[c.chave]}
              onChange={(e) => {
                setOk(false);
                setValores((v) => ({ ...v, [c.chave]: e.target.value }));
              }}
              aria-describedby={`regua-${c.chave}`}
            />
            <span id={`regua-${c.chave}`} className="text-fs-1 font-normal text-fg-muted">
              {c.dica}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={busy}>
          Salvar lembretes e fechamento
        </Button>
        {erro && <p role="alert" className="text-helper text-danger">{erro}</p>}
        {ok && <p role="status" className="text-helper text-success-fg">Salvo.</p>}
      </div>
    </form>
  );
}
