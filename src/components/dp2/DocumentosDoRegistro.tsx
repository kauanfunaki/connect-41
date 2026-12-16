"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Download, FolderInput } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToastSeHouver } from "@/components/ui/Toast";
import { baixarPelaApi } from "@/components/dp2/FormularioDeDownload";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";

/**
 * Os documentos de um registro gravado do DP (17/12/2026, FUN-1276 e
 * FUN-1277): um botão por PDF e o "Guardar nos Arquivos", que guarda todos de
 * uma vez. Fica dentro da janela do recibo das férias e do termo da rescisão.
 * A recusa da rota e o que falta no cadastro vão no aviso rápido.
 */
export function DocumentosDoRegistro({ documentos, guardar }: { documentos: { rotulo: string; url: string }[]; guardar?: { acao: AcaoDoDp2; campos: Record<string, string> } }) {
  const avisos = useToastSeHouver();
  const [baixando, setBaixando] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  async function baixar(url: string) {
    setBaixando(url);
    try {
      const erro = await baixarPelaApi(url);
      if (erro) avisos?.error(erro);
    } finally {
      setBaixando(null);
    }
  }
  function guardarTodos() {
    if (!guardar) return;
    const dados = new FormData();
    for (const [k, v] of Object.entries(guardar.campos)) dados.set(k, v);
    iniciar(async () => {
      const r = await chamarComSessao(() => guardar.acao(null, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((x) => x.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      });
      if (r?.ok) avisos?.success(r.texto);
      else if (r) avisos?.error(r.texto);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {documentos.map((d) => (
        <Button key={d.url} type="button" variant="secondary" size="sm" loading={baixando === d.url} loadingLabel="Gerando…" onClick={() => baixar(d.url)}>
          <Download size={14} aria-hidden="true" />
          {d.rotulo}
        </Button>
      ))}
      {guardar && (
        <Button type="button" variant="ghost" size="sm" loading={guardando} loadingLabel="Guardando…" onClick={guardarTodos}>
          <FolderInput size={14} aria-hidden="true" />
          Guardar nos Arquivos
        </Button>
      )}
    </div>
  );
}
