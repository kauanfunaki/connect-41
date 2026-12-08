// As sub-páginas da ficha da pessoa que lançavam no DP atual (salário,
// férias, afastamentos, desligamento) levam à tela do DP (07/12/2026,
// MIG-1173, etapa 2 do DP único, decisão 2: um fluxo só, que termina no
// cálculo). O endereço antigo — atalho da ficha, link salvo, aviso do sino —
// continua abrindo: cai na tela do DP com a empresa e a pessoa já escolhidas.
//
// A porta é a da tela de destino: a página abre pelo gate do módulo de lá
// (`abrirTelaDoModulo`, o contrato de src/lib/auth/modulo.contrato.test.ts), e
// quem não o alcança recebe o 404 aqui, como receberia lá.

import { notFound, redirect } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { enderecoNoDp, type TelaDoCiclo } from "./ciclo";

export async function irParaODp(ctx: AuthContext, idDaRota: string, tela: TelaDoCiclo): Promise<never> {
  const { id } = await registroDaRota("pessoa", ctx.tenantId, idDaRota);
  const pessoa = await getPrisma().person.findFirst({ where: { id, tenantId: ctx.tenantId, type: "COLABORADOR" }, select: { id: true, currentCompanyId: true } });
  if (!pessoa) notFound();
  redirect(enderecoNoDp(tela, { personId: pessoa.id, companyId: pessoa.currentCompanyId })); // nosemgrep: ajinabraham.njsscan.redirect.open_redirect.express_open_redirect — caminho interno montado de constantes e ids lidos do banco, nunca da URL
}
