"use server";

// O modelo de pastas dos Arquivos (09/10/2026): as pastas que toda empresa
// ganha ao abrir os Arquivos dela. Só administrador mexe.
//
// O que muda no modelo chega às empresas assim:
// - pasta nova: aparece na próxima vez que alguém abrir os Arquivos de cada empresa;
// - nome: muda na hora em todas as empresas (as pastas da casa não se renomeiam
//   por empresa, então não há o que preservar);
// - setores: mudam na hora nas empresas em que a pasta ainda segue o modelo.
//   Onde o administrador escolheu outros setores, pelo "Compartilhar" da pasta
//   (16/12/2026, MEL-1394), a escolha fica;
// - "compartilhada": é só o começo de cada pasta nova — compartilhar é decisão
//   por empresa, e mudar o modelo não mexe no que a equipe decidiu;
// - desligar: empresa nova não ganha mais; quem já tem continua com a pasta.
//
// Não há excluir: as pastas das empresas apontam para o modelo pela chave.
//
// 02/12/2026 (MEL-945): vieram de /admin/arquivos com a tela, que passou a
// abrir pelos Arquivos (/arquivos/modelo). A regra de quem mexe não mudou.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { getActiveSectors } from "@/lib/sectors";
import { logAudit } from "@/lib/audit";
import { nomeExibicao } from "@/lib/companyName";
import { chaveDoModelo, mesmosSetores, normalizarSetores, validarNomeDaPasta } from "@/lib/drive/regras";
import { FALTA_ATUALIZAR_O_BANCO_DA_REDE } from "@/lib/drive/pastaDeRede";
import { empresasForaDaRede } from "@/lib/drive/pastaDeRedeServidor";

export type ResultadoDoModelo = { error: string } | { ok: true };

async function administrador() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role) || ctx.subscriptionReadOnly) return null;
  return ctx;
}

type Dados = { nome: string; setores: string[]; compartilhada: boolean };

/** `atuais`: os setores que a pasta já tem — um que foi desligado depois pode ficar. */
async function validar(
  tenantId: string,
  dados: Dados,
  atuais: readonly string[] = []
): Promise<{ ok: true; nome: string; setores: string[] } | { ok: false; erro: string }> {
  const v = validarNomeDaPasta(dados.nome);
  if (!v.ok) return { ok: false, erro: v.erro };
  const setores = normalizarSetores(Array.isArray(dados.setores) ? dados.setores : []);
  const novos = setores.filter((s) => !atuais.includes(s));
  if (novos.length > 0) {
    const ativos = new Set((await getActiveSectors(tenantId)).map((s) => s.code));
    if (novos.some((s) => !ativos.has(s))) return { ok: false, erro: "Setor não encontrado." };
  }
  return { ok: true, nome: v.nome, setores };
}

function revalidar() {
  revalidatePath("/arquivos/modelo");
  revalidatePath("/arquivos", "layout");
}

export async function criarPastaDoModelo(dados: Dados): Promise<ResultadoDoModelo> {
  const ctx = await administrador();
  if (!ctx) return { error: "Só administrador mexe no modelo de pastas." };
  const v = await validar(ctx.tenantId, dados);
  if (!v.ok) return { error: v.erro };
  const prisma = getPrisma();
  const ultima = await prisma.driveTemplateFolder.aggregate({ where: { tenantId: ctx.tenantId }, _max: { position: true } });
  try {
    const criada = await prisma.driveTemplateFolder.create({
      data: {
        tenantId: ctx.tenantId,
        name: v.nome,
        sharedWithPortal: dados.compartilhada,
        position: (ultima._max.position ?? -1) + 1,
        sectors: { create: v.setores.map((sectorCode) => ({ sectorCode })) },
      },
      select: { id: true },
    });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "drive.template_create", entityType: "DriveTemplateFolder", entityId: criada.id, metadata: { nome: v.nome, setores: v.setores } });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe uma pasta com esse nome no modelo." };
    throw err;
  }
  revalidar();
  return { ok: true };
}

export async function editarPastaDoModelo(id: string, dados: Dados): Promise<ResultadoDoModelo> {
  const ctx = await administrador();
  if (!ctx) return { error: "Só administrador mexe no modelo de pastas." };
  const prisma = getPrisma();
  const atual = await prisma.driveTemplateFolder.findFirst({
    where: { id, tenantId: ctx.tenantId },
    select: { name: true, sectors: { select: { sectorCode: true } } },
  });
  if (!atual) return { error: "Pasta do modelo não encontrada." };
  const v = await validar(ctx.tenantId, dados, atual.sectors.map((s) => s.sectorCode));
  if (!v.ok) return { error: v.erro };
  const tenantId = ctx.tenantId;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.driveTemplateFolder.update({
        where: { id },
        data: {
          name: v.nome,
          sharedWithPortal: dados.compartilhada,
          sectors: { deleteMany: {}, create: v.setores.map((sectorCode) => ({ sectorCode })) },
        },
      });
      // O nome vale para a pasta de cada empresa, que é a mesma pasta da casa.
      await tx.driveFolder.updateMany({ where: { tenantId, systemKey: chaveDoModelo(id) }, data: { name: v.nome } });
      const setoresDeAntes = atual.sectors.map((s) => s.sectorCode);
      if (mesmosSetores(setoresDeAntes, v.setores)) return;
      // Os setores, só onde a pasta ainda tem os do modelo.
      const dasEmpresas = (
        await tx.driveFolder.findMany({
          where: { tenantId, systemKey: chaveDoModelo(id) },
          select: { id: true, sectors: { select: { sectorCode: true } } },
        })
      )
        .filter((p) => mesmosSetores(p.sectors.map((s) => s.sectorCode), setoresDeAntes))
        .map((p) => p.id);
      if (dasEmpresas.length > 0) {
        await tx.driveFolderSector.deleteMany({ where: { tenantId, folderId: { in: dasEmpresas } } });
        if (v.setores.length > 0) {
          await tx.driveFolderSector.createMany({
            data: dasEmpresas.flatMap((folderId) => v.setores.map((sectorCode) => ({ folderId, tenantId, sectorCode }))),
            skipDuplicates: true,
          });
        }
      }
    });
  } catch (err) {
    if (isPrismaUniqueError(err)) return { error: "Já existe uma pasta com esse nome no modelo." };
    throw err;
  }
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.template_update",
    entityType: "DriveTemplateFolder",
    entityId: id,
    metadata: { de: { nome: atual.name, setores: atual.sectors.map((s) => s.sectorCode) }, para: { nome: v.nome, setores: v.setores } },
  });
  revalidar();
  return { ok: true };
}

export async function alternarPastaDoModelo(id: string): Promise<ResultadoDoModelo> {
  const ctx = await administrador();
  if (!ctx) return { error: "Só administrador mexe no modelo de pastas." };
  const prisma = getPrisma();
  const atual = await prisma.driveTemplateFolder.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { active: true } });
  if (!atual) return { error: "Pasta do modelo não encontrada." };
  await prisma.driveTemplateFolder.update({ where: { id }, data: { active: !atual.active } });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: atual.active ? "drive.template_disable" : "drive.template_enable", entityType: "DriveTemplateFolder", entityId: id });
  revalidar();
  return { ok: true };
}

/** Troca de lugar com a vizinha de cima ou de baixo. A ordem é a das pastas na tela de cada empresa. */
export async function moverPastaDoModelo(id: string, direcao: "subir" | "descer"): Promise<ResultadoDoModelo> {
  const ctx = await administrador();
  if (!ctx) return { error: "Só administrador mexe no modelo de pastas." };
  const prisma = getPrisma();
  const todas = await prisma.driveTemplateFolder.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: { id: true },
  });
  const i = todas.findIndex((t) => t.id === id);
  const j = direcao === "subir" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= todas.length) return { ok: true };
  const ordem = todas.map((t) => t.id);
  [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
  // Regrava a ordem inteira: corrige de quebra posições repetidas.
  await prisma.$transaction(ordem.map((tid, posicao) => prisma.driveTemplateFolder.update({ where: { id: tid }, data: { position: posicao } })));
  revalidar();
  return { ok: true };
}

export type ResultadoDaRede = { ok: true } | { erro: string };

/** A lista da janela "Ligar várias", lida só quando ela abre. */
export async function empresasParaLigarNaRede(): Promise<{ id: string; nome: string; cnpj: string | null }[]> {
  const ctx = await administrador();
  return ctx ? empresasForaDaRede(ctx.tenantId) : [];
}

/** Teto de um lote: bem acima da carteira, só para barrar uma lista absurda. */
const EMPRESAS_POR_LOTE = 5000;

/**
 * Liga a pasta de rede de várias empresas de uma vez (16/12/2026, MIG-1120): a
 * carga anda em lotes de centenas. Só empresa ativa, com CNPJ e ainda
 * desligada entra; o resto da lista cai calado. Desligar continua uma a uma.
 */
export async function ligarPastaDeRedeEmLote(companyIds: string[]): Promise<{ ligadas: string[] } | { erro: string }> {
  const ctx = await administrador();
  if (!ctx) return { erro: "Só o Administrador ou o Super Admin liga ou desliga a pasta de rede." };
  if (!Array.isArray(companyIds) || companyIds.length === 0 || companyIds.length > EMPRESAS_POR_LOTE || !companyIds.every((c) => typeof c === "string")) {
    return { erro: "Escolha ao menos uma empresa." };
  }
  const prisma = getPrisma();
  let empresas: { id: string; name: string; displayName: string | null }[];
  try {
    const onde = { tenantId: ctx.tenantId, id: { in: companyIds }, status: "ACTIVE" as const, cnpj: { not: null }, pastaDeRedeNoDrive: false };
    empresas = await prisma.company.findMany({ where: onde, select: { id: true, name: true, displayName: true } });
    if (empresas.length > 0) await prisma.company.updateMany({ where: { ...onde, id: { in: empresas.map((e) => e.id) } }, data: { pastaDeRedeNoDrive: true } });
  } catch (err) {
    if ((err as { code?: unknown })?.code === "P2022") return { erro: FALTA_ATUALIZAR_O_BANCO_DA_REDE };
    console.error("[arquivos/modelo] pasta de rede em lote", err);
    return { erro: "Não foi possível salvar agora. Tente de novo em instantes." };
  }
  if (empresas.length > 0) {
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "drive.rede_ligada_em_lote",
      entityType: "Company",
      metadata: { quantas: empresas.length, empresas: empresas.map((e) => nomeExibicao(e)) },
    });
  }
  revalidatePath("/arquivos/pasta-de-rede");
  return { ligadas: empresas.map((e) => e.id) };
}

/**
 * Liga ou desliga a pasta de rede de uma empresa (21/10/2026): com ela ligada,
 * o que o robô do escritório acha na pasta da empresa na rede entra nos
 * Arquivos. O mesmo cuidado da Ceci no portal: só administrador, nunca com a
 * assinatura em somente leitura, e a empresa tem de ser do escritório.
 */
export async function definirPastaDeRedeDaEmpresa(companyId: string, ligada: boolean): Promise<ResultadoDaRede> {
  const ctx = await administrador();
  if (!ctx) return { erro: "Só o Administrador ou o Super Admin liga ou desliga a pasta de rede." };
  if (typeof companyId !== "string" || !companyId || typeof ligada !== "boolean") return { erro: "Empresa não encontrada." };

  const prisma = getPrisma();
  let empresa: { name: string; displayName: string | null } | null;
  try {
    const r = await prisma.company.updateMany({ where: { id: companyId, tenantId: ctx.tenantId }, data: { pastaDeRedeNoDrive: ligada } });
    if (r.count === 0) return { erro: "Empresa não encontrada." };
    empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { name: true, displayName: true } });
  } catch (err) {
    if ((err as { code?: unknown })?.code === "P2022") return { erro: FALTA_ATUALIZAR_O_BANCO_DA_REDE };
    console.error("[arquivos/modelo] pasta de rede da empresa", err);
    return { erro: "Não foi possível salvar agora. Tente de novo em instantes." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: ligada ? "drive.rede_ligada" : "drive.rede_desligada",
    entityType: "Company",
    entityId: companyId,
    metadata: { empresa: empresa ? nomeExibicao(empresa) : null },
  });
  revalidatePath("/arquivos/pasta-de-rede");
  return { ok: true };
}
