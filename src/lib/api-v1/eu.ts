import { getPrisma } from "@/lib/prisma";
import type { AtorDoToken } from "@/lib/tokens-pessoais/servidor";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import { ErroApi } from "./erros";
import { limitesDoEscritorio } from "./limitesDoPlanoServidor";
import { usadasHoje } from "./limite";

// `GET /api/v1/eu` (06/12/2026, FUN-1160): quem age pela credencial, em que
// escritório, com que escopos e até quando. É o "testar conexão" do n8n e do
// TI do cliente: responde 200 com qualquer token válido, sem pedir módulo, e
// não devolve dado de nenhum módulo. Tudo sai do escritório do token.

export async function euParaApi(ator: AtorDoToken) {
  const db = getPrisma();
  const [pessoa, escritorio, token] = await Promise.all([
    db.user.findFirst({ where: { id: ator.userId, tenantId: ator.tenantId }, select: { id: true, name: true } }),
    db.tenant.findUnique({ where: { id: ator.tenantId }, select: { id: true, name: true } }),
    db.personalApiToken.findFirst({ where: { id: ator.via.tokenId, tenantId: ator.tenantId }, select: { id: true, name: true, hint: true, expiresAt: true, createdAt: true } }),
  ]);
  // A autenticação acabou de ler os três; sumir aqui é corrida com uma exclusão.
  if (!pessoa || !escritorio || !token) throw new ErroApi("invalid_token", "Esta credencial não vale mais. Crie outra em Controle interno › Conectar IA.");
  return {
    credential: {
      type: "personal_token" as const,
      id: token.id, name: token.name, hint: token.hint,
      scopes: ator.escopos,
      createdAt: token.createdAt.toISOString(),
      expiresAt: token.expiresAt.toISOString(),
    },
    user: { id: pessoa.id, name: pessoa.name, role: ator.role, sectors: ator.sectors },
    office: { id: escritorio.id, name: escritorio.name },
  };
}

/**
 * A `/eu` com a chave do escritório (07/12/2026, FUN-1161): a chave, os escopos
 * e a validade, e o escritório. Não há pessoa: `user` vem nulo — a chave é do
 * escritório, e a integração não cai quando quem a criou sai.
 */
export async function euDaChave(ator: AtorDaChave) {
  const [escritorio, limites, hoje] = await Promise.all([
    getPrisma().tenant.findUnique({ where: { id: ator.tenantId }, select: { id: true, name: true } }),
    // Os limites do plano e o uso do dia (fase 4, FUN-1219): o primeiro teste do TI.
    limitesDoEscritorio(ator.tenantId),
    usadasHoje(ator.tenantId),
  ]);
  if (!escritorio) throw new ErroApi("invalid_token", "Esta chave não vale mais.");
  return {
    credential: {
      type: "office_key" as const,
      id: ator.chave.id, name: ator.chave.nome, hint: ator.chave.hint, environment: ator.chave.ambiente,
      scopes: ator.escopos,
      createdAt: ator.chave.createdAt.toISOString(),
      expiresAt: ator.chave.expiresAt?.toISOString() ?? null,
    },
    user: null,
    office: { id: escritorio.id, name: escritorio.name },
    limits: { perMinute: limites.porMinuto, perDay: limites.porDia, usedToday: hoje },
  };
}
