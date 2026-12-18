"use client";

import { useRouter } from "next/navigation";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";

/** A conta do razão: escolher leva ao endereço com `conta=` (a tela é do servidor). */
export function EscolhaDaConta({ opcoes, conta, hrefBase }: { opcoes: Opcao[]; conta: string | null; hrefBase: string }) {
  const router = useRouter();
  return (
    <SearchableSelect
      name="conta"
      aria-label="Conta do razão"
      compact
      className="w-96 max-w-full"
      options={opcoes}
      defaultValue={conta ?? ""}
      placeholder="Escolha a conta"
      onChange={(v) => { if (v) router.push(`${hrefBase}&conta=${encodeURIComponent(v)}`); }}
    />
  );
}
