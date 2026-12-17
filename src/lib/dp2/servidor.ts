// DP 2 (11/11/2026) — o que lê e grava no banco. As regras e o motor moram
// nos arquivos puros ao lado (`mensal.ts`, `tabelas.ts`…); aqui só se junta o
// que eles precisam e se guarda o que devolvem.

import { SEM_AGENTE_NOCIVO } from "./esocial/sst";
import { termosGravados } from "./basesDeCalculo";
import { consignadosDoMes } from "./consignadoServidor";
import type { ParcelaDoMes } from "./consignado";
import { salarioNoMes } from "./reajuste";
import { periodoNaEmpresa } from "./transferencia";
import { decimoDeAntes, historicoDeFerias } from "./historicoAnteriorServidor";
import { reintegradoNoMes } from "./esocial/reintegracao";
import { avisosDeVencimento } from "./avisos";
import { lerDadosEsocial } from "./esocial/cadastro";
import { mesesDoSaldoInicial } from "./saldoInicial";
import { separarFixasDoMes, type RubricaFixa } from "./rubricasFixas";
import { diasDeSuspensaoNoMes } from "./ocorrencias";
import { patronalDoDecimoDaDesonerada, type Pagamento } from "./parametrosDaEmpresa";
import { adesaoNoMes, faixasGravadas, valorDoBeneficiario, type PlanoNoMes } from "./planoDeSaude";
import { adicionalDaAposentadoriaEspecial, diasDeLicencaPagosNoMes } from "./licencaPremio";
import { afastamentosDosXml, afastamentosNoMes, type AfastamentoNoMes } from "./afastamentos";
import { feriasNoMes, periodosAquisitivos, type FeriasNoMes, type PeriodoAquisitivo } from "./periodosDeFerias";
import { aplicarAjustes, type AjusteAplicado } from "./ajustesDoCalculo";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { r2 } from "@/lib/rescisao/constantes";
import { descricaoDoDescanso, diasDoMes } from "./calendario";
import { descansoDaJornada } from "@/lib/empresas/jornada";
import { CONVENCAO_DA_CLT, terceirosDa, type CalculoDaPessoa, type ConvencaoDoMotor, type EmpresaDoMotor, type Insalubridade, type ItemDoHolerite, type VinculoDoMotor } from "./mensal";
import { calcularDecimo } from "./decimo";
import { classificacaoTributaria, ehSimples } from "./esocial/eventos";
import { ehRegraMovel, feriadosDaEmpresa, feriadosNoMes, rotuloDosFeriados } from "./feriados";
import { FERIADOS_DO_BRASIL } from "./feriadosDoBrasil";
import { aulasNoMes, decimoDasResilicoes, verbasGravadas } from "./professor";
import { calcularMesDaCategoria } from "./semVinculo";
import { entraNoDecimoAnual } from "./categorias";
import { diasUteisDoValeTransporte, periodoDaSuspensao } from "./valeTransporte";
import { mediaDeVariaveis, type MesDaMedia, type TipoDeMedia } from "./medias";
import { NATUREZA_DO_PAPEL } from "./esocial/leitorDeRubricas";
import { passarParaTabelaDoEsocial } from "./passagemParaTabelaServidor";
import { ehPapel, rubricasQueFaltam, type LancamentoDaRubrica, type PapelDaRubrica, type RubricaDoMotor, type TipoDaRubrica } from "./rubricas";
import { competenciaDe, lerDadosDaTabela, tabelasDaCompetencia, TIPOS_DE_TABELA, type TipoDeTabela, type VersaoDaTabela } from "./tabelas";

const dec = (v: Prisma.Decimal | number | null | undefined): number => (v === null || v === undefined ? 0 : Number(v));
const decOuNulo = (v: Prisma.Decimal | number | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));

// ─── Rubricas ───────────────────────────────────────────────────────────────

type LinhaDeRubrica = {
  id: string;
  codigo: string;
  nome: string;
  tipo: string;
  papel: string | null;
  lancamento: string;
  incideInss: boolean;
  incideFgts: boolean;
  incideIrrf: boolean;
  mediaFerias: boolean;
  mediaDecimo: boolean;
  mediaRescisao: boolean;
  /** Integra o valor da hora (17/12/2026); a consulta que não traz a coluna fica sem. */
  integraHora?: boolean;
  ativa: boolean;
};

export function rubricaDoMotor(r: LinhaDeRubrica): RubricaDoMotor {
  return {
    codigo: r.codigo,
    nome: r.nome,
    tipo: r.tipo as TipoDaRubrica,
    papel: ehPapel(r.papel) ? r.papel : null,
    lancamento: r.lancamento as LancamentoDaRubrica,
    incideInss: r.incideInss,
    incideFgts: r.incideFgts,
    incideIrrf: r.incideIrrf,
    mediaFerias: r.mediaFerias,
    mediaDecimo: r.mediaDecimo,
    mediaRescisao: r.mediaRescisao,
    // Só o provento livre integra a hora: as do motor calculam o próprio valor.
    integraHora: !!r.integraHora && r.tipo === "PROVENTO" && !ehPapel(r.papel),
  };
}

/**
 * A rubrica do motor com a base de cálculo do escritório, quando ela se lança
 * em % sobre uma base (funcionalidade-862).
 */
export async function rubricasComBase(tenantId: string): Promise<(r: LinhaDeRubrica & { baseDeCalculoId?: string | null }) => RubricaDoMotor> {
  const bases = new Map(
    (await getPrisma().dp2BaseDeCalculo.findMany({ where: { tenantId } })).map((b) => [b.id, { codigo: b.codigo, nome: b.nome, termos: termosGravados(b.termos) }])
  );
  return (r) => {
    const m = rubricaDoMotor(r);
    const base = r.baseDeCalculoId ? bases.get(r.baseDeCalculoId) : undefined;
    return base && r.lancamento === "PERCENTUAL" ? { ...m, base } : m;
  };
}

/** Cria as rubricas do motor que faltam (no primeiro acesso, a lista padrão inteira: a tabela do eSocial). */
export async function garantirRubricas(tenantId: string): Promise<void> {
  const prisma = getPrisma();
  // Quem ainda usa a lista padrão antiga passa para a tabela do eSocial (MEL-1422).
  await passarParaTabelaDoEsocial(tenantId);
  const existentes = await prisma.dp2Rubrica.findMany({ where: { tenantId }, select: { codigo: true, papel: true } });
  const faltam = rubricasQueFaltam(existentes);
  if (faltam.length === 0) return;
  const codigos = new Set(existentes.map((r) => r.codigo));
  await prisma.dp2Rubrica.createMany({
    data: faltam.map((r) => ({
      tenantId,
      // Código ocupado por uma rubrica livre do escritório: a do motor vai para o fim.
      codigo: codigos.has(r.codigo) ? `9${r.codigo}` : r.codigo,
      nome: r.nome,
      tipo: r.tipo,
      papel: r.papel,
      // A natureza da Tabela 3 quando o papel não deixa dúvida (07/12/2026): sem ela o S-1010 trava.
      naturezaEsocial: r.naturezaEsocial ?? ((r.papel && NATUREZA_DO_PAPEL[r.papel]) || null),
      // Os códigos de incidência da tabela do eSocial (MEL-1422); nulo = o Connect sugere.
      codIncCP: r.codIncCP,
      codIncIRRF: r.codIncIRRF,
      codIncFGTS: r.codIncFGTS,
      lancamento: r.lancamento,
      incideInss: r.incideInss,
      incideFgts: r.incideFgts,
      incideIrrf: r.incideIrrf,
      mediaFerias: r.mediaFerias,
      mediaDecimo: r.mediaDecimo,
      mediaRescisao: r.mediaRescisao,
      entraNaMedia: r.mediaFerias || r.mediaDecimo || r.mediaRescisao,
      integraHora: r.integraHora ?? false,
    })),
    skipDuplicates: true,
  });
}

export async function listarRubricas(tenantId: string) {
  await garantirRubricas(tenantId);
  return getPrisma().dp2Rubrica.findMany({ where: { tenantId }, orderBy: { codigo: "asc" } });
}

export function rubricasPorPapel(linhas: readonly LinhaDeRubrica[]): Map<PapelDaRubrica, RubricaDoMotor> {
  const mapa = new Map<PapelDaRubrica, RubricaDoMotor>();
  for (const r of linhas) {
    const m = rubricaDoMotor(r);
    if (m.papel && !mapa.has(m.papel)) mapa.set(m.papel, m);
  }
  return mapa;
}

// ─── Tabelas ────────────────────────────────────────────────────────────────

export async function tabelasDoEscritorio(tenantId: string): Promise<VersaoDaTabela[]> {
  const linhas = await getPrisma().dp2TabelaOficial.findMany({ where: { tenantId }, orderBy: [{ tipo: "asc" }, { vigencia: "asc" }] });
  const versoes: VersaoDaTabela[] = [];
  for (const l of linhas) {
    if (!(TIPOS_DE_TABELA as readonly string[]).includes(l.tipo)) continue;
    const lida = lerDadosDaTabela(l.tipo as TipoDeTabela, l.dados);
    if (!lida.ok) continue;
    versoes.push({ tipo: l.tipo as TipoDeTabela, vigencia: l.vigencia, dados: lida.dados, origem: "ESCRITORIO", fundamento: l.observacao ?? "Gravada pelo escritório" } as VersaoDaTabela);
  }
  return versoes;
}

// ─── Empresa ────────────────────────────────────────────────────────────────

export type ContaPagadora = { bancoCodigo: string | null; agencia: string | null; agenciaDigito: string | null; conta: string | null; contaDigito: string | null; convenio: string | null };

export type ConfigDaEmpresa = {
  empresa: EmpresaDoMotor;
  convencao: ConvencaoDoMotor;
  convencaoId: string | null;
  configurada: boolean;
  /** PIS sobre a folha (1%), das entidades sem fins lucrativos (funcionalidade-769). */
  pisSobreFolha: boolean;
  /** Adiantamento salarial (vale) da empresa (funcionalidade-758); nulo = não paga. */
  adiantamento: { percentual: number; dia: number } | null;
  pagadora: ContaPagadora | null;
  esocial: { fpas: string | null; codTercs: string | null; classTrib: string | null } | null;
  /** Simples com o anexo IV e outros anexos (classTrib 03, gravada ou pelo regime): patronal e RAT pelo fator do anexo IV. */
  concomitante: boolean;
  /**
   * Parâmetros da folha (funcionalidade-758): data de pagamento, sábado no DSR e
   * a centralizadora. `descansoDaJornada` (02/12/2026, FUN-968): os dias de
   * segunda a sexta em que a empresa não trabalha, pela jornada do cadastro da
   * empresa — descanso no DSR, como o sábado do parâmetro. Vazio sem jornada.
   */
  parametros: { pagamento: Pagamento | null; sabadoDescanso: boolean; centralizadoraId: string | null; descansoDaJornada: number[] };
};

export async function configDaEmpresa(tenantId: string, companyId: string): Promise<ConfigDaEmpresa> {
  const [c, empresa] = await Promise.all([
    getPrisma().dp2EmpresaConfig.findFirst({ where: { tenantId, companyId }, include: { convencao: true } }),
    getPrisma().company.findFirst({ where: { tenantId, id: companyId }, select: { diasDeTrabalho: true, taxRegimeKind: true } }),
  ]);
  const descanso = descansoDaJornada(empresa?.diasDeTrabalho);
  // A classificação do eSocial vem do regime quando o DP não a gravou (Simples sem patronal no DAS = 03).
  const classTrib = c ? classificacaoTributaria(empresa?.taxRegimeKind ?? null, c.patronalNoDas, c.classTrib) : null;
  if (!c) {
    return {
      empresa: { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 },
      convencao: CONVENCAO_DA_CLT,
      convencaoId: null,
      configurada: false,
      pisSobreFolha: false,
      adiantamento: null,
      pagadora: null,
      esocial: null,
      concomitante: false,
      parametros: { pagamento: null, sabadoDescanso: false, centralizadoraId: null, descansoDaJornada: descanso },
    };
  }
  return {
    empresa: {
      patronalNoDas: c.patronalNoDas,
      ratAliquota: dec(c.ratAliquota),
      fap: dec(c.fap),
      terceirosAliquota: dec(c.terceirosAliquota),
      cprbAliquota: decOuNulo(c.cprbAliquota),
      arredondamento: decOuNulo(c.arredondamento),
      // Optante do Simples (funcionalidade-769, parte 3): sem terceiros (LC 123/2006, art. 13, § 3º).
      simples: ehSimples(classTrib),
    },
    convencao: c.convencao
      ? {
          he50: dec(c.convencao.he50),
          he100: dec(c.convencao.he100),
          noturno: dec(c.convencao.noturno),
          piso: decOuNulo(c.convencao.piso),
          nome: c.convencao.nome,
          contribuicaoMes: c.convencao.contribuicaoMes,
          contribuicaoPercentual: decOuNulo(c.convencao.contribuicaoPercentual),
        }
      : CONVENCAO_DA_CLT,
    convencaoId: c.convencaoId,
    configurada: true,
    pisSobreFolha: c.pisSobreFolha,
    adiantamento: c.adiantamentoPercentual != null && c.adiantamentoDia != null ? { percentual: dec(c.adiantamentoPercentual), dia: c.adiantamentoDia } : null,
    esocial: { fpas: c.fpas, codTercs: c.codTercs, classTrib: c.classTrib },
    // Simples com anexo IV e outros anexos (classTrib 03): patronal e RAT pelo fator da receita do anexo IV.
    concomitante: classTrib === "03",
    pagadora: { bancoCodigo: c.bancoCodigo, agencia: c.agencia, agenciaDigito: c.agenciaDigito, conta: c.conta, contaDigito: c.contaDigito, convenio: c.convenio },
    parametros: {
      pagamento: c.pagamentoForma === "QUINTO_UTIL" || c.pagamentoForma === "DIA_FIXO" || c.pagamentoForma === "ULTIMO_UTIL" ? { forma: c.pagamentoForma, dia: c.pagamentoDia } : null,
      sabadoDescanso: c.sabadoDescanso,
      centralizadoraId: c.centralizadoraId,
      descansoDaJornada: descanso,
    },
  };
}

// ─── Colaboradores e vínculos ───────────────────────────────────────────────

export function vinculoDoMotor(v: {
  salarioBase: Prisma.Decimal | number;
  tipoSalario: string;
  horasMensais: number;
  aulasSemanais?: number | null;
  horaAtividade?: unknown;
  dependentesIrrf: number;
  filhosSalarioFamilia: number;
  insalubridade: string;
  periculosidade: boolean;
  previdenciaComplementar?: unknown;
  contribuicaoSindical?: boolean;
  valeTransporte: boolean;
  vtCustoDiario?: unknown;
  aprendiz: boolean;
  categoria?: string;
  grauExposicao?: string | null;
}): VinculoDoMotor {
  return {
    salarioBase: dec(v.salarioBase),
    tipoSalario: v.tipoSalario === "HORISTA" ? "HORISTA" : v.tipoSalario === "HORA_AULA" ? "HORA_AULA" : "MENSAL",
    aulasSemanais: v.aulasSemanais ?? null,
    horaAtividade: v.horaAtividade == null ? null : Number(v.horaAtividade),
    horasMensais: v.horasMensais > 0 ? v.horasMensais : 220,
    dependentesIrrf: v.dependentesIrrf,
    filhosSalarioFamilia: v.filhosSalarioFamilia,
    insalubridade: (["NENHUM", "MINIMO", "MEDIO", "MAXIMO"].includes(v.insalubridade) ? v.insalubridade : "NENHUM") as Insalubridade,
    periculosidade: v.periculosidade,
    previdenciaComplementar: v.previdenciaComplementar == null ? null : Number(v.previdenciaComplementar),
    contribuicaoSindical: v.contribuicaoSindical ?? false,
    valeTransporte: v.valeTransporte,
    vtCustoDiario: v.vtCustoDiario == null ? null : Number(v.vtCustoDiario),
    aprendiz: v.aprendiz,
    categoria: v.categoria ?? "101",
    grauExposicao: v.grauExposicao ?? null,
  };
}

/**
 * Os colaboradores da empresa que contam na competência: os dela no cadastro
 * de pessoas, admitidos até o fim do mês e não desligados antes do começo.
 */
/**
 * Os colaboradores da folha da empresa no mês. Na folha mensal, a
 * transferência entre empresas do grupo (funcionalidade-771) divide o mês:
 * quem saiu da empresa no mês entra até a véspera da transferência, e quem
 * chegou entra a partir do dia dela (admissão e desligamento do trecho, para o
 * proporcional). As outras folhas (13º) seguem a empresa atual do contrato.
 */
export async function colaboradoresDaCompetencia(tenantId: string, companyId: string, ano: number, mes: number, tipo: string = "MENSAL") {
  const inicio = new Date(Date.UTC(ano, mes - 1, 1));
  const fim = new Date(Date.UTC(ano, mes, 0));
  const dataDe = (s: string | null) => (s ? new Date(`${s}T00:00:00.000Z`) : null);
  const prisma = getPrisma();
  const select = { id: true, name: true, cpf: true, currentCompanyId: true, admissionDate: true, dismissalDate: true, currentSalary: true, dp2Vinculo: true } as const;
  const atuais = await prisma.person.findMany({
    where: {
      tenantId,
      currentCompanyId: companyId,
      type: "COLABORADOR",
      OR: [{ admissionDate: null }, { admissionDate: { lte: fim } }],
      AND: [{ OR: [{ dismissalDate: null }, { dismissalDate: { gte: inicio } }] }],
    },
    select,
    orderBy: { name: "asc" },
  });
  type Linha = (typeof atuais)[number] & { transferencia: { entrou: string | null; saiu: string | null } | null; reintegradoDesde?: string };
  const semTransferencia = (p: (typeof atuais)[number]): Linha => ({ ...p, transferencia: null });
  if (tipo !== "MENSAL") return atuais.map(semTransferencia);
  // O reintegrado (BUG-1402) não recebe entre o desligamento e o início dos efeitos do S-2298.
  const foraDaFolha = await prisma.dp2Rescisao.findMany({
    where: { tenantId, companyId, desligamento: { lte: fim }, reintegradoDesde: { gt: inicio } },
    select: { personId: true, desligamento: true, reintegradoDesde: true },
  });
  const comReintegracao = (linhas: Linha[]): Linha[] =>
    foraDaFolha.length === 0
      ? linhas
      : linhas.flatMap((p) => {
          const t = foraDaFolha.find((f) => f.personId === p.id);
          const r = t ? reintegradoNoMes({ personId: p.id, desligamento: t.desligamento.toISOString().slice(0, 10), desde: t.reintegradoDesde!.toISOString().slice(0, 10) }, ano, mes) : null;
          if (!r) return [p];
          if (r.fora) return [];
          return [{ ...p, ...(r.admissao ? { admissionDate: dataDe(r.admissao), reintegradoDesde: r.admissao } : {}), ...(r.desligamento ? { dismissalDate: dataDe(r.desligamento) } : {}) }];
        });
  const comPassagem = await prisma.dp2Transferencia.findMany({ where: { tenantId, OR: [{ companyId }, { deCompanyId: companyId }] }, select: { personId: true } });
  if (comPassagem.length === 0) return comReintegracao(atuais.map(semTransferencia));
  const ids = [...new Set(comPassagem.map((t) => t.personId))];
  const jaNaLista = new Set(atuais.map((p) => p.id));
  const [passagens, quemSaiu] = await Promise.all([
    prisma.dp2Transferencia.findMany({ where: { tenantId, personId: { in: ids } }, select: { personId: true, data: true, deCompanyId: true, companyId: true } }),
    prisma.person.findMany({ where: { tenantId, id: { in: ids.filter((id) => !jaNaLista.has(id)) }, type: "COLABORADOR" }, select }),
  ]);
  const isoDe = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const linhas: Linha[] = [];
  for (const p of [...atuais, ...quemSaiu]) {
    const daPessoa = passagens.filter((t) => t.personId === p.id).map((t) => ({ data: isoDe(t.data)!, deCompanyId: t.deCompanyId, paraCompanyId: t.companyId }));
    if (daPessoa.length === 0) {
      linhas.push(semTransferencia(p));
      continue;
    }
    const periodo = periodoNaEmpresa(daPessoa, { companyIdAtual: p.currentCompanyId ?? "", admissao: isoDe(p.admissionDate), desligamento: isoDe(p.dismissalDate) }, companyId, ano, mes);
    if (!periodo) continue;
    if (!periodo.entrou && !periodo.saiu) {
      linhas.push(semTransferencia(p));
      continue;
    }
    linhas.push({ ...p, admissionDate: dataDe(periodo.admissao), dismissalDate: dataDe(periodo.desligamento), transferencia: { entrou: periodo.entrou, saiu: periodo.saiu } });
  }
  return comReintegracao(linhas).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Todos os colaboradores da empresa (ativos primeiro), com o vínculo do DP 2. */
export async function colaboradoresDaEmpresa(tenantId: string, companyId: string) {
  return getPrisma().person.findMany({
    where: { tenantId, currentCompanyId: companyId, type: "COLABORADOR" },
    select: {
      id: true,
      number: true,
      name: true,
      cpf: true,
      active: true,
      admissionDate: true,
      dismissalDate: true,
      currentSalary: true,
      bankName: true,
      bankAgency: true,
      bankAccount: true,
      bankAccountType: true,
      education: true,
      dp2Vinculo: true,
    },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

// ─── Rubricas fixas do contrato (19/11/2026, funcionalidade-767) ────────────

/** As rubricas fixas que valem na competência "AAAA-MM" para as pessoas dadas. */
export async function rubricasFixasDoMes(tenantId: string, personIds: string[], competencia: string) {
  if (personIds.length === 0) return [];
  return getPrisma().dp2RubricaFixa.findMany({
    where: { tenantId, personId: { in: personIds }, inicio: { lte: competencia }, OR: [{ fim: null }, { fim: { gte: competencia } }] },
    include: { rubrica: true },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * As férias gravadas das pessoas que caem no mês (funcionalidade-745), já na
 * parte de cada mês. O gozo tem até 30 dias: começa no mês ou no anterior.
 */
export async function feriasDoMes(tenantId: string, personIds: string[], ano: number, mes: number): Promise<Map<string, FeriasNoMes[]>> {
  const porPessoa = new Map<string, FeriasNoMes[]>();
  if (personIds.length === 0) return porPessoa;
  const gravadas = await getPrisma().dp2Ferias.findMany({
    where: { tenantId, personId: { in: personIds }, inicioGozo: { gte: new Date(Date.UTC(ano, mes - 2, 1)), lte: new Date(Date.UTC(ano, mes, 0)) } },
    orderBy: { inicioGozo: "asc" },
  });
  for (const g of gravadas) {
    const parte = feriasNoMes(
      { inicioGozo: g.inicioGozo, diasGozo: g.diasGozo, ferias: dec(g.ferias), terco: dec(g.terco), abono: dec(g.abono), tercoAbono: dec(g.tercoAbono), inss: dec(g.inss), irrf: dec(g.irrf), decimo: dec(g.decimoAdiantado) },
      ano,
      mes
    );
    if (parte) porPessoa.set(g.personId, [...(porPessoa.get(g.personId) ?? []), parte]);
  }
  return porPessoa;
}

/**
 * Os afastamentos das pessoas que caem no mês (funcionalidade-749), lidos dos
 * S-2230 gerados no DP 2 (os rejeitados ficam de fora).
 */
export async function afastamentosDoMes(tenantId: string, personIds: string[], ano: number, mes: number): Promise<Map<string, AfastamentoNoMes[]>> {
  const porPessoa = new Map<string, AfastamentoNoMes[]>();
  if (personIds.length === 0) return porPessoa;
  const eventos = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, tipo: "S-2230", personId: { in: personIds }, situacao: { notIn: ["REJEITADO", "TESTE"] } },
    select: { personId: true, xml: true },
    orderBy: { createdAt: "asc" },
  });
  const xmls = new Map<string, string[]>();
  for (const e of eventos) if (e.personId) xmls.set(e.personId, [...(xmls.get(e.personId) ?? []), e.xml]);
  for (const [personId, lista] of xmls) {
    const doMes = afastamentosNoMes(afastamentosDosXml(lista), ano, mes);
    if (doMes.length > 0) porPessoa.set(personId, doMes);
  }
  return porPessoa;
}

/**
 * A 1ª parcela do 13º que cada pessoa já recebeu fora da folha dela: junto com
 * as férias, no ano do pagamento (17/12/2026, FUN-1276), ou antes do DP
 * (FUN-1274). Quem recebeu sai da folha da 1ª parcela, e a 2ª abate o valor
 * (Decreto 10.854/2021, art. 78, § 3º).
 */
export async function decimoPagoForaDaFolha(tenantId: string, personIds: string[], ano: number): Promise<Map<string, number>> {
  const porPessoa = await decimoDeAntes(tenantId, personIds, ano);
  if (personIds.length === 0) return porPessoa;
  const gravadas = await getPrisma().dp2Ferias.findMany({
    where: { tenantId, personId: { in: personIds }, decimoAdiantado: { gt: 0 }, dataPagamento: { gte: new Date(Date.UTC(ano, 0, 1)), lte: new Date(Date.UTC(ano, 11, 31)) } },
    select: { personId: true, decimoAdiantado: true },
  });
  for (const g of gravadas) porPessoa.set(g.personId, r2((porPessoa.get(g.personId) ?? 0) + dec(g.decimoAdiantado)));
  return porPessoa;
}

/** Os períodos aquisitivos da pessoa com as férias gravadas (funcionalidade-745) e as de antes do DP (FUN-1274). */
export async function periodosDaPessoa(tenantId: string, p: { id: string; admissionDate: Date | null; dismissalDate: Date | null }, hoje: Date = new Date()): Promise<PeriodoAquisitivo[]> {
  if (!p.admissionDate) return [];
  const [gravadas, historico] = await Promise.all([
    getPrisma().dp2Ferias.findMany({ where: { tenantId, personId: p.id }, select: { aquisitivoInicio: true, aquisitivoFim: true, diasGozo: true, diasAbono: true, faltas: true, terco: true, tercoAbono: true } }),
    historicoDeFerias(tenantId, [p.id]),
  ]);
  return periodosAquisitivos(
    p.admissionDate,
    hoje,
    gravadas.map((g) => ({ aquisitivoInicio: g.aquisitivoInicio.toISOString().slice(0, 10), aquisitivoFim: g.aquisitivoFim.toISOString().slice(0, 10), diasGozo: g.diasGozo, diasAbono: g.diasAbono, faltas: g.faltas, terco: dec(g.terco), tercoAbono: dec(g.tercoAbono) })),
    p.dismissalDate,
    historico.get(p.id)
  );
}

/** Troca as rubricas fixas do contrato da pessoa pelas do formulário (nenhuma = apaga todas). */
export async function gravarRubricasFixas(tenantId: string, personId: string, fixas: readonly RubricaFixa[], userId: string, tx?: Prisma.TransactionClient) {
  const db = tx ?? getPrisma();
  await db.dp2RubricaFixa.deleteMany({ where: { tenantId, personId } });
  if (fixas.length === 0) return;
  await db.dp2RubricaFixa.createMany({
    data: fixas.map((f) => ({ tenantId, personId, rubricaId: f.rubricaId, quantidade: f.quantidade, valor: f.valor, inicio: f.inicio, fim: f.fim, observacao: f.observacao, criadoPorId: userId })),
  });
}

// ─── Médias ─────────────────────────────────────────────────────────────────

/**
 * A média das variáveis da pessoa para um cálculo (férias, 13º ou rescisão) nas
 * competências mensais fechadas até `ate` ("AAAA-MM"), em até 12 meses.
 */
export async function mediaDaPessoa(tenantId: string, personId: string, ate: string, tipo: TipoDeMedia, meses = 12) {
  const [anoAte, mesAte] = ate.split("-").map(Number);
  const de = new Date(Date.UTC(anoAte, mesAte - meses, 1));
  const calculos = await getPrisma().dp2Calculo.findMany({
    where: {
      tenantId,
      personId,
      competencia: {
        tipo: "MENSAL",
        situacao: "FECHADA",
        OR: [{ ano: { gt: de.getUTCFullYear() } }, { ano: de.getUTCFullYear(), mes: { gte: de.getUTCMonth() + 1 } }],
      },
    },
    select: { itens: true, competencia: { select: { ano: true, mes: true } } },
  });
  const doPeriodo: MesDaMedia[] = calculos
    .filter((c) => competenciaDe(c.competencia.ano, c.competencia.mes) <= ate)
    .sort((a, b) => a.competencia.ano - b.competencia.ano || a.competencia.mes - b.competencia.mes)
    .map((c) => ({ competencia: competenciaDe(c.competencia.ano, c.competencia.mes), itens: (c.itens as unknown as ItemDoHolerite[]) ?? [] }));
  // Os meses de antes do DP 2, do saldo inicial conferido (funcionalidade-747).
  const desde = competenciaDe(de.getUTCFullYear(), de.getUTCMonth() + 1);
  const saldo = await getPrisma().dp2SaldoInicialMedia.findMany({
    where: { tenantId, personId, conferidoEm: { not: null }, competencia: { gte: desde, lte: ate } },
    select: { competencia: true, valor: true, rubricaId: true },
  });
  if (saldo.length > 0) {
    const rubricas = await getPrisma().dp2Rubrica.findMany({
      where: { tenantId, id: { in: [...new Set(saldo.map((l) => l.rubricaId))] } },
      select: { id: true, tipo: true, mediaFerias: true, mediaDecimo: true, mediaRescisao: true },
    });
    const porId = new Map(rubricas.map((r) => [r.id, r]));
    const anteriores = mesesDoSaldoInicial(
      saldo.flatMap((l) => (porId.has(l.rubricaId) ? [{ competencia: l.competencia, valor: Number(l.valor), rubrica: porId.get(l.rubricaId)! }] : [])),
      new Set(doPeriodo.map((m) => m.competencia))
    );
    doPeriodo.push(...anteriores);
    doPeriodo.sort((x, y) => x.competencia.localeCompare(y.competencia));
  }
  return mediaDeVariaveis(doPeriodo, tipo);
}

// ─── Competência ────────────────────────────────────────────────────────────

export type TotaisDaCompetencia = {
  pessoas: number;
  proventos: number;
  descontos: number;
  liquido: number;
  inss: number;
  irrf: number;
  fgts: number;
  encargos: number;
  provisoes: number;
  alertas: number;
  semVinculo: number;
  /** Quem tem rescisão gravada no mês e saiu da folha mensal (funcionalidade-746). */
  rescindidos?: string[];
  /** Quem já recebeu a 1ª parcela do 13º com as férias (FUN-1276) ou antes do DP (FUN-1274) e saiu da folha dela. */
  decimoNasFerias?: string[];
  /** Ajustes manuais que entraram no cálculo (funcionalidade-768). */
  ajustes?: number;
};

export type ResultadoDoCalculo = { ok: true; totais: TotaisDaCompetencia } | { ok: false; erro: string };

const json = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * Calcula a competência inteira e grava o resultado de cada pessoa (o cálculo
 * anterior sai). Só calcula competência aberta ou já calculada; fechada pede
 * reabrir antes.
 */
export async function calcularCompetencia(tenantId: string, competenciaId: string): Promise<ResultadoDoCalculo> {
  const prisma = getPrisma();
  const comp = await prisma.dp2Competencia.findFirst({ where: { id: competenciaId, tenantId } });
  if (!comp) return { ok: false, erro: "Competência não encontrada." };
  if (comp.situacao === "FECHADA") return { ok: false, erro: "Competência fechada: reabra para calcular de novo." };

  const competencia = competenciaDe(comp.ano, comp.mes);
  const tab = tabelasDaCompetencia(competencia, await tabelasDoEscritorio(tenantId));
  if (!tab.ok) return { ok: false, erro: `Faltam tabelas para ${competencia}: ${tab.faltam.join(", ")}.` };

  const [linhasDeRubrica, cfg, pessoas, eventos, outrasBases, ajustes] = await Promise.all([
    listarRubricas(tenantId),
    configDaEmpresa(tenantId, comp.companyId),
    colaboradoresDaCompetencia(tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo),
    prisma.dp2Evento.findMany({ where: { tenantId, competenciaId }, include: { rubrica: true } }),
    // Outras bases de INSS de quem tem mais de um vínculo (funcionalidade-769).
    prisma.dp2OutraBaseInss.findMany({ where: { tenantId, competenciaId }, select: { personId: true, remuneracao: true } }),
    // Os ajustes manuais (funcionalidade-768) entram por cima do motor: recalcular mantém.
    prisma.dp2AjusteDeCalculo.findMany({ where: { tenantId, competenciaId }, orderBy: { createdAt: "asc" } }),
  ]);
  const outrasDe = (personId: string) => r2(outrasBases.filter((o) => o.personId === personId).reduce((s, o) => s + dec(o.remuneracao), 0));
  // Bases de cálculo do escritório (funcionalidade-862): a rubrica em % leva a base dela ao motor.
  const rubricaComBase = await rubricasComBase(tenantId);
  // As rubricas fixas do contrato que valem no mês entram como eventos (funcionalidade-767),
  // menos as que o DP lançou no mês para a mesma pessoa e rubrica: aí vale o lançamento.
  const { entram: fixas } = separarFixasDoMes(
    comp.tipo === "MENSAL" ? await rubricasFixasDoMes(tenantId, pessoas.map((p) => p.id), competencia) : [],
    eventos
  );
  const rubricas = rubricasPorPapel(linhasDeRubrica);
  // Sábado no DSR (parâmetro da empresa, funcionalidade-758) e os feriados da UF e do município (funcionalidade-863).
  const feriadosLocais = await feriadosLocaisDoMes(tenantId, comp.companyId, comp.ano, comp.mes);
  const { diasUteis, diasDeDescanso } = diasDoMes(
    comp.ano,
    comp.mes,
    feriadosLocais.map((f) => f.data),
    { sabadoDescanso: cfg.parametros.sabadoDescanso, descansoDaJornada: cfg.parametros.descansoDaJornada }
  );
  // Arredondamento do líquido pago no mês anterior (funcionalidade-758): sai como desconto agora.
  const arredondamentosAnteriores = new Map<string, number>();
  if (comp.tipo === "MENSAL") {
    const anterior = await getPrisma().dp2Competencia.findFirst({
      where: { tenantId, companyId: comp.companyId, tipo: "MENSAL", ano: comp.mes === 1 ? comp.ano - 1 : comp.ano, mes: comp.mes === 1 ? 12 : comp.mes - 1 },
      select: { id: true },
    });
    if (anterior) {
      for (const c of await getPrisma().dp2Calculo.findMany({ where: { tenantId, competenciaId: anterior.id }, select: { personId: true, itens: true } })) {
        const valor = ((c.itens as unknown as ItemDoHolerite[]) ?? []).filter((i) => i.papel === "ARREDONDAMENTO").reduce((s, i) => s + i.valor, 0);
        if (valor > 0) arredondamentosAnteriores.set(c.personId, Math.round(valor * 100) / 100);
      }
    }
  }
  // Férias gravadas que caem no mês (funcionalidade-745).
  const feriasDe = comp.tipo === "MENSAL" ? await feriasDoMes(tenantId, pessoas.map((p) => p.id), comp.ano, comp.mes) : new Map<string, FeriasNoMes[]>();
  // Suspensões disciplinares do mês (funcionalidade-763).
  const suspensoes =
    comp.tipo === "MENSAL"
      ? await getPrisma().dp2Ocorrencia.findMany({
          where: { tenantId, personId: { in: pessoas.map((p) => p.id) }, tipo: "SUSPENSAO", data: { gte: new Date(Date.UTC(comp.ano, comp.mes - 2, 1)), lte: new Date(Date.UTC(comp.ano, comp.mes, 0)) } },
          select: { personId: true, data: true, dias: true },
        })
      : [];
  const suspensaoDe = (personId: string) =>
    diasDeSuspensaoNoMes(
      suspensoes.filter((s) => s.personId === personId).map((s) => ({ tipo: "SUSPENSAO" as const, data: s.data.toISOString().slice(0, 10), dias: s.dias })),
      comp.ano,
      comp.mes
    );
  // Planos de saúde do mês (funcionalidade-762): a parte do empregado desconta na folha.
  const adesoesAoPlano =
    comp.tipo === "MENSAL"
      ? await getPrisma().dp2AdesaoAoPlano.findMany({ where: { tenantId, personId: { in: pessoas.map((p) => p.id) } }, include: { plano: true, person: { select: { birthDate: true } } } })
      : [];
  // O nascimento de cada dependente no plano: o valor pode ser por faixa etária.
  const nascimentoDoDependente = new Map(
    (adesoesAoPlano.length
      ? await getPrisma().dependente.findMany({ where: { tenantId, id: { in: adesoesAoPlano.flatMap((a) => (Array.isArray(a.dependentes) ? (a.dependentes as string[]) : [])) } }, select: { id: true, birthDate: true } })
      : []
    ).map((d) => [d.id, d.birthDate ? d.birthDate.toISOString().slice(0, 10) : null])
  );
  const planosDe = (personId: string): PlanoNoMes[] =>
    adesoesAoPlano
      .filter((a) => a.personId === personId && adesaoNoMes({ inicio: a.inicio.toISOString().slice(0, 10), fim: a.fim ? a.fim.toISOString().slice(0, 10) : null }, comp.ano, comp.mes))
      .map((a) => {
        const plano = { valorTitular: Number(a.plano.valorTitular), valorDependente: Number(a.plano.valorDependente), faixas: faixasGravadas(a.plano.faixas) };
        return {
          tipo: a.plano.tipo === "ODONTO" ? "ODONTO" : "SAUDE",
          nome: a.plano.nome,
          titular: valorDoBeneficiario(plano, true, a.person.birthDate ? a.person.birthDate.toISOString().slice(0, 10) : null, comp.ano, comp.mes),
          dependentes: (Array.isArray(a.dependentes) ? (a.dependentes as string[]) : []).map((id) => valorDoBeneficiario(plano, false, nascimentoDoDependente.get(id) ?? null, comp.ano, comp.mes)),
        };
      });
  // Licença-prêmio paga em dinheiro no mês e aposentadorias registradas (funcionalidade-763).
  const ocorrenciasDoContrato =
    comp.tipo === "MENSAL"
      ? await getPrisma().dp2Ocorrencia.findMany({
          where: { tenantId, personId: { in: pessoas.map((p) => p.id) }, tipo: { in: ["LICENCA_PREMIO_PAGA", "APOSENTADORIA"] }, data: { lte: new Date(Date.UTC(comp.ano, comp.mes, 0)) } },
          select: { personId: true, tipo: true, data: true, dias: true, detalhe: true },
          orderBy: { data: "asc" },
        })
      : [];
  const licencaPagaDe = (personId: string) => {
    const r = rubricas.get("LICENCA_PREMIO_INDENIZADA");
    const dias = diasDeLicencaPagosNoMes(
      ocorrenciasDoContrato.filter((o) => o.personId === personId && o.tipo === "LICENCA_PREMIO_PAGA").map((o) => ({ tipo: "LICENCA_PREMIO_PAGA" as const, data: o.data.toISOString().slice(0, 10), dias: o.dias })),
      comp.ano,
      comp.mes
    );
    return r && dias > 0 ? [{ rubrica: r, quantidade: dias, valor: null }] : [];
  };
  const aposentadoriaDe = (personId: string) => {
    const a = ocorrenciasDoContrato.filter((o) => o.personId === personId && o.tipo === "APOSENTADORIA").at(-1);
    return a ? { tipo: a.detalhe ?? "", desde: a.data.toISOString().slice(0, 10) } : null;
  };
  // Afastamentos do mês, dos S-2230 (funcionalidade-749).
  const afastamentosDe = comp.tipo === "MENSAL" ? await afastamentosDoMes(tenantId, pessoas.map((p) => p.id), comp.ano, comp.mes) : new Map<string, AfastamentoNoMes[]>();
  // Empréstimo consignado (funcionalidade-750): as parcelas do mês.
  const consignadosDe = comp.tipo === "MENSAL" ? await consignadosDoMes(tenantId, pessoas.map((p) => p.id), comp.ano, comp.mes) : new Map<string, ParcelaDoMes[]>();

  // Rescisão gravada com desligamento no mês (funcionalidade-746): as verbas do mês
  // estão na rescisão e vão no S-2299, então a pessoa sai da folha mensal.
  const rescindidos =
    comp.tipo === "MENSAL"
      ? new Set(
          (
            await prisma.dp2Rescisao.findMany({
              where: { tenantId, personId: { in: pessoas.map((p) => p.id) }, desligamento: { gte: new Date(Date.UTC(comp.ano, comp.mes - 1, 1)), lte: new Date(Date.UTC(comp.ano, comp.mes, 0)) },
                // Quem foi reintegrado dentro do mesmo mês recebe na folha a partir da volta (BUG-1402).
                OR: [{ reintegradoDesde: null }, { reintegradoDesde: { gt: new Date(Date.UTC(comp.ano, comp.mes, 0)) } }],
              },
              select: { personId: true },
            })
          ).map((r) => r.personId)
        )
      : new Set<string>();
  const nomesRescindidos: string[] = [];
  // A 1ª parcela do 13º paga junto com as férias (FUN-1276) ou antes do DP (FUN-1274).
  const decimoNasFerias = comp.tipo !== "MENSAL" ? await decimoPagoForaDaFolha(tenantId, pessoas.map((p) => p.id), comp.ano) : new Map<string, number>();
  const nomesDoDecimoNasFerias: string[] = [];
  // Diferenças retroativas lançadas na competência (funcionalidade-760): uma rubrica para
  // as diferenças, uma para o INSS delas (apurado mês a mês) e uma para o salário-família.
  const diferencas =
    comp.tipo === "MENSAL" ? await prisma.dp2DiferencaRetroativa.findMany({ where: { tenantId, competenciaId }, orderBy: [{ perRef: "asc" }] }) : [];
  const eventosDasDiferencas = (personId: string) => {
    const daPessoa = diferencas.filter((d) => d.personId === personId);
    if (daPessoa.length === 0) return [];
    const soma = (ls: typeof daPessoa, campo: "valor" | "inss") => Math.round(ls.reduce((t, d) => t + Number(d[campo]), 0) * 100) / 100;
    const salariais = daPessoa.filter((d) => d.origem !== "SALARIO_FAMILIA");
    const familia = daPessoa.filter((d) => d.origem === "SALARIO_FAMILIA");
    const saida: { rubrica: RubricaDoMotor; quantidade: null; valor: number; memoria: string }[] = [];
    const add = (papel: PapelDaRubrica, valor: number, memoria: string) => {
      const r = rubricas.get(papel);
      if (r && valor > 0) saida.push({ rubrica: r, quantidade: null, valor, memoria: memoria.slice(0, 900) });
    };
    add("DIFERENCA_RETROATIVA", soma(salariais, "valor"), salariais.map((d) => `${d.descricao}: ${d.memoria.split("; INSS")[0]}`).join(" | "));
    add("INSS_DIFERENCA", soma(salariais, "inss"), salariais.map((d) => `${d.perRef}: R$ ${Number(d.inss).toFixed(2).replace(".", ",")}`).join("; ") + " (INSS pela tabela de cada mês)");
    add("SALARIO_FAMILIA_RETROATIVO", soma(familia, "valor"), familia.map((d) => d.memoria).join(" | "));
    return saida;
  };
  // Histórico salarial (funcionalidade-760): o salário de cada um no mês.
  const fimDoMesIso = new Date(Date.UTC(comp.ano, comp.mes, 0)).toISOString().slice(0, 10);
  const historicoSalarial =
    comp.tipo === "MENSAL"
      ? await prisma.dp2HistoricoSalarial.findMany({ where: { tenantId, personId: { in: pessoas.map((p) => p.id) } }, select: { personId: true, data: true, salario: true, salarioAnterior: true } })
      : [];
  const historicoDe = (personId: string) =>
    historicoSalarial
      .filter((h) => h.personId === personId)
      .map((h) => ({ data: h.data.toISOString().slice(0, 10), salario: Number(h.salario), salarioAnterior: h.salarioAnterior === null ? null : Number(h.salarioAnterior) }));

  // Intermitente (funcionalidade-759): as convocações aceitas que terminam no mês.
  const convocacoes =
    comp.tipo === "MENSAL"
      ? await prisma.dp2Convocacao.findMany({
          where: { tenantId, personId: { in: pessoas.map((p) => p.id) }, situacao: "ACEITA", fim: { gte: new Date(Date.UTC(comp.ano, comp.mes - 1, 1)), lte: new Date(Date.UTC(comp.ano, comp.mes, 0)) } },
          select: { personId: true, inicio: true, fim: true, horas: true },
          orderBy: { inicio: "asc" },
        })
      : [];
  const convocacoesDe = (personId: string) =>
    convocacoes.filter((c) => c.personId === personId).map((c) => ({ inicio: c.inicio.toISOString().slice(0, 10), fim: c.fim.toISOString().slice(0, 10), horas: Number(c.horas) }));
  // Resilições do professor (funcionalidade-773): as aulas de cada mês, as verbas da
  // parte reduzida na folha do mês da redução e o 13º dela no 13º do ano.
  const resilicoes = await prisma.dp2ResilicaoProfessor.findMany({
    where: { tenantId, personId: { in: pessoas.map((p) => p.id) } },
    select: { personId: true, data: true, aulasAntes: true, aulasDepois: true, decimoValor: true, verbas: true },
    orderBy: { data: "asc" },
  });
  const resilicoesDe = (personId: string) =>
    resilicoes.filter((r) => r.personId === personId).map((r) => ({ data: r.data.toISOString().slice(0, 10), aulasAntes: r.aulasAntes, decimoValor: Number(r.decimoValor), verbas: r.verbas }));
  const verbasDaResilicaoDe = (personId: string) => {
    const saida: { rubrica: RubricaDoMotor; quantidade: number | null; valor: number; memoria: string }[] = [];
    const inicioDoMes = `${comp.ano}-${String(comp.mes).padStart(2, "0")}-01`;
    for (const r of resilicoesDe(personId).filter((x) => x.data === inicioDoMes)) {
      const v = verbasGravadas(r.verbas);
      if (!v) continue;
      const add = (papel: PapelDaRubrica, valor: number, memoria: string) => {
        const rub = rubricas.get(papel);
        if (rub && valor > 0) saida.push({ rubrica: rub, quantidade: null, valor, memoria });
      };
      const base = `Resilição (${v.aulasReduzidas} aula(s) a menos; parte reduzida ${v.parteMensal.toFixed(2).replace(".", ",")} por mês)`;
      if (v.aviso) add("AVISO_INDENIZADO", v.aviso.valor, `${base}: ${v.aviso.dias} dias de aviso prévio indenizado`);
      add("FERIAS_VENCIDAS_INDENIZADAS", v.feriasVencidas.valor, `${base}: ${v.feriasVencidas.dias} dias de férias vencidas`);
      add("FERIAS_PROPORC_INDENIZADAS", v.feriasProporcionais.valor, `${base}: ${v.feriasProporcionais.avos}/12 de férias proporcionais`);
      add("TERCO_FERIAS_INDENIZADAS", r2(v.feriasVencidas.terco + v.feriasProporcionais.terco), `${base}: 1/3 das férias indenizadas`);
    }
    return saida;
  };

  const resultados: { personId: string; c: CalculoDaPessoa; aplicados: AjusteAplicado[] }[] = [];
  let semVinculo = 0;
  for (const p of pessoas) {
    if (!p.dp2Vinculo) {
      semVinculo++;
      continue;
    }
    if (rescindidos.has(p.id)) {
      nomesRescindidos.push(p.name);
      continue;
    }
    // Os dias úteis do vale-transporte contados no calendário (MEL-1106): os do contrato no mês,
    // fora de férias, afastamento (qualquer motivo) e suspensão.
    const diasUteisDoVt =
      comp.tipo === "MENSAL"
        ? diasUteisDoValeTransporte({
            ano: comp.ano,
            mes: comp.mes,
            feriadosLocais: feriadosLocais.map((f) => f.data),
            calendario: { sabadoDescanso: cfg.parametros.sabadoDescanso, descansoDaJornada: cfg.parametros.descansoDaJornada },
            admissao: p.admissionDate ? p.admissionDate.toISOString().slice(0, 10) : null,
            desligamento: p.dismissalDate ? p.dismissalDate.toISOString().slice(0, 10) : null,
            semTrabalho: [
              ...(feriasDe.get(p.id) ?? []).flatMap((f) => (f.de && f.ate ? [{ de: f.de, ate: f.ate }] : [])),
              ...(afastamentosDe.get(p.id) ?? []).map((a) => ({ de: a.inicio, ate: a.fim })),
              ...suspensoes.filter((s) => s.personId === p.id).map((s) => periodoDaSuspensao(s.data.toISOString().slice(0, 10), s.dias)),
            ],
          })
        : undefined;
    // O salário vigente no mês, pelo histórico salarial (funcionalidade-760).
    const vinculo = {
      ...vinculoDoMotor(p.dp2Vinculo),
      ...(comp.tipo === "MENSAL" ? { salarioBase: salarioNoMes(historicoDe(p.id), fimDoMesIso, Number(p.dp2Vinculo.salarioBase)) } : {}),
      // As aulas do mês, antes de uma resilição posterior (funcionalidade-773).
      ...(p.dp2Vinculo.tipoSalario === "HORA_AULA" && comp.tipo === "MENSAL" ? { aulasSemanais: aulasNoMes(resilicoesDe(p.id), comp.ano, comp.mes, p.dp2Vinculo.aulasSemanais ?? 0) } : {}),
    };
    // 13º é só de empregado: sócio, autônomo e estagiário ficam fora; o
    // intermitente recebe o 13º a cada convocação (funcionalidade-759). A tela
    // «Quem entra no 13º» lê a mesma regra (bug-1057).
    if (comp.tipo !== "MENSAL" && !entraNoDecimoAnual(vinculo.categoria)) continue;
    if (comp.tipo === "DECIMO_1" && decimoNasFerias.has(p.id)) {
      nomesDoDecimoNasFerias.push(p.name);
      continue;
    }
    const daPessoa = eventos.filter((e) => e.personId === p.id);
    let c: CalculoDaPessoa;
    if (comp.tipo === "MENSAL") {
      c = calcularMesDaCategoria({
        ano: comp.ano,
        mes: comp.mes,
        admissao: p.admissionDate,
        desligamento: p.dismissalDate,
        vinculo,
        eventos: [
          ...daPessoa.map((e) => ({ rubrica: rubricaComBase(e.rubrica), quantidade: decOuNulo(e.quantidade), valor: decOuNulo(e.valor) })),
          ...fixas
            .filter((f) => f.personId === p.id && f.rubrica.ativa)
            .map((f) => ({ rubrica: rubricaComBase(f.rubrica), quantidade: decOuNulo(f.quantidade), valor: decOuNulo(f.valor), origem: "FIXA" as const })),
          ...eventosDasDiferencas(p.id),
          ...licencaPagaDe(p.id),
          ...verbasDaResilicaoDe(p.id),
        ],
        rubricas,
        tabelas: tab.tabelas,
        convencao: cfg.convencao,
        empresa: cfg.empresa,
        diasUteis,
        diasDeDescanso,
        feriadosLocais: feriadosLocais.length ? rotuloDosFeriados(feriadosLocais) : undefined,
        descricaoDoDescanso: descricaoDoDescanso({ sabadoDescanso: cfg.parametros.sabadoDescanso, descansoDaJornada: cfg.parametros.descansoDaJornada }),
        ferias: feriasDe.get(p.id),
        diasDeSuspensao: suspensaoDe(p.id),
        diasUteisDoVt,
        afastamentos: afastamentosDe.get(p.id),
        consignados: consignadosDe.get(p.id),
        outrasBasesInss: outrasDe(p.id),
        planos: planosDe(p.id),
        arredondamentoAnterior: arredondamentosAnteriores.get(p.id) ?? 0,
        convocacoes: convocacoesDe(p.id),
        aposentadoria: aposentadoriaDe(p.id),
      });
      if (p.reintegradoDesde) c.alertas.push(`Reintegrado(a) com efeitos desde ${p.reintegradoDesde.split("-").reverse().join("/")}: esta folha paga a partir desse dia.`);
      // Transferência no mês (funcionalidade-771): o fim do trecho não é desligamento.
      if (p.transferencia) {
        const br = (d: string) => d.split("-").reverse().join("/");
        c.alertas = c.alertas.filter((a) => !a.startsWith("Desligamento no mês"));
        if (p.transferencia.saiu) c.alertas.push(`Transferido(a) para outra empresa do grupo em ${br(p.transferencia.saiu)}: esta folha paga até a véspera, sem rescisão.`);
        if (p.transferencia.entrou) c.alertas.push(`Veio de outra empresa do grupo em ${br(p.transferencia.entrou)}: esta folha paga a partir do dia da transferência.`);
      }
    } else {
      c = await calcularDecimoDaPessoa(tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo === "DECIMO_1" ? 1 : 2, p, vinculo, rubricas, tab.tabelas, cfg.empresa, decimoDasResilicoes(resilicoesDe(p.id), comp.ano), outrasDe(p.id), decimoNasFerias.get(p.id) ?? 0);
    }
    const { calculo, aplicados } = aplicarAjustes(
      c,
      ajustes.filter((a) => a.personId === p.id).map((a) => ({ campo: a.campo, valor: dec(a.valor), motivo: a.motivo })),
      tab.tabelas.irrf.dados
    );
    resultados.push({ personId: p.id, c: calculo, aplicados });
  }

  const totais: TotaisDaCompetencia = { pessoas: resultados.length, proventos: 0, descontos: 0, liquido: 0, inss: 0, irrf: 0, fgts: 0, encargos: 0, provisoes: 0, alertas: 0, semVinculo, ...(nomesRescindidos.length ? { rescindidos: nomesRescindidos } : {}), ...(nomesDoDecimoNasFerias.length ? { decimoNasFerias: nomesDoDecimoNasFerias } : {}) };
  totais.ajustes = resultados.reduce((s, r) => s + r.aplicados.length, 0);
  for (const { c } of resultados) {
    totais.proventos += c.proventos;
    totais.descontos += c.descontos;
    totais.liquido += c.liquido;
    totais.inss += c.inss.valor;
    totais.irrf += c.irrf.valor;
    totais.fgts += c.fgts;
    totais.encargos += c.encargos.total;
    totais.provisoes += c.provisoes.total;
    totais.alertas += c.alertas.length;
  }
  for (const k of ["proventos", "descontos", "liquido", "inss", "irrf", "fgts", "encargos", "provisoes"] as const) totais[k] = r2(totais[k]);

  await prisma.$transaction([
    prisma.dp2Calculo.deleteMany({ where: { tenantId, competenciaId } }),
    prisma.dp2Calculo.createMany({
      data: resultados.map(({ personId, c, aplicados }) => ({
        tenantId,
        competenciaId,
        personId,
        proventos: c.proventos,
        descontos: c.descontos,
        liquido: c.liquido,
        baseInss: c.baseInss,
        inss: c.inss.valor,
        baseIrrf: c.irrf.base,
        irrf: c.irrf.valor,
        baseFgts: c.baseFgts,
        fgts: c.fgts,
        itens: json(c.itens),
        memoria: json({
          inss: c.inss.memoria,
          irrf: c.irrf.memoria,
          diasTrabalhados: c.diasTrabalhados,
          ...(c.diasDeSalario !== undefined ? { diasDeSalario: c.diasDeSalario } : {}),
          ajustes: aplicados,
          ...(c.inss.indMV ? { infoMV: { indMV: c.inss.indMV, outrasBases: c.inss.outrasBases ?? 0 } } : {}),
        }),
        encargos: json(c.encargos),
        provisoes: json(c.provisoes),
        alertas: json(c.alertas),
      })),
    }),
    prisma.dp2Competencia.update({ where: { id: competenciaId }, data: { situacao: "CALCULADA", calculadaEm: new Date(), totais: json(totais) } }),
  ]);
  return { ok: true, totais };
}

/**
 * Uma parcela do 13º no formato do cálculo mensal, para a mesma tela de
 * competência mostrar: média das variáveis do ano e, na 2ª, a 1ª já paga.
 */
async function calcularDecimoDaPessoa(
  tenantId: string,
  companyId: string,
  ano: number,
  mes: number,
  parcela: 1 | 2,
  p: { id: string; admissionDate: Date | null; dismissalDate: Date | null },
  vinculo: VinculoDoMotor,
  rubricas: Map<PapelDaRubrica, RubricaDoMotor>,
  tabelas: Parameters<typeof calcularDecimo>[0]["tabelas"],
  empresa: EmpresaDoMotor,
  resilicao?: { valor: number; memoria: string | null },
  outrasBasesInss = 0,
  pagoNasFerias = 0
): Promise<CalculoDaPessoa> {
  const media = await mediaDaPessoa(tenantId, p.id, competenciaDe(ano, Math.max(1, mes - 1)), "DECIMO", mes);
  let primeira = 0;
  if (parcela === 2) {
    const anterior = await getPrisma().dp2Calculo.findFirst({
      where: { tenantId, personId: p.id, competencia: { companyId, ano, tipo: "DECIMO_1" } },
      select: { proventos: true },
    });
    primeira = r2(dec(anterior?.proventos) + pagoNasFerias);
  }
  const d = calcularDecimo({
    parcela,
    ano,
    mesDoPagamento: mes,
    admissao: p.admissionDate,
    desligamento: p.dismissalDate,
    vinculo,
    mediaVariaveis: media.media,
    primeiraParcelaPaga: primeira,
    rubricas,
    tabelas,
    resilicao,
    outrasBasesInss,
  });
  const vazioInss = { base: 0, baseLimitada: 0, teto: 0, valor: 0, faixas: [], memoria: ["Sem INSS na 1ª parcela"] };
  const vazioIrrf = {
    rendimentos: 0,
    deducaoUsada: "LEGAL" as const,
    deducao: 0,
    base: 0,
    aliquota: 0,
    parcelaADeduzir: 0,
    impostoDaTabela: 0,
    reducao: 0,
    devido: 0,
    valor: 0,
    naoRetido: false,
    memoria: ["Sem IRRF na 1ª parcela"],
  };
  // Desonerada (funcionalidade-758): na transição da Lei 14.973/2024 não há patronal sobre o 13º.
  const patronalDoDecimo = empresa.cprbAliquota ? patronalDoDecimoDaDesonerada(ano) : 20;
  const encargoPct = empresa.patronalNoDas ? 0 : patronalDoDecimo + empresa.ratAliquota * empresa.fap + terceirosDa(empresa);
  const baseEncargos = parcela === 2 ? d.integral : 0;
  const patronal = r2((baseEncargos * encargoPct) / 100);
  // Aposentadoria especial (funcionalidade-763): o adicional também incide sobre o 13º.
  const especial = adicionalDaAposentadoriaEspecial(baseEncargos, empresa.patronalNoDas ? null : vinculo.grauExposicao);
  return {
    itens: d.itens,
    proventos: d.proventos,
    descontos: d.descontos,
    liquido: d.liquido,
    baseInss: d.inss?.base ?? 0,
    baseFgts: d.baseFgts,
    inss: d.inss ?? vazioInss,
    irrf: d.irrf ?? vazioIrrf,
    fgts: d.fgts,
    encargos: {
      base: baseEncargos,
      inssEmpresa: patronal,
      rat: 0,
      terceiros: 0,
      ...(especial.valor > 0 ? { aposentadoriaEspecial: especial.valor } : {}),
      fgts: d.fgts,
      total: r2(patronal + especial.valor + d.fgts),
      memoria: [
        ...d.memoria,
        `Média de variáveis: ${media.memoria}`,
        parcela === 2 ? `Patronal sobre o 13º: ${encargoPct.toFixed(2)}%` : "Patronal do 13º sai na 2ª parcela",
        ...(especial.valor > 0 ? [`Adicional da aposentadoria especial: ${especial.aliquota}% sobre o 13º = R$ ${especial.valor.toFixed(2).replace(".", ",")}`] : []),
      ],
    },
    provisoes: { base: 0, ferias: 0, tercoFerias: 0, decimo: 0, encargosFerias: 0, encargosDecimo: 0, total: 0, memoria: ["O 13º pago baixa a provisão"] },
    diasTrabalhados: d.avos,
    alertas: d.alertas,
  };
}

// ─── Avisos (25/11/2026, funcionalidade-757) ────────────────────────────────

/** Os avisos de vencimento dos colaboradores com contrato no DP 2 das empresas pedidas. */
export async function avisosDasEmpresas(tenantId: string, companyIds: readonly string[], hoje: string) {
  if (companyIds.length === 0) return [];
  const vinculos = await getPrisma().dp2Vinculo.findMany({
    where: { tenantId, companyId: { in: [...companyIds] }, person: { active: true } },
    select: {
      companyId: true,
      dadosEsocial: true,
      person: {
        select: {
          id: true,
          name: true,
          admissionDate: true,
          dismissalDate: true,
          dependentes: { select: { name: true, birthDate: true, relationship: true, isIRDependent: true, isSalarioFamilia: true } },
          dp2Ferias: { select: { aquisitivoInicio: true, aquisitivoFim: true, diasGozo: true, diasAbono: true, faltas: true, terco: true, tercoAbono: true } },
        },
      },
    },
  });
  const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  // O ASO periódico (07/12/2026, funcionalidade-757): o último S-2220 e o último
  // S-2240 de cada pessoa, os que valem (nem excluídos nem recusados).
  const sst = await getPrisma().dp2EventoEsocial.findMany({
    where: { tenantId, tipo: { in: ["S-2220", "S-2240"] }, situacao: { notIn: ["EXCLUIDO", "REJEITADO", "RETIFICADO", "TESTE"] }, personId: { in: vinculos.map((v) => v.person.id) } },
    select: { personId: true, tipo: true, xml: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  // Os anexos da pessoa com vencimento (CNH, certificados…), o mesmo campo que
  // alimenta o alerta DOC_EXPIRING de quem fez o upload.
  const anexos = await getPrisma().document.findMany({
    where: { tenantId, entityType: "PERSON", entityId: { in: vinculos.map((v) => v.person.id) }, expiresAt: { not: null } },
    select: { id: true, entityId: true, fileName: true, category: true, expiresAt: true },
  });
  const tag = (xml: string, nome: string) => xml.match(new RegExp(`<${nome}>([^<]*)</${nome}>`))?.[1] ?? null;
  const ultimoAsoDe = (personId: string) =>
    sst
      .filter((e) => e.personId === personId && e.tipo === "S-2220")
      .map((e) => ({ data: tag(e.xml, "dtAso"), tipoExame: tag(e.xml, "tpExameOcup") ?? "" }))
      .filter((a): a is { data: string; tipoExame: string } => !!a.data)
      .sort((a, b) => b.data.localeCompare(a.data))[0] ?? null;
  const expostoDe = (personId: string) => {
    const s2240 = sst.find((e) => e.personId === personId && e.tipo === "S-2240");
    if (!s2240) return null;
    const agentes = [...s2240.xml.matchAll(/<codAgNoc>([^<]*)<\/codAgNoc>/g)].map((m) => m[1]);
    return agentes.some((c) => c !== SEM_AGENTE_NOCIVO);
  };
  const historico = await historicoDeFerias(tenantId, vinculos.map((v) => v.person.id));
  return avisosDeVencimento(
    vinculos.map((v) => {
      const es = lerDadosEsocial(v.dadosEsocial);
      return {
        personId: v.person.id,
        nome: v.person.name,
        companyId: v.companyId,
        admissao: dia(v.person.admissionDate),
        desligamento: dia(v.person.dismissalDate),
        tipoContrato: es.tipoContrato,
        dataTermino: es.dataTermino,
        estagioPrevisaoTermino: es.estagioPrevisaoTermino,
        ferias: v.person.dp2Ferias.map((f) => ({ aquisitivoInicio: dia(f.aquisitivoInicio)!, aquisitivoFim: dia(f.aquisitivoFim), diasGozo: f.diasGozo, diasAbono: f.diasAbono, faltas: f.faltas, terco: Number(f.terco), tercoAbono: Number(f.tercoAbono) })),
        historico: historico.get(v.person.id),
        dependentes: v.person.dependentes.map((d) => ({ nome: d.name, nascimento: dia(d.birthDate), relacao: d.relationship, irrf: d.isIRDependent, salarioFamilia: d.isSalarioFamilia })),
        ultimoAso: ultimoAsoDe(v.person.id),
        expostoARisco: expostoDe(v.person.id),
        documentos: anexos.filter((d) => d.entityId === v.person.id).map((d) => ({ id: d.id, nome: d.fileName, categoria: d.category, vence: dia(d.expiresAt)! })),
      };
    }),
    hoje
  );
}

/** Os feriados estaduais e municipais da empresa que caem no mês (funcionalidade-863). */
export async function feriadosLocaisDoMes(tenantId: string, companyId: string, ano: number, mes: number): Promise<{ data: string; nome: string }[]> {
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { stateCode: true, codMunicipioIbge: true, city: true } });
  if (!empresa?.stateCode) return [];
  const cadastrados = await prisma.dp2Feriado.findMany({ where: { tenantId, uf: empresa.stateCode.toUpperCase() } });
  const daEmpresa = feriadosDaEmpresa(
    [
      // O cadastro do escritório primeiro: o nome dele vale quando cai na mesma data da base.
      ...cadastrados.map((f) => ({ nome: f.nome, uf: f.uf, codMunicipioIbge: f.codMunicipioIbge, municipio: f.municipio, data: f.data ? f.data.toISOString().slice(0, 10) : null, fixo: f.fixo, regra: ehRegraMovel(f.regra) ? f.regra : null })),
      ...FERIADOS_DO_BRASIL,
    ],
    { uf: empresa.stateCode, codMunicipioIbge: empresa.codMunicipioIbge, cidade: empresa.city }
  );
  return feriadosNoMes(daEmpresa, ano, mes);
}
