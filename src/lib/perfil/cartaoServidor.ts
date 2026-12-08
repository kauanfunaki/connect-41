// O cartão de perfil no banco (08/12/2026, FUN-1193). As regras do que sai
// estão em `cartao.ts`; aqui, só a leitura, sempre presa ao escritório de quem
// olha.
//
// Quem vê: conta interna (o `AuthContext` do app; o portal não chega aqui) do
// mesmo escritório em que a pessoa está agora — quem tem acesso a vários vê
// só o cartão de quem é do escritório aberto. Conta desativada não tem cartão,
// e o usuário técnico "Integração" (FUN-1217) nasce inativo, então também não.
//
// Custo: uma pessoa por abertura, pelos índices de `id`, `userId` e do
// `linkedUserId` da ficha; as conquistas são as já gravadas
// (`AcademiaAcontecimento`), sem recalcular os fatos de ninguém.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { isPrismaMissingColumnError } from "@/lib/prismaErrors";
import {
  OPCOES_DESLIGADAS, colunasDasOpcoes, montarCartao, opcoesDasColunas, type CartaoDePerfil, type ColunasDasOpcoes, type OpcoesDoPerfil,
} from "./cartao";

type Quem = Pick<AuthContext, "tenantId" | "userId">;

/** As colunas das opções. */
const SELECAO_DAS_OPCOES = {
  perfilMostraAniversario: true,
  perfilMostraDesde: true,
  perfilMostraCargo: true,
  perfilMostraPerguntas: true,
  perfilPerguntas: true,
} as const;

/**
 * O cartão de uma pessoa do mesmo escritório, ou `null` (outro escritório,
 * desativada, técnica, inexistente — a tela diz o mesmo para todos, sem
 * revelar qual).
 */
export async function lerCartaoDePerfil(ctx: Quem, usuarioId: string): Promise<CartaoDePerfil | null> {
  if (!ctx.userId || !ctx.tenantId || !usuarioId) return null;
  const db = getPrisma();
  const usuario = await db.user.findFirst({
    where: { id: usuarioId, tenantId: ctx.tenantId, active: true },
    select: {
      id: true,
      name: true,
      photoUrl: true,
      role: true,
      birthdayMonthDay: true,
      ...SELECAO_DAS_OPCOES,
      sectors: { select: { sectorCode: true } },
      // Da ficha, só o que as opções podem mostrar: as datas (o "desde" é mês/ano)
      // e o nome do cargo. Nada de salário, documento nem ausência.
      linkedPerson: {
        select: {
          tenantId: true,
          isInternal: true,
          birthDate: true,
          admissionDate: true,
          dismissalDate: true,
          employmentStatus: true,
          cargo: { select: { name: true } },
        },
      },
    },
  });
  if (!usuario) return null;

  const [{ labels, colors, options }, preferencia, conquistas] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    db.academiaPreferencia.findUnique({ where: { userId: usuario.id }, select: { aparecerNoRanking: true } }),
    db.academiaAcontecimento.findMany({
      where: { tenantId: ctx.tenantId, userId: usuario.id, tipo: "conquista" },
      select: { codigo: true, dia: true },
      take: 100,
    }),
  ]);

  // A ficha ligada só vale se for do mesmo escritório (a conta e a ficha nascem juntas, mas a guarda fica).
  const ficha = usuario.linkedPerson && usuario.linkedPerson.tenantId === ctx.tenantId ? usuario.linkedPerson : null;
  const ativos = new Set(options.map((o) => o.value));
  const setores = usuario.sectors
    .map((s) => s.sectorCode)
    .filter((code) => ativos.has(code))
    .map((code) => ({ code, label: sectorLabel(labels, code), color: colors[code] ?? "var(--c41-fg-muted)" }));

  return montarCartao(
    {
      usuario: { ...usuario, linkedPerson: ficha },
      setores,
      cargo: ficha?.cargo?.name ?? null,
      aparecerNoRanking: preferencia?.aparecerNoRanking ?? true,
      conquistas,
    },
    ctx.userId,
  );
}

/** As opções da própria pessoa (Sua conta). Sem a migration, tudo desligado. */
export async function lerMinhasOpcoesDoPerfil(ctx: Quem): Promise<OpcoesDoPerfil> {
  try {
    const u = await getPrisma().user.findFirst({ where: { id: ctx.userId, tenantId: ctx.tenantId }, select: SELECAO_DAS_OPCOES });
    return u ? opcoesDasColunas(u) : OPCOES_DESLIGADAS;
  } catch (e) {
    if (isPrismaMissingColumnError(e)) return OPCOES_DESLIGADAS;
    throw e;
  }
}

/** Grava as opções da própria pessoa — nunca de outra (o id vem da sessão). */
export async function gravarMinhasOpcoesDoPerfil(ctx: Quem, opcoes: OpcoesDoPerfil): Promise<ColunasDasOpcoes> {
  const colunas = colunasDasOpcoes(opcoes);
  await getPrisma().user.updateMany({ where: { id: ctx.userId, tenantId: ctx.tenantId }, data: colunas });
  return colunas;
}
