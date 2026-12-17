import { Landmark, ShieldCheck } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";

/**
 * As abas de Licenças (17/12/2026, escolha "Aba e ⋯", MEL-1416): a inscrição
 * estadual é outra lista, e era um botão do alto. Quem vê uma vê a outra
 * (`acessoAsInscricoes` usa a mesma régua).
 */
export function AbasDasLicencas({ ativa }: { ativa: "licencas" | "inscricao" }) {
  return (
    <AbasDeLink
      aria-label="Seções de Licenças"
      ativa={ativa}
      abas={[
        { chave: "licencas", rotulo: "Licenças", href: "/licencas", icone: <ShieldCheck /> },
        { chave: "inscricao", rotulo: "Inscrição estadual", href: "/licencas/inscricao-estadual", icone: <Landmark /> },
      ]}
    />
  );
}
