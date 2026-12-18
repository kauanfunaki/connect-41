// A gravação do que a Domínio já tem (passo 1, 18/12/2026, MIG-1085): o SPED
// dela e o relatório de entradas, lidos de um arquivo enviado pela tela.

import "server-only";
import { unzipSync } from "fflate";
import { getPrisma } from "@/lib/prisma";
import { lerRelatorioDeEntradas, lerSpedDaDominio, numeroSemZeros, type LeituraDaDominio, type TipoDoArquivoDaDominio } from "./dominio";
import { linhasDaPlanilha } from "./planilhaLida";
import type { EmpresaDoContabil } from "./servidor";

/** O SPED da matriz passa de 150 MB; zipado cabe. O teto é o do corpo que o proxy aceita. */
export const TETO_DO_SPED = 100 * 1024 * 1024;
export const TETO_DO_RELATORIO = 20 * 1024 * 1024;

export type ResultadoDoEnvioDaDominio = { ok: true; mensagem: string; arquivoId: string; documentos: number; competencias: string[] } | { ok: false; erro: string };

/** O texto do SPED: o .txt (ISO-8859-1, como a Domínio grava) ou o único .txt de dentro de um .zip. */
function textoDoSped(nome: string, bytes: Uint8Array): string | { erro: string } {
  let conteudo = bytes;
  if (/\.zip$/i.test(nome)) {
    let arquivos: Record<string, Uint8Array>;
    try { arquivos = unzipSync(bytes); } catch { return { erro: "Não foi possível abrir o .zip." }; }
    const textos = Object.entries(arquivos).filter(([n]) => /\.txt$/i.test(n) && !n.startsWith("__MACOSX"));
    if (textos.length !== 1) return { erro: "O .zip deve ter um único SPED (.txt) dentro." };
    conteudo = textos[0][1];
  }
  return new TextDecoder("latin1").decode(conteudo);
}

/** Lê o arquivo enviado, sem gravar nada. */
export async function lerArquivoDaDominio(tipo: TipoDoArquivoDaDominio, arquivo: File): Promise<LeituraDaDominio> {
  if (tipo === "sped") {
    if (!/\.(txt|zip)$/i.test(arquivo.name)) return { ok: false, erro: "Envie o SPED de ICMS/IPI da Domínio em .txt (ou num .zip)." };
    if (arquivo.size > TETO_DO_SPED) return { ok: false, erro: "O arquivo passa de 100 MB. Compacte o .txt num .zip e envie o .zip." };
    const texto = textoDoSped(arquivo.name, new Uint8Array(await arquivo.arrayBuffer()));
    if (typeof texto !== "string") return { ok: false, erro: texto.erro };
    return lerSpedDaDominio(texto.split("\n"));
  }
  if (/\.xls$/i.test(arquivo.name)) return { ok: false, erro: "Abra o .xls da Domínio no Excel e salve como .xlsx ou .csv antes de enviar." };
  if (!/\.(xlsx|csv)$/i.test(arquivo.name)) return { ok: false, erro: "Envie o relatório de entradas em .xlsx ou .csv." };
  if (arquivo.size > TETO_DO_RELATORIO) return { ok: false, erro: "O relatório deve ter até 20 MB." };
  try {
    return lerRelatorioDeEntradas(await linhasDaPlanilha(arquivo));
  } catch {
    return { ok: false, erro: "Não foi possível ler a planilha. Confira se o arquivo abre no Excel." };
  }
}

const formatarCnpj = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");

/**
 * Grava o que foi lido no estabelecimento. O SPED de um mês substitui o SPED
 * anterior do mesmo mês; o relatório de entradas substitui as linhas dos meses
 * que ele traz (os outros meses ficam como estavam). O CNPJ do arquivo tem de
 * ser o do estabelecimento escolhido.
 */
export async function gravarArquivoDaDominio(r: { tenantId: string; userId: string; empresa: EmpresaDoContabil; tipo: TipoDoArquivoDaDominio; nome: string; leitura: LeituraDaDominio }): Promise<ResultadoDoEnvioDaDominio> {
  const { leitura, empresa, tipo, tenantId } = r;
  if (!leitura.ok) return leitura;
  if (!empresa.cnpj) return { ok: false, erro: "A empresa escolhida não tem CNPJ no cadastro." };
  if (leitura.cnpj !== empresa.cnpj) return { ok: false, erro: `O arquivo é do CNPJ ${formatarCnpj(leitura.cnpj)}, e a empresa escolhida é ${formatarCnpj(empresa.cnpj)}. Escolha o estabelecimento do arquivo no alto da tela.` };
  const companyId = empresa.id;
  const competencia = tipo === "sped" ? leitura.competencias[0] : "";
  const arquivoId = await getPrisma().$transaction(async (tx) => {
    if (tipo === "sped") await tx.contabilDominioArquivo.deleteMany({ where: { tenantId, companyId, tipo, competencia } });
    else await tx.contabilDominioDocumento.deleteMany({ where: { tenantId, companyId, tipo, competencia: { in: leitura.competencias } } });
    const arquivo = await tx.contabilDominioArquivo.create({ data: { tenantId, companyId, tipo, competencia, nome: r.nome.slice(0, 255), documentos: leitura.documentos.length, enviadoPorId: r.userId }, select: { id: true } });
    for (let i = 0; i < leitura.documentos.length; i += 1000) {
      await tx.contabilDominioDocumento.createMany({
        data: leitura.documentos.slice(i, i + 1000).map((d) => ({
          tenantId, companyId, arquivoId: arquivo.id, tipo, competencia: d.competencia, chave: d.chave.slice(0, 60),
          // O número sem zero à esquerda: é por ele que a comparação procura.
          numero: numeroSemZeros(d.numero).slice(0, 20), serie: d.serie.slice(0, 10), valor: (d.centavos / 100).toFixed(2),
          fornecedor: d.fornecedor.slice(0, 180), cfop: d.cfop.slice(0, 4), data: d.data.slice(0, 10),
        })),
      });
    }
    return arquivo.id;
  }, { timeout: 120_000, maxWait: 10_000 });
  const meses = leitura.competencias.length === 1 ? leitura.competencias[0].split("-").reverse().join("/") : `${leitura.competencias[0].split("-").reverse().join("/")} a ${leitura.competencias.at(-1)!.split("-").reverse().join("/")}`;
  return {
    ok: true, arquivoId, documentos: leitura.documentos.length, competencias: leitura.competencias,
    mensagem: `${tipo === "sped" ? "SPED da Domínio" : "Relatório de entradas"} de ${meses} lido: ${leitura.documentos.length} nota(s) de entrada.`,
  };
}
