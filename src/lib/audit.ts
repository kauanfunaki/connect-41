import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { ROTINAS_DO_SISTEMA, type RotinaDoSistema } from "@/lib/auditoria/rotinas";
import { nomeDoClienteDoPortal, origemDosCabecalhos, type OrigemDaRequisicao } from "@/lib/auditoria/origem";
import { chamadaEmCurso, detalhesDaChamada } from "@/lib/api-v1/chamadaEmCurso";
import { nomeDaIntegracaoComChave } from "@/lib/usuarios/integracao";

type AuditInput = {
  tenantId: string;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
  /**
   * Se deu certo (05/12/2026): `false` numa tentativa recusada (senha errada,
   * bloqueio por tentativas), `true` onde o resultado importa (a entrada).
   * Sem ele, a linha não diz — o caso de toda ação de cadastro.
   */
  ok?: boolean;
  /**
   * De onde veio. Sem isto, sai dos cabeçalhos da requisição em curso; fora de
   * requisição (rotina, agendador, script) fica vazio.
   */
  origem?: OrigemDaRequisicao | null;
} & (
  | { userId: string; rotina?: never; clienteDoPortal?: never }
  /** Sem pessoa: uma rotina do sistema (robô, agendador), gravada com o nome dela. */
  | { userId?: never; rotina: RotinaDoSistema; clienteDoPortal?: never }
  /** O cliente do portal (`PortalUser`, 05/12/2026): sem `userId`, com o nome e a marca " (portal)". */
  | { userId?: never; rotina?: never; clienteDoPortal: { nome: string } }
);

/**
 * Os cabeçalhos da requisição em curso. Fora de requisição o `headers()` do
 * Next lança, e a linha segue sem origem; os erros internos do Next (o aviso de
 * página dinâmica) sobem, como pede o `unstable_rethrow`.
 */
async function origemDaRequisicao(): Promise<OrigemDaRequisicao | null> {
  try {
    return origemDosCabecalhos(await headers());
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

// Best-effort: uma falha ao gravar o log nunca deve derrubar a ação real do
// usuário (criar/editar/excluir), só fica registrada no console do servidor.
//
// O nome de quem agiu vai junto (`actorName`, 13/10/2026): o usuário pode ser
// excluído de verdade, e a linha da trilha fica sem o vínculo. Uma consulta a
// mais por ação registrada — a tabela de usuários é pequena e a busca é pela
// chave. Rotina do sistema grava o nome dela (05/11/2026).
//
// IP, navegador e resultado (05/12/2026, FUN-1111): toda linha gravada dentro
// de uma requisição leva o IP e o navegador, sem que quem chama precise passar.
// A ação que chegou por token (MCP, API) ganha `viaToken` nos detalhes.
export async function logAudit(input: AuditInput): Promise<void> {
  const origem = input.origem === undefined ? await origemDaRequisicao() : input.origem;
  try {
    const prisma = getPrisma();
    const ator = input.userId
      ? await prisma.user.findUnique({ where: { id: input.userId }, select: { name: true, technical: true } })
      : null;
    // O usuário técnico "Integração" (FUN-1217) leva o nome da chave: "Integração (chave ERP)".
    const actorName =
      (ator?.technical ? nomeDaIntegracaoComChave(ator.name, chamadaEmCurso()?.chaveNome) : ator?.name) ??
      (input.rotina ? ROTINAS_DO_SISTEMA[input.rotina] : input.clienteDoPortal ? nomeDoClienteDoPortal(input.clienteDoPortal.nome) : null);
    await prisma.auditLog.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId || null,
        actorName,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: comAChave(comViaToken(input.metadata, origem?.viaToken ?? false)),
        ip: origem?.ip ?? null,
        userAgent: origem?.userAgent ?? null,
        ok: input.ok ?? null,
      },
    });
  } catch (err) {
    console.error("[logAudit]", err);
  }
}

/**
 * A escrita pela chave de API do escritório (08/12/2026, FUN-1217): os detalhes
 * ganham o nome e o id da chave e o requestId da chamada — só em objeto (ou sem
 * detalhes). Fora de uma chamada da API, ficam como vieram.
 */
function comAChave(metadata: Prisma.InputJsonValue | undefined): Prisma.InputJsonValue | undefined {
  const chamada = chamadaEmCurso();
  if (!chamada) return metadata;
  if (metadata === undefined) return detalhesDaChamada(chamada);
  if (typeof metadata === "object" && metadata !== null && !Array.isArray(metadata)) return { ...(metadata as Record<string, Prisma.InputJsonValue>), ...detalhesDaChamada(chamada) };
  return metadata;
}

/** Os detalhes com `viaToken: true` quando a ação veio por token — só em objeto (ou sem detalhes). */
function comViaToken(metadata: Prisma.InputJsonValue | undefined, viaToken: boolean): Prisma.InputJsonValue | undefined {
  if (!viaToken) return metadata;
  if (metadata === undefined) return { viaToken: true };
  if (typeof metadata === "object" && metadata !== null && !Array.isArray(metadata)) return { ...(metadata as Record<string, Prisma.InputJsonValue>), viaToken: true };
  return metadata;
}
