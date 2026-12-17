import { CalendarClock, ClipboardCheck, FileText, LayoutDashboard, ListChecks, Timer, Users } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { PageHeader } from "@/components/ui/PageHeader";

export type AbaDaControladoria = "geral" | "reajustes" | "clientes" | "entregas" | "resposta" | "relatorio" | "modelos";

/**
 * Título e abas da área da Controladoria (17/12/2026, FUN-1427): o mesmo topo
 * nas sete telas. Reajustes e Relatório mostram honorário, e só aparecem para
 * quem abre Contratos e honorários.
 */
export function CabecalhoDaControladoria({ ativa, verHonorarios, acao }: { ativa: AbaDaControladoria; verHonorarios: boolean; acao?: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Painel da Controladoria" action={acao} />
      <AbasDeLink
        ativa={ativa}
        aria-label="Telas da Controladoria"
        abas={[
          { chave: "geral" as const, rotulo: "Visão geral", href: "/controladoria", icone: <LayoutDashboard size={18} /> },
          ...(verHonorarios ? [{ chave: "reajustes" as const, rotulo: "Reajustes", href: "/controladoria/reajustes", icone: <CalendarClock size={18} /> }] : []),
          { chave: "clientes" as const, rotulo: "Entrada e saída", href: "/controladoria/clientes", icone: <Users size={18} /> },
          { chave: "entregas" as const, rotulo: "Entregas no prazo", href: "/controladoria/entregas", icone: <ClipboardCheck size={18} /> },
          { chave: "resposta" as const, rotulo: "Tempo de resposta", href: "/controladoria/resposta", icone: <Timer size={18} /> },
          ...(verHonorarios ? [{ chave: "relatorio" as const, rotulo: "Relatório", href: "/controladoria/relatorio", icone: <FileText size={18} /> }] : []),
          { chave: "modelos" as const, rotulo: "Modelos de transferência", href: "/controladoria/modelos", icone: <ListChecks size={18} /> },
        ]}
      />
    </>
  );
}
