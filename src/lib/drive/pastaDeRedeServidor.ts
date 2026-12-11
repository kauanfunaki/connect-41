// A pasta de rede ligada aos Arquivos (21/10/2026) — o que toca o banco e o
// disco. As regras de caminho e de nome estão em ./pastaDeRede.ts.
//
// O robô do escritório (scripts/pasta-de-rede.mjs) manda arquivo a arquivo para
// POST /api/ops/watchers/<slug>/arquivos, com a chave do Ops Center: a
// automação é cadastrada lá, e o que entra (ou é recusado) aparece no painel
// dela, como os outros robôs.
//
// A carga da rede (MIG-1120) manda ~160 mil arquivos, um por pedido. Desde
// 07/12/2026 (MEL-1155), a empresa e as pastas dela ficam guardadas na memória
// por um minuto (`daEmpresa`): o arquivo seguinte da mesma empresa não relê o
// modelo nem a árvore. E a subpasta nova nasce com a pasta de cima travada
// (`subpasta`): dois arquivos ao mesmo tempo da mesma pasta nova criavam a
// subpasta duas vezes.

import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { isModuleEnabled } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { ErroOps, receberEvento, type CredencialAutenticadaOps } from "@/lib/ops/servidor";
import { rotuloDoLimite } from "./tipoDoArquivo";
import { tamanhoMaximoNoDrive } from "./limiteServidor";
import { MODULO_ARQUIVOS, PREFIXO_DO_MODELO, type PastaDoDrive } from "./regras";
import { garantirPastasDaEmpresa, guardarArquivo, pastasDoEscopo } from "./servidor";
import { arquivoIgnoradoNaRede, cnpjFormatado, lerCaminhoDaRede, lerCnpj, pastaPeloNome } from "./pastaDeRede";

const sha256 = (dados: string | Uint8Array) => createHash("sha256").update(dados).digest("hex");

/** Um envio parado há mais que isto (o robô caiu no meio) pode ser refeito. */
const ENVIO_ABANDONADO_MS = 10 * 60_000;

/** O resto do formulário (CNPJ, caminho, hash), além do arquivo. */
const FOLGA_DO_FORMULARIO = 64 * 1024;

export type RespostaDaRede = { ok: true; arquivoId: string | null; duplicado: boolean };

/** Quanto a empresa e a árvore dela valem na memória durante a carga. */
const VALIDADE_DA_EMPRESA_MS = 60_000;

type EmpresaDoCnpj = { id: string; name: string; displayName: string | null; pastaDeRedeNoDrive: boolean };
type NaMemoria = { ate: number; arquivosLigados: boolean; empresa: EmpresaDoCnpj | null; pastas: PastaDoDrive[] | null };

/**
 * A empresa do CNPJ (com o módulo Arquivos ligado ou não) e, depois da
 * primeira vez, as pastas dela (modelo já garantido), por um minuto. A pasta criada aqui entra na lista; a mexida na
 * tela nesse minuto (lixeira, renomear) só é vista no minuto seguinte — e
 * qualquer erro no envio joga a lembrança fora (`esquecerEmpresa`).
 */
const naMemoria = new Map<string, NaMemoria>();

async function daEmpresa(tenantId: string, cnpj: string): Promise<NaMemoria> {
  const chave = `${tenantId}:${cnpj}`;
  const agora = Date.now();
  const guardada = naMemoria.get(chave);
  if (guardada && guardada.ate > agora) return guardada;
  const arquivosLigados = await isModuleEnabled(tenantId, MODULO_ARQUIVOS);
  const empresa = arquivosLigados
    ? await getPrisma().company.findFirst({
        where: { tenantId, cnpj: { in: [cnpj, cnpjFormatado(cnpj)] } },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, displayName: true, pastaDeRedeNoDrive: true },
      })
    : null;
  const nova: NaMemoria = { ate: agora + VALIDADE_DA_EMPRESA_MS, arquivosLigados, empresa, pastas: null };
  // Sem teto de tamanho: são as empresas do escritório, e a que venceu sai aqui.
  for (const [k, v] of naMemoria) if (v.ate <= agora) naMemoria.delete(k);
  naMemoria.set(chave, nova);
  return nova;
}

function esquecerEmpresa(tenantId: string, cnpj: string) {
  naMemoria.delete(`${tenantId}:${cnpj}`);
}

/** Esquece todas as empresas guardadas (os testes começam cada caso do zero). */
export function esquecerAsEmpresasDaRede() {
  naMemoria.clear();
}

/** As pastas da empresa, com as do modelo garantidas — da memória, depois da primeira vez. */
async function pastasDaEmpresa(tenantId: string, memoria: NaMemoria): Promise<PastaDoDrive[]> {
  if (memoria.pastas) return memoria.pastas;
  const companyId = memoria.empresa!.id;
  await garantirPastasDaEmpresa(tenantId, companyId);
  memoria.pastas = await pastasDoEscopo(tenantId, companyId);
  return memoria.pastas;
}

type Envio = { cnpj: string; caminho: string; sha256: string; arquivo: File };

/** Lê o formulário do robô. O tamanho é conferido antes de ler o corpo. */
export async function lerEnvioDaRede(request: Request): Promise<Envio> {
  const tamanho = Number(request.headers.get("content-length"));
  if (!tamanho) throw new ErroOps("Informe o tamanho do envio (Content-Length).", 411);
  // 100 MB com os Arquivos no bucket, 10 MB no disco (`tamanhoMaximoNoDrive`).
  const limite = tamanhoMaximoNoDrive();
  if (tamanho > limite + FOLGA_DO_FORMULARIO) throw new ErroOps(`Arquivo acima do limite de ${rotuloDoLimite(limite)}.`, 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new ErroOps("Envie o arquivo como multipart/form-data.");
  }
  const arquivo = form.get("arquivo");
  const texto = (campo: string) => {
    const v = form.get(campo);
    return typeof v === "string" ? v : "";
  };
  if (!(arquivo instanceof File)) throw new ErroOps("Envie o arquivo no campo “arquivo”.");
  return { cnpj: texto("cnpj"), caminho: texto("caminho"), sha256: texto("sha256").toLowerCase(), arquivo };
}

/**
 * Guarda nos Arquivos da empresa um arquivo que o robô achou na pasta de rede.
 *
 * - a empresa é a do CNPJ, no escritório da chave, e precisa estar no piloto
 *   (`pastaDeRedeNoDrive`);
 * - o primeiro nível do caminho é uma pasta do modelo da empresa; as
 *   subpastas são criadas na primeira vez;
 * - o mesmo caminho com o mesmo conteúdo volta como `duplicado`, sem criar
 *   outro arquivo — o robô pode reenviar à vontade;
 * - recusa (4xx) e entrada viram evento no Ops Center da automação.
 */
export async function receberDaPastaDeRede(w: CredencialAutenticadaOps, envio: Envio): Promise<RespostaDaRede> {
  if (!w.slug) throw new ErroOps("Informe a automação.", 400);
  const slug = w.slug;
  const cnpj = lerCnpj(envio.cnpj);
  const memoria = cnpj ? await daEmpresa(w.tenantId, cnpj) : null;
  const ligados = memoria ? memoria.arquivosLigados : await isModuleEnabled(w.tenantId, MODULO_ARQUIVOS);
  if (!ligados) throw new ErroOps("Os Arquivos estão desligados neste escritório.", 403);

  if (!cnpj || !memoria) throw new ErroOps("CNPJ inválido.");
  if (!/^[a-f0-9]{64}$/.test(envio.sha256)) throw new ErroOps("Informe o SHA-256 do arquivo.");

  const prisma = getPrisma();
  const empresa = memoria.empresa;
  if (!empresa) throw new ErroOps(`Nenhuma empresa com o CNPJ ${cnpjFormatado(cnpj)} neste escritório.`, 404);
  const nomeDaEmpresa = nomeExibicao(empresa);

  // Daqui em diante a empresa é conhecida: a recusa fica no Ops Center com o
  // nome dela, para a equipe saber o que arrumar na rede.
  const avisar = (status: "SUCCESS" | "WARNING", caminho: string, erro: string | null) =>
    receberEvento(w, {
      watcherSlug: slug,
      eventId: `rede-${status === "SUCCESS" ? "ok" : "rec"}-${sha256(`${empresa.id}/${caminho}`).slice(0, 40)}-${envio.sha256.slice(0, 40)}`,
      filename: caminho.slice(0, 1000),
      status,
      errorMessage: erro,
      client: nomeDaEmpresa.slice(0, 120),
    }).catch((err) => console.warn("[pasta-de-rede] evento não registrado", err instanceof Error ? err.message : err));
  async function recusar(caminho: string, erro: string, status = 422): Promise<never> {
    await avisar("WARNING", caminho, erro);
    throw new ErroOps(erro, status);
  }

  const brutoDoCaminho = envio.caminho.trim() || envio.arquivo.name;
  if (!empresa.pastaDeRedeNoDrive) {
    return recusar(brutoDoCaminho, `${nomeDaEmpresa} não está no piloto da pasta de rede. Ligue em Administração › Arquivos.`, 403);
  }
  const lido = lerCaminhoDaRede(brutoDoCaminho);
  if (!lido.ok) return recusar(brutoDoCaminho, lido.erro);
  if (arquivoIgnoradoNaRede(lido.arquivo)) return recusar(lido.caminho, "Arquivo temporário ou do sistema: não entra nos Arquivos.");

  const bytes = new Uint8Array(await envio.arquivo.arrayBuffer());
  if (sha256(bytes) !== envio.sha256) throw new ErroOps("O arquivo chegou diferente do que saiu. Envie de novo.", 400);

  const chave = { tenantId: w.tenantId, companyId: empresa.id, pathHash: sha256(lido.caminho), sha256: envio.sha256 };
  const ja = await prisma.driveNetworkFile.findUnique({ where: { tenantId_companyId_pathHash_sha256: chave }, select: { driveFileId: true } });
  if (ja?.driveFileId) return { ok: true, arquivoId: ja.driveFileId, duplicado: true };

  // A pasta do modelo, pelo nome do primeiro nível.
  const pastas = await pastasDaEmpresa(w.tenantId, memoria);
  const doModelo = pastas.filter((p) => p.parentId === null && p.deletedAt === null && p.systemKey?.startsWith(PREFIXO_DO_MODELO));
  const raiz = pastaPeloNome(lido.pastas[0], doModelo);
  if (!raiz) {
    const nomes = doModelo.map((p) => p.name).sort((a, b) => a.localeCompare(b, "pt-BR")).join(", ");
    return recusar(lido.caminho, `A pasta “${lido.pastas[0]}” não é do modelo. Use uma destas: ${nomes}.`);
  }

  // Reserva o envio antes de gravar: dois robôs (ou duas voltas) com o mesmo
  // arquivo não criam dois. A reserva abandonada por um robô que caiu no meio
  // é refeita depois de 10 minutos.
  const reservado = await reservar(chave, lido.caminho, slug);
  if (reservado === "pronto") {
    const r = await prisma.driveNetworkFile.findUnique({ where: { tenantId_companyId_pathHash_sha256: chave }, select: { driveFileId: true } });
    return { ok: true, arquivoId: r?.driveFileId ?? null, duplicado: true };
  }
  if (reservado === "em-curso") throw new ErroOps("Este arquivo já está sendo recebido. Tente de novo em instantes.", 409);

  try {
    const pastaId = await subpastas(w.tenantId, empresa.id, raiz.id, lido.pastas.slice(1), pastas);
    // Os bytes já lidos (e conferidos pelo SHA-256) vão direto: um `File` novo
    // seria mais uma cópia de até 100 MB, e lê-lo, outra.
    const r = await guardarArquivo({ tenantId: w.tenantId, folderId: pastaId, arquivo: { name: lido.arquivo, bytes } });
    if (!r.ok) {
      await prisma.driveNetworkFile.delete({ where: { id: reservado.id } }).catch(() => {});
      return recusar(lido.caminho, r.erro);
    }
    // `updateMany` é um UPDATE só; o `update` relê a linha numa transação.
    await prisma.driveNetworkFile.updateMany({ where: { id: reservado.id }, data: { driveFileId: r.arquivoId } });
    await avisar("SUCCESS", lido.caminho, null);
    return { ok: true, arquivoId: r.arquivoId, duplicado: false };
  } catch (err) {
    esquecerEmpresa(w.tenantId, cnpj);
    if (!(err instanceof ErroOps)) await prisma.driveNetworkFile.delete({ where: { id: reservado.id } }).catch(() => {});
    throw err;
  }
}

type Chave = { tenantId: string; companyId: string; pathHash: string; sha256: string };

async function reservar(chave: Chave, caminho: string, slug: string): Promise<{ id: string } | "pronto" | "em-curso"> {
  const prisma = getPrisma();
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      // O id nasce aqui: o `createMany` é um INSERT só, sem reler a linha.
      const id = randomUUID();
      await prisma.driveNetworkFile.createMany({ data: [{ id, ...chave, relativePath: caminho, watcherSlug: slug }] });
      return { id };
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
      const atual = await prisma.driveNetworkFile.findUnique({ where: { tenantId_companyId_pathHash_sha256: chave } });
      if (!atual) continue;
      if (atual.driveFileId) return "pronto";
      if (Date.now() - atual.createdAt.getTime() < ENVIO_ABANDONADO_MS) return "em-curso";
      await prisma.driveNetworkFile.deleteMany({ where: { id: atual.id, driveFileId: null } });
    }
  }
  return "em-curso";
}

/**
 * A pasta final do caminho, a partir da pasta do modelo: acha cada subpasta
 * pelo nome comparável (fora da lixeira) e cria a que falta. A pasta criada
 * não leva setor nem compartilhamento próprios — herda os da pasta do modelo.
 */
async function subpastas(tenantId: string, companyId: string, raizId: string, nomes: string[], pastas: PastaDoDrive[]): Promise<string> {
  let paiId = raizId;
  for (const nome of nomes) {
    const filhas = pastas.filter((p) => p.parentId === paiId && p.deletedAt === null);
    const achada = pastaPeloNome(nome, filhas) ?? (await subpasta(tenantId, companyId, paiId, nome, pastas));
    paiId = achada.id;
  }
  return paiId;
}

/**
 * A subpasta que a lista não tinha: com a pasta de cima travada, relê as
 * filhas **pela trava** (outro envio pode ter acabado de criá-la — e a leitura
 * comum depois do FOR UPDATE veria a foto velha, BUG-1154) e só cria se ela
 * ainda não existe. O segundo envio da mesma pasta nova espera o primeiro e
 * acha a pasta dele. A lista em memória recebe o que foi lido ou criado.
 */
async function subpasta(tenantId: string, companyId: string, paiId: string, nome: string, pastas: PastaDoDrive[]): Promise<{ id: string }> {
  return getPrisma().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM drive_folders WHERE id = ${paiId} FOR UPDATE`;
    const filhas = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT id, name FROM drive_folders
       WHERE tenantId = ${tenantId} AND companyId = ${companyId} AND parentId = ${paiId} AND deletedAt IS NULL FOR UPDATE`;
    const ja = pastaPeloNome(nome, filhas);
    const pasta = ja ?? (await tx.driveFolder.create({ data: { tenantId, companyId, parentId: paiId, name: nome }, select: { id: true, name: true } }));
    if (!pastas.some((p) => p.id === pasta.id)) {
      pastas.push({ id: pasta.id, name: pasta.name, parentId: paiId, companyId, sectorCode: null, systemKey: null, sharedWithPortal: false, deletedAt: null });
    }
    return { id: pasta.id };
  });
}

// ─── Administração ───────────────────────────────────────────────────────────

export type EmpresaDaRede = {
  id: string;
  nome: string;
  cnpj: string | null;
  ligada: boolean;
  /** Quantos arquivos o robô já trouxe, e quando foi o último. */
  recebidos: number;
  ultimoEm: string | null;
};

/**
 * As empresas para a tela do piloto: as ligadas primeiro, com o que já veio;
 * depois as ativas com CNPJ, para ligar. `null` quando falta atualizar o banco.
 */
export async function empresasDaPastaDeRede(tenantId: string): Promise<EmpresaDaRede[] | null> {
  const prisma = getPrisma();
  try {
    const [empresas, recebidos] = await Promise.all([
      prisma.company.findMany({
        where: { tenantId, cnpj: { not: null }, OR: [{ pastaDeRedeNoDrive: true }, { status: "ACTIVE" }] },
        select: { id: true, name: true, displayName: true, cnpj: true, pastaDeRedeNoDrive: true },
      }),
      prisma.driveNetworkFile.groupBy({
        by: ["companyId"],
        where: { tenantId, driveFileId: { not: null } },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
    ]);
    const porEmpresa = new Map(recebidos.map((r) => [r.companyId, r]));
    return empresas
      .map((e) => ({
        id: e.id,
        nome: nomeExibicao(e),
        cnpj: e.cnpj,
        ligada: e.pastaDeRedeNoDrive,
        recebidos: porEmpresa.get(e.id)?._count._all ?? 0,
        ultimoEm: porEmpresa.get(e.id)?._max.createdAt?.toISOString() ?? null,
      }))
      .sort((a, b) => Number(b.ligada) - Number(a.ligada) || a.nome.localeCompare(b.nome, "pt-BR"));
  } catch (err) {
    const codigo = (err as { code?: unknown })?.code;
    if (codigo === "P2021" || codigo === "P2022") return null;
    throw err;
  }
}
