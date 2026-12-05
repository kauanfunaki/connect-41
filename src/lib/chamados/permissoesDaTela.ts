// O que a pessoa pode fazer na tela do chamado (04/12/2026, BUG-726). Saiu da
// página (src/app/(app)/chamados/[id]/page.tsx) para o teste montar a tela com
// o AuthContext de quem abre — o usuário só do Societário do BUG-726 — sem
// banco. Sem Prisma: a página e os testes leem daqui.
import type { AuthContext } from "@/lib/auth/context";
import { isFullWrite } from "@/lib/auth/papeis";
import { podeGerenciarNo, podeOperarNo, podeRedirecionar, podeResponder, podeVerInternoNo, type Alvo, type ConfigDeAcesso } from "./acesso";
import { podeResponderTeste } from "./teste";

export type PermissoesDaTela = { operar: boolean; responderTeste: boolean; gerenciar: boolean; responder: boolean; interno: boolean; aprovar: boolean; escrever: boolean; verOrquestrador: boolean; redirecionar: boolean; reclassificar: boolean };
type ChamadoDaTela = Alvo & { status: string; followingSectors: { sectorCode: string }[] };

export function permissoesDaTela(ctx: AuthContext, config: ConfigDeAcesso, t: ChamadoDaTela, verOrquestrador: boolean): PermissoesDaTela {
  const escrever = !ctx.subscriptionReadOnly && ctx.role !== "READONLY";
  return {
    operar: podeOperarNo(ctx, config, t.handlingSectorCode),
    responderTeste: podeResponderTeste({ userId: ctx.userId, role: ctx.role, somenteLeitura: ctx.subscriptionReadOnly }, t),
    gerenciar: podeGerenciarNo(ctx, config, t.handlingSectorCode),
    // Com os setores que acompanham, como no `detalhe`: o setor que encaminhou o
    // chamado para outro continuar recebe o que é interno, e a tela mostra.
    interno: podeVerInternoNo(ctx, config, t.handlingSectorCode, t.followingSectors.map(f => f.sectorCode)),
    redirecionar: podeRedirecionar(ctx, config, t.handlingSectorCode),
    responder: podeResponder(ctx, config, t, t.status, false),
    aprovar: t.createdById !== ctx.userId && escrever && (isFullWrite(ctx.role) || t.approverIds.includes(ctx.userId)),
    escrever, verOrquestrador, reclassificar: isFullWrite(ctx.role),
  };
}
