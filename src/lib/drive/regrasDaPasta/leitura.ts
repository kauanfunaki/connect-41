// A leitura de um arquivo por uma regra da pasta: o que ele é, o nome novo, para
// onde vai e o que dele se guarda. A fila, a prévia e o "Renomear pelo padrão" da
// seleção múltipla chamam a mesma `analisarArquivo`, que não grava nada nos
// Arquivos. Os leitores de cada documento, sem banco, estão ao lado (./nfse.ts,
// ./nfe.ts, ./folha.ts…); aqui eles são escolhidos e completados com o que o
// Connect já tem.
//
// Saiu do ./servidor.ts em 17/12/2026 (FUN-1420), com os tipos novos.

import { createHash } from "node:crypto";
import { extractTextItems } from "unpdf";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { filtroDeCasamento, lerDocumentoFiscal } from "@/lib/companyTaxId";
import { textoDaPagina } from "@/lib/contabil/textoDoPdf";
import { hojeIso } from "@/lib/datas/calendario";
import { MAX_NOME_DO_ARQUIVO } from "@/lib/drive/regras";
import { AGENTE_DO_CONTRATO, ESQUEMA_DO_CONTRATO, PEDIDO_DO_CONTRATO, lerRespostaDoContrato, nomeDoContrato, problemaDoContrato } from "./contrato";
import { PlanilhaRecusada, txtDoDominio } from "./dominioTxt";
import { FaturaRecusada, contasDasFaturas, lerFaturas } from "./faturaDeTransporte";
import { lerFolha } from "./folha";
import { lerComIa } from "./lerComIa";
import { ModeloRecusado, lerFrota, preencherModeloDoOmie } from "./modeloDoOmie";
import { ehNotaRecebida, lerDanfe, lerNfeDoXml, nomeSemDocumento, textoDoXml, valorNoFormatoDaNota, type NfeLida } from "./nfe";
import { lerNfse, temTexto, type NfseLida, type ParteDaNota, type PedacoDoPdf } from "./nfse";
import { completarPelosRotulos, lerNfseDoXml } from "./nfseExtra";
import {
  AGENTE_DA_NOTA_RECEBIDA,
  ESQUEMA_DA_NOTA_RECEBIDA,
  cfopDoServico,
  juntarComALeituraPronta,
  lerRespostaDaNota,
  nomeDaNotaRecebida,
  notaDaLeituraPronta,
  pedidoDaNotaRecebida,
  problemaDaNotaRecebida,
  type EmpresaDaPasta,
} from "./notaRecebida";
import { pdfDoXml } from "./pdfDoXml";
import { chaveDaNfe, chaveDaNota, faltasDaNfe, faltasDaNota, montarNome, montarNomeDaNfe, motivoDasFaltas, nomeComPrefixo, nomeDaPastaDoPrestador, type SituacaoDaExecucao } from "./regras";
import { lerRecibos, nomeDosRecibos, problemaDosRecibos } from "./rpa";
import { linhasComoPyMuPdf, textoComoN8n } from "./textoNaOrdem";
import { DEFINICAO_DO_TIPO, ehTipoDeRegra, ehXml, type OpcoesDaRegra, type TipoDeRegra } from "./tipos";
import { donoDoXml } from "./xmlPorCnpj";

export type RegraParaRodar = {
  id: string;
  tenantId: string;
  folderId: string;
  tipo: string;
  padrao: string;
  moverParaPrestador: boolean;
  opcoes: OpcoesDaRegra;
};

export type ArquivoParaRodar = { id: string; name: string; mimeType: string; storageKey: string; folderId: string; createdAt: Date };

/** As subpastas para onde o arquivo vai, a partir da pasta da regra ou da pasta onde ele chegou. */
export type DestinoDaRegra = { apartirDe: "regra" | "chegada"; pastas: string[] };

/** O arquivo novo que a regra cria ao lado. Com o nome já ocupado: "pular" não cria; "numerar" cria com (2), (3)… */
export type ArquivoGerado = { bytes: Uint8Array; seExistir: "pular" | "numerar" };

/** O que a regra decidiu para um arquivo, antes de mexer em qualquer coisa. */
export type Analise = {
  situacao: Extract<SituacaoDaExecucao, "FEITO" | "REVISAO" | "DUPLICADO">;
  /** Por que não seguiu; no "Pronto", um aviso, quando há. */
  motivo: string | null;
  sha256: string | null;
  chaveDaNota: string | null;
  /** O nome novo do arquivo, ou o do arquivo gerado. */
  nomeDepois: string | null;
  /** `null`: fica onde chegou. */
  destino: DestinoDaRegra | null;
  gerado: ArquivoGerado | null;
  dados: Record<string, unknown> | null;
};

/** O que a leitura de um documento trouxe, igual para todos os tipos de regra. */
type Leitura =
  | { ok: false; motivo: string }
  | {
      ok: true;
      /** A chave do duplicado. `null` nos tipos em que só o conteúdo igual é repetição. */
      chave: string | null;
      numero: string | null;
      /** De quem é a nota, quando a regra acha a empresa pelo CNPJ. */
      emitente?: ParteDaNota;
      nomeDepois: string | null;
      destino?: DestinoDaRegra;
      gerado?: ArquivoGerado;
      /** Por que não segue, quando não segue. */
      revisao: string | null;
      aviso?: string;
      dados: Record<string, unknown>;
    };

type Leitor = (regra: RegraParaRodar, arquivo: ArquivoParaRodar, bytes: Uint8Array) => Promise<Leitura>;

// ─── PDF ─────────────────────────────────────────────────────────────────────

/** Os pedaços de texto de cada página. Lança se o arquivo não for um PDF legível. */
export async function pedacosDoPdf(bytes: Uint8Array): Promise<PedacoDoPdf[][]> {
  // O pdf.js toma posse do buffer: uma cópia.
  const { items } = await extractTextItems(new Uint8Array(bytes));
  return items;
}

type PaginasDoPdf = { ok: true; paginas: PedacoDoPdf[][]; escaneado: boolean } | { ok: false; motivo: string };

async function abrirPdf(bytes: Uint8Array): Promise<PaginasDoPdf> {
  try {
    const paginas = await pedacosDoPdf(bytes);
    return { ok: true, paginas, escaneado: !temTexto(paginas) };
  } catch {
    return { ok: false, motivo: "Não deu para abrir o PDF: o arquivo pode estar corrompido ou com senha." };
  }
}

/** As páginas de um PDF com texto, ou a frase do que impede a leitura. */
async function paginasComTexto(bytes: Uint8Array): Promise<Exclude<PaginasDoPdf, { ok: true }> | { ok: true; paginas: PedacoDoPdf[][] }> {
  const pdf = await abrirPdf(bytes);
  if (pdf.ok && pdf.escaneado) return { ok: false, motivo: "Sem texto: o PDF é uma imagem (escaneado), e esta regra só lê PDF com texto." };
  return pdf;
}

// ─── Notas de serviço e de saída ─────────────────────────────────────────────

/**
 * A nota que o Connect já tem no acervo fiscal (o XML), pelo CNPJ do prestador
 * e o número. O que o XML traz vale mais que o PDF: o valor, se foi cancelada
 * e o tomador. O município não está no acervo, e fica o do PDF.
 */
async function completarPeloAcervo(tenantId: string, nota: NfseLida): Promise<{ nota: NfseLida; doAcervo: boolean }> {
  if (!nota.prestador.documento || !nota.numero) return { nota, doAcervo: false };
  const doc = await getPrisma().fiscalDocument.findFirst({
    where: { tenantId, type: "NFSE", issuerDocument: nota.prestador.documento, number: nota.numero },
    select: { amount: true, situation: true, recipientName: true, recipientDocument: true },
  });
  if (!doc) return { nota, doAcervo: false };
  // O valor do acervo é o do serviço, sem tirar as retenções.
  const valor = doc.amount !== null ? valorNoFormatoDaNota(Number(doc.amount)) : null;
  return {
    doAcervo: true,
    nota: {
      ...nota,
      valor: valor ?? nota.valor,
      valorBruto: valor ?? nota.valorBruto,
      cancelada: nota.cancelada || doc.situation === "CANCELADA",
      tomador: { nome: doc.recipientName ?? nota.tomador.nome, documento: doc.recipientDocument ?? nota.tomador.documento },
    },
  };
}

/** A nota de serviço (NFS-e), do PDF ou do XML. */
const lerComoNfse: Leitor = async (regra, arquivo, bytes) => {
  const doXml = ehXml(arquivo.name, arquivo.mimeType);
  let lida: NfseLida;
  if (doXml) {
    const r = lerNfseDoXml(textoDoXml(bytes));
    if (!r.ok) return r;
    lida = r.nota;
  } else {
    const pdf = await paginasComTexto(bytes);
    if (!pdf.ok) return pdf;
    lida = lerNfse(pdf.paginas[0] ?? []);
    if (regra.padrao === "nfse-cnpj-valor") lida = completarPelosRotulos(lida, pdf.paginas.flatMap(linhasComoPyMuPdf).join("\n"));
  }
  const { nota, doAcervo } = await completarPeloAcervo(regra.tenantId, lida);
  return {
    ok: true,
    // O XML e o PDF da mesma nota costumam chegar juntos: um não repete o outro.
    chave: chaveDaNota(doXml ? "nfs-xml" : "nfs", nota.prestador.documento, nota.numero),
    numero: nota.numero,
    emitente: nota.prestador,
    nomeDepois: montarNome(regra.padrao, nota, doXml ? ".xml" : ".pdf"),
    revisao: motivoDasFaltas(faltasDaNota(regra.padrao, nota, regra.moverParaPrestador), doXml ? "XML" : "PDF") || null,
    dados: {
      numero: nota.numero,
      prestador: nota.prestador.nome,
      prestadorDocumento: nota.prestador.documento,
      tomador: nota.tomador.nome,
      tomadorDocumento: nota.tomador.documento,
      cidade: nota.cidade,
      valor: nota.valor ?? nota.valorBruto,
      cancelada: nota.cancelada,
      doAcervo,
    },
  };
};

/**
 * A NF-e do PDF, completada pelo acervo fiscal (o XML que o Connect já tem,
 * pela chave de acesso). Do XML enviado só falta saber se foi cancelada: o
 * cancelamento vem em outro arquivo, e quem o conhece é o acervo.
 */
async function completarNfePeloAcervo(tenantId: string, nota: NfeLida, doXml: boolean): Promise<{ nota: NfeLida; doAcervo: boolean }> {
  if (!nota.chave) return { nota, doAcervo: false };
  const doc = await getPrisma().fiscalDocument.findFirst({
    where: { tenantId, type: "NFE", accessKey: nota.chave },
    select: { amount: true, situation: true, issuerName: true, recipientName: true, recipientDocument: true },
  });
  if (!doc) return { nota, doAcervo: false };
  const cancelada = nota.cancelada || doc.situation === "CANCELADA";
  if (doXml) return { doAcervo: true, nota: { ...nota, cancelada } };
  return {
    doAcervo: true,
    nota: {
      ...nota,
      cancelada,
      valor: doc.amount !== null ? valorNoFormatoDaNota(Number(doc.amount)) : nota.valor,
      emitente: { ...nota.emitente, nome: doc.issuerName || nota.emitente.nome },
      destinatario: { nome: nomeSemDocumento(doc.recipientName) ?? nota.destinatario.nome, documento: doc.recipientDocument ?? nota.destinatario.documento },
    },
  };
}

async function empresaDaPasta(regra: RegraParaRodar): Promise<EmpresaDaPasta> {
  const pasta = await getPrisma().driveFolder.findFirst({
    where: { id: regra.folderId, tenantId: regra.tenantId },
    select: { company: { select: { name: true, displayName: true, cnpj: true, cpf: true, stateCode: true } } },
  });
  const e = pasta?.company;
  return e ? { nome: nomeExibicao(e), documento: e.cnpj ?? e.cpf, uf: e.stateCode } : null;
}

/** A NF-e de saída, do XML ou do PDF. */
const lerComoNfe: Leitor = async (regra, arquivo, bytes) => {
  const doXml = ehXml(arquivo.name, arquivo.mimeType);
  let lida: NfeLida;
  if (doXml) {
    const r = lerNfeDoXml(textoDoXml(bytes));
    if (!r.ok) return r;
    lida = r.nota;
  } else {
    const pdf = await paginasComTexto(bytes);
    if (!pdf.ok) return pdf;
    lida = lerDanfe(pdf.paginas[0] ?? []);
  }
  const { nota, doAcervo } = await completarNfePeloAcervo(regra.tenantId, lida, doXml);
  const empresa = await empresaDaPasta(regra);
  const faltas = motivoDasFaltas(faltasDaNfe(regra.padrao, nota), doXml ? "XML" : "PDF");
  return {
    ok: true,
    chave: chaveDaNfe(nota.chave, doXml ? "xml" : "pdf"),
    numero: nota.numero,
    emitente: nota.emitente,
    nomeDepois: montarNomeDaNfe(regra.padrao, nota, doXml ? ".xml" : ".pdf"),
    revisao: faltas || (ehNotaRecebida(nota, empresa?.documento ?? null) ? "É uma nota recebida: a empresa desta pasta é a destinatária. Esta regra é das notas de saída." : null),
    dados: {
      chaveDeAcesso: nota.chave,
      numero: nota.numero,
      emitente: nota.emitente.nome,
      emitenteDocumento: nota.emitente.documento,
      destinatario: nota.destinatario.nome,
      destinatarioDocumento: nota.destinatario.documento,
      valor: nota.valor,
      cancelada: nota.cancelada,
      doAcervo,
    },
  };
};

// ─── Organizar e converter ───────────────────────────────────────────────────

const lerDonoDoXml: Leitor = async (_regra, arquivo, bytes) => {
  const dono = donoDoXml(textoDoXml(bytes));
  if (!dono.ok) return dono;
  return {
    ok: true,
    chave: null,
    numero: null,
    nomeDepois: arquivo.name,
    destino: { apartirDe: "regra", pastas: [dono.documento, dono.mes] },
    revisao: null,
    dados: { documento: dono.documento, mes: dono.mes, tipo: dono.tipo },
  };
};

/** "nota.xml" + ".pdf" → "nota.pdf", nos 160 caracteres. */
function trocarExtensao(nome: string, fim: string): string {
  return `${nome.replace(/\.[A-Za-z0-9]{1,5}$/, "").slice(0, MAX_NOME_DO_ARQUIVO - fim.length).trim()}${fim}`;
}

const fazerPdfDoXml: Leitor = async (_regra, arquivo, bytes) => {
  const pdf = pdfDoXml(textoDoXml(bytes));
  if (!pdf.ok) return pdf;
  let desenho: Uint8Array;
  try {
    desenho = await pdf.desenhar();
  } catch (err) {
    console.error("[drive/regras] desenho do", pdf.documento, err instanceof Error ? err.message : "erro");
    return { ok: false, motivo: `Não deu para desenhar o ${pdf.documento} deste XML.` };
  }
  return {
    ok: true,
    chave: `pdf:${pdf.chave}`,
    numero: pdf.numero,
    nomeDepois: trocarExtensao(arquivo.name, ".pdf"),
    gerado: { bytes: desenho, seExistir: "pular" },
    revisao: null,
    dados: { documento: pdf.documento, chaveDeAcesso: pdf.chave, numero: pdf.numero, emitente: pdf.emitente },
  };
};

const fazerTxtDoDominio: Leitor = async (_regra, arquivo, bytes) => {
  try {
    const txt = txtDoDominio(bytes);
    return {
      ok: true,
      chave: null,
      numero: null,
      nomeDepois: trocarExtensao(arquivo.name, `__empresa_${txt.empresa}_${txt.mes}.txt`),
      gerado: { bytes: new TextEncoder().encode(txt.conteudo), seExistir: "numerar" },
      revisao: null,
      dados: { empresa: txt.empresa, mes: txt.mes, modelo: txt.modelo, lancamentos: txt.lancamentos },
    };
  } catch (err) {
    if (err instanceof PlanilhaRecusada) return { ok: false, motivo: err.message };
    throw err;
  }
};

/** O modelo do Omie escolhido na regra, ou o da pasta que começa com "MODELO". */
async function planilhaDaPasta(regra: RegraParaRodar, onde: { id: string } | { OR: { name: { startsWith: string } }[] }) {
  const achada = await getPrisma().driveFile.findFirst({
    where: { tenantId: regra.tenantId, folderId: regra.folderId, deletedAt: null, AND: [{ name: { endsWith: ".xlsx" } }, onde] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { storageKey: true },
  });
  if (!achada) return null;
  const { armazenamentoDoDrive } = await import("@/lib/drive/servidor");
  return armazenamentoDoDrive.lerAnexo(achada.storageKey);
}

const fazerPlanilhaDoOmie: Leitor = async (regra, arquivo, bytes) => {
  const pdf = await paginasComTexto(bytes);
  if (!pdf.ok) return pdf;
  const { opcoes } = regra;
  const modelo = await planilhaDaPasta(regra, opcoes.modeloId ? { id: opcoes.modeloId } : { OR: [{ name: { startsWith: "MODELO" } }] });
  if (!modelo) {
    return { ok: false, motivo: "Falta o modelo do Omie: ponha na pasta da regra a planilha de contas a receber do Omie, com o nome começando por MODELO." };
  }
  try {
    const faturas = lerFaturas(pdf.paginas.map(linhasComoPyMuPdf));
    const frota = await planilhaDaPasta(regra, { OR: [{ name: { startsWith: "PLACAS" } }, { name: { startsWith: "FROTA" } }] });
    const contas = contasDasFaturas(faturas, frota ? lerFrota(frota) : new Map());
    const pasta = opcoes.omieProjeto ? null : await getPrisma().driveFolder.findFirst({ where: { id: regra.folderId, tenantId: regra.tenantId }, select: { name: true } });
    const planilha = preencherModeloDoOmie(modelo, contas, { categoria: opcoes.omieCategoria, conta: opcoes.omieConta, projeto: opcoes.omieProjeto || (pasta?.name ?? "") });
    return {
      ok: true,
      chave: null,
      numero: null,
      nomeDepois: trocarExtensao(arquivo.name, "_OMIE.xlsx"),
      gerado: { bytes: planilha, seExistir: "numerar" },
      revisao: null,
      ...(frota ? {} : { aviso: "Sem a planilha da frota na pasta (nome começando por PLACAS ou FROTA), todos os departamentos saíram como AGREGADOS." }),
      dados: { faturas: faturas.length, linhas: contas.length, total: contas.reduce((s, c) => s + c.centavos, 0) },
    };
  } catch (err) {
    if (err instanceof FaturaRecusada || err instanceof ModeloRecusado) return { ok: false, motivo: err.message };
    throw err;
  }
};

// ─── Ler e tirar os dados ────────────────────────────────────────────────────

const lerNotaRecebida: Leitor = async (regra, arquivo, bytes) => {
  const pdf = await abrirPdf(bytes);
  if (!pdf.ok) return pdf;
  const [empresa, nfe] = await Promise.all([empresaDaPasta(regra), completarNfePeloAcervo(regra.tenantId, lerDanfe(pdf.paginas[0] ?? []), false)]);
  const nfse = lerNfse(pdf.paginas[0] ?? []);
  const texto = pdf.paginas.map(textoDaPagina).join("\n");
  let nota = regra.opcoes.lerTudo ? null : notaDaLeituraPronta(nfe.nota, nfse);
  if (!nota) {
    const r = await lerComIa({
      tenantId: regra.tenantId,
      folderId: regra.folderId,
      tetoCentavos: regra.opcoes.tetoIaCentavos,
      agente: AGENTE_DA_NOTA_RECEBIDA,
      sistema: pedidoDaNotaRecebida(empresa),
      nome: "nota_recebida",
      esquema: ESQUEMA_DA_NOTA_RECEBIDA,
      texto,
      arquivo: { nome: arquivo.name, bytes, paginas: pdf.paginas.length },
    });
    if (!r.ok) return r;
    nota = juntarComALeituraPronta(lerRespostaDaNota(r.valor), nfe.nota, nfse);
  }
  return {
    ok: true,
    chave: nota.documento && nota.numero ? `recebida:${nota.tipo}:${nota.documento}:${nota.numero}`.slice(0, 80) : null,
    numero: nota.numero,
    nomeDepois: nomeComPrefixo(regra.opcoes.prefixo, nomeDaNotaRecebida(nota)),
    revisao: problemaDaNotaRecebida(nota, empresa, texto),
    dados: { ...nota, cfop: cfopDoServico(nota, empresa) },
  };
};

const lerContrato: Leitor = async (regra, arquivo, bytes) => {
  const pdf = await abrirPdf(bytes);
  if (!pdf.ok) return pdf;
  const texto = pdf.paginas.map(textoDaPagina).join("\n");
  const r = await lerComIa({
    tenantId: regra.tenantId,
    folderId: regra.folderId,
    tetoCentavos: regra.opcoes.tetoIaCentavos,
    agente: AGENTE_DO_CONTRATO,
    sistema: PEDIDO_DO_CONTRATO,
    nome: "contrato",
    esquema: ESQUEMA_DO_CONTRATO,
    texto,
    arquivo: { nome: arquivo.name, bytes, paginas: pdf.paginas.length },
  });
  if (!r.ok) return r;
  const contrato = lerRespostaDoContrato(r.valor);
  return {
    ok: true,
    chave: null,
    numero: null,
    nomeDepois: nomeComPrefixo(regra.opcoes.prefixo, nomeDoContrato(contrato)),
    revisao: problemaDoContrato(contrato, texto),
    dados: contrato,
  };
};

const lerFolhaDePagamento: Leitor = async (regra, _arquivo, bytes) => {
  const pdf = await paginasComTexto(bytes);
  if (!pdf.ok) return pdf;
  // O texto como o n8n lia e, se ele não render, o da página em linhas: cada gerador de PDF escreve de um jeito.
  const [comoN8n, emLinhas] = [textoComoN8n(pdf.paginas), pdf.paginas.map(textoDaPagina).join("\n")].map(lerFolha);
  const folha = emLinhas.funcionarios.length > comoN8n.funcionarios.length ? emLinhas : comoN8n;
  const hoje = hojeIso(new Date()).split("-").reverse().join("-");
  const semFuncionario = folha.funcionarios.length === 0;
  return {
    ok: true,
    chave: null,
    numero: null,
    nomeDepois: nomeComPrefixo(regra.opcoes.prefixo, [folha.empresa, hoje, String(folha.funcionarios.length)]),
    revisao: semFuncionario
      ? "Não achei nenhum funcionário no PDF. A regra lê o espelho da folha do Domínio."
      : folha.empresa
        ? null
        : "Não achei o nome da empresa na folha.",
    dados: folha,
  };
};

const lerRpa: Leitor = async (regra, _arquivo, bytes) => {
  const pdf = await paginasComTexto(bytes);
  if (!pdf.ok) return pdf;
  const [comoN8n, emLinhas] = [textoComoN8n(pdf.paginas), pdf.paginas.map(textoDaPagina).join("\n")].map(lerRecibos);
  // O texto em linhas só vale se fechar a conta que o outro não fechou.
  const recibos = problemaDosRecibos(comoN8n) && !problemaDosRecibos(emLinhas) ? emLinhas : comoN8n;
  return {
    ok: true,
    chave: null,
    numero: null,
    nomeDepois: nomeComPrefixo(regra.opcoes.prefixo, nomeDosRecibos(recibos)),
    revisao: problemaDosRecibos(recibos),
    dados: { recibos },
  };
};

const LEITORES: Record<TipoDeRegra, Leitor> = {
  nfs: lerComoNfse,
  nfe: lerComoNfe,
  "xml-cnpj": lerDonoDoXml,
  danfe: fazerPdfDoXml,
  "dominio-txt": fazerTxtDoDominio,
  "fatura-omie": fazerPlanilhaDoOmie,
  "nota-recebida": lerNotaRecebida,
  contrato: lerContrato,
  folha: lerFolhaDePagamento,
  rpa: lerRpa,
};

// ─── A análise ───────────────────────────────────────────────────────────────

/**
 * Lê e decide, sem gravar nada: a fila e a prévia usam a mesma análise. O
 * duplicado só é conferido na fila (`execucaoId`), contra as execuções mais
 * antigas do mesmo escopo e do mesmo tipo de regra.
 */
export async function analisarArquivo(
  regra: RegraParaRodar,
  arquivo: ArquivoParaRodar,
  bytes: Uint8Array,
  duplicado?: { execucaoId: string; escopo: string; criadaEm: Date }
): Promise<Analise> {
  const prisma = getPrisma();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const vazio = { sha256, chaveDaNota: null, nomeDepois: null, destino: null, gerado: null, dados: null };
  if (!ehTipoDeRegra(regra.tipo)) return { ...vazio, situacao: "REVISAO", motivo: "Esta regra é de um tipo que não existe mais. Abra a regra e escolha outro." };
  const definicao = DEFINICAO_DO_TIPO[regra.tipo];

  const antesDesta = (d: NonNullable<typeof duplicado>) => ({
    tenantId: regra.tenantId,
    escopo: d.escopo,
    id: { not: d.execucaoId },
    fileId: { not: arquivo.id },
    arquivo: { deletedAt: null },
    // O mesmo XML pode passar por duas regras (guardar numa, virar PDF na outra) sem ser repetido.
    regra: { tipo: regra.tipo },
    OR: [{ createdAt: { lt: d.criadaEm } }, { createdAt: d.criadaEm, id: { lt: d.execucaoId } }],
  });

  if (duplicado) {
    const igual = await prisma.driveRuleRun.findFirst({
      where: { ...antesDesta(duplicado), sha256 },
      select: { arquivo: { select: { name: true } } },
    });
    if (igual) return { ...vazio, situacao: "DUPLICADO", motivo: `O mesmo arquivo já chegou antes: “${igual.arquivo.name}”.` };
  }

  const lido = await LEITORES[regra.tipo](regra, arquivo, bytes);
  if (!lido.ok) return { ...vazio, situacao: "REVISAO", motivo: lido.motivo };
  const { chave, dados, nomeDepois, emitente } = lido;
  const ateAqui = { ...vazio, chaveDaNota: chave, dados };

  if (duplicado && chave) {
    const mesma = await prisma.driveRuleRun.findFirst({
      where: { ...antesDesta(duplicado), chaveDaNota: chave },
      select: { arquivo: { select: { name: true } } },
    });
    if (mesma) {
      return { ...ateAqui, situacao: "DUPLICADO", motivo: `A mesma nota (nº ${lido.numero}, do mesmo ${definicao.emitente}) já chegou antes: “${mesma.arquivo.name}”.` };
    }
  }

  if (lido.revisao || !nomeDepois) return { ...ateAqui, situacao: "REVISAO", motivo: lido.revisao || "Não deu para montar o nome pelo padrão." };

  let destino = lido.destino ?? (regra.opcoes.subpasta ? ({ apartirDe: "chegada", pastas: [regra.opcoes.subpasta] } as const) : null);
  if (regra.moverParaPrestador && definicao.ajustes.moverParaEmpresa) {
    const doc = lerDocumentoFiscal(emitente?.documento ?? null);
    const empresa = doc
      ? await prisma.company.findFirst({ where: { tenantId: regra.tenantId, ...filtroDeCasamento(doc) }, select: { id: true, name: true, displayName: true } })
      : null;
    if (!empresa) {
      return {
        ...ateAqui,
        nomeDepois,
        situacao: "REVISAO",
        motivo: `O ${definicao.emitente}${emitente?.nome ? ` (${emitente.nome})` : ""} não está cadastrado no Connect pelo ${doc?.tipo ?? "CNPJ"} ${emitente?.documento ?? "lido"}.`,
      };
    }
    destino = { apartirDe: "regra", pastas: [nomeDaPastaDoPrestador(nomeExibicao(empresa))] };
  }
  return { ...ateAqui, nomeDepois, destino: destino && { ...destino, pastas: [...destino.pastas] }, gerado: lido.gerado ?? null, situacao: "FEITO", motivo: lido.aviso ?? null };
}
