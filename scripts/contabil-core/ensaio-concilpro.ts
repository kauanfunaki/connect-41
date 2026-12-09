// Ensaio do ConcilPro, a conciliação do Razão de fornecedores (Bloco D, Fase D3b, 30/11/2026), num banco LOCAL.
//
// Cadastra duas empresas inventadas (CNPJ começando com 9) e percorre, pelos serviços do servidor:
// - o envio do Razão em planilha (montada aqui, no layout do sistema contábil, com cinco fornecedores
//   inventados: nota paga e outra parcial, pagamento antes da compra, pagamento maior que as compras, conta sem
//   movimento e total declarado que não fecha) e o processamento em segundo plano até CONCLUIDO;
// - os fornecedores, o resumo, o detalhe, a conciliação FIFO, as divergências e as quatro exportações;
// - o arquivo em disco igual ao enviado; o mesmo arquivo de novo (recusado);
// - o PDF fictício lido pelas colunas; o PDF que só a IA leria, com a IA desligada (CONCLUIDO sem
//   fornecedores, com o diagnóstico) e reenviado (reprocessa); o ZIP que não é planilha (ERRO com a frase) e
//   reenviado (reprocessa);
// - o processamento em andamento reenviado (não reprocessa), o que passou do prazo (aparece como ERRO e o
//   reenvio reprocessa) e o resultado de uma tentativa vencida (descartado);
// - o isolamento entre escritórios e empresas, o CHECK do status e a unicidade (empresa, hash).
// No fim, a exclusão da empresa apaga as tabelas e os arquivos em disco. Nenhum dado real.
//
//   node scripts/local/com-banco-local.mjs npx tsx --require ./scripts/contabil-core/sem-server-only.cjs scripts/contabil-core/ensaio-concilpro.ts
import { existsSync, readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import ExcelJS from "exceljs";
import { getPrisma } from "../../src/lib/prisma";
import { proximoNumero } from "../../src/lib/enderecoCurtoNumeracao";
import { ligarEmpresa } from "../../src/lib/contabil-core/servidor/cadastros";
import { definirIaParaDocumentos, iaLiberadaParaDocumentos } from "../../src/lib/contabil-core/servidor/notas";
import {
  conciliacaoFifo,
  enviarArquivo,
  exportarExcel,
  exportarLancamentos,
  fornecedorDetalhado,
  listarArquivos,
  listarDivergencias,
  listarFornecedores,
  processarArquivo,
  resumoDoArquivo,
  statusDoArquivo,
} from "../../src/lib/contabil-core/servidor/concilpro";
import { lerArquivo } from "../../src/lib/contabil-core/servidor/originaisConcilpro";
import { PLANO_DA_EMPRESA, arquivosDaEmpresa } from "../../src/lib/exclusao/empresa";
import { apagarArquivos } from "../../src/lib/exclusao/arquivos";
import { executarPlano } from "../../src/lib/exclusao/comum";

const prisma = getPrisma();
let falhas = 0;
let conferencias = 0;
function confere(nome: string, ok: boolean, detalhe?: unknown) {
  conferencias++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}${ok || detalhe === undefined ? "" : ` → ${JSON.stringify(detalhe).slice(0, 1500)}`}`);
  if (!ok) falhas++;
}
function valor<T>(r: { ok: true; valor: T } | { ok: false; erro: string }): T {
  if (!r.ok) throw new Error(r.erro);
  return r.valor;
}

/** CNPJ fictício (começa com 9) com os verificadores certos. */
function cnpj(base12: string): string {
  const dv = (d: string, pesos: number[]) => {
    const resto = [...d].reduce((s, c, i) => s + Number(c) * pesos[i], 0) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  let d = base12 + dv(base12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  d += dv(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}
const CNPJ = cnpj("952741630001");
const OUTRO_CNPJ = cnpj("963074180001");

const GABARITO_D3A = path.join(process.cwd(), "src", "lib", "contabil-core", "concilpro", "gabarito");
const PDF_PELAS_COLUNAS = "concilpro-dd0029d0e10f.pdf";
const PDF_SO_COM_IA = "concilpro-020be09c72c8.pdf";

// O layout do relatório: Data | Lote | Histórico | … | Cta.C.Part. | Débito | Crédito | … | Saldo.
const CABECALHO = ["Data", "Lote", "Histórico", "", "", "", "", "Cta.C.Part.", "Débito", "Crédito", "", "", "Saldo-Exercício"];
type Campos = { data?: Date; lote?: number; historico?: string; cta?: number; debito?: number; credito?: number; saldo?: number };
function linha(c: Campos): (string | number | Date)[] {
  const s: (string | number | Date)[] = Array(13).fill("");
  const pos: [keyof Campos, number][] = [["data", 0], ["lote", 1], ["historico", 2], ["cta", 7], ["debito", 8], ["credito", 9], ["saldo", 12]];
  for (const [k, i] of pos) if (c[k] !== undefined) s[i] = c[k] as string | number | Date;
  return s;
}
const d = (dia: number) => new Date(Date.UTC(2026, 2, dia));

async function razaoXlsx(marca: string): Promise<Uint8Array> {
  const blocos: [number, string, string, (string | number | Date)[][], [number, number]][] = [
    [9101, "2.1.3.01.0101", "FORNECEDOR ALFA INVENTADO LTDA", [
      linha({ data: d(1), lote: 11, historico: "COMPRAS CONFORME NF. Nº 1001", cta: 609, credito: 1000, saldo: -1000 }),
      linha({ data: d(5), lote: 12, historico: "COMPRAS CONFORME NF. Nº 1002", cta: 609, credito: 500, saldo: -1500 }),
      linha({ data: d(10), lote: 13, historico: "VLR REF PGTO FORNECEDOR ALFA", cta: 1740, debito: 1200, saldo: -300 }),
    ], [1200, 1500]],
    [9102, "2.1.3.01.0102", "BETA SERVICOS FICTICIOS LTDA", [
      linha({ data: d(2), lote: 21, historico: "VLR REF PGTO ANTECIPADO BETA", cta: 1740, debito: 300, saldo: 300 }),
      linha({ data: d(4), lote: 22, historico: "COMPRAS CONFORME NF. Nº 2001", cta: 609, credito: 300, saldo: 0 }),
    ], [300, 300]],
    [9103, "2.1.3.01.0103", "GAMA COMERCIO INVENTADO EIRELI", [
      linha({ data: d(3), lote: 31, historico: "COMPRAS CONFORME NF. Nº 3001", cta: 609, credito: 200, saldo: -200 }),
      linha({ data: d(8), lote: 32, historico: "VLR REF PGTO GAMA", cta: 1740, debito: 500, saldo: 300 }),
    ], [500, 200]],
    [9104, "2.1.3.01.0104", "DELTA TRANSPORTES FICTICIOS SA", [], [0, 0]],
    [9105, "2.1.3.01.0105", "EPSILON PECAS INVENTADAS LTDA", [
      linha({ data: d(6), lote: 51, historico: "COMPRAS CONFORME NF. Nº 5001", cta: 609, credito: 100, saldo: -100 }),
    ], [0, 150]],
  ];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Razão");
  ws.addRow(["Empresa:", "", `EMPRESA DO ENSAIO DO CONCILPRO ${marca}`, "", "", "", "", "", "", "", "", "Folha:", "", 1]);
  ws.addRow(["C.N.P.J.:", "", CNPJ]);
  ws.addRow(["Período:", "", "01/03/2026 - 31/03/2026"]);
  ws.addRow([]);
  ws.addRow(["RAZÃO"]);
  ws.addRow([]);
  ws.addRow(CABECALHO);
  for (const [codigo, conta, nome, linhas, [deb, cred]] of blocos) {
    ws.addRow(["Conta:", codigo, conta, "", "", nome]);
    ws.addRow(linha({ historico: "SALDO ANTERIOR", saldo: 0 }));
    for (const l of linhas) ws.addRow(l);
    ws.addRow(["", "", "", "", "Total da conta:", "", "", "", deb, cred]);
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

async function zipQueNaoEPlanilha(): Promise<Uint8Array> {
  // Um ZIP mínimo, vazio (só o registro final): não é pasta de trabalho.
  return new Uint8Array([0x50, 0x4b, 0x05, 0x06, ...Array(18).fill(0)]);
}

async function erroDe(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "";
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

async function main() {
  const tenant = await prisma.tenant.findFirstOrThrow({ select: { id: true } });
  const user = await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id }, select: { id: true } });
  const tenantId = tenant.id;
  const iaAntes = await iaLiberadaParaDocumentos(tenantId);
  await definirIaParaDocumentos(tenantId, false);
  const company = await prisma.company.create({
    data: { tenantId, number: await proximoNumero(prisma, "empresa", tenantId), name: "Empresa Ensaio ConcilPro LTDA", cnpj: CNPJ } as never,
    select: { id: true },
  });
  const outraCompany = await prisma.company.create({
    data: { tenantId, number: await proximoNumero(prisma, "empresa", tenantId), name: "Outra Empresa Ensaio ConcilPro LTDA", cnpj: OUTRO_CNPJ } as never,
    select: { id: true },
  });
  const empresasDoCore: string[] = [];
  const chavesGravadas: string[] = [];
  try {
    const empresaId = valor(await ligarEmpresa(tenantId, company.id, "simples_nacional")).id;
    const outraEmpresaId = valor(await ligarEmpresa(tenantId, outraCompany.id, "simples_nacional")).id;
    empresasDoCore.push(empresaId, outraEmpresaId);
    const c = { tenantId, empresaId, userId: user.id };
    const chaveDe = async (id: string) => (await prisma.coreConcilproArquivo.findUniqueOrThrow({ where: { id }, select: { storageKey: true } })).storageKey!;

    // ─── A planilha ───────────────────────────────────────────────────────
    const xlsx = await razaoXlsx(randomUUID());
    const envio = valor(await enviarArquivo(c, xlsx, "razao-fornecedores.xlsx"));
    confere("o envio responde na hora, PROCESSANDO, e pede o processamento", envio.resposta.status === "PROCESSANDO" && envio.processar && envio.auditoria?.acao === "contabil.core.concilpro.arquivo.enviado", envio);
    const planilhaId = envio.resposta.arquivoId;
    chavesGravadas.push(await chaveDe(planilhaId));
    confere("antes de processar, o status é PROCESSANDO", valor(await statusDoArquivo(c, planilhaId)).status === "PROCESSANDO");
    const emDisco = await lerArquivo(tenantId, await chaveDe(planilhaId));
    confere("o arquivo em disco é o enviado (SHA-256)", !!emDisco && createHash("sha256").update(emDisco).digest("hex") === createHash("sha256").update(xlsx).digest("hex"));
    const emAndamento = valor(await enviarArquivo(c, xlsx, "de-novo.xlsx"));
    confere("o mesmo arquivo em processamento não reprocessa (no original, reprocessava em paralelo)", !emAndamento.processar && emAndamento.resposta.message === "Arquivo já está sendo processado." && emAndamento.resposta.arquivoId === planilhaId, emAndamento);
    await processarArquivo(planilhaId, user.id);
    const st = valor(await statusDoArquivo(c, planilhaId));
    confere("processado: CONCLUIDO, 5 fornecedores e 8 lançamentos, sem diagnóstico (planilha)", st.status === "CONCLUIDO" && st.totalFornecedores === 5 && st.totalLancamentos === 8 && st.diagnostico === null, st);
    const forn = valor(await listarFornecedores(c, { arquivoId: planilhaId, skip: 0, limit: 500 }));
    const porCodigo = Object.fromEntries(forn.map((f) => [f.codigoConta, f]));
    confere("pelo valor a pagar: ALFA (300,00) primeiro", forn[0].codigoConta === "9101" && forn[0].valorAPagar === "300.00", forn.map((f) => [f.codigoConta, f.valorAPagar]));
    confere(
      "os status: EM_ABERTO, QUITADO, ADIANTADO, SEM_MOVIMENTO e EM_ABERTO",
      ["9101", "9102", "9103", "9104", "9105"].map((k) => porCodigo[k].statusPagamento).join(",") === "EM_ABERTO,QUITADO,ADIANTADO,SEM_MOVIMENTO,EM_ABERTO",
      forn,
    );
    confere("a nota paga e a parcial: 1 pendente, 1 parcial", porCodigo["9101"].qtdNfsPendentes === 1 && porCodigo["9101"].qtdNfsParciais === 1);
    confere("o adiantamento abate a compra seguinte: 0 pendentes", porCodigo["9102"].qtdNfsPendentes === 0);
    confere("a divergência entre o total declarado e os lançamentos", porCodigo["9105"].divergenciaCalculo === true && porCodigo["9101"].divergenciaCalculo === false);
    // 09/12/2026: o último fornecedor do arquivo também é conciliado (o original o deixava com 0 pendentes).
    confere("o último fornecedor do arquivo é conciliado: a NF 5001 sem pagamento fica pendente", porCodigo["9105"].qtdNfsPendentes === 1);
    const soAberto = valor(await listarFornecedores(c, { arquivoId: planilhaId, status: "EM_ABERTO", skip: 0, limit: 500 }));
    confere("o filtro de status", soAberto.length === 2 && soAberto.every((f) => f.statusPagamento === "EM_ABERTO"));
    confere("skip e limit", valor(await listarFornecedores(c, { arquivoId: planilhaId, skip: 1, limit: 2 })).map((f) => f.id).join() === forn.slice(1, 3).map((f) => f.id).join());
    const resumo = valor(await resumoDoArquivo(c, planilhaId));
    confere(
      "o resumo: contagens e o total a pagar (os adiantamentos descontam)",
      resumo.estatisticas.totalFornecedores === 5 && resumo.estatisticas.fornecedoresQuitados === 1 && resumo.estatisticas.fornecedoresEmAberto === 2 && resumo.estatisticas.fornecedoresComDivergencia === 1 && resumo.estatisticas.valorTotalAPagar === "100.00",
      resumo,
    );
    const alfa = valor(await fornecedorDetalhado(c, porCodigo["9101"].id));
    confere("o detalhe: a compra parcial pendente e os 3 lançamentos pela data", alfa.comprasPendentes.length === 1 && alfa.comprasPendentes[0].valorSaldo === "300.00" && alfa.comprasPendentes[0].statusPagamento === "PARCIAL" && alfa.todosLancamentos.length === 3, alfa);
    const fifo = valor(await conciliacaoFifo(c, porCodigo["9101"].id));
    confere(
      "a conciliação FIFO: a 1001 paga em 10/03, a 1002 com 200,00 pagos",
      fifo.conciliacao.length === 2 && fifo.conciliacao[0].status === "PAGO" && fifo.conciliacao[0].dataPagamento === "2026-03-10" && fifo.conciliacao[1].valorPago === "200.00" && fifo.conciliacao[1].pagamentos[0].saldoRestante === "300.00",
      fifo,
    );
    confere("divergências: nenhuma (o original não grava)", valor(await listarDivergencias(c, planilhaId)).length === 0);
    const ex = valor(await exportarExcel(c, planilhaId, "em_aberto"));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(ex.bytes as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    confere("a planilha em aberto: folha, 2 linhas, cabeçalho azul com texto branco e largura 22", ws.name === "Conciliação Fornecedores" && ws.rowCount === 3 && (ws.getCell("A1").fill as ExcelJS.FillPattern).fgColor?.argb === "FF4472C4" && ws.getColumn(1).width === 22);
    const txt = new TextDecoder().decode(valor(await exportarLancamentos(c, planilhaId, "txt")).bytes);
    const linhasTxt = txt.replace(/^﻿/, "").split("\r\n").filter(Boolean);
    confere(
      "o TXT de importação: 8 lançamentos pela data, a compra com a conta do fornecedor a crédito, o pagamento a débito, o valor brasileiro",
      linhasTxt.length === 8 && linhasTxt[0].startsWith("01/03/2026;609;9101;1000;;COMPRAS") && linhasTxt[7].startsWith("10/03/2026;9101;1740;1200;"),
      linhasTxt,
    );
    const csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(valor(await exportarLancamentos(c, planilhaId, "csv")).bytes);
    confere("o CSV de importação tem o BOM, o cabeçalho e 8 linhas", csv.startsWith("﻿Data,Cód. Conta Debito") && csv.trim().split("\r\n").length === 9);
    const xl = valor(await exportarLancamentos(c, planilhaId, "xlsx"));
    confere("o XLSX de importação sai com o nome do arquivo", xl.nome === `lancamentos_importacao_${planilhaId}.xlsx` && xl.bytes[0] === 0x50);
    const repetido = await enviarArquivo(c, xlsx, "de-novo.xlsx");
    confere("o mesmo arquivo concluído é recusado com a frase do original", !repetido.ok && repetido.codigo === "JA_IMPORTADO" && repetido.erro === "Arquivo já foi importado anteriormente", repetido);

    // ─── Os PDFs ──────────────────────────────────────────────────────────
    const pdf1 = new Uint8Array(readFileSync(path.join(GABARITO_D3A, PDF_PELAS_COLUNAS)));
    const e1 = valor(await enviarArquivo(c, pdf1, "razao.pdf"));
    chavesGravadas.push(await chaveDe(e1.resposta.arquivoId));
    await processarArquivo(e1.resposta.arquivoId, user.id);
    const s1 = valor(await statusDoArquivo(c, e1.resposta.arquivoId));
    confere("o PDF fictício lido pelas colunas: 3 blocos sem IA, 2 fornecedores (a conta que atravessa a página é consolidada), 5 lançamentos", s1.status === "CONCLUIDO" && s1.totalFornecedores === 2 && s1.totalLancamentos === 5 && s1.diagnostico?.deterministicos === 3 && s1.diagnostico.descartados === 0, s1);
    const pdf2 = new Uint8Array(readFileSync(path.join(GABARITO_D3A, PDF_SO_COM_IA)));
    const e2 = valor(await enviarArquivo(c, pdf2, "so-com-ia.pdf"));
    chavesGravadas.push(await chaveDe(e2.resposta.arquivoId));
    await processarArquivo(e2.resposta.arquivoId, user.id);
    const s2 = valor(await statusDoArquivo(c, e2.resposta.arquivoId));
    confere(
      "o PDF que só a IA leria, com a IA desligada: CONCLUIDO sem fornecedores, com a frase de onde ligar",
      s2.status === "CONCLUIDO" && s2.totalFornecedores === 0 && (s2.diagnostico?.descartados ?? 0) > 0 && (s2.diagnostico?.iaIndisponivel ?? "").includes("Leitura de documentos por IA"),
      s2,
    );
    const r2 = valor(await enviarArquivo(c, pdf2, "so-com-ia.pdf"));
    confere("reenviado (CONCLUIDO sem fornecedores): reprocessa na mesma linha", r2.processar && r2.resposta.arquivoId === e2.resposta.arquivoId && r2.auditoria?.acao === "contabil.core.concilpro.arquivo.reprocessado", r2);
    await processarArquivo(e2.resposta.arquivoId, user.id);

    // ─── O ZIP e o ERRO ───────────────────────────────────────────────────
    const zip = await zipQueNaoEPlanilha();
    const e3 = valor(await enviarArquivo(c, zip, "arquivo.zip"));
    chavesGravadas.push(await chaveDe(e3.resposta.arquivoId));
    await processarArquivo(e3.resposta.arquivoId, user.id);
    const s3 = valor(await statusDoArquivo(c, e3.resposta.arquivoId));
    confere("o ZIP que não é planilha: ERRO, com a recusa do leitor", s3.status === "ERRO" && (s3.mensagemErro ?? "").startsWith("Formato 'ZIP' não suportado"), s3);
    const r3 = valor(await enviarArquivo(c, zip, "arquivo.zip"));
    confere("o ERRO reenviado reprocessa", r3.processar && r3.resposta.arquivoId === e3.resposta.arquivoId);
    // A tentativa vencida: a linha muda (outro reenvio, por exemplo) e o resultado antigo é descartado.
    await prisma.coreConcilproArquivo.update({ where: { id: e3.resposta.arquivoId }, data: { updatedAt: new Date(Date.now() + 5_000) } });
    const antes = await prisma.coreConcilproArquivo.findUniqueOrThrow({ where: { id: e3.resposta.arquivoId }, select: { updatedAt: true } });
    const tentativaVelha = new Date(antes.updatedAt.getTime() - 5_000);
    const n = await prisma.coreConcilproArquivo.updateMany({ where: { id: e3.resposta.arquivoId, status: "PROCESSANDO", updatedAt: tentativaVelha }, data: { status: "ERRO" } });
    confere("a gravação condicionada à tentativa não toca a linha de outra tentativa", n.count === 0);

    // ─── O processamento que passou do prazo ──────────────────────────────
    await prisma.coreConcilproArquivo.update({ where: { id: e3.resposta.arquivoId }, data: { updatedAt: new Date(Date.now() - 2 * 3600_000) } });
    const preso = valor(await statusDoArquivo(c, e3.resposta.arquivoId));
    confere("o PROCESSANDO preso há mais que o prazo aparece como ERRO, com a frase do original", preso.status === "ERRO" && (preso.mensagemErro ?? "").startsWith("Processamento interrompido"), preso);
    const lista = valor(await listarArquivos(c));
    confere("a lista também o mostra como ERRO, e traz os 4 arquivos, o mais novo primeiro", lista.length === 4 && lista.find((a) => a.id === e3.resposta.arquivoId)?.status === "ERRO" && lista[lista.length - 1].id === planilhaId, lista);
    const r4 = valor(await enviarArquivo(c, zip, "arquivo.zip"));
    confere("o preso reenviado reprocessa", r4.processar && r4.resposta.message.startsWith("Reprocessamento"));
    await processarArquivo(e3.resposta.arquivoId, user.id);

    // ─── Isolamento ───────────────────────────────────────────────────────
    const outra = { tenantId, empresaId: outraEmpresaId };
    const deFora = { tenantId: randomUUID(), empresaId };
    confere("outra empresa não vê os arquivos", valor(await listarArquivos(outra)).length === 0);
    confere("outra empresa não acha o arquivo nem o fornecedor", !(await statusDoArquivo(outra, planilhaId)).ok && !(await fornecedorDetalhado(outra, porCodigo["9101"].id)).ok && !(await exportarExcel(outra, planilhaId, "completo")).ok);
    confere("outra empresa: fornecedores do arquivo alheio é lista vazia (como no original)", valor(await listarFornecedores(outra, { arquivoId: planilhaId, skip: 0, limit: 500 })).length === 0);
    const r5 = await listarArquivos(deFora);
    confere("outro escritório: empresa não encontrada", !r5.ok && r5.erro.includes("Empresa não encontrada"), r5);
    confere("outro escritório não acha o fornecedor", !(await conciliacaoFifo(deFora, porCodigo["9101"].id)).ok);
    const naOutra = valor(await enviarArquivo({ tenantId, empresaId: outraEmpresaId, userId: user.id }, xlsx, "razao.xlsx"));
    confere("o mesmo arquivo em outra empresa entra (a unicidade é por empresa)", naOutra.processar && naOutra.resposta.arquivoId !== planilhaId);
    chavesGravadas.push(await chaveDe(naOutra.resposta.arquivoId));

    // ─── As travas do banco ───────────────────────────────────────────────
    confere(
      "o CHECK recusa status desconhecido",
      (await erroDe(prisma.coreConcilproArquivo.create({ data: { tenantId, empresaId, nomeArquivo: "x", hashArquivo: "f".repeat(64), status: "CANCELADO" } }))).includes("ck_core_concilpro_arquivo_status"),
    );
    confere(
      "(empresa, hash) é único",
      (await erroDe(prisma.coreConcilproArquivo.create({ data: { tenantId, empresaId, nomeArquivo: "x", hashArquivo: createHash("sha256").update(xlsx).digest("hex") } }))).includes("Unique constraint"),
    );
  } finally {
    const contar = () =>
      Promise.all([
        prisma.coreConcilproArquivo.count({ where: { empresaId: { in: empresasDoCore } } }),
        prisma.coreConcilproFornecedor.count({ where: { empresaId: { in: empresasDoCore } } }),
        prisma.coreConcilproLancamento.count({ where: { empresaId: { in: empresasDoCore } } }),
      ]).then((ns) => ns.reduce((a, b) => a + b, 0));
    const antes = await contar();
    let arquivos;
    const mexido = await prisma.$transaction(
      async (tx) => {
        arquivos = await arquivosDaEmpresa(tx as never, { tenantId, id: company.id }, null);
        const outros = await arquivosDaEmpresa(tx as never, { tenantId, id: outraCompany.id }, null);
        (arquivos.storage["contabil-core/concilpro"] ??= []).push(...(outros.storage["contabil-core/concilpro"] ?? []));
        const m = await executarPlano(tx as never, PLANO_DA_EMPRESA, { tenantId, id: company.id });
        await executarPlano(tx as never, PLANO_DA_EMPRESA, { tenantId, id: outraCompany.id });
        return m;
      },
      { timeout: 60_000 },
    );
    const listados = arquivos!.storage["contabil-core/concilpro"] ?? [];
    const naoApagados = await apagarArquivos(arquivos!);
    confere(
      "a exclusão da empresa apaga as tabelas do ConcilPro, sem esbarrar em chave",
      antes > 0 && (mexido.CoreConcilproArquivo ?? 0) === 4 && (mexido.CoreConcilproFornecedor ?? 0) === 7 && (mexido.CoreConcilproLancamento ?? 0) === 13 && (mexido.CoreEmpresa ?? 0) === 1,
      { mexido, antes },
    );
    confere("nada do ConcilPro ficou para trás", (await contar()) === 0);
    confere(
      "os arquivos em disco saem depois do commit",
      naoApagados === 0 && chavesGravadas.length === 5 && chavesGravadas.every((k) => listados.includes(k)) && chavesGravadas.every((k) => !existsSync(path.join(process.cwd(), "storage", "contabil-core", "concilpro", k))),
      { listados: listados.length, chavesGravadas: chavesGravadas.length, naoApagados },
    );
    await prisma.company.deleteMany({ where: { id: { in: [company.id, outraCompany.id] } } }).catch(() => undefined);
    await definirIaParaDocumentos(tenantId, iaAntes);
  }
  console.log(falhas ? `\n${falhas} falha(s) em ${conferencias} conferências` : `\ntudo certo: ${conferencias} conferências`);
  process.exitCode = falhas ? 1 : 0;
}

main().finally(() => prisma.$disconnect());
