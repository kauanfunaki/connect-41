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
import {
  arquivoIgnoradoNaRede,
  cnpjDaPastaDaEmpresa,
  cnpjFormatado,
  lerCaminhoDaRede,
  lerCnpj,
  pastaPeloNome,
  raizDaCarga,
  setoresDaSubpastaDaCarga,
} from "./pastaDeRede";
import { separarSenhaDoNome } from "./notaSigilosa";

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

/** A empresa pelo CNPJ ou, na carga v2 (MIG-1120, passo E), pelo id que o vínculo de nome devolveu. */
type QualEmpresa = { cnpj: string } | { id: string };

async function daEmpresa(tenantId: string, qual: QualEmpresa): Promise<NaMemoria> {
  const chave = "cnpj" in qual ? `${tenantId}:${qual.cnpj}` : `${tenantId}:id:${qual.id}`;
  const agora = Date.now();
  const guardada = naMemoria.get(chave);
  if (guardada && guardada.ate > agora) return guardada;
  const arquivosLigados = await isModuleEnabled(tenantId, MODULO_ARQUIVOS);
  const empresa = arquivosLigados
    ? await getPrisma().company.findFirst({
        where: "cnpj" in qual ? { tenantId, cnpj: { in: [qual.cnpj, cnpjFormatado(qual.cnpj)] } } : { tenantId, id: qual.id },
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

function esquecerEmpresa(tenantId: string, qual: QualEmpresa) {
  naMemoria.delete("cnpj" in qual ? `${tenantId}:${qual.cnpj}` : `${tenantId}:id:${qual.id}`);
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

type Envio = { cnpj: string; empresaId?: string; caminho: string; sha256: string; arquivo: File };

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
  return { cnpj: texto("cnpj"), empresaId: texto("empresaId"), caminho: texto("caminho"), sha256: texto("sha256").toLowerCase(), arquivo };
}

/**
 * Guarda nos Arquivos da empresa um arquivo que o robô achou na pasta de rede.
 *
 * - a empresa é a do CNPJ ou, na carga v2, a do `empresaId` que o vínculo de
 *   nome devolveu (`empresasDaCarga`), no escritório da chave, e precisa estar
 *   no piloto (`pastaDeRedeNoDrive`);
 * - nome com senha (MIG-1120, decisão 13): o arquivo entra com o nome limpo, e
 *   o nome original vira nota sigilosa da Controladoria. Daqui em diante só o
 *   nome limpo aparece (Ops Center, caminho guardado, resposta);
 * - "Societário/Documentos dos sócios" e "Societário/IRPF" nascem fechadas ao
 *   Societário, e a raiz "BPO" (DOCS BLD), fora do modelo, nasce fechada ao BPO;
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
  const empresaId = /^[0-9a-f-]{36}$/i.test(envio.empresaId ?? "") ? envio.empresaId! : null;
  const qual: QualEmpresa | null = empresaId ? { id: empresaId } : cnpj ? { cnpj } : null;
  const memoria = qual ? await daEmpresa(w.tenantId, qual) : null;
  const ligados = memoria ? memoria.arquivosLigados : await isModuleEnabled(w.tenantId, MODULO_ARQUIVOS);
  if (!ligados) throw new ErroOps("Os Arquivos estão desligados neste escritório.", 403);

  if (!qual || !memoria) throw new ErroOps(envio.empresaId ? "Empresa inválida." : "CNPJ inválido.");
  if (!/^[a-f0-9]{64}$/.test(envio.sha256)) throw new ErroOps("Informe o SHA-256 do arquivo.");

  const prisma = getPrisma();
  const empresa = memoria.empresa;
  if (!empresa) {
    throw new ErroOps(cnpj && !empresaId ? `Nenhuma empresa com o CNPJ ${cnpjFormatado(cnpj)} neste escritório.` : "Empresa não encontrada neste escritório.", 404);
  }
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
  const caminhoBruto = lerCaminhoDaRede(brutoDoCaminho);
  if (!caminhoBruto.ok) return recusar(semSenhaNoCaminho(brutoDoCaminho), caminhoBruto.erro);
  // O nome com senha sai daqui: o que segue (evento, caminho guardado, nome do
  // arquivo) só vê o nome limpo, e o original vai cifrado como nota.
  const { nomeLimpo, temSenha } = separarSenhaDoNome(caminhoBruto.arquivo);
  const lido = { ...caminhoBruto, arquivo: nomeLimpo, caminho: [...caminhoBruto.pastas, nomeLimpo].join("/") };
  const notaSigilosa = temSenha ? caminhoBruto.arquivo : null;
  if (arquivoIgnoradoNaRede(lido.arquivo)) return recusar(lido.caminho, "Arquivo temporário ou do sistema: não entra nos Arquivos.");

  const bytes = new Uint8Array(await envio.arquivo.arrayBuffer());
  if (sha256(bytes) !== envio.sha256) throw new ErroOps("O arquivo chegou diferente do que saiu. Envie de novo.", 400);

  const chave = { tenantId: w.tenantId, companyId: empresa.id, pathHash: sha256(lido.caminho), sha256: envio.sha256 };
  const ja = await prisma.driveNetworkFile.findUnique({ where: { tenantId_companyId_pathHash_sha256: chave }, select: { driveFileId: true } });
  if (ja?.driveFileId) return { ok: true, arquivoId: ja.driveFileId, duplicado: true };

  // A pasta do modelo, pelo nome do primeiro nível; ou uma raiz da carga fora
  // do modelo ("BPO"), achada ou criada.
  const pastas = await pastasDaEmpresa(w.tenantId, memoria);
  const doModelo = pastas.filter((p) => p.parentId === null && p.deletedAt === null && p.systemKey?.startsWith(PREFIXO_DO_MODELO));
  const extra = raizDaCarga(lido.pastas[0]);
  const raiz =
    pastaPeloNome(lido.pastas[0], doModelo) ??
    (extra ? await subpasta(w.tenantId, empresa.id, null, extra.nome, pastas, [...extra.setores]) : null);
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
    const pastaId = await subpastas(w.tenantId, empresa.id, raiz.id, lido.pastas, pastas);
    // Os bytes já lidos (e conferidos pelo SHA-256) vão direto: um `File` novo
    // seria mais uma cópia de até 100 MB, e lê-lo, outra.
    const r = await guardarArquivo({ tenantId: w.tenantId, folderId: pastaId, arquivo: { name: lido.arquivo, bytes }, notaSigilosa });
    if (!r.ok) {
      await prisma.driveNetworkFile.delete({ where: { id: reservado.id } }).catch(() => {});
      return recusar(lido.caminho, r.erro);
    }
    // `updateMany` é um UPDATE só; o `update` relê a linha numa transação.
    await prisma.driveNetworkFile.updateMany({ where: { id: reservado.id }, data: { driveFileId: r.arquivoId } });
    await avisar("SUCCESS", lido.caminho, null);
    return { ok: true, arquivoId: r.arquivoId, duplicado: false };
  } catch (err) {
    esquecerEmpresa(w.tenantId, qual);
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
 * não leva compartilhamento próprio, e só leva setor quando o caminho é de uma
 * subpasta fechada da carga (`setoresDaSubpastaDaCarga`); senão herda.
 * `caminho` começa pelo nome da pasta do modelo, que já é `raizId`.
 */
async function subpastas(tenantId: string, companyId: string, raizId: string, caminho: string[], pastas: PastaDoDrive[]): Promise<string> {
  let paiId = raizId;
  for (let i = 1; i < caminho.length; i++) {
    const nome = caminho[i];
    const filhas = pastas.filter((p) => p.parentId === paiId && p.deletedAt === null);
    const achada = pastaPeloNome(nome, filhas) ?? (await subpasta(tenantId, companyId, paiId, nome, pastas, setoresDaSubpastaDaCarga(caminho.slice(0, i + 1))));
    paiId = achada.id;
  }
  return paiId;
}

/** O caminho com o nome do arquivo trocado pelo limpo, para a recusa de caminho inválido. */
function semSenhaNoCaminho(bruto: string): string {
  const partes = bruto.split(/[\\/]+/);
  partes[partes.length - 1] = separarSenhaDoNome(partes.at(-1) ?? "").nomeLimpo;
  return partes.join("/");
}

/**
 * A subpasta que a lista não tinha: com a pasta de cima travada, relê as
 * filhas **pela trava** (outro envio pode ter acabado de criá-la — e a leitura
 * comum depois do FOR UPDATE veria a foto velha, BUG-1154) e só cria se ela
 * ainda não existe. O segundo envio da mesma pasta nova espera o primeiro e
 * acha a pasta dele. A lista em memória recebe o que foi lido ou criado.
 */
async function subpasta(
  tenantId: string,
  companyId: string,
  paiId: string | null,
  nome: string,
  pastas: PastaDoDrive[],
  setores: string[] = []
): Promise<{ id: string }> {
  return getPrisma().$transaction(async (tx) => {
    // A raiz da carga (pai nulo) trava a empresa: duas pastas "BPO" ao mesmo
    // tempo seriam duas raízes.
    if (paiId) await tx.$queryRaw`SELECT id FROM drive_folders WHERE id = ${paiId} FOR UPDATE`;
    else await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId} FOR UPDATE`;
    const filhas = paiId
      ? await tx.$queryRaw<{ id: string; name: string }[]>`
          SELECT id, name FROM drive_folders
           WHERE tenantId = ${tenantId} AND companyId = ${companyId} AND parentId = ${paiId} AND deletedAt IS NULL FOR UPDATE`
      : await tx.$queryRaw<{ id: string; name: string }[]>`
          SELECT id, name FROM drive_folders
           WHERE tenantId = ${tenantId} AND companyId = ${companyId} AND parentId IS NULL AND systemKey IS NULL AND deletedAt IS NULL FOR UPDATE`;
    const ja = pastaPeloNome(nome, filhas);
    const pasta = ja ?? (await tx.driveFolder.create({ data: { tenantId, companyId, parentId: paiId, name: nome }, select: { id: true, name: true } }));
    if (!ja && setores.length) {
      await tx.driveFolderSector.createMany({ data: setores.map((sectorCode) => ({ folderId: pasta.id, tenantId, sectorCode })) });
    }
    if (!pastas.some((p) => p.id === pasta.id)) {
      pastas.push({ id: pasta.id, name: pasta.name, parentId: paiId, companyId, setores: ja ? [] : setores, systemKey: null, sharedWithPortal: false, deletedAt: null });
    }
    return { id: pasta.id };
  });
}

// ─── Carga v2: a empresa de cada pasta da rede (MIG-1120, passo E) ───────────

/** Quantos nomes de pasta numa chamada (a Contabilidade tem ~510 pastas de cliente). */
export const NOMES_POR_CHAMADA = 1000;

export type EmpresaDaCarga = {
  /** O nome da pasta, como o robô mandou. */
  pasta: string;
  empresaId: string | null;
  empresa: string | null;
  /** Está no piloto da pasta de rede (`pastaDeRedeNoDrive`): sem isso, a carga recusa. */
  ligada: boolean;
  /** Como casou: o CNPJ no começo do nome, ou o vínculo de nome dos Honorários (MIG-622). */
  como: "cnpj" | "vinculo" | null;
};

/**
 * A empresa de cada pasta de cliente da rede. As pastas da Contabilidade não
 * têm CNPJ no nome, mas o vínculo nome → empresa já existe nos Honorários
 * (`HonorarioVinculoPasta`, MIG-622), pelo SHA-256 do nome exato. Vale o
 * vínculo "auto" ou "confirmado" com empresa; o "ignorado" fica sem empresa.
 * Pasta com CNPJ no começo do nome casa pelo CNPJ, como no robô v1.
 */
export async function empresasDaCarga(w: CredencialAutenticadaOps, nomes: unknown): Promise<{ empresas: EmpresaDaCarga[] }> {
  if (!Array.isArray(nomes) || nomes.length === 0) throw new ErroOps("Mande a lista de nomes de pasta em “pastas”.");
  if (nomes.length > NOMES_POR_CHAMADA) throw new ErroOps(`No máximo ${NOMES_POR_CHAMADA} pastas por chamada.`);
  const lista = nomes.map((n) => (typeof n === "string" ? n.slice(0, 300) : ""));
  if (!(await isModuleEnabled(w.tenantId, MODULO_ARQUIVOS))) throw new ErroOps("Os Arquivos estão desligados neste escritório.", 403);
  const prisma = getPrisma();

  const porCnpj = new Map<string, string>();
  for (const nome of lista) {
    const c = cnpjDaPastaDaEmpresa(nome);
    if (c) porCnpj.set(nome, c);
  }
  const hashes = new Map(lista.filter((n) => n && !porCnpj.has(n)).map((n) => [sha256(n), n]));
  const [vinculos, comCnpj] = await Promise.all([
    hashes.size
      ? prisma.honorarioVinculoPasta.findMany({
          where: { tenantId: w.tenantId, nomePastaHash: { in: [...hashes.keys()] }, tipo: { in: ["auto", "confirmado"] }, companyId: { not: null } },
          select: { nomePastaHash: true, companyId: true },
        })
      : [],
    porCnpj.size
      ? prisma.company.findMany({
          where: { tenantId: w.tenantId, cnpj: { in: [...porCnpj.values()].flatMap((c) => [c, cnpjFormatado(c)]) } },
          orderBy: { createdAt: "asc" },
          select: { id: true, cnpj: true },
        })
      : [],
  ]);
  const idDoNome = new Map<string, { id: string; como: "cnpj" | "vinculo" }>();
  for (const v of vinculos) {
    const nome = hashes.get(v.nomePastaHash);
    if (nome && v.companyId) idDoNome.set(nome, { id: v.companyId, como: "vinculo" });
  }
  for (const [nome, cnpj] of porCnpj) {
    const e = comCnpj.find((c) => (c.cnpj ?? "").replace(/\D/g, "") === cnpj);
    if (e) idDoNome.set(nome, { id: e.id, como: "cnpj" });
  }
  const ids = [...new Set([...idDoNome.values()].map((v) => v.id))];
  const empresas = ids.length
    ? await prisma.company.findMany({ where: { tenantId: w.tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, pastaDeRedeNoDrive: true } })
    : [];
  const porId = new Map(empresas.map((e) => [e.id, e]));
  return {
    empresas: lista.map((pasta) => {
      const v = idDoNome.get(pasta);
      const e = v ? porId.get(v.id) : undefined;
      return e
        ? { pasta, empresaId: e.id, empresa: nomeExibicao(e), ligada: e.pastaDeRedeNoDrive, como: v!.como }
        : { pasta, empresaId: null, empresa: null, ligada: false, como: null };
    }),
  };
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
