import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { OpsCenter } from "@/components/ops/OpsCenter";
import { chaveDaTelaDoOps } from "@/lib/ops/tela";

export default async function OpsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("tech_ops_center");
  // A chave ignora o recorte da faixa e o "Minhas" (06/12/2026, MEL-1144): eles
  // filtram a lista à vista, sem remontar a tela (ver `chaveDaTelaDoOps`).
  return <OpsCenter key={chaveDaTelaDoOps(await searchParams)} podeGerir={await podeNoModulo(ctx, "tech_ops_center", "gerir")} podeAgir={await podeNoModulo(ctx, "tech_ops_center", "agir")} />;
}
