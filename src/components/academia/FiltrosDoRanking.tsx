"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { NIVEIS, ROTULO_DO_NIVEL, mesPorExtensoLongo, type Nivel } from "@/lib/academia/regras";

type OpcaoDoTeste = { key: string; label: string; title?: string; href: string };

/**
 * Os filtros do ranking à vista (04/12/2026, Ajustes Gerais 2, ponto 15,
 * alternativa A, MEL-1073): uma faixa com o Teste, o Mês, o Nível e o Setor,
 * cada um com o título em cima, centralizado (pedido do Kauan), e "Limpar" no
 * fim quando há filtro. Tudo na URL — o link copiado abre o mesmo recorte.
 *
 * Antes (melhoria-823, 25/11/2026) mês, nível e setor moravam no painel do
 * botão Filtros, que só mostrava um número: o recorte estava em quatro lugares.
 * Nível e Setor só valem no ranking do mês de um teste; na Média geral, na
 * Evolução e no Por setor, aparecem apagados, com o motivo na dica.
 */
export function FiltrosDoRanking({
  teste,
  testes,
  mes,
  mesAtual,
  nivel,
  setor,
  meses,
  setores,
  visao,
}: {
  /** O teste da URL, ou "media" (a média de todos os testes). */
  teste: string;
  /** Os testes e a Média geral, no seletor do Teste (links). */
  testes: OpcaoDoTeste[];
  mes: string;
  /** O mês de hoje: escolher outro conta como filtro ligado. */
  mesAtual: string;
  nivel: Nivel | null;
  setor: string | null;
  meses: string[];
  setores: { value: string; label: string }[];
  /** "evolucao", "setores" e a média usam só o mês (o recorte é o ranking geral). */
  visao?: "mes" | "evolucao" | "setores";
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const id = useId();
  const soMes = visao === "evolucao" || visao === "setores" || teste === "media";
  const motivo = teste === "media" ? "A Média geral junta todos os níveis e setores." : "A Evolução e o Por setor olham o ranking geral do mês.";

  function ir(mudou: { mes?: string; nivel?: string; setor?: string }) {
    const p = new URLSearchParams({ teste, mes: mudou.mes ?? mes });
    if (visao && visao !== "mes") p.set("visao", visao);
    const novoNivel = soMes ? "" : (mudou.nivel ?? nivel ?? "");
    const novoSetor = soMes ? "" : (mudou.setor ?? setor ?? "");
    if (novoNivel) p.set("nivel", novoNivel);
    if (novoSetor) p.set("setor", novoSetor);
    iniciar(() => router.push(`/academia/ranking?${p.toString()}`, { scroll: false }));
  }

  const filtrando = mes !== mesAtual || (!soMes && (nivel || setor));

  return (
    <Card className="flex flex-wrap items-end gap-x-4 gap-y-3 px-4 py-3">
      <Campo rotulo="Teste">
        <div className="scroll-x max-w-full overflow-x-auto">
          <SegmentedControl label="Teste do ranking" active={teste} tocavel items={testes} />
        </div>
      </Campo>
      <Campo id={`${id}-mes`} rotulo="Mês">
        <Select compact id={`${id}-mes`} value={mes} onChange={(e) => ir({ mes: e.target.value })} className="w-44">
          {meses.map((m) => (
            <option key={m} value={m}>
              {mesPorExtensoLongo(m).replace(/^./, (c) => c.toUpperCase())}
            </option>
          ))}
        </Select>
      </Campo>
      <Campo id={`${id}-nivel`} rotulo="Nível" dica={soMes ? motivo : undefined}>
        <Select compact id={`${id}-nivel`} value={soMes ? "" : (nivel ?? "")} disabled={soMes} onChange={(e) => ir({ nivel: e.target.value })} className="w-40">
          <option value="">Todos os níveis</option>
          {NIVEIS.map((n) => (
            <option key={n} value={n}>
              {ROTULO_DO_NIVEL[n]}
            </option>
          ))}
        </Select>
      </Campo>
      <Campo id={`${id}-setor`} rotulo="Setor" dica={soMes ? motivo : undefined}>
        <Select compact id={`${id}-setor`} value={soMes ? "" : (setor ?? "")} disabled={soMes} onChange={(e) => ir({ setor: e.target.value })} className="w-44">
          <option value="">Todos os setores</option>
          {setores.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </Campo>
      {filtrando && (
        <Button variant="link" className="ml-auto pb-2 text-ui" onClick={() => ir({ mes: mesAtual, nivel: "", setor: "" })}>
          Limpar
        </Button>
      )}
    </Card>
  );
}

/**
 * Um filtro da faixa: o título em cima, centralizado sobre o controle (pedido
 * do Kauan, 04/12/2026). Com `id`, o título é o rótulo do campo; sem ele (o
 * seletor do Teste, que tem o nome dele), é só o título à vista.
 */
function Campo({ id, rotulo, dica, children }: { id?: string; rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5" data-dica={dica}>
      {id ? (
        <label htmlFor={id} className="c41-rotulo text-center">
          {rotulo}
        </label>
      ) : (
        <span aria-hidden className="c41-rotulo text-center">
          {rotulo}
        </span>
      )}
      {children}
    </div>
  );
}
