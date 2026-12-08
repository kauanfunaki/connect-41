import { redirect } from "next/navigation";
import { hrefDaAbaDaConfiguracao, lerAbaDaConfiguracao } from "@/lib/atendimento/telaDeConfiguracao";

// A configuração do Atendimento mora em Configurações › Atendimento desde
// 07/12/2026 (Notion 07/12, ponto 34, MEL-1211, escolha 13 · A). Este endereço
// fica para os links e favoritos antigos, levando a aba ("geral" cai em Canais).
export default async function ConfiguracoesDoAtendimentoAntiga({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = await searchParams;
  redirect(hrefDaAbaDaConfiguracao(lerAbaDaConfiguracao(aba)));
}
