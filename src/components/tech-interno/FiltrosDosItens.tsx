"use client";

import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { FiltrosSalvos } from "@/components/tech-interno/FiltrosSalvos";
import { filtroAplicado, type FiltroSalvo } from "@/lib/tech-interno/filtrosSalvos";

/** Etiquetas à vista na barra dos Itens; o resto vai para o "+N". */
const ETIQUETAS_A_VISTA = 2;

/**
 * O Filtros da barra dos Itens do Controle interno (04/12/2026, MEL-1050,
 * alternativa C da página de opções dos Ajustes Gerais 2). Com alguns filtros
 * ligados, a linha da busca ficava poluída: o botão, o filtro salvo, uma
 * etiqueta por filtro, a visão, o Exportar e a contagem na mesma barra.
 *
 * - Sem filtro salvo aplicado: até duas etiquetas, e o resto num "+N".
 * - Com um salvo aplicado: as etiquetas cabem na pílula dele, que leva o nome
 *   e o número de filtros e, aberta, lista cada um com o "×".
 *
 * Fica no cliente porque o `FiltrosDaTela` recebe funções (o recorte de
 * agora), que não passam do servidor para o cliente.
 */
export function FiltrosDosItens({ campos, salvos }: { campos: CampoDeFiltro[]; salvos: FiltroSalvo[] }) {
  return (
    <FiltrosDaTela
      naBarra
      campos={campos}
      maximoDeEtiquetas={ETIQUETAS_A_VISTA}
      recolherEtiquetas={query => !!filtroAplicado(salvos, query)}
      aoLado={recorte => <FiltrosSalvos salvos={salvos} recorte={recorte} />}
    />
  );
}
