"use client";

import { useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { NIVEIS, ROTULO_DO_NIVEL, ehNivel, type Nivel } from "@/lib/academia/regras";
import { ativosPorNivel } from "@/lib/academia/saude";

// O banco de textos e de questões da administração (melhoria-823, 25/11/2026):
// a lista ficou mais curta de ler e de mexer — filtro de nível e situação no
// painel do Filtros, quantos ativos há em cada nível na barra, e o liga/desliga
// na própria linha, sem abrir o formulário. A regra não mudou: não se exclui
// texto nem questão, desliga (o histórico de quem já fez fica de pé).

export type Situacao = "" | "ativos" | "desligados";
export type FiltroDoBanco = { nivel: Nivel | ""; situacao: Situacao };
export const SEM_FILTRO: FiltroDoBanco = { nivel: "", situacao: "" };

export function filtrar<T extends { nivel: Nivel; ativo: boolean }>(itens: readonly T[], f: FiltroDoBanco): T[] {
  return itens.filter(
    (i) => (!f.nivel || i.nivel === f.nivel) && (!f.situacao || (f.situacao === "ativos" ? i.ativo : !i.ativo)),
  );
}

/**
 * "Ativos: Fácil 4 · Médio 6 · Difícil 3" — onde falta cadastrar, de relance.
 * O nível abaixo do `minimo` (7B, `MINIMO_DO_BANCO`) sai em âmbar.
 */
export function AtivosPorNivel({ itens, minimo }: { itens: readonly { nivel: Nivel; ativo: boolean }[]; minimo: number }) {
  const ativos = ativosPorNivel(itens);
  return (
    <span className="text-fg-muted tabular-nums">
      Ativos:{" "}
      {NIVEIS.map((n, i) => (
        <span key={n}>
          {i > 0 && " · "}
          <span
            className={ativos[n] < minimo ? "font-medium text-warning-fg" : undefined}
            title={ativos[n] < minimo ? `Abaixo do mínimo de ${minimo} por nível` : undefined}
          >
            {ROTULO_DO_NIVEL[n]} {ativos[n]}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * O botão Filtros da lista: nível e situação, no painel do `FiltrosDaTela` em
 * estado da tela (18/12/2026, MEL-1473, lote 4) — fora da URL, como antes.
 */
export function FiltrosDoBanco({
  filtro,
  onChange,
  feminino = false,
}: {
  filtro: FiltroDoBanco;
  /** Com atualização por função: o "Limpar filtros" tira os dois campos um
   *  atrás do outro, e o segundo parte do que o primeiro deixou. */
  onChange: Dispatch<SetStateAction<FiltroDoBanco>>;
  feminino?: boolean;
}) {
  const campos: CampoDeFiltro[] = [
    {
      chave: "nivel",
      rotulo: "Nível",
      vazioLabel: "Todos os níveis",
      opcoes: NIVEIS.map((n) => ({ value: n, label: ROTULO_DO_NIVEL[n] })),
    },
    {
      chave: "situacao",
      rotulo: "Situação",
      vazioLabel: feminino ? "Todas" : "Todos",
      opcoes: [
        { value: "ativos", label: feminino ? "Ativas" : "Ativos" },
        { value: "desligados", label: feminino ? "Desligadas" : "Desligados" },
      ],
    },
  ];
  return (
    <FiltrosDaTela
      naBarra
      campos={campos}
      local={{
        valores: { nivel: filtro.nivel, situacao: filtro.situacao },
        aoMudar: (chave, valor) => {
          if (chave === "nivel") onChange((f) => ({ ...f, nivel: ehNivel(valor) ? valor : "" }));
          else if (chave === "situacao") onChange((f) => ({ ...f, situacao: valor === "ativos" || valor === "desligados" ? valor : "" }));
        },
      }}
    />
  );
}

/**
 * O liga/desliga na linha: grava pelo mesmo `salvar` do formulário, com o
 * item inteiro e só o `ativo` trocado. Muda na hora e volta se o servidor recusar.
 */
export function AtivoNaLinha({
  ativo,
  rotulo,
  salvar,
  aoSalvar,
}: {
  ativo: boolean;
  /** "Texto Médio: Lorem ipsum…" — o que o leitor de tela diz do interruptor. */
  rotulo: string;
  salvar: (ativo: boolean) => Promise<{ ok: true } | { erro: string }>;
  aoSalvar: () => void;
}) {
  const [ligado, setLigado] = useState(ativo);
  const [gravando, iniciar] = useTransition();
  const toast = useToast();
  function trocar(novo: boolean) {
    setLigado(novo);
    iniciar(async () => {
      const r = await salvar(novo);
      if ("erro" in r) {
        setLigado(!novo);
        toast.error(r.erro);
        return;
      }
      toast.success(novo ? "Ligado: volta ao sorteio das rodadas." : "Desligado: sai do sorteio das rodadas.");
      aoSalvar();
    });
  }
  return <Switch size="sm" checked={ligado} onCheckedChange={trocar} disabled={gravando} aria-label={`${rotulo} — ativo`} />;
}
