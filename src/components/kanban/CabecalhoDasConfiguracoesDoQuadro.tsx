import { LayoutPanelTop, Tag, Zap } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import type { ContagensDasConfiguracoes } from "@/lib/kanban/configuracoesDoQuadroServidor";

export type AbaDasConfiguracoesDoQuadro = "visao" | "abertura" | "tags";

/** O endereço de cada aba: a Abertura automática e as Tags mantêm o de antes. */
export function enderecoDaAba(code: string, aba: AbaDasConfiguracoesDoQuadro): string {
  if (aba === "abertura") return `/setor/${code}/abertura-automatica`;
  if (aba === "tags") return `/setor/${code}/tags`;
  return `/setor/${code}/configuracoes`;
}

type Props = {
  code: string;
  /** O nome do setor, para a trilha. */
  setor: string;
  ativa: AbaDasConfiguracoesDoQuadro;
  /** Quem coordena o setor. Quem só vê o setor abre a Abertura automática, e Visão e Tags ficam apagadas, com o motivo. */
  coordena: boolean;
  contagens: ContagensDasConfiguracoes;
  /** A ação da aba aberta, à direita do título ("+ Nova tag"). */
  acao?: React.ReactNode;
};

/**
 * O topo das Configurações do Quadro de tarefas (06/12/2026, MEL-1136,
 * alternativa A escolhida pelo Kauan): a trilha, o título e as abas Visão,
 * Abertura automática e Tags. Antes eram três botões no topo do Quadro de
 * tarefas ("Visão dos quadros", "Abertura automática" e "Tags"); agora o topo
 * tem um "Configurar" que leva para cá.
 *
 * As abas são links (`AbasDeLink`): cada uma é uma página, e a Abertura
 * automática e as Tags continuam no endereço de antes — link salvo e o
 * redirecionamento de /admin/tags seguem valendo.
 */
export function CabecalhoDasConfiguracoesDoQuadro({ code, setor, ativa, coordena, contagens, acao }: Props) {
  const soCoordena = "Só quem coordena o setor muda.";
  return (
    <>
      <Breadcrumb className="mb-1!" items={[{ label: `Quadro de tarefas · ${setor}`, href: `/setor/${code}` }, { label: "Configurações" }]} />
      <PageHeader title="Configurações do Quadro" action={acao} />
      <AbasDeLink
        aria-label="Configurações do Quadro"
        ativa={ativa}
        abas={[
          {
            chave: "visao",
            rotulo: "Visão",
            href: enderecoDaAba(code, "visao"),
            icone: <LayoutPanelTop size={16} aria-hidden />,
            desabilitada: !coordena,
            dica: coordena ? "Lista ou Kanban, para todos os quadros do setor" : soCoordena,
          },
          {
            chave: "abertura",
            rotulo: "Abertura automática",
            href: enderecoDaAba(code, "abertura"),
            icone: <Zap size={16} aria-hidden />,
            contagem: contagens.gatilhos,
            dica: "De onde as tarefas do setor nascem sozinhas",
          },
          {
            chave: "tags",
            rotulo: "Tags",
            href: enderecoDaAba(code, "tags"),
            icone: <Tag size={16} aria-hidden />,
            contagem: contagens.tags,
            desabilitada: !coordena,
            dica: coordena ? "As etiquetas das tarefas do setor" : soCoordena,
          },
        ]}
      />
    </>
  );
}
