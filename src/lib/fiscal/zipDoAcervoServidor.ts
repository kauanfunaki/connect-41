// "Baixar todos em ZIP" e "Baixar os XML" da conferência (04/12/2026, MIG-1056,
// fase 4): o banco e o motor. A regra mora em `zipDoAcervo.ts`.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { formatarNumero } from "@/lib/format";
import { whereDoFiltro, type FiltroDoAcervo } from "./data";
import { chaveValida, temXmlNoAcervo } from "./chaves";
import { ErroDoZip, MAXIMO_NO_ZIP, montarZipDoAcervo, type DocumentoParaOZip } from "./zipDoAcervo";
import type { GrupoDaEmpresa } from "./chavesServidor";
import { credenciaisDoSped } from "@/lib/sped/credenciais";
import { obterXmls } from "@/lib/sped/client";
import { raizesDoAlcance } from "@/lib/sped/raizes";
import { mensagemDoMotor } from "@/lib/fiscal/sped/local/acervo";

const CAMPOS = { accessKey: true, type: true, number: true, series: true, competence: true, origin: true, renderizavel: true, spedTipo: true, spedIdentificador: true } as const;

/** Entre duas notas da mesma chave no grupo, a que dá XML no ZIP: a do motor com o XML guardado, depois a que tem XML. */
const valor = (d: DocumentoParaOZip) => (d.origin === "SPED" && d.renderizavel ? 2 : temXmlNoAcervo(d) ? 1 : 0);

/** O que o ZIP leva: a lista filtrada da tela (a empresa só) ou as chaves da conferência (o grupo). */
export type PedidoDoZip = { filtro: FiltroDoAcervo } | { chaves: string[] };

async function documentosDoPedido(tenantId: string, grupo: GrupoDaEmpresa, pedido: PedidoDoZip): Promise<DocumentoParaOZip[]> {
  const prisma = getPrisma();
  if ("filtro" in pedido) {
    const docs = await prisma.fiscalDocument.findMany({
      where: whereDoFiltro({ tipo: "EMPRESAS", tenantId, companyIds: [grupo.empresa.id] }, { ...pedido.filtro, companyId: grupo.empresa.id }),
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
      take: MAXIMO_NO_ZIP + 1,
      select: CAMPOS,
    });
    if (docs.length > MAXIMO_NO_ZIP) throw new ErroDoZip(`A lista tem mais de ${formatarNumero(MAXIMO_NO_ZIP, 0)} documentos. Filtre por competência ou tipo para baixar em partes.`, 422);
    return docs;
  }
  const chaves = [...new Set(pedido.chaves)].filter(chaveValida);
  if (chaves.length === 0) throw new ErroDoZip("Nenhuma chave válida para baixar.", 400);
  if (chaves.length > MAXIMO_NO_ZIP) throw new ErroDoZip(`São ${formatarNumero(chaves.length, 0)} chaves; o ZIP leva até ${formatarNumero(MAXIMO_NO_ZIP, 0)} por vez.`, 422);
  // Uma nota por chave: a que tem o XML, quando a mesma chave está em duas empresas do grupo.
  const porChave = new Map<string, DocumentoParaOZip>();
  for (let i = 0; i < chaves.length; i += 1000) {
    const docs = await prisma.fiscalDocument.findMany({ where: { tenantId, companyId: { in: grupo.ids }, accessKey: { in: chaves.slice(i, i + 1000) }, removedAtOrigin: false }, select: CAMPOS });
    for (const d of docs) {
      if (!d.accessKey) continue;
      const antes = porChave.get(d.accessKey);
      if (!antes || valor(d) > valor(antes)) porChave.set(d.accessKey, d);
    }
  }
  return [...porChave.values()];
}

/**
 * O ZIP dos XML, pelo motor do SPED. A raiz pedida ao motor é a da empresa da
 * tela, e só vale se estiver entre as que o escritório sincroniza (a régua da
 * consulta de CT-e): o motor não conhece tenant nem empresa.
 */
export async function zipDoAcervo(tenantId: string, grupo: GrupoDaEmpresa, pedido: PedidoDoZip): Promise<{ bytes: Uint8Array; noZip: number; fora: number }> {
  const docs = await documentosDoPedido(tenantId, grupo, pedido);
  if (docs.length === 0) throw new ErroDoZip("Nenhum documento destes está no acervo.", 404);
  const raiz = grupo.empresa.cnpj.slice(0, 8);
  const creds = await credenciaisDoSped(tenantId);
  if (!creds) throw new ErroDoZip("A integração do SPED não está ligada neste escritório. O XML fica no motor do SPED.", 503);
  if (raiz.length !== 8 || !(await raizesDoAlcance({ tipo: "TENANT", tenantId })).has(raiz)) throw new ErroDoZip("A raiz de CNPJ desta empresa não está ligada ao SPED.", 409);
  try {
    return await montarZipDoAcervo(docs, (lote) => obterXmls(creds, raiz, lote));
  } catch (err) {
    if (err instanceof ErroDoZip) throw err;
    const mensagem = mensagemDoMotor(err);
    if (mensagem) throw new ErroDoZip(mensagem, 502);
    throw err;
  }
}
