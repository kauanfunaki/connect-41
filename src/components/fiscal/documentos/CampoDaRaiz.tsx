"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";

/**
 * A raiz do CNPJ da aba Consultar CT-e, no campo da própria aba (08/12/2026,
 * Notion 07/12, decisão 19.9, aprovada pelo Kauan): a rodada dos filtros (MEL-1214)
 * a tinha levado para o painel do Filtros. A raiz é o contexto da consulta —
 * uma por vez, sem "todas" —, então fica à vista, como campo, ao lado da
 * pílula da Rota. Trocar consulta na hora (como a pílula) e tira o cursor, que
 * é de uma janela só.
 */
export function CampoDaRaiz({ raizes, raiz }: { raizes: string[]; raiz: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { ir } = useNavegarSemRecarregar();

  function trocar(valor: string) {
    const q = new URLSearchParams(params.toString());
    q.set("raiz", valor);
    q.delete("cursor");
    ir(`${pathname}?${q.toString()}`);
  }

  return (
    <CampoForm label="Cliente (raiz do CNPJ)" htmlFor="cte-raiz" className="w-full sm:w-60">
      {/* Não controlado, com a raiz da tela como chave: a escolha fica no campo
          enquanto a consulta carrega, e volta a seguir a tela quando ela chega. */}
      <Select key={raiz} id="cte-raiz" compact defaultValue={raiz} onChange={(e) => trocar(e.target.value)}>
        {raizes.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </Select>
    </CampoForm>
  );
}
