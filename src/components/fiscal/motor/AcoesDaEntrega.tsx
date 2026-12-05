"use client";

// As ações de linha de Entrega (04/12/2026, MIG-1056, desenho B): "Validar" na
// lista de SPED gerados e na aba Validação (com o acompanhamento da rodada) e
// "Marcar o nosso / o da Domínio" em O que foi entregue.

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { lerValidacaoNoMotor, validarArquivoNoMotor } from "@/app/(app)/sped-fiscal/motor-actions";
import { gravarDecisaoNoMotor } from "@/app/(app)/sped-fiscal/decisoes-actions";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { useChaveDeIdempotencia } from "./useChaveDeIdempotencia";

/**
 * Pede a pré-validação ao motor. O resultado chega na própria lista (a coluna
 * Pré-validação passa a "Validando"); o acompanhamento a cada 5 s fica no
 * detalhe do arquivo ("Ver").
 */
export function ValidarDaLista({ raiz, id, validando, permissao, rotulo = "Validar" }: { raiz: string; id: number; validando: boolean; permissao: PermissaoDeEscrita; /** "Revalidar" na aba Validação, quando já houve rodada. */ rotulo?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  if (!permissao.visivel) return null;
  const validar = () => startTransition(async () => {
    const r = await validarArquivoNoMotor({ raiz, id, chave });
    depoisDe(r);
    if (r.ok || r.codigo === "validacao_em_andamento") {
      toast.success(r.ok ? `Validação do arquivo #${id} pedida ao motor.` : r.mensagem);
      router.refresh();
      return;
    }
    toast.error(r.mensagem);
  });
  return <Button size="xs" variant="secondary" disabled={!permissao.pode || validando} title={permissao.motivo ?? (validando ? "Validação em andamento." : undefined)} loading={pendente} loadingLabel="Pedindo…" onClick={validar} aria-label={`${rotulo} o SPED #${id}`}>{rotulo}</Button>;
}

const CONSULTA_MS = 5000;
const LIMITE_MS = 5 * 60 * 1000;

/**
 * Enquanto algum arquivo da aba Validação está "validando", consulta o motor a
 * cada 5 s (por até 5 min, como o detalhe do arquivo) e recarrega a tela quando
 * a rodada termina. Não desenha nada: o aviso de "em andamento" é da tela.
 */
export function AtualizarEnquantoValida({ raiz, ids }: { raiz: string; ids: number[] }) {
  const router = useRouter();
  const chave = ids.join(",");
  useEffect(() => {
    if (!chave) return;
    const lista = chave.split(",").map(Number);
    const inicio = Date.now();
    const relogio = setInterval(async () => {
      if (Date.now() - inicio > LIMITE_MS) { clearInterval(relogio); return; }
      const lidas = await Promise.all(lista.map((id) => lerValidacaoNoMotor({ raiz, id }).catch(() => null)));
      if (lidas.some((r) => r?.ok && r.dados && r.dados.estado !== "validando")) {
        clearInterval(relogio);
        router.refresh();
      }
    }, CONSULTA_MS);
    return () => clearInterval(relogio);
  }, [chave, raiz, router]);
  return null;
}

/**
 * Troca o arquivo que vale na entrega da competência (`entrega_competencia`):
 * vira decisão do fiscal, à mão, e o recálculo pela regra não a sobrescreve.
 * Sem arquivo da Domínio, o motor recusa com a mensagem pronta.
 */
export function MarcarEntrega({ raiz, obrigacao, cnpj, competencia, para, rotuloDaCompetencia, permissao }: {
  raiz: string;
  obrigacao: string;
  cnpj: string;
  competencia: string;
  para: "nosso" | "dominio";
  /** A competência como a tela mostra (MM/AAAA). */
  rotuloDaCompetencia: string;
  permissao: PermissaoDeEscrita;
}) {
  const router = useRouter();
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [chave, , depoisDe] = useChaveDeIdempotencia();
  const [pendente, startTransition] = useTransition();
  if (!permissao.visivel) return null;
  const rotulo = para === "nosso" ? "Marcar o nosso" : "Marcar o da Domínio";
  const marcar = () => startTransition(async () => {
    const r = await gravarDecisaoNoMotor({ raiz, tipo: "entrega_competencia", chave: { obrigacao, cnpj, competencia }, valor: { origem: para, motivo: "escolha do fiscal" }, idempotencia: chave });
    depoisDe(r);
    setAberto(false);
    if (!r.ok) { toast.error(r.mensagem); return; }
    toast.success(para === "nosso" ? `O nosso arquivo passa a valer em ${rotuloDaCompetencia}.` : `O arquivo da Domínio passa a valer em ${rotuloDaCompetencia}.`);
    router.refresh();
  });
  return <>
    <Button size="xs" variant="secondary" disabled={!permissao.pode} title={permissao.motivo ?? undefined} loading={pendente} loadingLabel="Gravando…" onClick={() => setAberto(true)}>{rotulo}</Button>
    <ConfirmDialog open={aberto} title={para === "nosso" ? `Marcar o nosso arquivo em ${rotuloDaCompetencia}?` : `Marcar o arquivo da Domínio em ${rotuloDaCompetencia}?`}
      description="Vira escolha do fiscal: o recálculo pela regra não a sobrescreve."
      confirmLabel={rotulo} cancelLabel="Voltar" onConfirm={marcar} onCancel={() => setAberto(false)} />
  </>;
}
