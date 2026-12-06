"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { LinhaDeAjuste } from "@/components/ui/LinhaDeAjuste";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { salvarPremioAction } from "@/app/(app)/academia/actions";
import { erroDoPremio } from "@/lib/academia/premio";
import { mesPorExtensoLongo } from "@/lib/academia/regras";
import type { PremiosDoMesNaAdministracao } from "@/lib/academia/tipos";

type Premios = Record<string, PremiosDoMesNaAdministracao>;

const LIMITE = 200;

/** O estado da tela para um mês: ligado só com texto (o pódio vazio de antes da migration fica desligado). */
function doMes(p: PremiosDoMesNaAdministracao | undefined) {
  return {
    texto: p?.podio ?? "",
    evolucao: p?.evolucao ?? "",
    podioLigado: Boolean(p?.podioLigado && p.podio),
    evolucaoLigada: Boolean(p?.evolucaoLigada && p.evolucao),
  };
}

/**
 * O prêmio do mês (10/11/2026, pedido do Kauan): um texto livre por mês
 * ("Top 3 ganham chocolate"), que aparece no painel do topo, no Início e no
 * ranking. Na Fase 2 (11/11/2026), um segundo texto para a maior evolução do
 * mês. Os dois ficam gravados no Hall dos campeões quando o mês fecha.
 *
 * Lista de ajustes (06/12/2026, MEL-1143, escolha B do Kauan): o cartão na
 * largura da tela, o mês centralizado no alto e, com um respiro, cada prêmio
 * numa linha com o interruptor à direita (`LinhaDeAjuste`). O campo só aparece
 * com o prêmio ligado; desligar guarda o texto, que volta ao religar.
 */
export function PremioDoMes({ premios, meses }: { premios: Premios; meses: string[] }) {
  const [mes, setMes] = useState(meses[0]);
  const [estado, setEstado] = useState(() => doMes(premios[meses[0]]));
  const [erro, setErro] = useState("");
  const [salvando, iniciar] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const { texto, evolucao, podioLigado, evolucaoLigada } = estado;
  const mudar = (parte: Partial<typeof estado>) => setEstado((e) => ({ ...e, ...parte }));

  function escolherMes(m: string) {
    setMes(m);
    setEstado(doMes(premios[m]));
    setErro("");
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const antes = erroDoPremio({ texto: texto.trim(), textoEvolucao: evolucao.trim(), podioLigado, evolucaoLigada });
    if (antes) {
      setErro(antes);
      return;
    }
    iniciar(async () => {
      const r = await salvarPremioAction({ mes, texto, textoEvolucao: evolucao, podioLigado, evolucaoLigada });
      if ("erro" in r) {
        setErro(r.erro);
        return;
      }
      toast.success(podioLigado || evolucaoLigada ? "Prêmio do mês salvo." : "Prêmio do mês desligado.");
      router.refresh();
    });
  }

  const comPremio = (m: string) => {
    const p = doMes(premios[m]);
    return p.podioLigado || p.evolucaoLigada;
  };
  const contador = (n: number) => <span className="text-helper text-fg-muted tabular-nums">{n} de {LIMITE}</span>;

  return (
    // Sem o título "Prêmio do mês" (02/12/2026, MEL-976): é o nome da aba,
    // logo acima. O nome fica para o leitor de tela.
    <Card as="section" aria-label="Prêmio do mês" className="p-5">
      <form onSubmit={salvar} className="flex flex-col">
        {/* O mês centralizado, com um respiro antes dos prêmios (observação do Kauan, 06/12/2026). */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <label htmlFor="premio-mes" className="text-label font-medium text-fg">
            Mês
          </label>
          <Select id="premio-mes" value={mes} onChange={(e) => escolherMes(e.target.value)} className="w-full sm:w-72">
            {meses.map((m) => (
              <option key={m} value={m}>
                {`${mesPorExtensoLongo(m)}${comPremio(m) ? " · com prêmio" : ""}`}
              </option>
            ))}
          </Select>
        </div>

        <div className="mt-6 divide-y divide-border rounded-lg border border-border">
          {/* "Top 3 de cada teste" no "?" (05/12/2026, MEL-1123). */}
          <LinhaDeAjuste
            titulo="Prêmio do pódio"
            dica="Para o top 3 de cada teste."
            ligado={podioLigado}
            aoMudar={(ligado) => mudar({ podioLigado: ligado })}
            desligado="Sem prêmio do pódio neste mês"
            acao={contador(texto.length)}
          >
            <Input
              id="premio-texto"
              aria-label="Prêmio do pódio"
              value={texto}
              maxLength={LIMITE}
              placeholder="Ex.: Top 3 de cada teste ganham chocolate."
              onChange={(e) => mudar({ texto: e.target.value })}
            />
          </LinhaDeAjuste>
          <LinhaDeAjuste
            titulo="Prêmio da maior evolução"
            dica="Para quem mais melhorou contra a própria média."
            ligado={evolucaoLigada}
            aoMudar={(ligado) => mudar({ evolucaoLigada: ligado })}
            desligado="Sem prêmio da maior evolução neste mês"
            acao={contador(evolucao.length)}
          >
            <Input
              id="premio-evolucao"
              aria-label="Prêmio da maior evolução"
              value={evolucao}
              maxLength={LIMITE}
              placeholder="Ex.: Um vale-café."
              onChange={(e) => mudar({ evolucao: e.target.value })}
            />
          </LinhaDeAjuste>
        </div>

        <div className="mt-4">
          <FormFooter pending={salvando} submitLabel="Salvar" erro={erro || undefined} semDivisoria />
        </div>
      </form>
    </Card>
  );
}
