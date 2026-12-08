"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import {
  RecorteDasColunas,
  useColunasDaTabela,
  useRegistro,
  type CampoDaColuna,
  type LinhaDoFiltro,
} from "@/components/shared/recorteDasColunas";

export type { CampoDaColuna, LinhaDoFiltro, ValoresDaLinha } from "@/components/shared/recorteDasColunas";

/**
 * A tabela que se filtra pelas colunas, no navegador.
 *
 * Até 07/12/2026 cada coluna tinha um funil no cabeçalho, como o do Excel
 * (pedido do Kauan em 30/09). No Notion de 07/12 (ponto 29, MEL-1206) o funil
 * saiu: filtro de tabela é um padrão só, o painel do "Filtros"
 * (`FiltrosDaTela`), e o que o funil filtrava virou campo dele. A coluna
 * continua dizendo que é filtrável — `FiltroDaColuna` no `<th>` —, e o
 * campo dela aparece no painel da barra do casco.
 *
 * Filtra **as linhas que a tela já trouxe**, sem ida ao servidor. Uso:
 * `TabelaFiltravel` em volta da tabela (recebe os valores de cada linha,
 * calculados no servidor), `FiltroDaColuna` no `<th>` e `LinhaFiltravel` no
 * lugar do `<tr>`. As células continuam componente de servidor — só a linha é
 * de cliente, e só para sumir quando não passa.
 *
 * Dentro do `CascoDaTabela` o recorte é o do casco, e o campo vai para o
 * painel da barra dele. Sem casco, a tabela põe a própria barra com o botão
 * "Filtros" em cima dela (só no computador, como a tabela).
 */
export function TabelaFiltravel({
  linhas,
  children,
  onLinhasVisiveis,
}: {
  linhas: LinhaDoFiltro[];
  children: ReactNode;
  /** Os ids que o filtro deixa à vista, a cada mudança — para a seleção em
   *  massa, que mora acima da tabela, não levar linha escondida (02/10/2026). */
  onLinhasVisiveis?: (ids: Set<string>) => void;
}) {
  const casco = useColunasDaTabela();
  if (casco) return <ParteDaTabela linhas={linhas} onLinhasVisiveis={onLinhasVisiveis}>{children}</ParteDaTabela>;
  return (
    <RecorteDasColunas>
      <BarraDasColunas />
      <ParteDaTabela linhas={linhas} onLinhasVisiveis={onLinhasVisiveis}>{children}</ParteDaTabela>
    </RecorteDasColunas>
  );
}

/**
 * O "Filtros" só com as colunas da tabela, que o `CascoDaTabela` põe na barra.
 * Nada sem coluna filtrável, e nada quando a tela já pôs o próprio
 * `FiltrosDaTela` no casco (as colunas entram nele). As colunas se registram
 * depois de montar, então no servidor isto é sempre nada — e o
 * `useSearchParams` do painel nunca roda numa página estática.
 */
export function PainelDasColunas() {
  const colunas = useColunasDaTabela();
  if (!colunas || colunas.campos.length === 0 || colunas.temPainel) return null;
  return <FiltrosDaTela campos={[]} naBarra seNaoHouverPainel />;
}

/** A barra da tabela sem casco: o "Filtros" só com as colunas, quando há coluna filtrável. */
function BarraDasColunas() {
  const colunas = useColunasDaTabela();
  if (!colunas || colunas.campos.length === 0) return null;
  return (
    <div className="c41-faixa-colunas hidden md:flex flex-wrap items-center gap-2 mb-2">
      <FiltrosDaTela campos={[]} />
    </div>
  );
}

function ParteDaTabela({
  linhas,
  children,
  onLinhasVisiveis,
}: {
  linhas: LinhaDoFiltro[];
  children: ReactNode;
  onLinhasVisiveis?: (ids: Set<string>) => void;
}) {
  const colunas = useColunasDaTabela();
  const dono = useRegistro(colunas?.registrarLinhas, linhas);

  // Por uma chave de texto, e não pelo array: quem passa `linhas` costuma
  // recriá-lo a cada renderização, e avisar a cada uma faria um laço com o
  // estado do pai. Só avisa quando o conjunto visível muda de fato.
  const ocultas = colunas?.ocultas;
  const chaveDosVisiveis = linhas
    .filter((l) => !ocultas?.has(l.id))
    .map((l) => l.id)
    .join("|");
  useEffect(() => {
    onLinhasVisiveis?.(new Set(chaveDosVisiveis ? chaveDosVisiveis.split("|") : []));
  }, [chaveDosVisiveis, onLinhasVisiveis]);

  const filtrando = !!colunas && Object.keys(colunas.filtros).length > 0;
  const nenhuma = filtrando && colunas.linhasDe(dono).length > 0 && chaveDosVisiveis === "";

  return (
    <>
      {children}
      {nenhuma && <p className="c41-sem-linhas hidden md:block mt-3 text-center text-ui text-fg-muted">Nenhuma linha com esses filtros.</p>}
    </>
  );
}

/** A `<tr>` que some quando não passa nos filtros das colunas. */
export function LinhaFiltravel({
  id,
  className,
  children,
  href,
}: {
  id: string;
  className?: string;
  children: ReactNode;
  /** Clicar na linha abre este endereço (05/10/2026, linha do Valora). O
   *  teclado segue pelo link que a linha já tem na primeira coluna. */
  href?: string;
}) {
  const colunas = useColunasDaTabela();
  const router = useRouter();
  if (colunas?.ocultas.has(id)) return null;
  if (!href) return <tr className={className}>{children}</tr>;
  return (
    <tr
      className={`${className ?? ""} cursor-pointer`.trim()}
      onClick={(e) => {
        const alvo = e.target as HTMLElement;
        // Só o clique na própria linha: botão, link e campo seguem com o deles,
        // e o que vem de uma janela aberta a partir da linha (portal) não está
        // dentro do <tr>. Texto selecionado também não navega.
        if (!e.currentTarget.contains(alvo)) return;
        if (alvo.closest("a, button, input, select, textarea, label, [role='dialog']")) return;
        if (window.getSelection()?.toString()) return;
        if (e.metaKey || e.ctrlKey) window.open(href, "_blank");
        else router.push(href);
      }}
    >
      {children}
    </tr>
  );
}

/**
 * O cabeçalho de uma coluna filtrável: só o rótulo, e o campo vai para o painel
 * do "Filtros" (07/12/2026, MEL-1206 — saiu o funil). Uma coluna pode filtrar
 * por mais de um campo — a de fornecedor em /pagar mostra a empresa embaixo do
 * nome —, e cada um vira um campo do painel.
 */
export function FiltroDaColuna({
  rotulo,
  chave,
  campos,
  tipo,
}: {
  rotulo: ReactNode;
  /** Atalho para coluna de um campo só. */
  chave?: string;
  campos?: CampoDaColuna[];
  tipo?: CampoDaColuna["tipo"];
  /** Do funil, que saiu: aceito e ignorado. */
  align?: "left" | "right";
}) {
  const colunas = useColunasDaTabela();
  const lista: CampoDaColuna[] = campos ?? (chave ? [{ chave, rotulo: typeof rotulo === "string" ? rotulo : chave, ...(tipo ? { tipo } : {}) }] : []);
  useRegistro(colunas?.registrarCampos, lista);
  return <>{rotulo}</>;
}
