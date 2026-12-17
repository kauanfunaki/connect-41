"use server";

// As ações das regras das pastas (15/12/2026, FUN-1335; de todos os setores desde
// 17/12/2026, FUN-1420): a janela "Regras desta pasta" e a escolha da pasta na
// tela "Regras das pastas". Cada uma carrega a pasta com o caminho inteiro
// (`pastaComCaminho`: escritório, lixeira e setores) e confere quem pode antes de
// ler ou gravar.

import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import { getActiveSectors } from "@/lib/sectors";
import { estadoDosAgentes } from "@/lib/ia/data";
import { MODULO_ARQUIVOS, podeMexerNoCaminho, type PastaDoDrive } from "@/lib/drive/regras";
import { pastaComCaminho } from "@/lib/drive/regrasDaPasta/caminho";
import { AGENTE_DO_CONTRATO } from "@/lib/drive/regrasDaPasta/contrato";
import { gastoDaRegra } from "@/lib/drive/regrasDaPasta/lerComIa";
import { nivelDePastas, type NivelDePastas } from "@/lib/drive/regrasDaPasta/listaServidor";
import { AGENTE_DA_NOTA_RECEBIDA } from "@/lib/drive/regrasDaPasta/notaRecebida";
import { podeConfigurarRegra, setorPadraoDoCartao, setoresDaRegra, validarRegra, type RegraDigitada } from "@/lib/drive/regrasDaPasta/regras";
import {
  faltaAColuna,
  historicoDaRegra,
  opcoesDasRegras,
  previaDaRegra,
  regraQueValeNoCaminho,
  voltarParaAFila,
  type LinhaDaPrevia,
  type LoteNoPainel,
} from "@/lib/drive/regrasDaPasta/servidor";
import { DEFINICAO_DO_TIPO, OPCOES_PADRAO, type TipoDeRegra } from "@/lib/drive/regrasDaPasta/tipos";

type Erro = { error: string };

const SO_QUEM_COORDENA = "Só quem coordena um dos setores da pasta configura a regra.";
/** Os agentes de IA dos tipos que a usam. */
const AGENTE_DO_TIPO: Partial<Record<TipoDeRegra, string>> = { "nota-recebida": AGENTE_DA_NOTA_RECEBIDA, contrato: AGENTE_DO_CONTRATO };

export type PainelDaRegra = {
  pasta: { id: string; nome: string };
  podeConfigurar: boolean;
  /** A regra da pasta, ou os valores iniciais de uma nova (`id` nulo e sem tipo). */
  regra: RegraDigitada & { id: string | null };
  /** A regra de uma pasta de cima que já vale aqui. */
  herdada: { pastaId: string; pastaNome: string } | null;
  /** Os setores que podem receber o cartão. */
  setores: { code: string; label: string }[];
  /** As planilhas .xlsx da pasta, para escolher o modelo do Omie. */
  planilhas: { id: string; nome: string }[];
  /** A IA dos tipos que a usam: está ligada no escritório? E quanto a regra já gastou no mês, em centavos. */
  ia: { ligadaNo: TipoDeRegra[]; gastoNoMes: number };
  historico: LoteNoPainel[];
};

async function contexto(): Promise<AuthContext | Erro> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  return ctx;
}

/** Os setores que podem receber o cartão: os da regra; sem setor, os ativos. */
async function setoresDoCartao(tenantId: string, caminho: readonly PastaDoDrive[]) {
  const ativos = await getActiveSectors(tenantId);
  const daRegra = setoresDaRegra(caminho);
  return ativos.filter((s) => daRegra.length === 0 || daRegra.includes(s.code)).map((s) => ({ code: s.code, label: s.label }));
}

export async function abrirRegraDaPasta(pastaId: string): Promise<PainelDaRegra | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaComCaminho(ctx, pastaId);
  if (!alvo) return { error: "Pasta não encontrada." };
  const { caminho, pasta } = alvo;
  const prisma = getPrisma();
  const [achadas, setores, planilhas, agentes, gasto] = await Promise.all([
    regraQueValeNoCaminho(ctx.tenantId, caminho),
    setoresDoCartao(ctx.tenantId, caminho),
    prisma.driveFile.findMany({
      where: { tenantId: ctx.tenantId, folderId: pasta.id, deletedAt: null, name: { endsWith: ".xlsx" } },
      orderBy: { name: "asc" },
      take: 100,
      select: { id: true, name: true },
    }),
    estadoDosAgentes(ctx.tenantId, Object.values(AGENTE_DO_TIPO)),
    gastoDaRegra(ctx.tenantId, pasta.id),
  ]);
  const propria = achadas?.propria
    ? await prisma.driveFolderRule.findFirst({
        where: { id: achadas.propria.id, tenantId: ctx.tenantId },
        select: { id: true, tipo: true, padrao: true, incluirSubpastas: true, moverParaPrestador: true, abrirCartao: true, setorDoCartao: true, ativa: true },
      })
    : null;
  const opcoes = propria ? ((await opcoesDasRegras(ctx.tenantId, [propria.id])).get(propria.id) ?? OPCOES_PADRAO) : OPCOES_PADRAO;
  const herdadaDe = achadas?.vale && achadas.vale.folderId !== pasta.id ? (caminho.find((p) => p.id === achadas.vale!.folderId) ?? null) : null;
  return {
    pasta: { id: pasta.id, nome: pasta.name },
    podeConfigurar: podeConfigurarRegra(ctx, caminho),
    regra: {
      ...(propria ?? {
        id: null,
        tipo: "",
        padrao: "",
        incluirSubpastas: true,
        moverParaPrestador: true,
        abrirCartao: true,
        setorDoCartao: setorPadraoDoCartao(caminho, ctx.sectors),
        ativa: true,
      }),
      opcoes,
    },
    herdada: herdadaDe ? { pastaId: herdadaDe.id, pastaNome: herdadaDe.name } : null,
    setores,
    planilhas: planilhas.map((a) => ({ id: a.id, nome: a.name })),
    ia: {
      ligadaNo: (Object.keys(AGENTE_DO_TIPO) as TipoDeRegra[]).filter((t) => {
        const estado = agentes.get(AGENTE_DO_TIPO[t]!);
        return !!estado?.ligado && estado.temChave;
      }),
      gastoNoMes: gasto.centavos,
    },
    historico: propria ? await historicoDaRegra(ctx.tenantId, propria.id) : [],
  };
}

export async function salvarRegraDaPasta(pastaId: string, digitada: RegraDigitada): Promise<{ ok: true } | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaComCaminho(ctx, pastaId);
  if (!alvo) return { error: "Pasta não encontrada." };
  if (!podeConfigurarRegra(ctx, alvo.caminho)) return { error: SO_QUEM_COORDENA };
  const setores = await setoresDoCartao(ctx.tenantId, alvo.caminho);
  const v = validarRegra(digitada, setores.map((s) => s.code));
  if (!v.ok) return { error: v.erro };
  const { opcoes, ...dados } = v.regra;
  const gravar = (comOpcoes: { opcoes?: Prisma.InputJsonValue | typeof Prisma.DbNull }) =>
    getPrisma().driveFolderRule.upsert({
      where: { folderId: alvo.pasta.id },
      create: { tenantId: ctx.tenantId, folderId: alvo.pasta.id, criadoPorId: ctx.userId, ...dados, ...comOpcoes },
      update: { ...dados, ...comOpcoes },
      select: { id: true },
    });
  const semAjuste = JSON.stringify(opcoes) === JSON.stringify(OPCOES_PADRAO);
  try {
    await gravar({ opcoes: semAjuste ? Prisma.DbNull : opcoes });
  } catch (err) {
    // O código no ar antes da migration: a regra que não usa os ajustes novos continua salvando.
    if (!faltaAColuna(err)) throw err;
    if (!semAjuste) return { error: "Este ajuste depende de uma atualização do banco que ainda não foi aplicada. Avise a Tech." };
    await gravar({});
  }
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.rule_save",
    entityType: "DriveFolder",
    entityId: alvo.pasta.id,
    metadata: { nome: alvo.pasta.name, regra: DEFINICAO_DO_TIPO[dados.tipo].rotulo, padrao: dados.padrao, ativa: dados.ativa, companyId: alvo.pasta.companyId },
  });
  revalidatePath("/arquivos", "layout");
  return { ok: true };
}

export async function verPreviaDaRegra(pastaId: string, digitada: RegraDigitada): Promise<{ ok: true; linhas: LinhaDaPrevia[] } | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaComCaminho(ctx, pastaId);
  if (!alvo) return { error: "Pasta não encontrada." };
  if (!podeConfigurarRegra(ctx, alvo.caminho)) return { error: SO_QUEM_COORDENA };
  // A prévia não grava: o setor do cartão não importa aqui.
  const v = validarRegra({ ...digitada, abrirCartao: false }, []);
  if (!v.ok) return { error: v.erro };
  const linhas = await previaDaRegra({
    tenantId: ctx.tenantId,
    folderId: alvo.pasta.id,
    tipo: v.regra.tipo,
    padrao: v.regra.padrao,
    moverParaPrestador: v.regra.moverParaPrestador,
    opcoes: v.regra.opcoes,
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
  const alvo = await pastaComCaminho(ctx, execucao.arquivo.folderId);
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

/** Um nível das pastas de uma empresa (ou do escritório), na "Nova regra" da tela "Regras das pastas". */
export async function abrirPastasParaRegra(companyId: string | null, pastaId: string | null): Promise<NivelDePastas | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const nivel = await nivelDePastas(ctx, companyId, pastaId);
  return nivel ?? { error: "Pasta não encontrada." };
}
