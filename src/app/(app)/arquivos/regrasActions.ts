"use server";

// As ações do painel "Regras desta pasta" (15/12/2026, FUN-1335, lote 1). Cada
// uma carrega a pasta com o caminho inteiro (`pastaParaAEquipe`: escritório,
// lixeira e setores) e confere quem pode antes de ler ou gravar. Enquanto o
// Kauan não aprova no escritório de teste, só quem testa vê as regras
// (`regrasLiberadasPara`).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import { getActiveSectors } from "@/lib/sectors";
import { MODULO_ARQUIVOS, podeMexerNoCaminho, type PastaDoDrive } from "@/lib/drive/regras";
import { pastaParaAEquipe } from "@/lib/drive/servidor";
import {
  PADROES_DE_NOME,
  ROTULO_DO_TIPO,
  SETOR_DAS_PASTAS_DO_ESCRITORIO,
  podeConfigurarRegra,
  setorPadraoDoCartao,
  setoresDoCaminho,
  validarRegra,
  type RegraDigitada,
  type TipoDeRegra,
} from "@/lib/drive/regrasDaPasta/regras";
import {
  historicoDaRegra,
  previaDaRegra,
  regraQueValeNoCaminho,
  regrasLiberadasPara,
  voltarParaAFila,
  type LinhaDaPrevia,
  type LoteNoPainel,
} from "@/lib/drive/regrasDaPasta/servidor";

type Erro = { error: string };

export type PainelDaRegra = {
  pasta: { id: string; nome: string };
  podeConfigurar: boolean;
  /** A regra da pasta, ou os valores iniciais de uma nova (`id` nulo). */
  regra: RegraDigitada & { id: string | null };
  /** A regra de uma pasta de cima que já vale aqui. */
  herdada: { pastaId: string; pastaNome: string } | null;
  tipos: { codigo: TipoDeRegra; rotulo: string }[];
  padroes: { codigo: string; tipo: string; rotulo: string; modelo: string; exemplo: string }[];
  /** Os setores que podem receber o cartão. */
  setores: { code: string; label: string }[];
  historico: LoteNoPainel[];
};

async function contexto(): Promise<AuthContext | Erro> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  if (!regrasLiberadasPara(ctx)) return { error: "As regras automáticas ainda não estão liberadas." };
  return ctx;
}

/** Os setores que podem receber o cartão: os da pasta; sem setor, os ativos; nas pastas do escritório, a Controladoria. */
async function setoresDoCartao(tenantId: string, caminho: readonly PastaDoDrive[]) {
  const ativos = await getActiveSectors(tenantId);
  const daPasta = caminho[0]?.companyId === null ? [SETOR_DAS_PASTAS_DO_ESCRITORIO] : setoresDoCaminho(caminho);
  return ativos.filter((s) => daPasta.length === 0 || daPasta.includes(s.code)).map((s) => ({ code: s.code, label: s.label }));
}

export async function abrirRegraDaPasta(pastaId: string): Promise<PainelDaRegra | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaAEquipe(ctx, pastaId);
  if (!alvo) return { error: "Pasta não encontrada." };
  const { caminho, pasta } = alvo;
  const [achadas, setores] = await Promise.all([regraQueValeNoCaminho(ctx.tenantId, caminho), setoresDoCartao(ctx.tenantId, caminho)]);
  const propria = achadas?.propria
    ? await getPrisma().driveFolderRule.findFirst({
        where: { id: achadas.propria.id, tenantId: ctx.tenantId },
        select: { id: true, tipo: true, padrao: true, incluirSubpastas: true, moverParaPrestador: true, abrirCartao: true, setorDoCartao: true, ativa: true },
      })
    : null;
  const herdadaDe = achadas?.vale && achadas.vale.folderId !== pasta.id ? caminho.find((p) => p.id === achadas.vale!.folderId) ?? null : null;
  return {
    pasta: { id: pasta.id, nome: pasta.name },
    podeConfigurar: podeConfigurarRegra(ctx, caminho),
    regra: propria ?? {
      id: null,
      tipo: "nfs",
      padrao: "nfs-cidade-valor",
      incluirSubpastas: true,
      moverParaPrestador: true,
      abrirCartao: true,
      setorDoCartao: setorPadraoDoCartao(caminho, ctx.sectors),
      ativa: true,
    },
    herdada: herdadaDe ? { pastaId: herdadaDe.id, pastaNome: herdadaDe.name } : null,
    tipos: Object.entries(ROTULO_DO_TIPO).map(([codigo, rotulo]) => ({ codigo: codigo as TipoDeRegra, rotulo })),
    padroes: PADROES_DE_NOME.map((p) => ({ ...p })),
    setores,
    historico: propria ? await historicoDaRegra(ctx.tenantId, propria.id) : [],
  };
}

export async function salvarRegraDaPasta(pastaId: string, digitada: RegraDigitada): Promise<{ ok: true } | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaAEquipe(ctx, pastaId);
  if (!alvo) return { error: "Pasta não encontrada." };
  if (!podeConfigurarRegra(ctx, alvo.caminho)) return { error: "Só quem coordena um dos setores da pasta configura a regra." };
  const setores = await setoresDoCartao(ctx.tenantId, alvo.caminho);
  const v = validarRegra(digitada, setores.map((s) => s.code));
  if (!v.ok) return { error: v.erro };
  const r = v.regra;
  const dados = {
    tipo: r.tipo,
    padrao: r.padrao,
    incluirSubpastas: r.incluirSubpastas,
    moverParaPrestador: r.moverParaPrestador,
    abrirCartao: r.abrirCartao,
    setorDoCartao: r.setorDoCartao,
    ativa: r.ativa,
  };
  await getPrisma().driveFolderRule.upsert({
    where: { folderId: alvo.pasta.id },
    create: { tenantId: ctx.tenantId, folderId: alvo.pasta.id, criadoPorId: ctx.userId, ...dados },
    update: dados,
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.rule_save",
    entityType: "DriveFolder",
    entityId: alvo.pasta.id,
    metadata: { nome: alvo.pasta.name, tipo: r.tipo, padrao: r.padrao, ativa: r.ativa, companyId: alvo.pasta.companyId },
  });
  revalidatePath("/arquivos", "layout");
  return { ok: true };
}

export async function verPreviaDaRegra(pastaId: string, digitada: RegraDigitada): Promise<{ ok: true; linhas: LinhaDaPrevia[] } | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaAEquipe(ctx, pastaId);
  if (!alvo) return { error: "Pasta não encontrada." };
  if (!podeConfigurarRegra(ctx, alvo.caminho)) return { error: "Só quem coordena um dos setores da pasta configura a regra." };
  // A prévia não grava: o setor do cartão não importa aqui.
  const v = validarRegra({ ...digitada, abrirCartao: false }, []);
  if (!v.ok) return { error: v.erro };
  const linhas = await previaDaRegra({
    tenantId: ctx.tenantId,
    folderId: alvo.pasta.id,
    tipo: v.regra.tipo,
    padrao: v.regra.padrao,
    moverParaPrestador: v.regra.moverParaPrestador,
  });
  return { ok: true, linhas };
}

export async function tentarDeNovoNaRegra(execucaoId: string): Promise<{ ok: true } | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const execucao = await getPrisma().driveRuleRun.findFirst({
    where: { id: execucaoId, tenantId: ctx.tenantId },
    select: { fileId: true, arquivo: { select: { folderId: true, name: true, deletedAt: true } } },
  });
  if (!execucao || execucao.arquivo.deletedAt) return { error: "Arquivo não encontrado." };
  const alvo = await pastaParaAEquipe(ctx, execucao.arquivo.folderId);
  if (!alvo) return { error: "Arquivo não encontrado." };
  if (!podeMexerNoCaminho(ctx, alvo.caminho)) return { error: "Você não pode mexer nesta pasta." };
  const voltou = await voltarParaAFila(ctx.tenantId, execucaoId);
  if (!voltou) return { error: "Este arquivo já está na fila ou já foi resolvido." };
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.rule_retry",
    entityType: "DriveFile",
    entityId: execucao.fileId,
    metadata: { nome: execucao.arquivo.name, pastaId: alvo.pasta.id, companyId: alvo.pasta.companyId },
  });
  revalidatePath("/arquivos", "layout");
  return { ok: true };
}
