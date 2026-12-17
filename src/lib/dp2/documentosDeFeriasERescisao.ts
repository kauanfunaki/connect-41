// Os documentos das férias e da rescisão gravadas (17/12/2026, FUN-1276 e
// FUN-1277): lê o registro, monta os dados e chama o PDF. A mesma função serve
// ao download (/api/dp2/ferias e /api/dp2/rescisoes) e ao "Guardar nos
// Arquivos" (pasta Departamento Pessoal da empresa), como documentosServidor.ts.
// A permissão, a empresa em foco e o salário restrito são de quem chama.

import { nomeExibicao } from "@/lib/companyName";
import { guardarArquivo } from "@/lib/drive/servidor";
import { formatCpf, formatDocumento } from "@/lib/format";
import { getPrisma } from "@/lib/prisma";
import { diasDeAvisoPrevio } from "@/lib/rescisao/avos";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";
import { pastaDoModeloDaEmpresa } from "@/lib/serpro/situacaoFiscal";
import { endereco, type DocumentoGerado } from "./documentosServidor";
import { GRAUS_DE_INSTRUCAO, lerDadosEsocial } from "./esocial/cadastro";
import { MOTIVO_DO_DESLIGAMENTO } from "./esocial/naoPeriodicos";
import type { LinhaDoRecibo } from "./ferias";
import { faltasDasFerias, pdfDoAvisoDeFerias, pdfDoReciboDeFerias, type DadosDasFerias } from "./feriasDocumentos";
import { adicionaisFixos, salarioMensalCheio, type ItemDoHolerite } from "./mensal";
import {
  faltasDaRescisao,
  mesesTrabalhados,
  pdfDoAvisoPrevio,
  pdfDoSeguroDesemprego,
  pdfDoTrct,
  recusaDoAvisoPrevio,
  recusaDoSeguro,
  linhasDoSeguro,
  type DadosDaRescisao,
  type DadosDoSeguro,
} from "./rescisaoDocumentos";
import { configDaEmpresa, tabelasDoEscritorio, vinculoDoMotor } from "./servidor";
import { competenciaDe, tabelasDaCompetencia } from "./tabelas";
import { CAUSA_DO_AFASTAMENTO, categoriaNoTrct, type LinhaParaOTrct } from "./trct";

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const r2 = (n: number) => Math.round(n * 100) / 100;

export type DocumentoDasFerias = "AVISO" | "RECIBO";
export const DOCUMENTOS_DAS_FERIAS: Record<DocumentoDasFerias, string> = { AVISO: "Aviso de ferias", RECIBO: "Recibo de ferias" };
export const lerDocumentoDasFerias = (v: string | null): DocumentoDasFerias | null => (v === "AVISO" || v === "RECIBO" ? v : null);

export type DocumentoDaRescisao = "TRCT" | "AVISO_PREVIO" | "SEGURO";
export const DOCUMENTOS_DA_RESCISAO: Record<DocumentoDaRescisao, string> = { TRCT: "TRCT e termo de quitacao", AVISO_PREVIO: "Aviso previo", SEGURO: "Dados do seguro-desemprego" };
export const lerDocumentoDaRescisao = (v: string | null): DocumentoDaRescisao | null => (v === "TRCT" || v === "AVISO_PREVIO" || v === "SEGURO" ? v : null);

const NAO_ACHOU = (o: string): DocumentoGerado => ({ ok: false, erro: `${o} não encontrada.`, status: 404 });

/** A pessoa e a empresa do registro, com o que os documentos usam. */
async function pessoaEEmpresa(tenantId: string, personId: string, companyId: string) {
  const prisma = getPrisma();
  const [pessoa, empresa] = await Promise.all([
    prisma.person.findFirst({ where: { id: personId, tenantId }, include: { cargo: { select: { name: true } }, dp2Vinculo: true } }),
    prisma.company.findFirst({ where: { id: companyId, tenantId } }),
  ]);
  return pessoa && empresa ? { pessoa, empresa } : null;
}

const ctpsDe = (p: { ctps: string | null; ctpsSerie: string | null }) => (p.ctps ? `${p.ctps}${p.ctpsSerie ? ` série ${p.ctpsSerie}` : ""}` : null);

export async function documentoDasFerias(tenantId: string, feriasId: string, tipo: DocumentoDasFerias): Promise<DocumentoGerado> {
  const f = await getPrisma().dp2Ferias.findFirst({ where: { id: feriasId, tenantId } });
  if (!f) return { ok: false, erro: "Férias não encontradas.", status: 404 };
  const achou = await pessoaEEmpresa(tenantId, f.personId, f.companyId);
  if (!achou) return NAO_ACHOU("Pessoa ou empresa destas férias");
  const { pessoa: p, empresa } = achou;
  const linhas = (f.recibo as { linhas?: LinhaDoRecibo[] } | null)?.linhas;
  const d: DadosDasFerias = {
    empresa: empresa.name || nomeExibicao(empresa),
    documentoDaEmpresa: formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null,
    enderecoDaEmpresa: endereco(empresa),
    cidade: empresa.city,
    colaborador: p.name,
    cpf: p.cpf ? formatCpf(p.cpf) : null,
    ctps: ctpsDe(p),
    matricula: p.dp2Vinculo?.matricula ?? null,
    cargo: p.cargo?.name ?? null,
    admissao: dia(p.admissionDate),
    aquisitivoInicio: dia(f.aquisitivoInicio)!,
    aquisitivoFim: dia(f.aquisitivoFim)!,
    inicio: dia(f.inicioGozo)!,
    dias: f.diasGozo,
    abono: f.diasAbono,
    coletiva: f.coletiva,
    dataAviso: dia(f.dataAviso),
    dataPagamento: dia(f.dataPagamento)!,
    remuneracao: Number(f.remuneracao),
    linhas: Array.isArray(linhas) ? linhas : [],
    liquido: Number(f.liquido),
  };
  if (tipo === "RECIBO" && d.linhas.length === 0) return { ok: false, erro: "O recibo destas férias não guardou as linhas: exclua e grave as férias de novo para emitir o recibo.", status: 400 };
  const pdf = tipo === "AVISO" ? await pdfDoAvisoDeFerias(d) : await pdfDoReciboDeFerias(d);
  return { ok: true, pdf, nome: `${DOCUMENTOS_DAS_FERIAS[tipo]} ${d.inicio.split("-").reverse().join("-")} ${p.name}.pdf`, companyId: f.companyId, faltas: faltasDasFerias(tipo, d) };
}

/** Os proventos com INSS de uma folha mensal: a remuneração do mês. */
const remuneracaoDa = (itens: unknown) => r2(((itens as ItemDoHolerite[] | null) ?? []).filter((i) => i.incideInss).reduce((s, i) => s + (i.tipo === "PROVENTO" ? i.valor : i.tipo === "DESCONTO" ? -i.valor : 0), 0));

/** A rescisão gravada com a pessoa e a empresa, e as folhas dos seis meses anteriores. */
async function rescisaoCompleta(tenantId: string, rescisaoId: string) {
  const prisma = getPrisma();
  const r = await prisma.dp2Rescisao.findFirst({ where: { id: rescisaoId, tenantId } });
  if (!r) return null;
  const achou = await pessoaEEmpresa(tenantId, r.personId, r.companyId);
  if (!achou) return null;
  const meses = [1, 2, 3, 4, 5, 6].map((n) => {
    const d = new Date(Date.UTC(r.desligamento.getUTCFullYear(), r.desligamento.getUTCMonth() - n, 1));
    return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 };
  });
  const calculos = await prisma.dp2Calculo.findMany({
    where: { tenantId, personId: r.personId, competencia: { tipo: "MENSAL", OR: meses } },
    select: { itens: true, baseInss: true, competencia: { select: { ano: true, mes: true } } },
  });
  return { r, ...achou, meses, doMes: (m: { ano: number; mes: number }) => calculos.find((c) => c.competencia.ano === m.ano && c.competencia.mes === m.mes) ?? null };
}
type RescisaoCompleta = NonNullable<Awaited<ReturnType<typeof rescisaoCompleta>>>;

async function dadosDoTermo(tenantId: string, c: RescisaoCompleta): Promise<DadosDaRescisao> {
  const { r, pessoa: p, empresa } = c;
  const es = lerDadosEsocial(p.dp2Vinculo?.dadosEsocial);
  const motivo = r.motivo as MotivoCanonico;
  const cfg = await configDaEmpresa(tenantId, r.companyId);
  const convencao = cfg.convencaoId ? await getPrisma().dp2Convencao.findFirst({ where: { id: cfg.convencaoId, tenantId }, select: { sindicato: true, cnpjSindicato: true } }) : null;
  // Campo 23: a remuneração do mês anterior; sem folha dele, a projetada para 30 dias.
  const anterior = c.doMes(c.meses[0]);
  let remuneracaoAnterior = anterior ? remuneracaoDa(anterior.itens) : null;
  if (!remuneracaoAnterior && p.dp2Vinculo) {
    const v = vinculoDoMotor(p.dp2Vinculo);
    const tab = tabelasDaCompetencia(dia(r.desligamento)!.slice(0, 7), await tabelasDoEscritorio(tenantId));
    const a = tab.ok ? adicionaisFixos(v, tab.tabelas.salarioMinimo.dados.valor) : { insalubridade: 0, periculosidade: 0 };
    remuneracaoAnterior = r2(salarioMensalCheio(v) + a.insalubridade + a.periculosidade);
  }
  const rua = (x: { addressStreet: string | null; addressNumber: string | null; addressComplement: string | null }) => [x.addressStreet, x.addressNumber, x.addressComplement].filter(Boolean).join(", ") || null;
  const determinado = es.tipoContrato === "2" || es.tipoContrato === "3";
  return {
    empresa: {
      documento: formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null,
      nome: empresa.name || nomeExibicao(empresa),
      endereco: rua(empresa),
      bairro: empresa.neighborhood,
      municipio: empresa.city,
      uf: empresa.stateCode,
      cep: empresa.zipCode,
      cnae: empresa.cnaePrincipal,
    },
    trabalhador: {
      pis: p.pis,
      nome: p.name,
      endereco: rua(p),
      bairro: p.neighborhood,
      municipio: p.city,
      uf: p.stateCode,
      cep: p.zipCode,
      ctps: ctpsDe(p),
      cpf: p.cpf ? formatCpf(p.cpf) : null,
      nascimento: dia(p.birthDate),
      cargo: p.cargo?.name ?? null,
    },
    contrato: {
      tipo: determinado ? "Contrato de trabalho por prazo determinado" : "1. Contrato de trabalho por prazo indeterminado",
      ...CAUSA_DO_AFASTAMENTO[motivo],
      motivoEsocial: MOTIVO_DO_DESLIGAMENTO[motivo],
      motivo,
      aviso: r.aviso === "TRABALHADO" || r.aviso === "DISPENSADO" ? r.aviso : "INDENIZADO",
      diasDeAviso: p.admissionDate ? diasDeAvisoPrevio(p.admissionDate, r.desligamento) : 30,
      remuneracaoAnterior,
      admissao: dia(p.admissionDate),
      dataAviso: dia(r.dataAviso),
      desligamento: dia(r.desligamento)!,
      categoria: categoriaNoTrct(p.dp2Vinculo?.categoria ?? null, p.dp2Vinculo?.aprendiz ?? false),
      sindicato: convencao?.sindicato ? [convencao.cnpjSindicato, convencao.sindicato].filter(Boolean).join(" - ") : null,
    },
    linhas: Array.isArray(r.linhas) ? (r.linhas as unknown as LinhaParaOTrct[]) : [],
    liquido: Number(r.liquido),
    dataPagamento: dia(r.dataPagamento),
  };
}

function dadosDoSeguro(c: RescisaoCompleta): DadosDoSeguro {
  const { r, pessoa: p, empresa } = c;
  const es = lerDadosEsocial(p.dp2Vinculo?.dadosEsocial);
  const admissao = dia(p.admissionDate) ?? dia(r.desligamento)!;
  const demissao = dia(r.desligamento)!;
  const seis = c.meses.map((m) => c.doMes(m));
  const meses = mesesTrabalhados(admissao, demissao);
  return {
    nome: p.name,
    pis: p.pis,
    cpf: p.cpf ? formatCpf(p.cpf) : null,
    nascimento: dia(p.birthDate),
    sexo: es.sexo === "F" ? "Feminino" : es.sexo === "M" ? "Masculino" : null,
    grauDeInstrucao: GRAUS_DE_INSTRUCAO.find(([k]) => k === es.grauInstrucao)?.[1] ?? null,
    logradouro: [p.addressStreet, p.addressNumber].filter(Boolean).join(", ") || null,
    complemento: p.addressComplement,
    uf: p.stateCode,
    cep: p.zipCode,
    telefone: p.phone,
    empregador: empresa.name || nomeExibicao(empresa),
    inscricaoDoEmpregador: formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null,
    tipoDeInscricao: empresa.cnpj ? "CNPJ" : "CPF",
    ctps: p.ctps,
    ctpsSerie: p.ctpsSerie,
    admissao,
    demissao,
    horasPorSemana: p.weeklyWorkHours === null ? null : Number(p.weeklyWorkHours),
    salarios: c.meses.slice(0, 3).map((m, i) => ({ competencia: competenciaDe(m.ano, m.mes), valor: seis[i] ? Number(seis[i]!.baseInss) : null })),
    cbo: es.cbo,
    mesesTrabalhados: meses,
    recebeuSeisUltimos: meses < 6 ? false : seis.every((x) => x !== null) ? seis.every((x) => Number(x!.baseInss) > 0) : null,
    avisoIndenizado: r.aviso === "INDENIZADO",
  };
}

export async function documentoDaRescisao(tenantId: string, rescisaoId: string, tipo: DocumentoDaRescisao): Promise<DocumentoGerado> {
  const c = await rescisaoCompleta(tenantId, rescisaoId);
  if (!c) return NAO_ACHOU("Rescisão");
  const motivo = c.r.motivo as MotivoCanonico;
  const nome = `${DOCUMENTOS_DA_RESCISAO[tipo]} ${c.pessoa.name}.pdf`;
  if (tipo === "SEGURO") {
    const recusa = recusaDoSeguro(motivo);
    if (recusa) return { ok: false, erro: recusa, status: 400 };
    const d = dadosDoSeguro(c);
    const faltas = linhasDoSeguro(d).filter(([, v]) => v.includes("conferir")).map(([r]) => r.replace(/^[^.]*\. /, "").toLowerCase());
    return { ok: true, pdf: await pdfDoSeguroDesemprego(d), nome, companyId: c.r.companyId, faltas };
  }
  if (tipo === "AVISO_PREVIO") {
    const recusa = recusaDoAvisoPrevio(motivo);
    if (recusa) return { ok: false, erro: recusa, status: 400 };
  }
  const d = await dadosDoTermo(tenantId, c);
  const pdf = tipo === "TRCT" ? await pdfDoTrct(d) : await pdfDoAvisoPrevio(d);
  return { ok: true, pdf, nome, companyId: c.r.companyId, faltas: faltasDaRescisao(tipo, d) };
}

// ─── Guardar nos Arquivos ───────────────────────────────────────────────────

/** Guarda os documentos em Arquivos › Departamento Pessoal da empresa. Para no primeiro que falhar. */
export async function guardarDocumentos(a: { tenantId: string; userId: string }, companyId: string, docs: readonly Extract<DocumentoGerado, { ok: true }>[]): Promise<{ ok: true; arquivos: { id: string; nome: string }[] } | { ok: false; erro: string }> {
  const pasta = await pastaDoModeloDaEmpresa(a.tenantId, companyId, "Departamento Pessoal");
  if (!pasta) return { ok: false, erro: "A empresa não tem a pasta Departamento Pessoal nos Arquivos (ela vem do modelo de pastas do escritório)." };
  const arquivos: { id: string; nome: string }[] = [];
  for (const doc of docs) {
    const g = await guardarArquivo({ tenantId: a.tenantId, folderId: pasta, arquivo: new File([new Uint8Array(doc.pdf)], doc.nome, { type: "application/pdf" }), uploadedByUserId: a.userId });
    if (!g.ok) return { ok: false, erro: `Não deu para guardar "${doc.nome}": ${g.erro}${arquivos.length ? ` Já guardados: ${arquivos.map((x) => x.nome).join(", ")}.` : ""}` };
    arquivos.push({ id: g.arquivoId, nome: g.nome });
  }
  return { ok: true, arquivos };
}
