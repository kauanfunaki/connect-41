"use server";

// Ações dos Arquivos pela equipe (09/10/2026). Cada uma carrega a pasta (ou o
// arquivo) com o caminho inteiro e confere a régua de ./regras.ts antes de
// mexer: setor dono no caminho, lixeira, pasta da casa e escopo (pasta de uma
// empresa nunca vai para outra empresa nem para as internas).
//
// Devolvem `{ error }` em vez de lançar, como as outras actions do app; a tela
// mostra a frase. O envio de arquivo não está aqui: é a rota /api/arquivos/enviar,
// que dá progresso.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { canActOnSector, getAuthContext, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import { getActiveSectors } from "@/lib/sectors";
import {
  CHAVE_ENVIADOS,
  MODULO_ARQUIVOS,
  caminhoDaPasta,
  caminhoNaLixeira,
  ehPastaDaCasa,
  erroNaTrocaDeSetores,
  mesmosSetores,
  lerVencimento,
  mapaDePastas,
  moverCriaCiclo,
  normalizarSetores,
  podeMexerNoCaminho,
  podeMexerNoDrive,
  podeTrocarSetoresDaPasta,
  podeVerCaminho,
  validarNomeDaPasta,
  validarNomeDoArquivo,
} from "@/lib/drive/regras";
import {
  arquivoParaAEquipe,
  destinosDaEmpresa,
  empresaDoDrive,
  gravarSetoresDaPasta,
  guardarCopias,
  pastaParaAEquipe,
  pastasDoEscopo,
} from "@/lib/drive/servidor";
import { lerDoConnect, ORIGENS_DO_CONNECT, type OrigemDoConnect } from "@/lib/drive/doConnect";
import type { DestinoNaTela } from "@/lib/drive/tela";
import { avisarClienteDaPasta } from "@/lib/drive/avisos";
import { podeVerNotaSigilosa } from "@/lib/drive/notaSigilosa";
import { abrirNotaSigilosa, gravarNotaSigilosa } from "@/lib/drive/notaSigilosaServidor";

export type ResultadoDaAcao = { error: string } | { ok: true; aviso?: string | null };

const ERRO_SEM_PERMISSAO = "Você não pode mexer nesta pasta.";

async function contexto(): Promise<AuthContext | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  return ctx;
}

/** As telas que mostram a pasta: a dos Arquivos, a aba da empresa e o portal. */
function revalidar(companyId: string | null) {
  revalidatePath("/arquivos", "layout");
  if (companyId) revalidatePath(`/empresas/${companyId}`);
  revalidatePath("/portal/arquivos");
}

/** Já existe uma pasta com esse nome no mesmo lugar (fora da lixeira)? O MySQL compara sem caixa e sem acento. */
async function nomeOcupado(tenantId: string, companyId: string | null, parentId: string | null, nome: string, exceto?: string) {
  const achada = await getPrisma().driveFolder.findFirst({
    where: { tenantId, companyId, parentId, name: nome, deletedAt: null, ...(exceto ? { id: { not: exceto } } : {}) },
    select: { id: true },
  });
  return achada !== null;
}

/** Setor que entra na lista tem de existir e estar ativo no escritório. */
async function setorDesconhecido(tenantId: string, setores: readonly string[]): Promise<boolean> {
  if (setores.length === 0) return false;
  const ativos = new Set((await getActiveSectors(tenantId)).map((s) => s.code));
  return setores.some((s) => !ativos.has(s));
}

// ─── Pastas ──────────────────────────────────────────────────────────────────

export async function criarPasta(input: {
  companyId: string | null;
  parentId: string | null;
  nome: string;
  /** Os setores que veem a pasta (11/12/2026, MIG-1120). Vazia = aberta. */
  setores: string[];
}): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;

  const v = validarNomeDaPasta(input.nome);
  if (!v.ok) return { error: v.erro };

  let companyId = input.companyId;
  if (input.parentId) {
    const pai = await pastaParaAEquipe(ctx, input.parentId);
    if (!pai) return { error: "A pasta onde você quer criar não existe mais." };
    if (!podeMexerNoCaminho(ctx, pai.caminho)) return { error: ERRO_SEM_PERMISSAO };
    companyId = pai.pasta.companyId;
  } else {
    if (!podeMexerNoDrive(ctx)) return { error: "Você não pode criar pastas." };
    if (companyId && !(await empresaDoDrive(ctx.tenantId, companyId))) return { error: "Empresa não encontrada." };
  }

  const setores = normalizarSetores(Array.isArray(input.setores) ? input.setores : []);
  // Quem cria tem de continuar mexendo na pasta (16/12/2026, MEL-1394: antes só punha os setores dele).
  if (setores.length > 0 && !setores.some((s) => canActOnSector(ctx, s))) {
    return { error: "Assim você ficaria sem acesso à pasta. Deixe na lista um setor em que você trabalha." };
  }
  if (await setorDesconhecido(ctx.tenantId, setores)) return { error: "Setor não encontrado." };
  if (await nomeOcupado(ctx.tenantId, companyId, input.parentId, v.nome)) return { error: "Já existe uma pasta com esse nome aqui." };

  const tenantId = ctx.tenantId;
  const pasta = await getPrisma().$transaction(async (tx) => {
    const criada = await tx.driveFolder.create({
      data: { tenantId, companyId, parentId: input.parentId, name: v.nome, createdById: ctx.userId },
      select: { id: true },
    });
    await gravarSetoresDaPasta(tx, tenantId, criada.id, setores);
    return criada;
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.folder_create",
    entityType: "DriveFolder",
    entityId: pasta.id,
    metadata: { nome: v.nome, companyId, parentId: input.parentId, setores },
  });
  revalidar(companyId);
  return { ok: true };
}

/** Carrega a pasta para mexer: existe, à vista, pode mexer e, quando pedido, não é da casa. */
async function pastaParaMexer(ctx: AuthContext, id: string, opcoes: { foraDaCasa?: boolean } = {}) {
  const alvo = await pastaParaAEquipe(ctx, id);
  if (!alvo) return { error: "Pasta não encontrada." } as const;
  if (!podeMexerNoCaminho(ctx, alvo.caminho)) return { error: ERRO_SEM_PERMISSAO } as const;
  if (opcoes.foraDaCasa && ehPastaDaCasa(alvo.pasta)) {
    return { error: "Esta é uma pasta do modelo do escritório: não muda de nome, de lugar, nem vai para a lixeira." } as const;
  }
  return alvo;
}

export async function renomearPasta(id: string, nome: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaMexer(ctx, id, { foraDaCasa: true });
  if ("error" in alvo) return alvo;
  const v = validarNomeDaPasta(nome);
  if (!v.ok) return { error: v.erro };
  if (await nomeOcupado(ctx.tenantId, alvo.pasta.companyId, alvo.pasta.parentId, v.nome, id)) {
    return { error: "Já existe uma pasta com esse nome aqui." };
  }
  await getPrisma().driveFolder.update({ where: { id }, data: { name: v.nome } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.folder_rename",
    entityType: "DriveFolder",
    entityId: id,
    metadata: { de: alvo.pasta.name, para: v.nome },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

export async function moverPasta(id: string, destinoId: string | null): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaMexer(ctx, id, { foraDaCasa: true });
  if ("error" in alvo) return alvo;
  if (destinoId === alvo.pasta.parentId) return { ok: true };

  if (destinoId) {
    const destino = alvo.mapa.get(destinoId);
    const caminho = destino ? caminhoDaPasta(destinoId, alvo.mapa) : null;
    // `alvo.mapa` só tem pastas do mesmo escopo: destino de outra empresa (ou
    // das internas) não está nele e cai aqui como "não encontrada".
    if (!destino || !caminho || caminhoNaLixeira(caminho) || !podeVerCaminho(ctx, caminho)) return { error: "Pasta de destino não encontrada." };
    if (!podeMexerNoCaminho(ctx, caminho)) return { error: "Você não pode mexer na pasta de destino." };
    if (moverCriaCiclo(id, destinoId, alvo.mapa)) return { error: "Uma pasta não pode ir para dentro dela mesma." };
  }
  if (await nomeOcupado(ctx.tenantId, alvo.pasta.companyId, destinoId, alvo.pasta.name, id)) {
    return { error: "No destino já existe uma pasta com esse nome." };
  }
  await getPrisma().driveFolder.update({ where: { id }, data: { parentId: destinoId } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.folder_move",
    entityType: "DriveFolder",
    entityId: id,
    metadata: { de: alvo.pasta.parentId, para: destinoId },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

export async function excluirPasta(id: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaMexer(ctx, id, { foraDaCasa: true });
  if ("error" in alvo) return alvo;
  await getPrisma().driveFolder.update({ where: { id }, data: { deletedAt: new Date(), deletedById: ctx.userId } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.folder_delete",
    entityType: "DriveFolder",
    entityId: id,
    metadata: { nome: alvo.pasta.name, companyId: alvo.pasta.companyId },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

export type Compartilhamento = {
  /** O cliente vê a pasta no portal. Nas pastas do escritório, sempre falso. */
  noPortal: boolean;
  /** Avisa o cliente por e-mail e no celular, quando ele vê a pasta. */
  avisar: boolean;
  /** Os setores que veem a pasta; vazia = toda a equipe. Sem o campo, os setores ficam como estão. */
  setores?: string[];
};

/**
 * Quem vê a pasta (16/12/2026, MEL-1394: o "Quem vê" dos setores se juntou a
 * ele): os setores da equipe e o cliente, no portal, gravados de uma vez. A
 * régua dos setores está em `erroNaTrocaDeSetores` e
 * `podeTrocarSetoresDaPasta` (src/lib/drive/regras.ts). As pastas do
 * escritório não têm cliente, e "Enviados pelo cliente" fica sempre no
 * portal — é por ela que o cliente manda arquivos.
 */
export async function compartilharPasta(id: string, { noPortal, avisar, setores }: Compartilhamento): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await pastaParaMexer(ctx, id);
  if ("error" in alvo) return alvo;
  const { pasta } = alvo;
  const compartilhar = noPortal === true;
  if (!pasta.companyId && compartilhar) return { error: "Pastas internas do escritório não vão para o portal." };
  if (pasta.systemKey === CHAVE_ENVIADOS && !compartilhar) {
    return { error: "“Enviados pelo cliente” fica sempre compartilhada: é por ela que o cliente manda arquivos." };
  }

  const novos = setores === undefined ? null : normalizarSetores(Array.isArray(setores) ? setores : []);
  const trocaSetores = novos !== null && !mesmosSetores(novos, pasta.setores);
  if (trocaSetores) {
    if (!podeTrocarSetoresDaPasta(ctx, pasta)) return { error: "Só o administrador muda os setores de uma pasta do modelo." };
    const erro = erroNaTrocaDeSetores(ctx, alvo.caminho, novos);
    if (erro) return { error: erro };
    const antes = new Set(pasta.setores);
    if (await setorDesconhecido(ctx.tenantId, novos.filter((s) => !antes.has(s)))) return { error: "Setor não encontrado." };
  }
  const trocaPortal = pasta.sharedWithPortal !== compartilhar;

  if (trocaSetores || trocaPortal) {
    const tenantId = ctx.tenantId;
    await getPrisma().$transaction(async (tx) => {
      if (trocaSetores) await gravarSetoresDaPasta(tx, tenantId, id, novos);
      if (trocaPortal) await tx.driveFolder.update({ where: { id }, data: { sharedWithPortal: compartilhar } });
    });
  }
  if (trocaSetores) {
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "drive.folder_sector",
      entityType: "DriveFolder",
      entityId: id,
      metadata: { de: { setores: [...pasta.setores] }, para: { setores: novos } },
    });
  }
  if (trocaPortal) {
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: compartilhar ? "drive.folder_share" : "drive.folder_unshare",
      entityType: "DriveFolder",
      entityId: id,
      metadata: { nome: pasta.name, companyId: pasta.companyId },
    });
  }

  let aviso: string | null = null;
  const vistaPeloCliente = compartilhar || alvo.caminho.some((p) => p.id !== id && p.sharedWithPortal);
  if (avisar && vistaPeloCliente && pasta.companyId) {
    const empresa = await empresaDoDrive(ctx.tenantId, pasta.companyId);
    if (empresa) {
      const r = await avisarClienteDaPasta({
        tenantId: ctx.tenantId,
        companyId: pasta.companyId,
        empresaNome: empresa.nome,
        pastaId: id,
        pastaNome: pasta.name,
      });
      aviso = r.problema ?? (r.avisados === 1 ? "Cliente avisado." : `${r.avisados} pessoas do cliente avisadas.`);
      await logAudit({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "drive.folder_notify",
        entityType: "DriveFolder",
        entityId: id,
        metadata: { avisados: r.avisados, problema: r.problema },
      });
    }
  }
  revalidar(pasta.companyId);
  return { ok: true, aviso };
}

// ─── Arquivos ────────────────────────────────────────────────────────────────

async function arquivoParaMexer(ctx: AuthContext, id: string) {
  const alvo = await arquivoParaAEquipe(ctx, id);
  if (!alvo) return { error: "Arquivo não encontrado." } as const;
  if (!podeMexerNoCaminho(ctx, alvo.caminho)) return { error: ERRO_SEM_PERMISSAO } as const;
  return alvo;
}

export async function renomearArquivo(id: string, nome: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await arquivoParaMexer(ctx, id);
  if ("error" in alvo) return alvo;
  const v = validarNomeDoArquivo(nome, alvo.arquivo.name);
  if (!v.ok) return { error: v.erro };
  await getPrisma().driveFile.update({ where: { id }, data: { name: v.nome }, select: { id: true } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.file_rename",
    entityType: "DriveFile",
    entityId: id,
    metadata: { de: alvo.arquivo.name, para: v.nome },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

/** Define (ou tira, com `null`) o vencimento do arquivo. "AAAA-MM-DD", gravado à meia-noite UTC como toda data-calendário. */
export async function definirVencimento(id: string, data: string | null): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await arquivoParaMexer(ctx, id);
  if ("error" in alvo) return alvo;
  const venceEm = lerVencimento(data);
  if (venceEm === undefined) return { error: "Data de vencimento inválida." };
  await getPrisma().driveFile.update({ where: { id }, data: { expiresAt: venceEm ? new Date(`${venceEm}T00:00:00Z`) : null }, select: { id: true } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.file_expiry",
    entityType: "DriveFile",
    entityId: id,
    metadata: { venceEm },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

export async function moverArquivo(id: string, destinoId: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await arquivoParaMexer(ctx, id);
  if ("error" in alvo) return alvo;
  if (destinoId === alvo.arquivo.folderId) return { ok: true };
  const caminho = alvo.mapa.has(destinoId) ? caminhoDaPasta(destinoId, alvo.mapa) : null;
  if (!caminho || caminhoNaLixeira(caminho) || !podeVerCaminho(ctx, caminho)) return { error: "Pasta de destino não encontrada." };
  if (!podeMexerNoCaminho(ctx, caminho)) return { error: "Você não pode mexer na pasta de destino." };
  await getPrisma().driveFile.update({ where: { id }, data: { folderId: destinoId }, select: { id: true } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.file_move",
    entityType: "DriveFile",
    entityId: id,
    metadata: { de: alvo.arquivo.folderId, para: destinoId },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

export async function excluirArquivo(id: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const alvo = await arquivoParaMexer(ctx, id);
  if ("error" in alvo) return alvo;
  await getPrisma().driveFile.update({ where: { id }, data: { deletedAt: new Date(), deletedById: ctx.userId }, select: { id: true } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.file_delete",
    entityType: "DriveFile",
    entityId: id,
    metadata: { nome: alvo.arquivo.name, pastaId: alvo.arquivo.folderId },
  });
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

// ─── Nota sigilosa (MIG-1120, passo C) ───────────────────────────────────────

/**
 * Abre a nota sigilosa do arquivo — só para a Controladoria, e só no clique
 * ("Ver nota sigilosa"), que é o que a Auditoria registra. O arquivo precisa
 * estar ao alcance de quem pede, como para abrir o próprio arquivo.
 */
export async function verNotaSigilosa(id: string): Promise<{ error: string } | { ok: true; texto: string | null; gravadaEm: string | null }> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  if (!podeVerNotaSigilosa(ctx)) return { error: "Arquivo não encontrado." };
  const alvo = await arquivoParaAEquipe(ctx, id);
  if (!alvo) return { error: "Arquivo não encontrado." };
  const r = await abrirNotaSigilosa(ctx, alvo.arquivo);
  if (!r.ok) return { error: r.erro };
  return { ok: true, texto: r.nota?.texto ?? null, gravadaEm: r.nota?.gravadaEm ?? null };
}

/** Grava, troca ou apaga (texto vazio) a nota sigilosa do arquivo. Só a Controladoria. */
export async function salvarNotaSigilosa(id: string, texto: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  if (!podeVerNotaSigilosa(ctx)) return { error: "Arquivo não encontrado." };
  const alvo = await arquivoParaAEquipe(ctx, id);
  if (!alvo) return { error: "Arquivo não encontrado." };
  const r = await gravarNotaSigilosa(ctx, alvo.arquivo, texto);
  if (!r.ok) return { error: r.erro };
  revalidar(alvo.pasta.companyId);
  return { ok: true };
}

// ─── Lixeira ─────────────────────────────────────────────────────────────────

/** Tira da lixeira. Só quando nada acima dela também está na lixeira. */
export async function restaurar(tipo: "pasta" | "arquivo", id: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const prisma = getPrisma();

  const alvo =
    tipo === "pasta"
      ? await prisma.driveFolder.findFirst({ where: { id, tenantId: ctx.tenantId, deletedAt: { not: null } }, select: { id: true, companyId: true, parentId: true } })
      : await prisma.driveFile.findFirst({
          where: { id, tenantId: ctx.tenantId, deletedAt: { not: null } },
          select: { id: true, folderId: true, folder: { select: { companyId: true } } },
        });
  if (!alvo) return { error: "Não está mais na lixeira." };

  const companyId = "companyId" in alvo ? alvo.companyId : alvo.folder.companyId;
  const mapa = mapaDePastas(await pastasDoEscopo(ctx.tenantId, companyId));
  const caminho = caminhoDaPasta("folderId" in alvo ? alvo.folderId : alvo.id, mapa);
  if (!caminho || !podeVerCaminho(ctx, caminho)) return { error: "Não está mais na lixeira." };
  if (!podeMexerNoCaminho(ctx, caminho)) return { error: ERRO_SEM_PERMISSAO };
  const acima = tipo === "pasta" ? caminho.slice(0, -1) : caminho;
  if (caminhoNaLixeira(acima)) return { error: "A pasta de cima também está na lixeira: restaure ela antes." };

  if (tipo === "pasta") {
    const pasta = mapa.get(id)!;
    if (await nomeOcupado(ctx.tenantId, companyId, pasta.parentId, pasta.name, id)) {
      return { error: "Já existe outra pasta com esse nome no lugar dela. Renomeie a outra antes." };
    }
    await prisma.driveFolder.update({ where: { id }, data: { deletedAt: null, deletedById: null } });
  } else {
    await prisma.driveFile.update({ where: { id }, data: { deletedAt: null, deletedById: null }, select: { id: true } });
  }
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: tipo === "pasta" ? "drive.folder_restore" : "drive.file_restore",
    entityType: tipo === "pasta" ? "DriveFolder" : "DriveFile",
    entityId: id,
  });
  revalidar(companyId);
  return { ok: true };
}

// ─── Cópias para as pastas ───────────────────────────────────────────────────

/**
 * As pastas da empresa onde a pessoa pode guardar uma cópia — o campo
 * "Guardar também em Arquivos" dos formulários em que a empresa é escolhida
 * na hora (nova pendência, novo envio). `null` some com o campo.
 */
export async function destinosParaGuardar(companyId: string): Promise<DestinoNaTela[] | null> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId || !companyId) return null;
  return destinosDaEmpresa(ctx, companyId);
}

/** "Guardar numa pasta", no "Do Connect": copia o anexo do módulo para uma pasta de verdade da mesma empresa. */
export async function guardarDoConnect(origem: OrigemDoConnect, id: string, pastaId: string): Promise<ResultadoDaAcao> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  if (!ORIGENS_DO_CONNECT.includes(origem)) return { error: "Origem desconhecida." };
  const item = await lerDoConnect(ctx, origem, id);
  if (!item) return { error: "Anexo não encontrado." };
  const r = await guardarCopias(ctx, { pastaId, companyId: item.companyId, arquivos: [{ nome: item.nome, conteudo: item.conteudo }] });
  if (r.guardados === 0) return { error: r.erro ?? "Não deu para guardar a cópia." };
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "drive.file_copy_from_module",
    entityType: "DriveFolder",
    entityId: pastaId,
    metadata: { origem, id, companyId: item.companyId },
  });
  revalidar(item.companyId);
  return { ok: true };
}
