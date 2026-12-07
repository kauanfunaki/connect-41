"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

/**
 * Entrega ao navegador o arquivo de uma resposta, ou devolve o motivo de não
 * ter vindo. Pelo `fetch`, e não por um `<a download>`: o ZIP sai do motor do
 * SPED em até quatro pedidos e leva segundos, e quando não sai (lista grande
 * demais, motor fora) a pessoa lê o motivo num aviso, não numa página de JSON.
 */
export async function salvarResposta(resposta: Response | null, nomePadrao: string): Promise<string | null> {
  if (!resposta?.ok) {
    const corpo = (await resposta?.json().catch(() => null)) as { error?: string } | null;
    return corpo?.error ?? "Não deu para baixar agora. Confira a internet e tente de novo.";
  }
  const nome = /filename="([^"]+)"/.exec(resposta.headers.get("Content-Disposition") ?? "")?.[1] ?? nomePadrao; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  salvarBlob(await resposta.blob(), nome);
  return null;
}

/** Baixa um conteúdo montado na própria tela (o CSV da conferência). */
export function salvarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  // O clique já entregou o arquivo ao navegador; soltar o endereço logo depois.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * "Baixar todos em ZIP" da lista do acervo (04/12/2026, MIG-1056, fase 4): os
 * XML da lista com os filtros da tela, num arquivo só, com o que ficou de fora
 * listado dentro dele.
 */
export function BaixarTodosEmZip({ href }: { href: string }) {
  const [baixando, setBaixando] = useState(false);
  const toast = useToast();
  async function baixar() {
    setBaixando(true);
    try {
      const motivo = await salvarResposta(await fetch(href).catch(() => null), "xmls.zip");
      if (motivo) toast.error(motivo);
    } finally {
      setBaixando(false);
    }
  }
  return (
    <Button type="button" variant="secondary" size="sm" onClick={baixar} loading={baixando} loadingLabel="Montando o ZIP…" title="Os XML da lista, com os filtros da tela">
      <Download size={14} aria-hidden /> Baixar todos em ZIP
    </Button>
  );
}
