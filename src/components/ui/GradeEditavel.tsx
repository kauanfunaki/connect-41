"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { colagemDeVarias, colarNaGrade, gradeParaTexto, lerDaColagem, textoParaGrade, type Grade } from "./regrasDaGradeEditavel";

export type ColunaDaGrade = {
  rotulo: string;
  /** "decimal" para valor e percentual (o teclado numérico no celular). */
  modo?: "texto" | "decimal";
  prefixo?: string;
  sufixo?: string;
  exemplo?: string;
};

/**
 * Faixas que se digitam em linhas e colunas (09/12/2026, MEL-1280, escolha X15
 * da página de opções do DP): INSS e IRRF, a contribuição patronal do
 * sindicato, os níveis salariais. Eram uma caixa de texto com "uma por linha;
 * separadas por ;". Agora é uma grade com o nome de cada coluna, "+ Faixa" e o
 * lixo da linha; colar do Excel numa célula preenche a grade a partir dela.
 *
 * O formulário recebe, no campo escondido `name`, o mesmo texto de antes (uma
 * faixa por linha, as células com "; "), então as ações não mudaram. `valor` é
 * o texto já gravado, para editar.
 *
 * Regra escrita em docs/DESIGN-SYSTEM-DP.md.
 */
export function GradeEditavel({
  name,
  colunas,
  valor = "",
  rotulo,
  rotuloDoMais = "Faixa",
  linhasDeInicio = 3,
}: {
  name: string;
  colunas: readonly ColunaDaGrade[];
  valor?: string;
  /** O nome da grade, para o leitor de tela ("Faixas do INSS"). */
  rotulo: string;
  rotuloDoMais?: string;
  linhasDeInicio?: number;
}) {
  const n = colunas.length;
  const vazia = () => Array.from({ length: n }, () => "");
  const [grade, setGrade] = useState<Grade>(() => {
    const lida = textoParaGrade(valor, n);
    return lida.length > 0 ? lida : Array.from({ length: linhasDeInicio }, vazia);
  });
  const mudar = (i: number, j: number, v: string) => setGrade((g) => g.map((l, li) => (li === i ? l.map((c, cj) => (cj === j ? v : c)) : l)));
  const colar = (i: number, j: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const texto = e.clipboardData.getData("text/plain");
    if (!colagemDeVarias(texto)) return;
    e.preventDefault();
    setGrade((g) => colarNaGrade(g, i, j, lerDaColagem(texto, n - j), n));
  };
  return (
    <div role="group" aria-label={rotulo}>
      <input type="hidden" name={name} value={gradeParaTexto(grade)} />
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="c41-tabela w-full">
          <thead>
            <tr>
              {colunas.map((c) => (
                <th key={c.rotulo} scope="col" className="whitespace-nowrap">
                  {c.rotulo}
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {grade.map((linha, i) => (
              <tr key={i} className="border-b border-border-soft">
                {linha.map((celula, j) => (
                  <td key={j} className="py-1">
                    <Input
                      compact
                      value={celula}
                      aria-label={`${colunas[j].rotulo}, linha ${i + 1}`}
                      inputMode={colunas[j].modo === "decimal" ? "decimal" : undefined}
                      prefix={colunas[j].prefixo}
                      suffix={colunas[j].sufixo}
                      placeholder={i === 0 ? colunas[j].exemplo : undefined}
                      onChange={(e) => mudar(i, j, e.target.value)}
                      onPaste={(e) => colar(i, j, e)}
                    />
                  </td>
                ))}
                <td className="py-1">
                  <IconButton type="button" size="sm" title={`Tirar a linha ${i + 1}`} onClick={() => setGrade((g) => (g.length > 1 ? g.filter((_, li) => li !== i) : [vazia()]))}>
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button type="button" variant="adicionar" size="sm" onClick={() => setGrade((g) => [...g, vazia()])}>
          + {rotuloDoMais}
        </Button>
        <span className="text-helper text-fg-muted">Dá para colar do Excel: clique numa célula e cole.</span>
      </div>
    </div>
  );
}
