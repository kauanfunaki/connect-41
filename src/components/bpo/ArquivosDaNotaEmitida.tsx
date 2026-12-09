"use client";

import { useState } from "react";
import { FileCode2, FileText } from "lucide-react";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useToast } from "@/components/ui/Toast";
import type { FormatoDoArquivo, OpcaoDoArquivo } from "@/lib/bpo/arquivosDaNota";

/** O nome do arquivo do `Content-Disposition` da rota. */
export function nomeDaResposta(disposicao: string | null, padrao: string): string {
  const m = /filename="([^"]+)"/.exec(disposicao ?? "");
  return m?.[1] ?? padrao;
}

/**
 * O "⋯" da linha das Notas emitidas (09/12/2026, MEL-1293): "Baixar PDF" e
 * "Baixar XML". Baixar é ação que sai da linha, e são duas: vão no menu (a
 * regra de 30/09 e o "baixar no ⋯" da lista com título). Cada uma diz de onde
 * o arquivo vem; a que não tem de onde fica desabilitada, com o motivo — some
 * com ela e a pessoa procura onde está o XML da NFS-e.
 *
 * O arquivo vem do SPED ou do Omie na hora, e pode falhar (o Omie fora, o
 * link vencido): a tela pede à rota e mostra o motivo num aviso, em vez de um
 * `<a download>` que baixaria a mensagem de erro como arquivo. O link que o
 * servidor não busca (fora do omie.com.br, como o da prefeitura) abre numa aba.
 */
export function ArquivosDaNotaEmitida({ id, nome, arquivos }: { id: string; nome: string; arquivos: Record<FormatoDoArquivo, OpcaoDoArquivo> }) {
  const toast = useToast();
  const [baixando, setBaixando] = useState<FormatoDoArquivo | null>(null);

  async function baixar(formato: FormatoDoArquivo) {
    if (baixando) return;
    setBaixando(formato);
    // O menu fecha no clique: o aviso diz que o arquivo está a caminho (o Omie pode levar uns segundos).
    toast.show(`Buscando o ${formato.toUpperCase()} da ${nome}…`, "info");
    try {
      const r = await fetch(`/api/notas-emitidas/${encodeURIComponent(id)}?formato=${formato}`, { headers: { Accept: "application/json" }, cache: "no-store" });
      const json = (r.headers.get("Content-Type") ?? "").includes("application/json");
      if (!r.ok || json) {
        const corpo = (json ? await r.json().catch(() => null) : null) as { error?: string; link?: string } | null;
        if (r.ok && corpo?.link) {
          const aba = window.open(corpo.link, "_blank");
          if (aba) aba.opener = null;
          else window.location.assign(corpo.link);
          return;
        }
        toast.error(corpo?.error ?? `Não deu para baixar o ${formato.toUpperCase()} da ${nome}. Tente de novo.`);
        return;
      }
      const url = URL.createObjectURL(await r.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeDaResposta(r.headers.get("Content-Disposition"), `${nome}.${formato}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast.error("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setBaixando(null);
    }
  }

  const item = (formato: FormatoDoArquivo, icone: React.ReactNode, close: () => void) => {
    const a = arquivos[formato];
    return (
      <ItemDoMenu
        icone={icone}
        disabled={!a.disponivel || baixando !== null}
        descricao={a.descricao}
        onClick={() => {
          close();
          void baixar(formato);
        }}
      >
        {formato === "pdf" ? "Baixar PDF" : "Baixar XML"}
      </ItemDoMenu>
    );
  };

  return (
    <MenuDeMaisAcoes rotulo={`Baixar arquivos da ${nome}`} width={280} sempreMenu>
      {({ close }) => (
        <>
          {item("pdf", <FileText />, close)}
          {item("xml", <FileCode2 />, close)}
        </>
      )}
    </MenuDeMaisAcoes>
  );
}
