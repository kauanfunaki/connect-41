"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { useToast } from "@/components/ui/Toast";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { lerNotaDaGrade, mediaDasNotas, NOTA_MAXIMA, NOTA_MINIMA, textoDaMedia } from "@/lib/desenvolvimento/gradeDoCiclo";
import type { ResultadoDaNota } from "@/app/(app)/avaliacoes/[id]/actions";

export type CompetenciaDaGrade = { id: string; nome: string; descricao: string | null; ativa: boolean };

export type LinhaDaGrade = {
  personId: string;
  nome: string;
  empresa: string | null;
  /** A nota de cada competência, como texto ("7.5"); sem nota, ausente. */
  notas: Record<string, string>;
  avaliador: string | null;
  /** "dd/mm/aaaa". */
  avaliadoEm: string | null;
  /** O endereço da grade com o painel desta pessoa aberto. */
  href: string;
};

type Gravar = (personId: string, competencyId: string, valor: string) => Promise<ResultadoDaNota>;

/**
 * A grade do ciclo (09/12/2026, MEL-1280, D-AVA-1 escolha C): uma linha por
 * pessoa, uma coluna por competência, e a nota dada na própria célula, na
 * escala do ciclo (0 a 10, D-AVA-2). Grava ao sair da célula; a média da
 * pessoa muda enquanto se digita. O nome abre o painel ao lado com as
 * observações e o plano. Quem só vê lê as notas, sem campo (D-AVA-4).
 */
export function GradeDoCiclo({
  competencias,
  linhas,
  podeEditar,
  gravar,
}: {
  competencias: CompetenciaDaGrade[];
  linhas: LinhaDaGrade[];
  podeEditar: boolean;
  gravar: Gravar;
}) {
  return (
    <TabelaPadrao>
      <table className="w-full">
        <thead>
          <tr>
            <th>Colaborador</th>
            <th>Empresa</th>
            {competencias.map((c) => (
              <th key={c.id} className={COLUNA_PELO_CONTEUDO}>
                {/* O nome da competência e a descrição no "?" (X7): sem texto embaixo. */}
                <span className="inline-flex items-center gap-1">
                  {c.nome}
                  {!c.ativa && " (inativa)"}
                  {c.descricao && <AjudaDoCampo texto={c.descricao} rotulo={c.nome} />}
                </span>
              </th>
            ))}
            <th className={COLUNA_PELO_CONTEUDO}>
              <span className="inline-flex items-center gap-1">
                Média
                <AjudaDoCampo texto={`A média simples das notas dadas, de ${NOTA_MINIMA} a ${NOTA_MAXIMA}. Competência sem nota não entra na conta.`} rotulo="Média" />
              </span>
            </th>
            <th className={COLUNA_PELO_CONTEUDO}>Avaliado por</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <LinhaDaPessoa key={l.personId} linha={l} competencias={competencias} podeEditar={podeEditar} gravar={gravar} />
          ))}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}

function LinhaDaPessoa({ linha, competencias, podeEditar, gravar }: { linha: LinhaDaGrade; competencias: CompetenciaDaGrade[]; podeEditar: boolean; gravar: Gravar }) {
  const toast = useToast();
  // O que está na célula e o que já está gravado: a tela não volta ao valor do
  // servidor a cada gravação (o foco seguiria para a próxima célula).
  const [notas, setNotas] = useState<Record<string, string>>(linha.notas);
  const [gravadas, setGravadas] = useState<Record<string, string>>(linha.notas);
  const [, startTransition] = useTransition();
  const validas = Object.values(notas)
    .map((v) => lerNotaDaGrade(v))
    .filter((n): n is number => typeof n === "number");
  const media = mediaDasNotas(validas);

  function aoSair(competenciaId: string) {
    const valor = notas[competenciaId] ?? "";
    if (valor === (gravadas[competenciaId] ?? "")) return;
    if (lerNotaDaGrade(valor) === undefined) {
      toast.error(`A nota vai de ${NOTA_MINIMA} a ${NOTA_MAXIMA}.`);
      return;
    }
    startTransition(async () => {
      const r = await gravar(linha.personId, competenciaId, valor);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setGravadas((antes) => ({ ...antes, [competenciaId]: valor }));
    });
  }

  return (
    <tr>
      <td>
        <Link href={linha.href} scroll={false} aria-label={`Abrir a avaliação de ${linha.nome}`} className="font-semibold text-fg hover:text-brand transition-colors">
          <TextoDaCelula>{linha.nome}</TextoDaCelula>
        </Link>
      </td>
      <td>
        <TextoDaCelula className="text-fg-secondary">{linha.empresa ?? "—"}</TextoDaCelula>
      </td>
      {competencias.map((c) => (
        <td key={c.id} className={COLUNA_PELO_CONTEUDO}>
          {podeEditar && c.ativa ? (
            <CampoNumero
              compact
              className="w-28"
              min={NOTA_MINIMA}
              max={NOTA_MAXIMA}
              step={0.5}
              aria-label={`Nota de ${linha.nome} em ${c.nome}`}
              value={notas[c.id] ?? ""}
              onChange={(e) => setNotas((antes) => ({ ...antes, [c.id]: e.target.value }))}
              onBlur={() => aoSair(c.id)}
            />
          ) : (
            <span className={notas[c.id] ? "tabular-nums text-fg-secondary" : "text-fg-muted"}>{notas[c.id] ? textoDaMedia(Number(notas[c.id])) : "—"}</span>
          )}
        </td>
      ))}
      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums ${media === null ? "text-fg-muted" : "font-semibold text-fg"}`}>{textoDaMedia(media)}</td>
      <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>{linha.avaliador ? `${linha.avaliador}${linha.avaliadoEm ? ` · ${linha.avaliadoEm}` : ""}` : "—"}</td>
    </tr>
  );
}
