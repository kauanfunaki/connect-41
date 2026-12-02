import { notFound, redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/context";
import { abasDoApoioDaPessoa } from "@/lib/apoio/servidor";
import { enderecoComABusca } from "@/lib/apoio/abas";

// O Apoio numa tela só (02/12/2026, melhoria-949): o item do menu abre aqui, e
// daqui vai para a primeira aba na ordem do setor (a do organizador do menu),
// com a mesma busca (o `?setor=` de "Todos os setores").
export default async function ApoioPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const [abas, busca] = await Promise.all([abasDoApoioDaPessoa(ctx), searchParams]);
  const primeira = abas[0];
  if (!primeira) notFound();
  redirect(enderecoComABusca(primeira.caminho, busca));
}
