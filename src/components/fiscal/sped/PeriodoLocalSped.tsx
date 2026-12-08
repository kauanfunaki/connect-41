"use client";
import { PilulaDeCompetencia } from "@/components/shared/PilulasDeData";

// A competência do SPED local na pílula de Competência (07/12/2026, Notion
// 07/12 ponto 37, MEL-1214): eram o seletor "Mensal/Anual" e um campo de mês
// (ou de ano) soltos, sem rótulo. Fora do Gerar, o ano inteiro também vale
// ("Ano inteiro de 2026", que vai como `competencia=2026`).
export function PeriodoLocalSped({ competencia, mensal }: { competencia: string; mensal: boolean }) {
  const valor = mensal && competencia.length === 4 ? `${competencia}-01` : competencia;
  return <PilulaDeCompetencia intervalo={false} de={valor} nomeDe="competencia" aceitaAno={!mensal} ligada />;
}
