// A carta de responsabilidade no banco (18/12/2026, FUN-1468): a carteira do
// Contábil, as cartas do exercício, a geração em lote (PDF nos Arquivos +
// envio ao portal pedindo aceite) e a guarda do PDF com o aceite.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { formatCnpj, formatInstantDateTime } from "@/lib/format";
import { saoPauloParts } from "@/lib/agenda";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { guardarArquivo } from "@/lib/drive/servidor";
import { pastaDoModeloDaEmpresa } from "@/lib/serpro/situacaoFiscal";
import { pdfSimples } from "@/lib/contabil/pdfSimples";
import { publicarPdfNoPortal } from "@/lib/contabil/envioPeloPortal";
import { textoSimples } from "@/lib/transferencias/acessorias/plano";
import {
  blocosDaCarta,
  CARTAS_POR_LOTE,
  dataPorExtenso,
  nomeDoArquivoDaCarta,
  preencherModelo,
  responsavelDaEmpresa,
  TEXTO_PADRAO,
  TITULO_PADRAO,
} from "./regras";

export async function modeloDaCarta(tenantId: string): Promise<{ titulo: string; texto: string; personalizado: boolean }> {
  const m = await getPrisma().cartaResponsabilidadeModelo.findUnique({ where: { tenantId } });
  return m ? { titulo: m.titulo, texto: m.texto, personalizado: true } : { titulo: TITULO_PADRAO, texto: TEXTO_PADRAO, personalizado: false };
}

/** A carteira do Contábil: empresas ativas com o serviço "contabil" ativo. */
export async function carteiraDoContabil(tenantId: string) {
  const empresas = await getPrisma().company.findMany({
    where: { tenantId, status: "ACTIVE", services: { some: { sectorCode: "contabil", status: "ACTIVE" } } },
    select: { id: true, name: true, displayName: true, cnpj: true },
  });
  return empresas.map((e) => ({ id: e.id, nome: nomeExibicao(e), cnpj: e.cnpj })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export type CartaDaTela = {
  id: string;
  companyId: string;
  responsavel: string;
  clientDocumentId: string | null;
  arquivoAssinadoId: string | null;
  geradaEm: Date;
  aceite: { nome: string | null; em: Date; ip: string | null } | null;
};

/** As cartas do exercício, com o primeiro aceite do envio. */
export async function cartasDoExercicio(tenantId: string, exercicio: number): Promise<CartaDaTela[]> {
  const prisma = getPrisma();
  const cartas = await prisma.cartaResponsabilidade.findMany({ where: { tenantId, exercicio } });
  const ids = cartas.map((c) => c.clientDocumentId).filter((x): x is string => !!x);
  const aceites = ids.length
    ? await prisma.clientDocumentRecipient.findMany({
        where: { clientDocumentId: { in: ids }, signedAt: { not: null } },
        select: { clientDocumentId: true, signedAt: true, signerName: true, signerIp: true },
        orderBy: { signedAt: "asc" },
      })
    : [];
  const porEnvio = new Map<string, (typeof aceites)[number]>();
  for (const a of aceites) if (!porEnvio.has(a.clientDocumentId)) porEnvio.set(a.clientDocumentId, a);
  return cartas.map((c) => {
    const a = c.clientDocumentId ? porEnvio.get(c.clientDocumentId) : undefined;
    return {
      id: c.id,
      companyId: c.companyId,
      responsavel: c.responsavel,
      clientDocumentId: c.clientDocumentId,
      arquivoAssinadoId: c.arquivoAssinadoId,
      geradaEm: c.createdAt,
      aceite: a?.signedAt ? { nome: a.signerName, em: a.signedAt, ip: a.signerIp } : null,
    };
  });
}

/** Guarda o PDF na pasta Contábil da empresa. Sem os Arquivos ou sem a pasta, volta nulo (a carta segue pelo portal). */
async function guardarNaPastaContabil(tenantId: string, companyId: string, userId: string, nome: string, bytes: Uint8Array): Promise<string | null> {
  if (!(await isModuleEnabled(tenantId, MODULO_ARQUIVOS))) return null;
  const pasta = await pastaDoModeloDaEmpresa(tenantId, companyId, "contabil");
  if (!pasta) return null;
  const g = await guardarArquivo({ tenantId, folderId: pasta, arquivo: { name: nome, bytes }, uploadedByUserId: userId });
  return g.ok ? g.arquivoId : null;
}

export type ResultadoDoLote = { geradas: number; semPasta: number; falhas: string[]; faltam: number };

/** Gera as cartas que faltam no exercício, até `CARTAS_POR_LOTE` por vez. */
export async function gerarCartasDoExercicio(tenantId: string, userId: string, exercicio: number): Promise<ResultadoDoLote> {
  const prisma = getPrisma();
  const [carteira, existentes, modelo] = await Promise.all([
    carteiraDoContabil(tenantId),
    prisma.cartaResponsabilidade.findMany({ where: { tenantId, exercicio }, select: { companyId: true } }),
    modeloDaCarta(tenantId),
  ]);
  const ja = new Set(existentes.map((e) => e.companyId));
  const pendentes = carteira.filter((e) => !ja.has(e.id));
  const lote = pendentes.slice(0, CARTAS_POR_LOTE);
  const hoje = dataPorExtenso(saoPauloParts(new Date()).dateKey);
  const r: ResultadoDoLote = { geradas: 0, semPasta: 0, falhas: [], faltam: pendentes.length - lote.length };

  for (const empresa of lote) {
    try {
      const socios = await prisma.companyPartner.findMany({ where: { tenantId, companyId: empresa.id, exitDate: null }, select: { name: true, administrator: true }, orderBy: { name: "asc" } });
      const responsavel = responsavelDaEmpresa(socios);
      const cnpj = empresa.cnpj ? formatCnpj(empresa.cnpj) : "—";
      const dados = { empresa: empresa.nome, cnpj, exercicio: String(exercicio), data: hoje, responsavel };
      const titulo = preencherModelo(modelo.titulo, dados);
      const texto = preencherModelo(modelo.texto, dados);
      const pdf = await pdfSimples(blocosDaCarta({ titulo, texto, responsavel, empresa: empresa.nome, cnpj }));
      const nome = nomeDoArquivoDaCarta(exercicio, empresa.nome);
      const arquivoId = await guardarNaPastaContabil(tenantId, empresa.id, userId, nome, pdf);
      if (!arquivoId) r.semPasta += 1;
      const envio = await publicarPdfNoPortal({
        tenantId,
        userId,
        companyId: empresa.id,
        titulo,
        corpo: `${texto}\n\nPara concluir, confira a carta em PDF e registre o seu aceite.`,
        pdf: { nome, bytes: pdf },
        pedeAceite: true,
      });
      await prisma.cartaResponsabilidade.create({
        data: { tenantId, companyId: empresa.id, exercicio, responsavel: responsavel.slice(0, 180), clientDocumentId: envio.id, arquivoId, geradaPorId: userId },
      });
      r.geradas += 1;
    } catch (err) {
      console.error("[carta] falha ao gerar", empresa.id, err);
      r.falhas.push(empresa.nome);
    }
  }
  return r;
}

/** Para cada carta aceita e ainda não guardada: o PDF com o registro do aceite vai para a pasta Contábil. */
export async function guardarCartasAceitas(tenantId: string, userId: string, exercicio: number): Promise<{ guardadas: number; semPasta: number }> {
  const prisma = getPrisma();
  const [cartas, modelo] = await Promise.all([cartasDoExercicio(tenantId, exercicio), modeloDaCarta(tenantId)]);
  const aceitas = cartas.filter((c) => c.aceite && !c.arquivoAssinadoId && c.clientDocumentId);
  if (aceitas.length === 0) return { guardadas: 0, semPasta: 0 };
  const empresas = await prisma.company.findMany({ where: { tenantId, id: { in: aceitas.map((c) => c.companyId) } }, select: { id: true, name: true, displayName: true, cnpj: true } });
  const envios = await prisma.clientDocument.findMany({ where: { tenantId, id: { in: aceitas.map((c) => c.clientDocumentId!) } }, select: { id: true, title: true, bodyHtml: true, createdAt: true } });
  const porEmpresa = new Map(empresas.map((e) => [e.id, e]));
  const porEnvio = new Map(envios.map((e) => [e.id, e]));
  let guardadas = 0;
  let semPasta = 0;
  for (const c of aceitas) {
    const e = porEmpresa.get(c.companyId);
    const envio = porEnvio.get(c.clientDocumentId!);
    if (!e || !envio) continue;
    const nomeEmpresa = nomeExibicao(e);
    const cnpj = e.cnpj ? formatCnpj(e.cnpj) : "—";
    // O texto como foi enviado: o modelo pode ter mudado depois. Sai do corpo do envio, sem as tags.
    // Quem tira as tags é o sanitize-html (textoSimples), não uma expressão regular.
    const texto = textoSimples(envio.bodyHtml.replace(/<\/p>/gi, "\n\n"))
      .replace(/\n*Para concluir, confira a carta em PDF e registre o seu aceite\.\s*$/, "")
      .trim();
    const pdf = await pdfSimples(
      blocosDaCarta({
        titulo: envio.title || modelo.titulo,
        texto,
        responsavel: c.responsavel,
        empresa: nomeEmpresa,
        cnpj,
        aceite: { nome: c.aceite!.nome, em: formatInstantDateTime(c.aceite!.em), ip: c.aceite!.ip, envioId: envio.id },
      }),
    );
    const arquivoId = await guardarNaPastaContabil(tenantId, c.companyId, userId, nomeDoArquivoDaCarta(exercicio, nomeEmpresa, true), pdf);
    if (!arquivoId) {
      semPasta += 1;
      continue;
    }
    await prisma.cartaResponsabilidade.update({ where: { id: c.id }, data: { arquivoAssinadoId: arquivoId } });
    guardadas += 1;
  }
  return { guardadas, semPasta };
}
