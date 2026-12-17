import { Eye, Users } from "lucide-react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { VisaoDaDre } from "@/lib/dre/visaoDaDre";

/**
 * "Equipe | Cliente" no fim da fileira de abas da DRE de caixa e da de
 * competência (17/12/2026, MEL-1416; de 16/11, melhoria-718, até aqui ficava na
 * fileira dos filtros, com o rótulo "Visão"). Eram as abas
 * "DRE da equipe" e "Como o cliente vê", uma segunda fileira embaixo das
 * quatro DREs — o BPO achou poluído.
 *
 * Por link, como o "Período do relatório" ao lado: a troca navega sem
 * recarregar e o endereço continua copiável.
 *
 * Sem `equipe` — quem vê a competência do cliente mas não abre a DRE econômica
 * da equipe — não há o que trocar. Que a tela é a do portal, só de leitura, quem
 * diz é o selo ao lado do mês (`ComoOClienteVe`).
 */
export function ControleDaVisao({
  ativa,
  equipe,
  cliente,
}: {
  ativa: VisaoDaDre;
  /** O endereço da visão da equipe; `null` quando a pessoa não a abre. */
  equipe: string | null;
  cliente: string;
}) {
  if (!equipe) return null;
  return (
    <SegmentedControl
      label="Visão"
      active={ativa}
      items={[
        { key: "equipe", label: "Equipe", href: equipe, icon: <Users size={14} aria-hidden /> },
        { key: "cliente", label: "Cliente", href: cliente, icon: <Eye size={14} aria-hidden />, title: "A DRE como aparece no portal do cliente" },
      ]}
    />
  );
}
