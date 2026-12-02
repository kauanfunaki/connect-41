"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { FotoComCamera } from "./FotoComCamera";

/** A foto da capa do Meu perfil: envia para `/api/users/me/photo`, como o formulário antigo. */
export function FotoDoMeuPerfil({ photoUrl, nome }: { photoUrl: string | null; nome: string }) {
  const [src, setSrc] = useState(photoUrl);
  const router = useRouter();
  const toast = useToast();

  async function enviar(recorte: Blob): Promise<string | null> {
    try {
      const form = new FormData();
      form.append("photo", recorte, `photo.${recorte.type.split("/")[1] ?? "jpg"}`);
      const res = await fetch("/api/users/me/photo", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) return data.error ?? "Erro ao enviar foto.";
      setSrc(data.photoUrl);
      toast.success("Foto atualizada.");
      // O avatar também vive no cabeçalho, montado no servidor.
      router.refresh();
      return null;
    } catch {
      return "Erro ao enviar foto.";
    }
  }

  return <FotoComCamera src={src} nome={nome} rotulo="Trocar foto" enviar={enviar} />;
}
