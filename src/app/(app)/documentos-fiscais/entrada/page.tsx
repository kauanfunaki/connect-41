import { redirect } from "next/navigation";
import { CAMINHO_DO_ENVIO } from "@/lib/fiscal/motor/enviarEEntrega";

// A Entrada de XML virou o "Enviar documentos" (06/12/2026, MEL-1132, decisão
// 3 A): um envio só, que grava o XML no acervo do Connect e manda ao motor do
// SPED quando ele está ligado. O endereço antigo leva para lá; a gravação no
// acervo continua sendo a `importarXmls` (./actions.ts).
export default function EntradaDeXmlPage() {
  redirect(CAMINHO_DO_ENVIO);
}
