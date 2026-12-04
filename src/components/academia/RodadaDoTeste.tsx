"use client";

import { useState, useTransition } from "react";
import { ArrowLeft, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useConfirm } from "@/components/ui/useConfirm";
import { comecarRodadaAction } from "@/app/(app)/academia/actions";
import { NIVEIS, ROTULO_DO_NIVEL, ROTULO_DO_TESTE, TEMPO_DA_LOGICA_S, QUESTOES_POR_RODADA, type Nivel, type Teste } from "@/lib/academia/regras";
import type { ResultadoDoEnvio, RodadaServida } from "@/lib/academia/tipos";
import { DESCRICAO_DO_TESTE, LARGURA_DA_RODADA } from "./descricoes";
import { IconeDoTeste } from "./IconeDoTeste";
import { RodadaDeDigitacao } from "./RodadaDeDigitacao";
import { RodadaDeLogica } from "./RodadaDeLogica";
import { RodadaDeAtalhos } from "./RodadaDeAtalhos";
import { ResultadoDaRodada } from "./ResultadoDaRodada";
import type { AcoesDaRodada } from "./RodapeDaRodada";

type Modo = "valendo" | "treino";

/**
 * A tela de um teste (10/11/2026, pedido do Kauan): escolher o nível e o modo,
 * começar, fazer e ver o resultado. Valendo, o nível já usado hoje fica
 * travado; sem texto ou questão cadastrada no nível, também.
 */
export function RodadaDoTeste({
  teste,
  modoInicial,
  nivelInicial,
  usadosHoje: usadosIniciais,
  disponivel,
  motivoSemTeste,
}: {
  teste: Teste;
  modoInicial: Modo;
  nivelInicial: Nivel;
  usadosHoje: Nivel[];
  disponivel: Record<Nivel, boolean>;
  /** Por que a pessoa não faz teste (somente leitura), ou nulo. */
  motivoSemTeste: string | null;
}) {
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [usados, setUsados] = useState<Nivel[]>(usadosIniciais);
  const travado = (n: Nivel) => !disponivel[n] || (modo === "valendo" && usados.includes(n));
  const primeiroLivre = (m: Modo) => NIVEIS.find((n) => disponivel[n] && !(m === "valendo" && usados.includes(n))) ?? nivelInicial;
  const [nivel, setNivel] = useState<Nivel>(travado(nivelInicial) ? primeiroLivre(modoInicial) : nivelInicial);
  const [rodada, setRodada] = useState<RodadaServida | null>(null);
  const [resultado, setResultado] = useState<ResultadoDoEnvio | null>(null);
  const [erro, setErro] = useState("");
  const [comecando, iniciar] = useTransition();
  const { dialog, requestConfirm } = useConfirm();

  function trocarModo(m: Modo) {
    setModo(m);
    if (m === "valendo" && (usados.includes(nivel) || !disponivel[nivel])) setNivel(primeiroLivre(m));
  }

  function comecar() {
    setErro("");
    iniciar(async () => {
      const r = await comecarRodadaAction({ teste, nivel, valendo: modo === "valendo" });
      if ("erro" in r) {
        setErro(r.erro);
        return;
      }
      setResultado(null);
      setRodada(r);
    });
  }

  // A tentativa valendo só conta quando termina (melhoria-886): o nível trava
  // ao chegar o resultado, e não ao começar.
  function terminar(r: ResultadoDoEnvio) {
    if (rodada?.valendo) {
      const n = rodada.nivel;
      setUsados((u) => (u.includes(n) ? u : [...u, n]));
    }
    setResultado(r);
  }

  // Cancelar devolve a tentativa: a sessão fica sem envio, e começar de novo
  // traz o mesmo conteúdo com o tempo zerado (o servidor retoma a sessão).
  function cancelar() {
    setRodada(null);
    setResultado(null);
  }

  // Reiniciar só existe no Treino livre (MEL-943, 02/12/2026, decisão do
  // Kauan): o Valendo é uma tentativa por dia, e o cancelar dele já devolve a
  // tentativa (melhoria-886). Uma rodada nova do mesmo nível, do zero.
  function reiniciar() {
    if (!rodada || rodada.valendo) return;
    const nivelDaRodada = rodada.nivel;
    requestConfirm({ title: "Reiniciar o treino?", description: "O que você respondeu nesta rodada se perde.", confirmLabel: "Reiniciar" }, async () => {
      const r = await comecarRodadaAction({ teste, nivel: nivelDaRodada, valendo: false });
      if ("erro" in r) return { error: r.erro };
      setResultado(null);
      setRodada(r);
    });
  }

  function deNovo() {
    setRodada(null);
    setResultado(null);
    if (modo === "valendo") setNivel(primeiroLivre("valendo"));
  }

  if (rodada && resultado) {
    // A janela do Reiniciar continua aqui se o tempo acabar com ela aberta.
    return (
      <>
        <ResultadoDaRodada teste={teste} resultado={resultado} onDeNovo={deNovo} />
        {dialog}
      </>
    );
  }
  if (rodada) {
    // Cancelar e Reiniciar vão para o rodapé da rodada, ao lado do envio
    // (MEL-943, 02/12/2026). A `key` pelo nonce remonta a rodada no reinício:
    // relógio, respostas e medidas voltam do zero.
    const acoes: AcoesDaRodada = {
      onCancelar: cancelar,
      onReiniciar: rodada.valendo ? undefined : reiniciar,
      dicaDoCancelar: rodada.valendo ? "A tentativa de hoje volta: ao começar de novo, o mesmo conteúdo, com o tempo zerado." : undefined,
    };
    return (
      <>
        {rodada.teste === "atalhos" ? (
          <RodadaDeAtalhos key={rodada.nonce} rodada={rodada} onFim={terminar} acoes={acoes} />
        ) : rodada.teste === "logica" ? (
          <RodadaDeLogica key={rodada.nonce} rodada={rodada} onFim={terminar} acoes={acoes} />
        ) : (
          <RodadaDeDigitacao key={rodada.nonce} rodada={rodada} onFim={terminar} acoes={acoes} />
        )}
        {dialog}
      </>
    );
  }

  const nenhumLivre = NIVEIS.every(travado);
  const tituloId = "rodada-titulo";
  return (
    // Mais larga e com modo e nível lado a lado (MEL-943, 02/12/2026): na
    // coluna única, tudo ficava à esquerda com um vazio grande à direita.
    // Uma largura só para a escolha, a rodada e o resultado, nos quatro testes
    // (04/12/2026, MEL-1073): eram 896, 1152 e 672 px, e a área alargava ao
    // clicar em Começar e encolhia ao terminar.
    <Card as="section" aria-labelledby={tituloId} className={`${LARGURA_DA_RODADA} flex flex-col gap-5 p-5`}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 flex-shrink-0 items-center justify-center rounded-md bg-brand-subtle text-brand">
          <IconeDoTeste teste={teste} size={20} />
        </span>
        <div>
          <h2 id={tituloId} className="text-section font-semibold text-fg">{ROTULO_DO_TESTE[teste]}</h2>
          <p className="text-ui text-fg-secondary">{DESCRICAO_DO_TESTE[teste]}</p>
        </div>
      </div>

      {motivoSemTeste ? (
        <Aviso tom="info">{motivoSemTeste}</Aviso>
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span id="modo-rotulo" className="text-label font-medium text-fg">Modo</span>
              <SegmentedControl
                label="Modo"
                active={modo}
                onChange={trocarModo}
                tocavel
                tone="brand"
                className="w-full *:flex-1 *:justify-center"
                items={[
                  { key: "valendo", label: "Valendo" },
                  { key: "treino", label: "Treino livre" },
                ]}
              />
              <p className="text-helper text-fg-muted">
                {modo === "valendo"
                  ? "Vale para o ranking do mês. Uma tentativa por dia em cada nível, que conta quando você termina. Se cancelar no meio, ela volta com o mesmo conteúdo."
                  : "Sem limite e fora do ranking: para pegar o jeito."}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-label font-medium text-fg">Nível</span>
              <SegmentedControl
                label="Nível"
                active={nivel}
                onChange={setNivel}
                tocavel
                tone="brand"
                className="w-full *:flex-1 *:justify-center"
                items={NIVEIS.map((n) => ({
                  key: n,
                  label: ROTULO_DO_NIVEL[n],
                  disabled: travado(n),
                  title: !disponivel[n] ? "Ainda sem conteúdo neste nível" : modo === "valendo" && usados.includes(n) ? "Tentativa valendo de hoje já usada" : undefined,
                }))}
              />
              <p className="text-helper text-fg-muted">
                {teste === "logica"
                  ? `${QUESTOES_POR_RODADA} questões em ${TEMPO_DA_LOGICA_S / 60} minutos. O relógio começa assim que as questões aparecem.`
                  : teste === "atalhos"
                    ? "60 segundos, contados a partir do primeiro atalho. O Médio inclui os do Fácil, e o Difícil inclui todos. Atalhos de Windows; no Excel, os do Excel em português (o do inglês também vale quando é comum)."
                    : "60 segundos, contados a partir da primeira tecla. Colar não vale."}
              </p>
            </div>
          </div>

          {nenhumLivre && (
            <Aviso tom="neutro">
              {modo === "valendo"
                ? "Você já usou hoje as tentativas valendo deste teste nos níveis disponíveis. Volte amanhã ou treine à vontade no Treino livre."
                : "Ainda não há conteúdo cadastrado neste teste. Peça a quem administra a Academia."}
            </Aviso>
          )}
          {erro && <Aviso>{erro}</Aviso>}

          {/* Voltar à esquerda, Começar à direita (MEL-943, 02/12/2026). */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <Button href="/academia/testes" variant="ghost" className="min-h-11 sm:min-h-0">
              <ArrowLeft size={14} aria-hidden /> Voltar aos testes
            </Button>
            <Button onClick={comecar} disabled={comecando || nenhumLivre || travado(nivel)} className="min-h-11 sm:min-h-0">
              <Play size={14} aria-hidden /> {comecando ? "Preparando…" : modo === "valendo" ? "Começar valendo" : "Começar treino"}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
