"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { enderecoDaPasta } from "@/lib/drive/tela";

type Props = {
  /** A tela onde a busca está, sem `pasta` — "/arquivos/empresa/x" ou "/arquivos/internas". */
  base: string;
  /** A pasta aberta: limpar a busca volta para ela. */
  pastaId: string | null;
  /** O termo da busca que está na tela (`?busca=`). */
  termo: string | null;
  placeholder: string;
  className?: string;
};

/**
 * A busca por nome nas pastas de uma empresa ou do escritório. Saiu de dentro
 * do `NavegadorDeArquivos` em 06/12/2026 (MEL-1139): nas telas dos Arquivos ela
 * fica no cabeçalho, ao lado da ficha da empresa, numa linha só (pedido do
 * Kauan, para economizar espaço). A caixa de busca do Connect, com o "limpar"
 * próprio, que com uma busca na tela volta às pastas.
 */
export function BuscaDaPasta({ base, pastaId, termo: inicial, placeholder, className = "" }: Props) {
  const router = useRouter();
  const [termo, setTermo] = useState(inicial ?? "");
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        // Do formulário, e não do estado: no "limpar" o envio vem antes
        // de `termo` ser atualizado.
        const t = String(new FormData(e.currentTarget).get("busca") ?? "").trim();
        router.push(t ? enderecoDaPasta(base, null, { busca: t }) : enderecoDaPasta(base, pastaId));
      }}
    >
      <CampoDeBusca
        id="drive-busca"
        name="busca"
        compact
        placeholder={placeholder}
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        enviarAoLimpar={Boolean(inicial)}
        aria-label="Buscar arquivo pelo nome"
      />
    </form>
  );
}
