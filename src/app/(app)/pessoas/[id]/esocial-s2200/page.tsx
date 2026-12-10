import { notFound, redirect } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";

/**
 * O rascunho do S-2200 saiu em 09/12/2026 (MEL-1280, escolha F3): contradizia
 * o DP, que gera e envia o S-2200 de verdade. A aba Trabalho da ficha mostra a
 * linha "Admissão no eSocial (S-2200)", lida da fila real. O endereço antigo leva
 * para lá.
 */
export default async function S2200DaPessoa({ params }: { params: Promise<{ id: string }> }) {
  const { id: idDaRota } = await params;
  const { ctx } = await abrirTelaDoModulo("dp2_colaboradores");
  const { id, number } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/esocial-s2200");
  const pessoa = await getPrisma().person.findFirst({ where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) }, select: { id: true } });
  if (!pessoa) notFound();
  redirect(`${endereco("pessoa", number)}?tab=trabalho`);
}
