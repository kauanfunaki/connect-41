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
import { scopedPersonWhere } from "@/lib/auth/scope";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { semVinculo } from "@/lib/dp2/categorias";
import { enderecoNoDp, pessoaForaDaTela, type PessoaForaDaTela, type TelaDoCiclo } from "./ciclo";

export async function irParaODp(ctx: AuthContext, idDaRota: string, tela: TelaDoCiclo): Promise<never> {
  const { id } = await registroDaRota("pessoa", ctx.tenantId, idDaRota);
  const pessoa = await getPrisma().person.findFirst({
    where: { id, tenantId: ctx.tenantId, type: "COLABORADOR" },
    select: { id: true, currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } },
  });
  if (!pessoa) notFound();
  // Caminho interno, montado de constantes e dos ids lidos do banco (nunca da URL).
  // A empresa é a da ficha, onde as telas do DP listam a pessoa; sem ela, a do
  // contrato (08/12/2026, BUG-1273) — antes a tela abria na empresa da faixa,
  // que podia ser outra. Sem as duas, a tela diz que a pessoa não está em
  // nenhuma empresa (`pessoaForaDaTela`).
  const companyId = pessoa.currentCompanyId ?? pessoa.dp2Vinculo?.companyId ?? null;
  const destino = enderecoNoDp(tela, { personId: pessoa.id, companyId });
  redirect(destino);
}

/**
 * Por que a pessoa pedida (`?pessoa=`) não está na lista da tela do DP, para
 * o aviso da tela (a regra em `ciclo.ts`, "A pessoa que não está na tela").
 * Nulo se a pessoa não existe ou está fora do alcance de quem pede.
 */
export async function pessoaPedidaForaDaTela(ctx: AuthContext, personId: string, tela: "contrato" | "ferias" | "rescisao", empresaDaTela: string): Promise<PessoaForaDaTela | null> {
  const p = await getPrisma().person.findFirst({
    where: { id: personId, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { name: true, currentCompanyId: true, dismissalDate: true, employmentStatus: true, dp2Vinculo: { select: { categoria: true } } },
  });
  if (!p) return null;
  return pessoaForaDaTela(
    {
      nome: p.name,
      companyId: p.currentCompanyId,
      temContrato: !!p.dp2Vinculo,
      desligamento: p.dismissalDate,
      semVinculoDeEmprego: p.dp2Vinculo ? semVinculo(p.dp2Vinculo.categoria) : false,
      emAdmissao: p.employmentStatus === "ADMISSAO_EM_ANDAMENTO",
    },
    tela,
    empresaDaTela
  );
}
