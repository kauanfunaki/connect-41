"use client";

import type { ReactNode } from "react";
import { AtSign, Bell, CalendarClock, MessageCircle } from "lucide-react";
import { Tabs } from "@/components/ui/Tabs";
import { ABAS, type AbaOuTodas } from "@/lib/notificacoes/catalogo";

/** O ícone de cada aba: o mesmo do tipo de notificação que ela mais traz. */
export const ICONE_DA_ABA: Record<AbaOuTodas, ReactNode> = {
  todas: <Bell />,
  para_mim: <AtSign />,
  clientes: <MessageCircle />,
  alertas: <CalendarClock />,
};

/**
 * As quatro abas por natureza, cada uma com a contagem de não lidas — no sino.
 *
 * Desde 02/12/2026 (MEL-976) no desenho das abas do app (`ui/Tabs`): eram
 * pílulas num trilho, um desenho que só as notificações tinham. A contagem
 * fica: a caixa de notificações é fila (as não lidas esperam leitura), e só
 * fila tem contador na aba. A central monta a mesma fileira com as Arquivadas
 * no fim. A frase de cada aba volta como dica (melhoria-994): estava no `title`
 * do desenho antigo.
 */
export function AbasDasNotificacoes({
  ativa,
  contagens,
  onEscolher,
  className = "",
}: {
  ativa: AbaOuTodas;
  /** `null` enquanto carrega: as abas aparecem sem número. */
  contagens: Record<AbaOuTodas, number> | null;
  onEscolher: (aba: AbaOuTodas) => void;
  className?: string;
}) {
  return (
    <Tabs
      aria-label="Grupos de notificações"
      className={className}
      active={ativa}
      onChange={(k) => onEscolher(k as AbaOuTodas)}
      tabs={ABAS.map((a) => ({ key: a.chave, label: a.rotulo, icon: ICONE_DA_ABA[a.chave], count: contagens?.[a.chave] || undefined, dica: a.descricao }))}
    />
  );
}
