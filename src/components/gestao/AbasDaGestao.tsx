"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { BellRing, Clock, LayoutDashboard, Megaphone, TrendingUp, Users } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";

type Aba = "painel" | "alertas" | "coordenadores" | "produtividade" | "horas" | "diretoria";

export const ABAS_DA_GESTAO: { chave: Aba; rotulo: string; href: string; icone: React.ReactNode }[] = [
  { chave: "painel", rotulo: "Painel", href: "/gestao", icone: <LayoutDashboard /> },
  { chave: "alertas", rotulo: "Alertas", href: "/gestao/alertas", icone: <BellRing /> },
  { chave: "coordenadores", rotulo: "Coordenadores", href: "/gestao/coordenadores", icone: <Users /> },
  // A produtividade por pessoa (05/11/2026, Gestão C).
  { chave: "produtividade", rotulo: "Produtividade", href: "/gestao/produtividade", icone: <TrendingUp /> },
  { chave: "horas", rotulo: "Horas de operação", href: "/gestao/horas", icone: <Clock /> },
  // O que o Societário marcou para os sócios (02/12/2026, funcionalidade-989).
  { chave: "diretoria", rotulo: "Para a diretoria", href: "/gestao/diretoria", icone: <Megaphone /> },
];

/**
 * As abas da Gestão. O filtro de setor acompanha a troca de aba.
 *
 * Eram um `SegmentedControl` (até 30/09) — o mesmo desenho dos seletores que
 * mudam um valor. Aba troca a tela, e tem o desenho de aba do Connect.
 */
export function AbasDaGestao() {
  const pathname = usePathname();
  const params = useSearchParams();
  const setor = params.get("setor");
  const ativa: Aba = pathname.startsWith("/gestao/alertas")
    ? "alertas"
    : pathname.startsWith("/gestao/coordenadores")
      ? "coordenadores"
      : pathname.startsWith("/gestao/produtividade")
        ? "produtividade"
        : pathname.startsWith("/gestao/horas")
          ? "horas"
          : pathname.startsWith("/gestao/diretoria")
            ? "diretoria"
            : "painel";
  return (
    <AbasDeLink
      abas={ABAS_DA_GESTAO.map((a) => ({ ...a, href: setor ? `${a.href}?setor=${encodeURIComponent(setor)}` : a.href }))}
      ativa={ativa}
    />
  );
}
