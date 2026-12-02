"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { FotoComCamera } from "@/components/configuracoes/FotoComCamera";

/**
 * A logo na capa da Empresa (tenant) e do detalhe do Workspace (Ajustes Gerais
 * 6B, P4 · B1 e C1, 02/12/2026). É o mesmo `Tenant.logoUrl` nas duas telas, e
 * o mesmo endereço de envio do antigo "Foto do workspace": trocar numa muda na
 * outra, no topo do Connect e no portal.
 */
export function LogoDaEmpresa({ tenantId, nome, logoUrl }: { tenantId: string; nome: string; logoUrl: string | null }) {
  const [src, setSrc] = useState(logoUrl);
  const router = useRouter();
  const toast = useToast();
  const endereco = `/api/admin/workspaces/${tenantId}/logo`;

  async function enviar(recorte: Blob): Promise<string | null> {
    try {
      const form = new FormData();
      form.append("logo", recorte, `logo.${recorte.type.split("/")[1] ?? "jpg"}`);
      const res = await fetch(endereco, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) return data.error ?? "Erro ao enviar a logo.";
      setSrc(data.logoUrl);
      toast.success("Logo atualizada.");
      // A logo também aparece no topo do Connect e na prévia da Aparência.
      router.refresh();
      return null;
    } catch {
      return "Erro ao enviar a logo.";
    }
  }

  async function remover(): Promise<string | null> {
    try {
      const res = await fetch(endereco, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) return data.error ?? "Erro ao remover a logo.";
      setSrc(null);
      toast.success("Logo removida.");
      router.refresh();
      return null;
    } catch {
      return "Erro ao remover a logo.";
    }
  }

  return <FotoComCamera src={src} nome={nome} quadrada rotulo="Trocar logo" enviar={enviar} remover={remover} />;
}
