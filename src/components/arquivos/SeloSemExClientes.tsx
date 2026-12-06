import { Info } from "lucide-react";
import { Selo } from "@/components/ui/Selo";

/** A frase inteira do aviso, para a dica e o leitor de tela. */
export const FRASE_SEM_EX_CLIENTES =
  "Ainda não há ex-clientes nos Arquivos: aqui estão as empresas ativas do escritório. Os arquivos de ex-clientes continuam na pasta de rede.";

/**
 * O aviso discreto de que os ex-clientes não estão nos Arquivos (06/12/2026,
 * MEL-1139). Decisão da migração da pasta de rede: os ex-clientes não vêm para
 * o Connect. Um selo neutro ao lado do título "Empresas" — no início e no
 * resultado da busca —, com a frase inteira na dica, para quem procura uma
 * empresa que saiu e não acha.
 */
export function SeloSemExClientes() {
  return (
    <Selo tom="neutro" icone={<Info />} dica={FRASE_SEM_EX_CLIENTES}>
      <span aria-hidden>Sem ex-clientes</span>
      <span className="sr-only">{FRASE_SEM_EX_CLIENTES}</span>
    </Selo>
  );
}
