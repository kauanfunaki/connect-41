"use client";

import { useState } from "react";
import {
  Award,
  Balloon,
  Cake,
  Calculator,
  CalendarCheck,
  Coffee,
  Coins,
  Egg,
  Flag,
  Flame,
  Flower,
  Flower2,
  Gift,
  HandHeart,
  Handshake,
  Heart,
  Leaf,
  Lightbulb,
  PartyPopper,
  Receipt,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Sprout,
  Sun,
  TreeDeciduous,
  Users,
  Wind,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { Folhinha } from "@/components/shared/Folhinha";
import { COOKIE_DO_CARTAO_OCULTO, IDADE_DA_MARCA, type IdDaOcasiao, type OcasiaoDoDia } from "@/lib/home/entradaDoDia";

// O cartão do dia no Início (04/12/2026, FUN-1066, escolha A do Kauan): logo
// abaixo do "Olá", a folhinha de hoje, o que a agenda dos setores tem hoje,
// quantos dias úteis faltam para fechar o mês (ou o ano) e a curiosidade do dia.
// Leva também a ocasião da abertura (escolha B): o selo com o ícone da
// ilustração do dia ao lado do rótulo.
//
// O "x" esconde até amanhã, por pessoa e navegador (cookie com a marca do dia):
// o servidor nem monta o cartão enquanto a marca for a de hoje.

/** O ícone de cada ilustração do dia, no selo do cartão. */
export const ICONE_DA_OCASIAO: Record<IdDaOcasiao, React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>> = {
  verao: Sun,
  outono: Leaf,
  inverno: Snowflake,
  primavera: Flower2,
  carnaval: PartyPopper,
  "festa-junina": Flame,
  vespera: Flag,
  fechamento: CalendarCheck,
  natal: Gift,
  "ano-novo": Sparkles,
  aniversario: Cake,
  "aniversario-de-casa": Award,
  pascoa: Egg,
  "black-friday": ShoppingBag,
  "dia-do-contador": Calculator,
  "dia-da-mulher": Flower,
  "dia-do-cliente": Handshake,
  "dia-das-criancas": Balloon,
  "meio-ambiente": Sprout,
  "dia-da-arvore": TreeDeciduous,
  folclore: Wind,
  "dia-do-amigo": Users,
  "dia-do-cafe": Coffee,
  "imposto-de-renda": Receipt,
  "decimo-terceiro": Coins,
  "dia-das-maes": Heart,
  "dia-dos-pais": HandHeart,
};

// Fora do componente: escreve em `document.cookie` (regra de imutabilidade do compilador do React).
function esconderAteAmanha(marca: string): void {
  const seguro = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${COOKIE_DO_CARTAO_OCULTO}=${encodeURIComponent(marca)}; path=/; max-age=${IDADE_DA_MARCA}; samesite=lax${seguro}`;
}

type Props = {
  hoje: string;
  /** A marca de hoje desta pessoa: o valor do cookie do "x". */
  marca: string;
  folhinha: { mes: string; dia: number; porExtenso: string };
  ocasiao: OcasiaoDoDia;
  /** A frase da agenda com a dos dias úteis, montada no servidor. */
  agenda: React.ReactNode;
  curiosidade: string;
};

export function CartaoDoDia({ hoje, marca, folhinha, ocasiao, agenda, curiosidade }: Props) {
  const [oculto, setOculto] = useState(false);
  const toast = useToast();
  if (oculto) return null;
  const Icone = ICONE_DA_OCASIAO[ocasiao.id];

  function esconder() {
    esconderAteAmanha(marca);
    setOculto(true);
    toast.success("Cartão do dia escondido até amanhã.");
  }

  return (
    <Card as="section" aria-label="Hoje no escritório" className="mb-4 flex items-center gap-4 py-3.5 pl-4 pr-2.5 sm:pl-5">
      {/* No centro da altura do cartão (pedido do Kauan). */}
      <Folhinha data={hoje} {...folhinha} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="c41-rotulo text-brand">Hoje no escritório</h2>
          <Selo tom="marca" icone={<Icone size={11} aria-hidden />}>
            {ocasiao.rotulo}
          </Selo>
        </div>
        <div className="text-body text-fg">{agenda}</div>
        {/* A curiosidade um degrau abaixo da agenda (BUG-1081): `text-ui`, e a
            lâmpada numa caixa da altura de uma linha (`h-lh`), alinhada à primeira. */}
        <p className="flex items-start gap-2 rounded-md bg-warning/10 px-2.5 py-2 text-ui text-fg-secondary">
          <span aria-hidden className="flex h-lh flex-none items-center text-warning-fg">
            <Lightbulb size={14} />
          </span>
          <span>
            <strong className="font-semibold text-fg">Você sabia?</strong> {curiosidade}
          </span>
        </p>
      </div>
      <IconButton
        variant="ghost"
        size="sm"
        onClick={esconder}
        aria-label="Esconder o cartão do dia até amanhã"
        data-dica="Esconder até amanhã"
        className="self-start"
      >
        <X size={15} />
      </IconButton>
    </Card>
  );
}
