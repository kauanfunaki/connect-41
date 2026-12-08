import { createHash } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import { diaEmSaoPaulo } from "@/lib/auditoria/dias";

// O sandbox de demonstração da API (08/12/2026, fase 4, FUN-1219, decisão A de
// documentação do FUN-1151): um escritório de demonstração com empresas
// fictícias, só leitura, e uma chave c41t_ pública, mostrada no portal
// /desenvolvedores. O TI do cliente testa a integração sem chave nem dado de
// ninguém.
//
// Liga só com a variável API_SANDBOX_CHAVE (uma chave c41t_ gerada para isso).
// A rotina noturna (`recriarSandboxSeForODia`, no agendador interno) cria o
// escritório se faltar e recoloca as empresas de exemplo como eram — sempre
// pelas mesmas ids, só no escritório do slug abaixo, sem apagar nada. A escrita
// com a chave do sandbox é recusada (`autenticarChave`).

export const SLUG_DO_SANDBOX = "demonstracao-api";
const NOME_DO_SANDBOX = "Escritório de demonstração da API";
const FORMATO = /^c41t_[a-f0-9]{64}$/;

/** A chave pública do sandbox, se a variável está certa. */
export function chaveDoSandbox(env: Record<string, string | undefined> = process.env): string | null {
  const v = env.API_SANDBOX_CHAVE?.trim();
  return v && FORMATO.test(v) ? v : null;
}

/** As empresas de exemplo: nomes inventados e sem CNPJ, para não coincidir com empresa de verdade. */
export const EMPRESAS_DO_SANDBOX = [
  { id: "a91e0000-5a4d-4b0c-8000-000000000001", number: 1, name: "Padaria Exemplo Ltda", tradeName: "Padaria Exemplo", city: "Curitiba", stateCode: "PR" },
  { id: "a91e0000-5a4d-4b0c-8000-000000000002", number: 2, name: "Oficina Modelo Ltda", tradeName: "Oficina Modelo", city: "Joinville", stateCode: "SC" },
  { id: "a91e0000-5a4d-4b0c-8000-000000000003", number: 3, name: "Clínica Fictícia Ltda", tradeName: "Clínica Fictícia", city: "Porto Alegre", stateCode: "RS" },
  { id: "a91e0000-5a4d-4b0c-8000-000000000004", number: 4, name: "Comércio de Teste Ltda", tradeName: "Loja de Teste", city: "São Paulo", stateCode: "SP" },
  { id: "a91e0000-5a4d-4b0c-8000-000000000005", number: 5, name: "Serviços Demonstração Ltda", tradeName: null, city: "Belo Horizonte", stateCode: "MG" },
] as const;

/** Cria o escritório e a chave se faltarem, e recoloca as empresas de exemplo. Sem a variável, não faz nada. */
export async function garantirSandbox(): Promise<{ ligado: boolean; empresas: number }> {
  const chave = chaveDoSandbox();
  if (!chave) return { ligado: false, empresas: 0 };
  const db = getPrisma();
  const escritorio = await db.tenant.upsert({
    where: { slug: SLUG_DO_SANDBOX },
    update: { active: true },
    create: { slug: SLUG_DO_SANDBOX, name: NOME_DO_SANDBOX, active: true },
    select: { id: true },
  });
  const tenantId = escritorio.id;
  for (const e of EMPRESAS_DO_SANDBOX) {
    const dados = { name: e.name, tradeName: e.tradeName, city: e.city, stateCode: e.stateCode, status: "ACTIVE" as const };
    // A id fixa só vale dentro do escritório de demonstração: se existir em outro, não mexe.
    const existente = await db.company.findUnique({ where: { id: e.id }, select: { tenantId: true } });
    if (existente && existente.tenantId !== tenantId) continue;
    if (existente) await db.company.update({ where: { id: e.id }, data: dados });
    else await db.company.create({ data: { id: e.id, tenantId, number: e.number, ...dados } });
  }
  const hash = createHash("sha256").update(chave).digest("hex");
  const ja = await db.apiKey.findUnique({ where: { keyHash: hash }, select: { id: true, tenantId: true } });
  if (!ja) {
    await db.apiKey.create({
      data: { tenantId, name: "Chave pública do sandbox", hint: `${chave.slice(0, 9)}…${chave.slice(-4)}`, keyHash: hash, scopes: "empresas:ler", environment: "teste" },
    });
  } else if (ja.tenantId === tenantId) {
    await db.apiKey.update({ where: { id: ja.id }, data: { revokedAt: null, expiresAt: null, scopes: "empresas:ler", allowedIps: null } });
  }
  // A chave trocada na variável: as antigas do sandbox param.
  await db.apiKey.updateMany({ where: { tenantId, keyHash: { not: hash }, revokedAt: null }, data: { revokedAt: new Date() } });
  return { ligado: true, empresas: EMPRESAS_DO_SANDBOX.length };
}

let ultimoDia: string | null = null;

/** Uma vez por dia, a partir das 3h de Brasília (o agendador interno chama a cada passada). */
export async function recriarSandboxSeForODia(agora = new Date()): Promise<boolean> {
  const dia = diaEmSaoPaulo(agora);
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(agora));
  if (ultimoDia === dia || (ultimoDia !== null && hora < 3)) return false;
  ultimoDia = dia;
  const r = await garantirSandbox();
  return r.ligado;
}
