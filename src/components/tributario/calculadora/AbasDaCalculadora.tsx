import { Calculator, ChartNoAxesColumnIncreasing } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ROTA_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { ROTA_DOS_PRECOS, ROTA_DOS_PRECOS_NO_PORTAL } from "@/lib/tributario/calculadora/precoPorItem";

/**
 * As duas partes da Calculadora da reforma (17/12/2026, FUN-1434): o imposto de
 * uma operação, pela Receita, e o preço de cada item até 2033, pela conta do
 * Connect. Uma não depende da outra.
 */
export function AbasDaCalculadora({ ativa, portal = false }: { ativa: "operacao" | "precos"; portal?: boolean }) {
  return (
    <AbasDeLink
      ativa={ativa}
      aria-label="Partes da calculadora"
      abas={[
        { chave: "operacao", rotulo: "Imposto da operação", href: portal ? "/portal/calculadora-tributaria" : ROTA_DA_CALCULADORA, icone: <Calculator size={16} /> },
        { chave: "precos", rotulo: "Preço até 2033", href: portal ? ROTA_DOS_PRECOS_NO_PORTAL : ROTA_DOS_PRECOS, icone: <ChartNoAxesColumnIncreasing size={16} /> },
      ]}
    />
  );
}
