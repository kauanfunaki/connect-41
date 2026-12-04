import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { isModuleEnabled, setorDoModulo, setoresDoModulo } from "@/lib/modules";
import { MODULO } from "./regras";
import { podeAbrir, podeGerenciar, podeGerenciarNo, podeOperarNo, type ConfigDeAcesso } from "./acesso";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { lerRegra, REGRA_PADRAO, type RegraDoEscritorio } from "./regraDoEscritorio";

export type Contexto = { ctx: AuthContext; config: ConfigDeAcesso };
export async function configDoHelpdesk(tenantId: string): Promise<ConfigDeAcesso> {
  const [enabled, sectorCode, todos] = await Promise.all([isModuleEnabled(tenantId, MODULO), setorDoModulo(tenantId, MODULO), setoresDoModulo(tenantId, MODULO)]);
  // Nenhuma tabela nova é consultada com o módulo desligado: a migração pode
  // ser publicada antes da ativação, sem afetar a navegação do escritório.
  if (!enabled || !sectorCode) return { enabled: false, sectorCode: sectorCode ?? "", sectorCodes: [] };
  // Os setores que administram (12/11/2026): os do módulo que estão ativos, o
  // dono primeiro. Sem o dono ativo, o módulo fica indisponível, como antes.
  const candidatos = todos?.length ? todos : [sectorCode];
  const [ativos, regra] = await Promise.all([
    getPrisma().sector.findMany({ where: { tenantId, code: { in: candidatos }, active: true }, select: { code: true } }).then(l => new Set(l.map(s => s.code))),
    regraDoEscritorio(tenantId),
  ]);
  return { enabled: ativos.has(sectorCode), sectorCode, sectorCodes: candidatos.filter(s => ativos.has(s)), regra };
}
/**
 * A regra do escritório (04/12/2026, FUN-1071): quem abre e quem vê. Sem linha
 * — ou sem a tabela, com o deploy antes da migration —, vale o padrão.
 */
async function regraDoEscritorio(tenantId: string): Promise<RegraDoEscritorio> {
  try {
    return lerRegra(await getPrisma().helpdeskAcesso.findUnique({ where: { tenantId }, select: { quemAbre: true, quemVe: true } }));
  } catch (err) {
    if (isPrismaMissingTableError(err)) return REGRA_PADRAO;
    throw err;
  }
}
export async function contexto(): Promise<Contexto> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) throw new Error("Sessão indisponível. Entre novamente.");
  const config = await configDoHelpdesk(ctx.tenantId);
  if (!config.enabled) throw new Error("O módulo de chamados não está disponível neste escritório.");
  return { ctx, config };
}
export function exigirEscrita(c: Contexto) { if (c.ctx.subscriptionReadOnly || c.ctx.role === "READONLY") throw new Error("Este acesso é somente leitura."); }
export function exigirAbertura(c: Contexto) {
  if (podeAbrir(c.ctx, c.config)) return;
  // A regra do escritório "Só a coordenação" (04/12/2026, FUN-1071).
  if (c.config.regra?.quemAbre === "COORDENACAO") throw new Error("Neste escritório, quem abre chamado é a coordenação: peça ao coordenador do seu setor.");
  throw new Error("Seu setor não está autorizado a abrir chamados.");
}
export function exigirOperacao(c: Contexto, setor: string) { if (!podeOperarNo(c.ctx, c.config, setor)) throw new Error("Só a equipe do setor que atende o chamado pode atendê-lo."); }
export function exigirGestao(c: Contexto) { if (!podeGerenciar(c.ctx, c.config)) throw new Error("Só o gestor responsável ou administrador pode realizar esta ação."); }
export function exigirGestaoNo(c: Contexto, setor: string) { if (!podeGerenciarNo(c.ctx, c.config, setor)) throw new Error("Só o gestor do setor que atende o chamado ou o administrador pode realizar esta ação."); }
