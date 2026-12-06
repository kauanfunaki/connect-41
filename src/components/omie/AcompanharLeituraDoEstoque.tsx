"use client";

// Enquanto a leitura do estoque anda em segundo plano (06/12/2026, MEL-1145),
// a tela se relê a cada 5 segundos — só o servidor, que lê do banco — e para
// quando a leitura termina (a página nova chega sem `lendo`). Com a aba
// escondida, espera. Não desenha nada: o aviso de "lendo" é da página.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVALO_MS = 5000;

export function AcompanharLeituraDoEstoque({ lendo }: { lendo: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!lendo) return;
    const relogio = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      router.refresh();
    }, INTERVALO_MS);
    return () => clearInterval(relogio);
  }, [lendo, router]);
  return null;
}
