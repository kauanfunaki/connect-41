"use client";

import { useState, useTransition } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { salvarComentario } from "@/app/(app)/controladoria/actions";

/** O comentário do relatório do mês (17/12/2026, FUN-1432). */
export function ComentarioDoRelatorio({ mes, comentario, podeEditar }: { mes: string; comentario: string; podeEditar: boolean }) {
  const toast = useToast();
  const [texto, setTexto] = useState(comentario);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  if (!podeEditar) return <p className="whitespace-pre-wrap text-body text-fg-secondary">{comentario || "Nenhum comentário neste mês."}</p>;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        iniciar(async () => {
          const r = await salvarComentario(mes, texto);
          if (!r.ok) return setErro(r.erro);
          toast.success(r.mensagem ?? "Comentário salvo.");
        });
      }}
    >
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={6} maxLength={4000} aria-label="Comentário da Controladoria" placeholder="Ex.: duas saídas por encerramento da empresa; os atrasos do Fiscal vieram da troca de sistema." />
      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex justify-end">
        <Button type="submit" size="sm" loading={salvando} disabled={texto === comentario}>
          Salvar comentário
        </Button>
      </div>
    </form>
  );
}
