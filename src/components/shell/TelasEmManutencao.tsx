"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { FlaskConical, Wrench } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { telaDoCaminho, type ModoDaManutencao } from "@/lib/manutencao/regras";

// Telas em manutenção (13/11/2026) — o lado de cliente: o selo no menu e o
// "Abrir para testar" do aviso. Desde 04/12/2026 (FUN-1038), também a tela em
// teste: o frasco no menu e a faixa no alto da tela (`FaixaDaTelaEmTeste`).
//
// A lista vem do layout, que não renderiza de novo a cada clique no menu: o
// selo pode ficar atrás até a página recarregar. Quem decide se a tela abre é
// o proxy, com a lista fresca — o selo é só o aviso de antemão.

/** Uma tela em manutenção: o código, o setor dono e o modo — já sem os testes vencidos. */
export type TelaEmManutencaoNoMenu = {
  code: string;
  setor: string;
  modo: ModoDaManutencao;
  /** O nome da tela, como no menu (a faixa e a janela do retorno usam). */
  nome: string;
  /** O aviso para a equipe, se houver: em teste, aparece na faixa. */
  motivo: string | null;
};

type Estado = { porCodigo: ReadonlyMap<string, TelaEmManutencaoNoMenu> };

const Contexto = createContext<Estado>({ porCodigo: new Map() });

export function ProvedorDaManutencao({ telas, children }: { telas: readonly TelaEmManutencaoNoMenu[]; children: React.ReactNode }) {
  const valor = useMemo(() => ({ porCodigo: new Map(telas.map((t) => [t.code, t])) }), [telas]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/**
 * Quem diz se um endereço é de tela em manutenção, e em que modo — uma função,
 * e não um hook por endereço, para servir também às listas (o painel das telas
 * de um grupo). `null`: a tela não está em manutenção.
 */
export function useConferirManutencao(): (href: string) => ModoDaManutencao | null {
  const { porCodigo } = useContext(Contexto);
  return (href) => {
    if (porCodigo.size === 0) return null;
    const tela = telaDoCaminho(href.split("?")[0]);
    return (tela !== null && porCodigo.get(tela)?.modo) || null;
  };
}

/** A tela em teste deste endereço, para a faixa — `null` fora de teste. */
export function useTelaEmTeste(caminho: string): TelaEmManutencaoNoMenu | null {
  const { porCodigo } = useContext(Contexto);
  const tela = porCodigo.size ? telaDoCaminho(caminho) : null;
  const achada = tela ? porCodigo.get(tela) : undefined;
  return achada?.modo === "teste" ? achada : null;
}

/**
 * O selo do item do menu, no fim da linha, com o nome para o leitor de tela e
 * a dica do Connect. Ícone e texto, não só cor: a chave inglesa na cor de
 * atenção para a tela bloqueada; o frasco, no roxo de teste, para a tela em
 * teste (04/12/2026). No item aberto (fundo cheio), na cor do texto, para não
 * sumir no azul.
 */
export function SeloDeManutencaoNoMenu({ naCorDoTexto = false, modo = "bloqueio" }: { naCorDoTexto?: boolean; modo?: ModoDaManutencao }) {
  const teste = modo === "teste";
  const Icone = teste ? FlaskConical : Wrench;
  const cor = naCorDoTexto ? "" : teste ? "text-teste" : "text-warning-fg";
  return (
    <span className="ml-auto flex-shrink-0 inline-flex" data-dica={teste ? "Em teste" : "Em manutenção"} data-dica-lado="direita">
      <Icone aria-hidden className={`size-3.5 ${cor}`.trim()} />
      <span className="sr-only">{teste ? ", em teste" : ", em manutenção"}</span>
    </span>
  );
}

/**
 * "Abrir para testar", no aviso, para quem conserta: abre a tela só para a
 * pessoa (ver src/app/api/manutencao/testar/route.ts) e recarrega o mesmo
 * endereço — o proxy agora deixa passar, e a pessoa cai na tela que pediu,
 * inclusive numa página de dentro dela (`/pagar/<id>`).
 */
export function AbrirTelaParaTestar({ tela }: { tela: string }) {
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function abrir() {
    setAbrindo(true);
    setErro(null);
    try {
      const res = await fetch("/api/manutencao/testar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tela }),
      });
      if (!res.ok) {
        const { error } = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(error ?? "Não deu para abrir a tela. Tente de novo.");
      }
      window.location.reload();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para abrir a tela. Tente de novo.");
      setAbrindo(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={abrir} loading={abrindo} loadingLabel="Abrindo…">
        Abrir para testar
      </Button>
      {erro && (
        <p className="basis-full text-fs-2 text-danger" role="alert">
          {erro}
        </p>
      )}
    </>
  );
}
