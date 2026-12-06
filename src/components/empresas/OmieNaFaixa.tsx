"use client";

// O estado do Omie da empresa em foco na faixa "Trabalhando em" (06/12/2026,
// MEL-1150, seção 10 B): de quando é o dado que a tela mostra, e o "Ler agora".
// Só nas telas que leem o espelho das contas (`telaComOOmieNaFaixa`).
//
// A leitura anda em segundo plano: o pedido volta na hora, a faixa diz
// "lendo…" e a tela se relê a cada 5 segundos até a leitura acabar.

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { estadoNaFaixa, telaComOOmieNaFaixa, type OmieDaFaixa, type TomDoEstado } from "@/lib/integracoes/omie/estadoDaLeitura";
import { lerOmieAgora } from "@/app/(app)/leitura-do-omie-actions";

const COR_DO_PONTO: Record<TomDoEstado, string> = {
  ok: "bg-success",
  atencao: "bg-warning",
  erro: "bg-danger",
  neutro: "bg-fg-muted",
};

const INTERVALO_MS = 5000;

export function OmieNaFaixa({ omie }: { omie: OmieDaFaixa }) {
  const { estado } = omie;
  const caminho = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  // O relógio parte da hora do servidor (a mesma na hidratação) e anda de minuto em minuto.
  const [agora, setAgora] = useState(() => new Date(omie.consultadoEm));
  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const lendo = estado.tipo === "lida" && estado.lendo;
  useEffect(() => {
    if (!lendo) return;
    const relogio = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      router.refresh();
    }, INTERVALO_MS);
    return () => clearInterval(relogio);
  }, [lendo, router]);

  if (!telaComOOmieNaFaixa(caminho)) return null;
  const mostrar = estadoNaFaixa(estado, agora);
  if (!mostrar) return null;

  return (
    <div className="flex flex-shrink-0 items-center gap-1.5" role="status">
      <span className="inline-flex items-center gap-1.5 text-helper text-fg-secondary" data-dica={mostrar.dica}>
        <span aria-hidden className={`size-2 rounded-full ${COR_DO_PONTO[mostrar.tom]}`} />
        <span className="hidden md:inline">{mostrar.texto}</span>
        <span className="sr-only md:hidden">{mostrar.texto}</span>
      </span>
      {mostrar.podeLer && (
        <Button
          variant="ghost"
          size="xs"
          loading={pendente}
          loadingLabel="Pedindo…"
          data-dica="Ler agora as contas desta empresa no Omie"
          onClick={() =>
            iniciar(async () => {
              const r = await lerOmieAgora();
              if (!r.ok) toast.error(r.erro);
              router.refresh();
            })
          }
        >
          <RefreshCw size={13} aria-hidden />
          <span className="hidden sm:inline">Ler agora</span>
        </Button>
      )}
    </div>
  );
}
