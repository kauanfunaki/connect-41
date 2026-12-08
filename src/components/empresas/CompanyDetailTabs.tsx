"use client";

import { useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { LayoutGrid, Contact, Briefcase, FileSpreadsheet, FileText, FolderOpen, History, KeyRound, MessageCircle, Network } from "lucide-react";
import { Tabs } from "@/components/ui/Tabs";

type Props = {
  overview: React.ReactNode;
  people: React.ReactNode;
  filiais: React.ReactNode;
  operations: React.ReactNode;
  /** A aba Documentos antiga. Ausente com os Arquivos ligados — os documentos vão para lá. */
  documents?: React.ReactNode;
  history: React.ReactNode;
  conversations: React.ReactNode;
  /** As pastas da empresa nos Arquivos. Ausente com o módulo desligado — e aí a aba some. */
  files?: React.ReactNode;
  /**
   * Quem acessa a empresa no portal do cliente (14/10/2026). Ausente para quem
   * não administra o portal — e aí a aba some.
   */
  portal?: React.ReactNode;
  /**
   * Os campos que o arquivo do SPED pede (04/12/2026, MIG-1056, Empresas A).
   * Ausente para quem não vê o SPED do Fiscal e em empresa sem CNPJ — e aí a aba some.
   */
  sped?: React.ReactNode;
};

export function CompanyDetailTabs({
  overview,
  people,
  filiais,
  operations,
  documents,
  history,
  conversations,
  files,
  portal,
  sped,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const validTabs = [
    "overview", "filiais", "people", "operations",
    ...(sped ? ["sped"] : []),
    ...(documents ? ["documents"] : []), ...(files ? ["files"] : []),
    ...(portal ? ["portal"] : []),
    "conversations", "history",
  ];
  // Link antigo para a aba que não existe mais cai na outra: "documents" vira
  // "files" com os Arquivos ligados, e vice-versa.
  const pedida = searchParams.get("tab");
  const tabFromUrl = pedida === "documents" && !documents ? "files" : pedida === "files" && !files ? "documents" : pedida;
  const [active, setActive] = useState(
    tabFromUrl && validTabs.includes(tabFromUrl) ? tabFromUrl : "overview"
  );

  const tabs = [
    { key: "overview", label: "Visão geral", icon: <LayoutGrid /> },
    { key: "filiais", label: "Filiais", icon: <Network /> },
    // "Contatos" desde 07/12/2026 (Notion, ponto 27): a aba mostra quem fala pela
    // empresa e, para o DP, o quadro dela. A chave segue "people" para os links salvos.
    { key: "people", label: "Contatos", icon: <Contact /> },
    { key: "operations", label: "RH & operação", icon: <Briefcase /> },
    ...(sped ? [{ key: "sped", label: "SPED", icon: <FileSpreadsheet /> }] : []),
    ...(documents ? [{ key: "documents", label: "Documentos", icon: <FileText /> }] : []),
    ...(files ? [{ key: "files", label: "Arquivos", icon: <FolderOpen /> }] : []),
    ...(portal ? [{ key: "portal", label: "Acesso ao portal", icon: <KeyRound /> }] : []),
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
      <Tabs tabs={tabs.map((t) => ({ ...t, panelId: "painel-da-empresa" }))} active={active} onChange={handleChange} className="mb-5" />
      <div role="tabpanel" id="painel-da-empresa" aria-label={tabs.find((t) => t.key === active)?.label}>
        {active === "overview" && overview}
        {active === "filiais" && filiais}
        {active === "people" && people}
        {active === "operations" && operations}
        {active === "sped" && sped}
        {active === "documents" && documents}
        {active === "files" && files}
        {active === "portal" && portal}
        {active === "conversations" && conversations}
        {active === "history" && history}
      </div>
    </div>
  );
}
