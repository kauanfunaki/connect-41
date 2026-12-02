import { redirect } from "next/navigation";
import { enderecoComABusca } from "@/lib/apoio/abas";

// /fluxos virou a aba Fluxos do Apoio (02/12/2026, melhoria-949). O endereço antigo
// continua sendo a rota do módulo no catálogo (os links das etapas dos fluxos e
// a busca do topo o guardam) e leva para a aba, com a mesma busca.
export default async function Redireciona({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(enderecoComABusca("/apoio/fluxos", await searchParams));
}
