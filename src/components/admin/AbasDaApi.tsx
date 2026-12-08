import { KeyRound, Webhook } from "lucide-react";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";

// As abas da tela da API do Connect (08/12/2026, fase 3, FUN-1218): as chaves e
// os webhooks, cada um no seu endereço. Aba por link (`AbasDeLink`), como as
// outras telas com páginas irmãs.

const ABAS: AbaDeLink[] = [
  { chave: "chaves", rotulo: "Chaves", href: "/admin/integracoes/api", icone: <KeyRound /> },
  { chave: "webhooks", rotulo: "Webhooks", href: "/admin/integracoes/api/webhooks", icone: <Webhook /> },
];

export function AbasDaApi({ ativa }: { ativa: "chaves" | "webhooks" }) {
  return <AbasDeLink aria-label="Partes da API" abas={ABAS} ativa={ativa} />;
}
