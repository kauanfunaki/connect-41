import Link from "next/link";
import { Contador } from "@/components/ui/Contador";
import { classeDaAba, classeDaFileira, ConteudoDaAba, MarcaDaAbaAtiva } from "@/components/ui/desenhoDaAba";
import { FileiraDeAbas } from "@/components/ui/FileiraDeAbas";

export type AbaDeLink = {
  chave: string;
  rotulo: string;
  href: string;
  /** Obrigatório desde 29/10/2026: toda aba tem o seu, em cima do rótulo. */
  icone: React.ReactNode;
  /** Vira um contador no canto do ícone — em vez de "Contas · 6" no texto. */
  contagem?: number;
  /** A aba que existe mas não abre agora (02/12/2026, melhoria-994): sem link, apagada. Diga o motivo na `dica`. */
  desabilitada?: boolean;
  /** Uma frase sobre a aba, na dica do app (mouse, foco e toque). */
  dica?: string;
};

/**
 * Abas por link, no desenho das abas de Cadastros (`ui/Tabs`): ícone em cima
 * do rótulo, com a barra embaixo da ativa, sobre uma linha que atravessa a
 * página.
 *
 * Até 30/09 eram pílulas com borda — o mesmo desenho dos filtros logo abaixo,
 * e a conferência do Kauan apontou que ninguém distinguia "troca a tela" de
 * "filtra a lista". Aba é isto; filtro é o botão "Filtros" (`FiltrosDaTela`).
 *
 * Mora em `ui/` desde 07/10/2026 (nasceu em `financeiro/FiltroDePeriodo.tsx`,
 * que segue reexportando): são as abas que valem para 19 telas, de vários
 * setores. Navegam por URL, então marcam a ativa com `aria-current="page"` —
 * não com `role="tab"`, que pediria um `tabpanel` do outro lado.
 */
export function AbasDeLink({
  abas,
  ativa,
  className = "mb-4",
  "aria-label": rotuloDaNav = "Abas",
  aoLado,
}: {
  abas: AbaDeLink[];
  ativa: string;
  /** Troca o respiro de baixo (padrão `mb-4`). */
  className?: string;
  /** Nomeia a navegação quando a tela empilha mais de uma fileira de abas. */
  "aria-label"?: string;
  /**
   * Um controle no fim da fileira, sobre a mesma linha (o seletor de setor do
   * Apoio, 02/12/2026 — melhoria-949). Fica fora da `nav`, que rola de lado:
   * dentro dela, o painel do controle seria cortado.
   */
  aoLado?: React.ReactNode;
}) {
  // Com controle ao lado, a linha de baixo passa para quem envolve os dois.
  const classeDaNav = aoLado ? `${classeDaFileira.replace("border-b border-border", "")} min-w-0 flex-1` : `${classeDaFileira} ${className}`.trim();
  // A fileira rola de lado no celular, com a borda esmaecida e a aba ativa à
  // vista (`FileiraDeAbas`, 04/12/2026, BUG-1075).
  const nav = (
    <FileiraDeAbas como="nav" ativa={ativa} aria-label={rotuloDaNav} className={classeDaNav}>
      {abas.map((a) => {
        const ativo = a.chave === ativa;
        // Sem anel próprio: o `:focus-visible` global desenha o dele, e o
        // `ring` que havia aqui nunca aparecia (07/10/2026).
        return (
          // Desabilitada: sem link, mas focável, para a dica dizer o motivo no teclado também.
          a.desabilitada ? (
            <span key={a.chave} role="link" aria-disabled="true" tabIndex={0} data-dica={a.dica} className={classeDaAba(false, true)}>
              <ConteudoDaAba icone={a.icone} rotulo={a.rotulo} contador={a.contagem !== undefined && <Contador valor={a.contagem} tom="neutro" pequeno teto={999} />} />
            </span>
          ) : (
            <Link key={a.chave} href={a.href} aria-current={ativo ? "page" : undefined} data-dica={a.dica} className={classeDaAba(ativo)}>
              <ConteudoDaAba
                icone={a.icone}
                rotulo={a.rotulo}
                contador={a.contagem !== undefined && <Contador valor={a.contagem} tom={ativo ? "marca" : "neutro"} pequeno teto={999} />}
              />
              {ativo && <MarcaDaAbaAtiva />}
            </Link>
          )
        );
      })}
    </FileiraDeAbas>
  );
  if (!aoLado) return nav;
  return (
    <div className={`flex items-end gap-3 border-b border-border ${className}`.trim()}>
      {nav}
      <div className="flex-shrink-0 self-center">{aoLado}</div>
    </div>
  );
}
