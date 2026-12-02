"use client";

import { useId } from "react";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";

/**
 * "Pessoa" do Resumo do Controle interno (02/12/2026, melhoria-956): todas ou
 * uma, com busca, no desenho do seletor de empresa (rótulo à vista, a troca
 * navega sozinha). O período e a data vão junto — `base` vem pronto do
 * servidor, com tudo menos a pessoa.
 */
export function SeletorDePessoaDoResumo({ pessoas, pessoaId, base }: { pessoas: { id: string; name: string }[]; pessoaId: string | null; base: string }) {
  const { ir } = useNavegarSemRecarregar();
  const id = useId();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-ui font-medium text-fg-secondary">
        Pessoa
      </label>
      <SearchableSelect
        key={pessoaId ?? ""}
        id={id}
        name="pessoa"
        compact
        className="min-w-0 flex-1 sm:flex-none sm:w-64"
        aria-label="Pessoa"
        options={pessoas.map((p) => ({ value: p.id, label: p.name }))}
        avatar
        defaultValue={pessoaId ?? ""}
        vazioLabel="Todas"
        placeholder="Buscar pessoa…"
        onChange={(v) => {
          if ((v || null) === pessoaId) return;
          ir(v ? `${base}${base.includes("?") ? "&" : "?"}pessoa=${encodeURIComponent(v)}` : base);
        }}
      />
    </div>
  );
}
