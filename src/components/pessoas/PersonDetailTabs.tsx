"use client";

import { useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { LayoutGrid, Briefcase, FileText, History, KeyRound, MessageCircle, GraduationCap } from "lucide-react";
import { Tabs } from "@/components/ui/Tabs";

type Props = {
  overview: React.ReactNode;
  /** Vínculo e dados trabalhistas juntos (09/12/2026, MEL-1280, escolha F1). */
  trabalho: React.ReactNode;
  /** A conta de acesso ao Connect (lote 8, 28/10/2026) — só do colaborador interno. */
  acesso?: React.ReactNode;
  /** Treinamentos e avaliações (09/12/2026, MEL-1280, escolha X24). */
  desenvolvimento: React.ReactNode;
  documents: React.ReactNode;
  history: React.ReactNode;
  conversations: React.ReactNode;
};

// Mesmo padrão visual/estrutural do CompanyDetailTabs — reduz a poluição visual
// do detalhe de pessoa distribuindo as seções em abas em vez de empilhar tudo.
export function PersonDetailTabs({
  overview,
  trabalho,
  acesso,
  desenvolvimento,
  documents,
  history,
  conversations,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const validTabs = ["overview", "trabalho", ...(acesso ? ["acesso"] : []), "desenvolvimento", "documents", "conversations", "history"];
  // As abas "Vínculo" e "Dados trabalhistas" viraram "Trabalho" (F1): o link
  // antigo (trilha das sub-páginas, link salvo) abre a nova.
  const pedida = searchParams.get("tab");
  const tabFromUrl = pedida === "vinculo" || pedida === "trabalhista" ? "trabalho" : pedida;
  const [active, setActive] = useState(
    tabFromUrl && validTabs.includes(tabFromUrl) ? tabFromUrl : "overview"
  );

  const tabs = [
    { key: "overview", label: "Visão geral", icon: <LayoutGrid /> },
    { key: "trabalho", label: "Trabalho", icon: <Briefcase /> },
    ...(acesso ? [{ key: "acesso", label: "Acesso", icon: <KeyRound /> }] : []),
    { key: "desenvolvimento", label: "Desenvolvimento", icon: <GraduationCap /> },
    { key: "documents", label: "Documentos", icon: <FileText /> },
    { key: "conversations", label: "Conversas", icon: <MessageCircle /> },
    { key: "history", label: "Histórico", icon: <History /> },
  ];

  // Aba de verdade, e não aba que navega (07/10/2026): os painéis já vêm
  // prontos do servidor e a troca é na hora, no cliente; a URL só guarda a aba
  // (`router.replace`) para o "Voltar" e o link copiado. Por isso fica o `Tabs`
  // (role="tab"), agora apontando para o painel (`tabpanel`), e não o
  // `AbasDeLink` — com ele cada clique esperaria o servidor refazer a ficha.
  function handleChange(key: string) {
    setActive(key);
    router.replace(`${pathname}?tab=${key}`, { scroll: false });
  }

  return (
    <div>
      <Tabs tabs={tabs.map((t) => ({ ...t, panelId: "painel-da-pessoa" }))} active={active} onChange={handleChange} className="mb-5" />
      <div role="tabpanel" id="painel-da-pessoa" aria-label={tabs.find((t) => t.key === active)?.label}>
        {active === "overview" && overview}
        {active === "trabalho" && trabalho}
        {active === "acesso" && acesso}
        {active === "desenvolvimento" && desenvolvimento}
        {active === "documents" && documents}
        {active === "conversations" && conversations}
        {active === "history" && history}
      </div>
    </div>
  );
}
