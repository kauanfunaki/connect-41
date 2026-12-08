"use client";

import { useState } from "react";
import { BadgeInfo, Contact, Landmark, Megaphone } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Tabs } from "@/components/ui/Tabs";

type Props = {
  cadastro: React.ReactNode;
  contato: React.ReactNode;
  /** Ausente quando a empresa não tem nenhum dado fiscal: a aba some. */
  fiscal?: React.ReactNode;
  crm: React.ReactNode;
};

/**
 * O cadastro da empresa num cartão com abas, na coluna da direita da Visão
 * geral (Notion 07/12/2026, ponto 26, opção A, MEL-1203). Eram cinco cartões de
 * rótulo e valor um embaixo do outro (Identificação, Contato, Endereço, Dados
 * fiscais e CRM); é o que muda pouco, e foi para o lado do que muda.
 *
 * As abas são o seletor no topo do cartão (DESIGN-SYSTEM-ABAS-E-FILTROS.md),
 * mas trocam no cliente, como as abas da ficha: os quatro painéis já vêm
 * prontos do servidor, e a troca não refaz a página. Por isso a `Tabs` dentro
 * do `Card`, e não o `CartaoComAbas`, que navega.
 */
export function CadastroEmAbas({ cadastro, contato, fiscal, crm }: Props) {
  const [ativa, setAtiva] = useState("cadastro");
  const abas = [
    { key: "cadastro", label: "Cadastro", icon: <BadgeInfo />, conteudo: cadastro },
    { key: "contato", label: "Contato", icon: <Contact />, conteudo: contato },
    ...(fiscal ? [{ key: "fiscal", label: "Fiscal", icon: <Landmark />, conteudo: fiscal }] : []),
    { key: "crm", label: "CRM", icon: <Megaphone />, conteudo: crm },
  ];
  const atual = abas.find((a) => a.key === ativa) ?? abas[0];
  return (
    <Card as="section" aria-label="Cadastro da empresa" className="@container min-w-0 px-4 pb-4">
      <Tabs
        aria-label="Partes do cadastro"
        tabs={abas.map(({ key, label, icon }) => ({ key, label, icon, panelId: "painel-do-cadastro" }))}
        active={atual.key}
        onChange={setAtiva}
        className="mb-4"
      />
      <div role="tabpanel" id="painel-do-cadastro" aria-label={atual.label}>
        {atual.conteudo}
      </div>
    </Card>
  );
}
