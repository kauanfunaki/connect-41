"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { IlustracaoDoDia } from "@/components/home/IlustracaoDoDia";
import { COOKIE_DA_ABERTURA, IDADE_DA_MARCA, valorDoCookie, type DadosDaAbertura } from "@/lib/home/entradaDoDia";

// A abertura do dia (04/12/2026, FUN-1066, escolha B): no primeiro acesso do
// dia, por pessoa e navegador, no lugar do esqueleto do Início, uma tela na cor
// da marca com o logo, a ilustração do dia, a saudação e uma barrinha. Usa o
// tempo de carga que já existe — não acrescenta espera, só um mínimo curto para
// não piscar quando o Início chega rápido.
//
// Duas peças, porque o esqueleto some quando a página chega:
// - `CarregandoOInicio`, no `loading.tsx`: a abertura (primeiro acesso) ou o
//   esqueleto de sempre;
// - `FimDaAbertura`, na página: grava a marca do dia e segura a mesma tela até
//   completar o mínimo, depois ela esmaece.
//
// Quem decide é o cookie `COOKIE_DA_ABERTURA` (pessoa + dia), lido no servidor
// para a primeira pintura e de novo no navegador — o esqueleto pré-carregado de
// um link pode ter sido montado antes de a marca existir.
//
// Com `navigator.webdriver` (o Playwright das telas, e2e/telas) a abertura não
// aparece no navegador: a captura do Início pronto não pode pegá-la.

/** O mínimo na tela, para não piscar quando o Início carrega rápido. */
const MINIMO_NA_TELA = 700;
/** O esmaecer da saída (o mesmo do CSS `.c41-abertura`). */
const SAIDA = 300;

/** Quando a abertura apareceu no esqueleto (performance.now), se ele chegou a hidratar. */
let aberturaDesde: number | null = null;

// Fora do componente: leem e escrevem `document.cookie`, e a regra de
// imutabilidade do compilador do React proíbe isso no corpo dele.
function marcaGravada(): string | null {
  return valorDoCookie(document.cookie, COOKIE_DA_ABERTURA);
}

function gravarMarca(marca: string): void {
  const seguro = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${COOKIE_DA_ABERTURA}=${encodeURIComponent(marca)}; path=/; max-age=${IDADE_DA_MARCA}; samesite=lax${seguro}`;
}

function semAbertura(): boolean {
  return navigator.webdriver === true;
}

function movimentoReduzido(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const semAssinatura = () => () => {};

/** A tela da abertura, igual no esqueleto e na página. */
export function TelaDeAbertura({ abertura, saindo = false }: { abertura: DadosDaAbertura; saindo?: boolean }) {
  const { saudacao, primeiroNome, ocasiao } = abertura;
  return (
    <div
      role="status"
      aria-live="polite"
      data-saindo={saindo ? "" : undefined}
      className="c41-abertura fixed inset-0 z-[var(--c41-z-abertura)] flex flex-col items-center justify-center gap-4 overflow-hidden px-6 text-center text-on-brand"
    >
      <span className="relative grid size-12 place-items-center rounded-md bg-folhinha-papel shadow-md">
        {/* O símbolo colorido sobre o papel branco, nos dois temas. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/symbol-color.svg" alt="" className="size-8 object-contain" />
      </span>
      <IlustracaoDoDia ocasiao={ocasiao.id} className="relative h-auto w-full max-w-md" />
      <div className="relative flex flex-col gap-2">
        <h2 className="font-display text-display font-bold tracking-tight">
          {primeiroNome ? `${saudacao}, ${primeiroNome}` : saudacao}
        </h2>
        <p className="text-label text-on-brand/85">{ocasiao.frase}</p>
      </div>
      <div aria-hidden className="relative mt-2 h-1 w-56 overflow-hidden rounded-full bg-on-brand/25">
        <span className="c41-abertura-barra block h-full w-2/5 rounded-full bg-on-brand" />
      </div>
      <p className="relative text-helper text-on-brand/70">Abrindo o Início…</p>
    </div>
  );
}

/** O `loading.tsx` do Início: a abertura no primeiro acesso do dia; nos outros, o esqueleto. */
export function CarregandoOInicio({ abertura, esqueleto }: { abertura: DadosDaAbertura | null; esqueleto: React.ReactNode }) {
  const mostrar = useSyncExternalStore(
    semAssinatura,
    () => abertura !== null && !semAbertura() && marcaGravada() !== abertura.marca,
    () => abertura?.primeiroAcesso ?? false,
  );
  useEffect(() => {
    if (mostrar && aberturaDesde === null) aberturaDesde = performance.now();
  }, [mostrar]);
  return mostrar && abertura ? <TelaDeAbertura abertura={abertura} /> : esqueleto;
}

/**
 * Na página do Início: no primeiro acesso do dia, grava a marca e segura a
 * abertura até completar o mínimo; depois esmaece. Nos outros, nada.
 */
export function FimDaAbertura({ abertura }: { abertura: DadosDaAbertura }) {
  const [fase, setFase] = useState<"na-tela" | "saindo" | "fora">(abertura.primeiroAcesso ? "na-tela" : "fora");

  useEffect(() => {
    if (!abertura.primeiroAcesso) return;
    // Já vista (outra aba, ou a marca chegou depois do servidor) ou no robô: sai já.
    const jaVista = semAbertura() || marcaGravada() === abertura.marca;
    if (!jaVista) gravarMarca(abertura.marca);
    // Sem o esqueleto hidratado, a conta é desde o início da navegação.
    const resta = jaVista ? 0 : Math.max(0, MINIMO_NA_TELA - (performance.now() - (aberturaDesde ?? 0)));
    const reduzido = movimentoReduzido();
    const t = window.setTimeout(() => {
      aberturaDesde = null;
      setFase(reduzido || jaVista ? "fora" : "saindo");
    }, resta);
    return () => window.clearTimeout(t);
  }, [abertura.primeiroAcesso, abertura.marca]);

  useEffect(() => {
    if (fase !== "saindo") return;
    const t = window.setTimeout(() => setFase("fora"), SAIDA);
    return () => window.clearTimeout(t);
  }, [fase]);

  if (fase === "fora") return null;
  return <TelaDeAbertura abertura={abertura} saindo={fase === "saindo"} />;
}
