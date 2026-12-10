import { notFound, redirect } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";

/**
 * Treinamentos da pessoa: desde 09/12/2026 (MEL-1280, escolha X24) são a aba
 * Desenvolvimento da ficha, com o "Válido até". O endereço antigo leva para lá.
 */
export default async function TreinamentosDaPessoa({ params }: { params: Promise<{ id: string }> }) {
  const { id: idDaRota } = await params;
  const { ctx } = await abrirTelaDoModulo("dp_treinamentos");
  const { id, number } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/treinamentos");
  const pessoa = await getPrisma().person.findFirst({ where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) }, select: { id: true } });
  if (!pessoa) notFound();
  redirect(`${endereco("pessoa", number)}?tab=desenvolvimento`);
}
