import { redirect } from "next/navigation";
import { PortalContas } from "@/components/portal/PortalContas";
import { sessaoAtivaDoPortal } from "@/app/(portal)/usuario";
import { telaBloqueadaNoPortal } from "@/lib/portal/telasBloqueadas";
import { TelaIndisponivel } from "@/components/portal/TelaIndisponivel";

export const dynamic = "force-dynamic";

export default async function PortalReceberPage({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const sessao = await sessaoAtivaDoPortal();
  if (!sessao) redirect("/portal/login");
  if (await telaBloqueadaNoPortal(sessao.tenantId, "/portal/receber", { conta: sessao.sub })) return <TelaIndisponivel />;
  return <PortalContas kind="RECEBER" empresaPedida={(await searchParams).empresa} />;
}
