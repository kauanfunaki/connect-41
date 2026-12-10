"use client";

import { useState } from "react";

/**
 * Baixa o arquivo da rota na mesma tela (09/12/2026, MEL-1280: saiu do
 * `FormularioDeDownload` para o formulário único de Documentos e relatórios
 * usar também). Devolve a frase do erro da rota, ou null quando baixou.
 */
export async function baixarPelaApi(url: string): Promise<string | null> {
  try {
    const resposta = await fetch(url);
    if (!resposta.ok) {
      const corpo = (await resposta.json().catch(() => null)) as { error?: string } | null;
      return corpo?.error ?? "Não foi possível gerar o arquivo. Tente de novo.";
    }
    const disposicao = resposta.headers.get("Content-Disposition") ?? "";
    const nome = /filename\*=UTF-8''([^;]+)/.exec(disposicao)?.[1] ?? /filename="?([^";]+)"?/.exec(disposicao)?.[1] ?? "arquivo";
    const endereco = URL.createObjectURL(await resposta.blob());
    const link = document.createElement("a");
    link.href = endereco;
    link.download = decodeURIComponent(nome);
    link.click();
    URL.revokeObjectURL(endereco);
    return null;
  } catch {
    return "Não foi possível gerar o arquivo. Tente de novo.";
  }
}

/**
 * Formulário GET que baixa o arquivo na mesma tela (08/12/2026, funcionalidade-861).
 * Era um `<form target="_blank">`: quando a rota recusava (ano sem competência
 * fechada, colaborador sem contrato), a aba nova mostrava o JSON do erro. Agora o
 * arquivo vem por `fetch` e, se a rota recusar, a frase do erro aparece ao lado
 * dos botões, como nos formulários do DP. O botão clicado vai junto (`formato`).
 */
export function FormularioDeDownload({ action, className = "", children }: { action: string; className?: string; children: React.ReactNode }) {
  const [erro, setErro] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);

  async function baixar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    const busca = new URLSearchParams([...dados].map(([k, v]) => [k, String(v)]));
    setErro(null);
    setBaixando(true);
    try {
      setErro(await baixarPelaApi(`${action}?${busca}`));
    } finally {
      setBaixando(false);
    }
  }

  return (
    <form action={action} method="get" onSubmit={baixar} aria-busy={baixando} className={className}>
      {children}
      {(baixando || erro) && (
        <span role="status" className={`text-fs-2 ${erro ? "text-danger" : "text-fg-muted"}`}>
          {erro ?? "Gerando…"}
        </span>
      )}
    </form>
  );
}
