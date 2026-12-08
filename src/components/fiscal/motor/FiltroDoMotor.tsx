"use client";

import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { PilulaDeCompetencia } from "@/components/shared/PilulasDeData";
import { formatarRaiz } from "@/components/fiscal/sped/AbrangenciaLocalSped";

export type OpcaoDeEstabelecimento = { id: number; rotulo: string };

/** O item aberto e o clique numa linha (CFOP, importação) são do recorte anterior. */
const DO_RECORTE_ANTERIOR = ["execucao", "arquivo", "importacao", "grupo", "cfop", "cst", "aliquota"];

/**
 * Raiz, estabelecimento e competência do modo real, logo abaixo do cabeçalho —
 * o mesmo lugar do filtro da prévia. Só aparecem os estabelecimentos que a
 * pessoa vê (os que têm empresa no escritório). Trocar o recorte volta a lista
 * para o começo (sai o cursor e o item aberto).
 *
 * Desde 07/12/2026 (Notion 07/12 ponto 37, MEL-1214, opção A) no padrão de
 * filtros do Connect: a raiz e o estabelecimento no painel do Filtros, com a
 * etiqueta à vista, e a competência na pílula de Competência ao lado. Eram
 * dois seletores e um campo de mês soltos, sem rótulo.
 *
 * `peloFoco` (06/12/2026, MEL-1132): a empresa vem da faixa "Trabalhando em", e
 * a fileira fica só com a competência. As telas por raiz dizem "Todas as
 * filiais" ao lado, para ninguém achar que veem só a empresa da faixa.
 */
export function FiltroDoMotor({ raizes, estabelecimentos, competencia, semEstabelecimento = false, rotuloDeTodos = "Todos os estabelecimentos", peloFoco = false }: {
  raizes: string[];
  /** A raiz e o estabelecimento da tela: os campos leem da URL, com o mesmo padrão (`contextoDaUrl`). */
  raiz: string;
  estabelecimentos: OpcaoDeEstabelecimento[];
  estabelecimentoId: number | null;
  competencia: string;
  /** Telas por raiz (Contribuições): sem o seletor de estabelecimento. */
  semEstabelecimento?: boolean;
  /** O texto da opção vazia do estabelecimento. */
  rotuloDeTodos?: string;
  /** A raiz e o estabelecimento vêm da empresa em foco: sem os dois campos. */
  peloFoco?: boolean;
}) {
  const campos: CampoDeFiltro[] = [
    ...(!peloFoco && raizes.length > 1
      ? [{
          chave: "raiz",
          rotulo: "Raiz",
          // A primeira raiz é a que a tela abre sem a URL dizer (`contextoDaUrl`).
          padrao: raizes[0],
          sempreVisivel: true,
          opcoes: raizes.map((r) => ({ value: r, label: formatarRaiz(r) })),
          tambemTira: ["estab", ...DO_RECORTE_ANTERIOR],
        }]
      : []),
    ...(!peloFoco && !semEstabelecimento
      ? [{
          chave: "estab",
          rotulo: "Estabelecimento",
          vazioLabel: rotuloDeTodos,
          sempreVisivel: true,
          opcoes: estabelecimentos.map((e) => ({ value: String(e.id), label: e.rotulo })),
          tambemTira: DO_RECORTE_ANTERIOR,
        }]
      : []),
  ];
  return <div className="mb-4 flex flex-wrap items-center gap-2">
    {campos.length > 0 && <FiltrosDaTela campos={campos} />}
    <PilulaDeCompetencia intervalo={false} de={competencia} nomeDe="competencia" tambemTira={DO_RECORTE_ANTERIOR} ligada />
    {peloFoco && semEstabelecimento && <span className="text-ui text-fg-secondary">Todas as filiais</span>}
  </div>;
}
