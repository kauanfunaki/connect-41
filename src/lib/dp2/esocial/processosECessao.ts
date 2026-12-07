// Processos, registro preliminar e cessão no eSocial (01/12/2026,
// funcionalidade-756), conferidos contra o leiaute S-1.3 (cons. até NT
// 08/2026, gov.br):
// - S-1070 (evtTabProcesso): processo administrativo ou judicial da empresa,
//   com as suspensões de exigibilidade (inclusão, alteração, exclusão);
// - S-2190 (evtAdmPrelim): registro preliminar do trabalhador, antes do S-2200;
// - S-2231 (evtCessao): início e fim da cessão ou exercício em outro órgão;
// - S-2500 (evtProcTrab): processo trabalhista (judicial, CCP/NINTER ou
//   Justiça Comum) do trabalhador com vínculo no eSocial sem mudança de datas
//   (tpContr 1), com as bases de INSS e FGTS de cada mês;
// - S-2501 (evtContProc): os tributos do processo no mês do pagamento. No
//   S-2501, os campos de ideTrab, calcTrib, infoCRContrib e infoCRIRRF são
//   ATRIBUTOS do XML, não elementos (leiaute: Elem. "A").
// O que o leiaute exige e falta vira pendência; o DP corrige e gera de novo.
//
// Puro, sem banco.

import { AMBIENTE, PROCESSO_DE_EMISSAO, VERSAO_DO_PROCESSO } from "./leiaute";
import { decimal, el, type No } from "./xml";
import { envelope, ideEmpregador, type EventoGerado, type GeradorDeId, type EmpregadorEsocial, type Pendencia } from "./eventos";
import { cnpjValido, cpfValido, digitos } from "./documentos";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

const falta = (onde: Pendencia["onde"], texto: string): Pendencia => ({ onde, texto, link: null, bloqueia: true });
const aviso = (onde: Pendencia["onde"], texto: string): Pendencia => ({ onde, texto, link: null, bloqueia: false });

const ideEventoComRetificacao = (retifica: string | null) =>
  el("ideEvento", [el("indRetif", retifica ? "2" : "1"), el("nrRecibo", retifica), el("tpAmb", AMBIENTE), el("procEmi", PROCESSO_DE_EMISSAO), el("verProc", VERSAO_DO_PROCESSO)]);
const ideEventoDeTabela = () => el("ideEvento", [el("tpAmb", AMBIENTE), el("procEmi", PROCESSO_DE_EMISSAO), el("verProc", VERSAO_DO_PROCESSO)]);

/** Elemento só de atributos (o S-2501 usa assim); atributo vazio não sai. */
function comAtributos(tag: string, atributos: Record<string, string | null | undefined>, filhos: (No | null)[] = []): No {
  const a: Record<string, string> = {};
  for (const [k, v] of Object.entries(atributos)) if (v !== null && v !== undefined && v !== "") a[k] = v;
  return { tag, atributos: a, filhos };
}

// ─── S-1070 Processos administrativos e judiciais ───────────────────────────

export const TIPOS_DE_PROCESSO: [string, string][] = [
  ["1", "Administrativo"],
  ["2", "Judicial"],
  ["4", "Processo FAP de exercício anterior a 2019"],
];
export const SUSPENSOES: [string, string][] = [
  ["01", "Liminar em mandado de segurança"],
  ["02", "Depósito judicial do montante integral"],
  ["03", "Depósito administrativo do montante integral"],
  ["04", "Antecipação de tutela"],
  ["05", "Liminar em medida cautelar"],
  ["08", "Sentença em mandado de segurança favorável ao contribuinte"],
  ["09", "Sentença em ação ordinária favorável e confirmada pelo TRF"],
  ["10", "Acórdão do TRF favorável ao contribuinte"],
  ["11", "Acórdão do STJ em recurso especial favorável"],
  ["12", "Acórdão do STF em recurso extraordinário favorável"],
  ["13", "Sentença de 1ª instância não transitada em julgado com efeito suspensivo"],
  ["14", "Contestação administrativa FAP"],
  ["90", "Decisão definitiva a favor do contribuinte"],
  ["92", "Sem suspensão da exigibilidade"],
];
const SUSPENSAO_POR_TIPO: Record<string, string[]> = { "1": ["03", "14", "92"], "2": ["01", "02", "04", "05", "08", "09", "10", "11", "12", "13", "90", "92"], "4": ["14"] };

export type Suspensao = { codSusp: string; indSusp: string; dtDecisao: string; indDeposito: "S" | "N" };
export type ProcessoDaEmpresa = {
  operacao: "INCLUSAO" | "ALTERACAO" | "EXCLUSAO";
  tpProc: string;
  nrProc: string;
  iniValid: string;
  fimValid: string | null;
  /** 1 = próprio contribuinte; 2 = outra entidade. Obrigatório no judicial. */
  indAutoria: string | null;
  /** 1 = tributária (ou tributária e FGTS); 7 = só FGTS e/ou contribuição social rescisória. */
  indMatProc: string;
  observacao: string | null;
  vara: { uf: string; codMunic: string; idVara: string } | null;
  suspensoes: Suspensao[];
};

/** Lê as suspensões coladas, uma por linha: código; indicativo (01…92); data da decisão (DD/MM/AAAA); depósito (S/N). */
export function lerSuspensoes(texto: string): { ok: true; suspensoes: Suspensao[] } | { ok: false; erro: string } {
  const saida: Suspensao[] = [];
  for (const [i, bruta] of texto.split(/\r?\n/).entries()) {
    if (!bruta.trim()) continue;
    const [cod, ind, data, dep] = bruta.split(/[;\t]/).map((x) => x.trim());
    const dt = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data ?? "");
    if (!/^\d{1,14}$/.test(cod ?? "") || !SUSPENSOES.some(([c]) => c === (ind ?? "").padStart(2, "0")) || !dt || !/^[SN]$/i.test(dep ?? "")) {
      return { ok: false, erro: `Suspensão da linha ${i + 1}: use código; indicativo (01 a 92); data da decisão (DD/MM/AAAA); depósito (S ou N).` };
    }
    saida.push({ codSusp: cod, indSusp: ind.padStart(2, "0"), dtDecisao: `${dt[3]}-${dt[2]}-${dt[1]}`, indDeposito: dep.toUpperCase() as "S" | "N" });
  }
  return { ok: true, suspensoes: saida };
}

/**
 * Dígito verificador do número único do processo judicial (CNJ, Resolução 65/2008):
 * NNNNNNN-DD.AAAA.J.TR.OOOO, com o módulo 97 de N+AAAA+J+TR+OOOO+DD igual a 1. O eSocial
 * recusa o número que não confere (ocorrência 282 na produção restrita, 07/12/2026).
 */
export function processoJudicialValido(nr: string): boolean {
  const d = digitos(nr);
  if (!/^\d{20}$/.test(d)) return false;
  let resto = 0;
  for (const c of d.slice(0, 7) + d.slice(9) + d.slice(7, 9)) resto = (resto * 10 + Number(c)) % 97;
  return resto === 1;
}

const DIGITO_DO_PROCESSO = "O número do processo judicial não confere com o dígito verificador (NNNNNNN-DD.AAAA.J.TR.OOOO). Confira na capa do processo.";

export function pendenciasDoProcesso(p: ProcessoDaEmpresa): Pendencia[] {
  const pend: Pendencia[] = [];
  const nr = digitos(p.nrProc);
  const tamanhos: Record<string, number[]> = { "1": [17, 21], "2": [20], "4": [16] };
  if (!tamanhos[p.tpProc]) pend.push(falta("empresa", "Tipo de processo: 1 administrativo, 2 judicial ou 4 FAP anterior a 2019."));
  else if (!tamanhos[p.tpProc].includes(nr.length)) pend.push(falta("empresa", `O número do processo ${p.tpProc === "2" ? "judicial tem 20" : p.tpProc === "1" ? "administrativo tem 17 ou 21" : "FAP tem 16"} algarismos (tem ${nr.length}).`));
  else if (p.tpProc === "2" && !processoJudicialValido(nr)) pend.push(falta("empresa", DIGITO_DO_PROCESSO));
  if (!MES.test(p.iniValid)) pend.push(falta("empresa", "Informe o início da validade (mês/ano)."));
  if (p.fimValid && (!MES.test(p.fimValid) || p.fimValid < p.iniValid)) pend.push(falta("empresa", "O fim da validade é antes do início."));
  if (p.operacao === "EXCLUSAO") return pend;
  if (p.tpProc === "2" && !p.indAutoria) pend.push(falta("empresa", "No processo judicial, informe a autoria (próprio contribuinte ou outra entidade)."));
  if (p.indMatProc !== "1" && p.indMatProc !== "7") pend.push(falta("empresa", "Matéria do processo: 1 tributária (ou tributária e FGTS) ou 7 só FGTS e contribuição rescisória."));
  if (p.tpProc === "2" && p.indMatProc === "1") {
    if (!p.vara || !UFS.includes(p.vara.uf) || !/^\d{7}$/.test(p.vara.codMunic) || !/^\d{1,4}$/.test(p.vara.idVara)) pend.push(falta("empresa", "Processo judicial tributário: informe a UF, o município (IBGE) e o código da vara."));
  }
  if (p.indMatProc === "1" && p.suspensoes.length === 0) pend.push(falta("empresa", "Matéria tributária: informe ao menos uma suspensão (ou 92, sem suspensão)."));
  for (const s of p.suspensoes) {
    if (SUSPENSAO_POR_TIPO[p.tpProc] && !SUSPENSAO_POR_TIPO[p.tpProc].includes(s.indSusp)) pend.push(falta("empresa", `Suspensão ${s.codSusp}: o indicativo ${s.indSusp} não vale para este tipo de processo.`));
    if (s.indSusp === "90" && s.indDeposito !== "N") pend.push(falta("empresa", `Suspensão ${s.codSusp}: decisão definitiva (90) vai sem depósito.`));
    if ((s.indSusp === "02" || s.indSusp === "03") && s.indDeposito !== "S") pend.push(falta("empresa", `Suspensão ${s.codSusp}: depósito do montante integral (02/03) vai com depósito = S.`));
    if (!DATA.test(s.dtDecisao)) pend.push(falta("empresa", `Suspensão ${s.codSusp}: data da decisão inválida.`));
  }
  if (new Set(p.suspensoes.map((s) => s.codSusp)).size !== p.suspensoes.length) pend.push(falta("empresa", "Há código de suspensão repetido."));
  return pend;
}

export function eventoS1070(e: EmpregadorEsocial, p: ProcessoDaEmpresa, novoId: GeradorDeId): EventoGerado {
  const pendencias = pendenciasDoProcesso(p);
  if (!cnpjValido(e.cnpj)) pendencias.push(falta("empresa", "CNPJ da empresa inválido ou ausente no cadastro."));
  const ideProcesso = el("ideProcesso", [el("tpProc", p.tpProc), el("nrProc", digitos(p.nrProc)), el("iniValid", p.iniValid), el("fimValid", p.fimValid)]);
  const dadosProc = el("dadosProc", [
    el("indAutoria", p.tpProc === "2" ? p.indAutoria : null),
    el("indMatProc", p.indMatProc),
    el("observacao", p.observacao?.slice(0, 255)),
    p.tpProc === "2" && p.indMatProc === "1" && p.vara ? el("dadosProcJud", [el("ufVara", p.vara.uf), el("codMunic", p.vara.codMunic), el("idVara", p.vara.idVara)]) : null,
    ...(p.indMatProc === "1" ? p.suspensoes.map((s) => el("infoSusp", [el("codSusp", s.codSusp), el("indSusp", s.indSusp), el("dtDecisao", s.dtDecisao), el("indDeposito", s.indDeposito)])) : []),
  ]);
  const operacao = p.operacao === "INCLUSAO" ? el("inclusao", [ideProcesso, dadosProc]) : p.operacao === "ALTERACAO" ? el("alteracao", [ideProcesso, dadosProc]) : el("exclusao", [ideProcesso]);
  const id = novoId();
  const xml = envelope("S-1070", id, [ideEventoDeTabela(), ideEmpregador(e.cnpj), el("infoProcesso", [operacao])]);
  return { tipo: "S-1070", referencia: `${p.tpProc}-${digitos(p.nrProc)}`, personId: null, idEvento: id, xml, pendencias };
}

// ─── S-2190 Registro preliminar ─────────────────────────────────────────────

export type RegistroPreliminar = {
  personId: string;
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  admissao: string | null;
  matricula: string | null;
  categoria: string;
  /** 1 urbano, 2 rural; nulo para 721, 722, 771 e 901. */
  natAtividade: string | null;
  ctps: { cbo: string | null; salario: number; undSalFixo: string; tpContr: string; dtTerm: string | null } | null;
};

const SEM_NATUREZA = new Set(["721", "722", "771", "901"]);
const empregadoOuAgente = (c: string) => c.startsWith("1") || c.startsWith("3");

export function eventoS2190(e: EmpregadorEsocial, r: RegistroPreliminar, novoId: GeradorDeId, retifica: string | null = null): EventoGerado {
  const pendencias: Pendencia[] = [];
  if (!cnpjValido(e.cnpj)) pendencias.push(falta("empresa", "CNPJ da empresa inválido ou ausente no cadastro."));
  if (!cpfValido(r.cpf)) pendencias.push(falta("colaborador", `${r.nome}: CPF inválido ou ausente.`));
  if (!r.nascimento) pendencias.push(falta("colaborador", `${r.nome}: informe a data de nascimento.`));
  if (!r.admissao) pendencias.push(falta("colaborador", `${r.nome}: informe a data de admissão.`));
  else if (r.nascimento && r.admissao <= r.nascimento) pendencias.push(falta("colaborador", `${r.nome}: a admissão é antes do nascimento.`));
  if (!r.matricula) pendencias.push(falta("colaborador", `${r.nome}: informe a matrícula do eSocial no contrato.`));
  else if (r.matricula.toLowerCase().startsWith("esocial")) pendencias.push(falta("colaborador", `${r.nome}: a matrícula não pode começar com "eSocial".`));
  const natureza = SEM_NATUREZA.has(r.categoria) ? null : r.categoria === "104" ? "1" : r.categoria === "102" ? "2" : (r.natAtividade ?? "1");
  // infoRegCTPS: obrigatório para empregado e agente público admitidos a partir de 02/01/2026.
  const pedeCtps = empregadoOuAgente(r.categoria) && !!r.admissao && r.admissao >= "2026-01-02";
  if (pedeCtps) {
    if (!r.ctps?.cbo || !/^\d{6}$/.test(r.ctps.cbo)) pendencias.push(falta("colaborador", `${r.nome}: informe o CBO do cargo (6 dígitos) no contrato.`));
    if (r.ctps && r.ctps.tpContr === "2" && !r.ctps.dtTerm) pendencias.push(falta("colaborador", `${r.nome}: contrato por prazo determinado sem a data de término.`));
    if (r.categoria === "103" && r.ctps && r.ctps.tpContr !== "2") pendencias.push(falta("colaborador", `${r.nome}: aprendiz (103) é contrato por prazo determinado em dias.`));
  }
  const id = novoId();
  const ctps = (pedeCtps || (empregadoOuAgente(r.categoria) && r.ctps?.cbo)) && r.ctps
    ? el("infoRegCTPS", [
        el("CBOCargo", r.ctps.cbo),
        el("vrSalFx", decimal(r.ctps.undSalFixo === "7" ? 0 : r.ctps.salario)),
        el("undSalFixo", r.ctps.undSalFixo),
        el("tpContr", r.ctps.tpContr),
        el("dtTerm", r.ctps.tpContr === "2" ? r.ctps.dtTerm : null),
      ])
    : null;
  const xml = envelope("S-2190", id, [
    ideEventoComRetificacao(retifica),
    ideEmpregador(e.cnpj),
    el("infoRegPrelim", [
      el("cpfTrab", digitos(r.cpf)),
      el("dtNascto", r.nascimento),
      el("dtAdm", r.admissao),
      el("matricula", r.matricula),
      el("codCateg", r.categoria),
      el("natAtividade", natureza),
      ctps,
    ]),
  ]);
  return { tipo: "S-2190", referencia: `${digitos(r.cpf) || r.nome} · ${r.matricula ?? "sem matrícula"}`, personId: r.personId, idEvento: id, xml, pendencias };
}

// ─── S-2231 Cessão ──────────────────────────────────────────────────────────

export type Cessao = { inicio: { data: string; cnpjCess: string; respRemun: "S" | "N" } | null; fim: { data: string } | null };

export function eventoS2231(e: EmpregadorEsocial, t: { personId: string; nome: string; cpf: string | null; matricula: string | null }, c: Cessao, novoId: GeradorDeId, hoje: string): EventoGerado {
  const pendencias: Pendencia[] = [];
  if (!cnpjValido(e.cnpj)) pendencias.push(falta("empresa", "CNPJ da empresa inválido ou ausente no cadastro."));
  if (!cpfValido(t.cpf)) pendencias.push(falta("colaborador", `${t.nome}: CPF inválido ou ausente.`));
  if (!t.matricula) pendencias.push(falta("colaborador", `${t.nome}: informe a matrícula do eSocial no contrato.`));
  if (!!c.inicio === !!c.fim) pendencias.push(falta("colaborador", "Informe o início ou o fim da cessão (um dos dois)."));
  if (c.inicio) {
    if (!DATA.test(c.inicio.data) || c.inicio.data > hoje) pendencias.push(falta("colaborador", "A data de início da cessão não pode ser posterior a hoje."));
    if (!cnpjValido(c.inicio.cnpjCess)) pendencias.push(falta("colaborador", "Informe o CNPJ do órgão ou empregador cessionário."));
    else if (digitos(c.inicio.cnpjCess).slice(0, 8) === digitos(e.cnpj).slice(0, 8)) pendencias.push(aviso("colaborador", "O cessionário tem a mesma raiz de CNPJ da empresa: o eSocial só aceita se a empresa for da administração pública."));
  }
  if (c.fim && (!DATA.test(c.fim.data) || c.fim.data > hoje)) pendencias.push(falta("colaborador", "A data de término da cessão não pode ser posterior a hoje."));
  const id = novoId();
  const xml = envelope("S-2231", id, [
    ideEventoComRetificacao(null),
    ideEmpregador(e.cnpj),
    el("ideVinculo", [el("cpfTrab", digitos(t.cpf)), el("matricula", t.matricula)]),
    el("infoCessao", [
      c.inicio ? el("iniCessao", [el("dtIniCessao", c.inicio.data), el("cnpjCess", digitos(c.inicio.cnpjCess)), el("respRemun", c.inicio.respRemun)]) : null,
      c.fim ? el("fimCessao", [el("dtTermCessao", c.fim.data)]) : null,
    ]),
  ]);
  return { tipo: "S-2231", referencia: `${digitos(t.cpf) || t.nome} · ${c.inicio ? `início ${c.inicio.data}` : `fim ${c.fim?.data ?? ""}`}`, personId: t.personId, idEvento: id, xml, pendencias };
}

// ─── S-2500 Processo trabalhista ────────────────────────────────────────────

export const ORIGENS_DO_PROCESSO: [string, string][] = [
  ["1", "Processo judicial trabalhista"],
  ["2", "Demanda na CCP ou no NINTER"],
  ["3", "Processo da Justiça Comum"],
];
export const REPERCUSSOES: [string, string][] = [
  ["1", "Com repercussão tributária e/ou FGTS (tributos no S-2501)"],
  ["2", "Sem repercussão tributária nem FGTS"],
  ["3", "Só para a declaração do IR (rendimentos no S-2501)"],
  ["4", "Só para a declaração do IR, pago por depósito judicial"],
  ["5", "Com repercussão tributária e/ou FGTS, pago por depósito judicial"],
];

export type PeriodoDoProcesso = { perRef: string; vrBcCpMensal: number; vrBcCp13: number; vrBcFGTSProcTrab: number };

export type ProcessoTrabalhista = {
  origem: string;
  nrProcTrab: string;
  observacao: string | null;
  /** origem 1 ou 3: a data da sentença ou do acordo homologado e a vara. */
  judicial: { dtSent: string; uf: string; codMunic: string; idVara: string } | null;
  /** origem 2: a data do acordo, o âmbito (1 empresa, 2 sindicato, 3 NINTER) e o CNPJ do sindicato. */
  ccp: { dtCCP: string; tpCCP: string; cnpjCCP: string | null } | null;
  trabalhador: { personId: string; nome: string; cpf: string | null; matricula: string | null; categoria: string; grauExp: string | null };
  /** Só o tpContr 1: vínculo no eSocial, sem mudar admissão nem desligamento. */
  reintegracao: boolean;
  estabelecimento: string;
  /** 1 = CNPJ; 3 = CAEPF (o empregador doméstico, funcionalidade-777). */
  estabelecimentoTpInsc?: string;
  compIni: string;
  compFim: string;
  indReperc: string;
  periodos: PeriodoDoProcesso[];
};

/** Lê os meses colados, um por linha: AAAA-MM (ou MM/AAAA); base do INSS; base do INSS do 13º; base do FGTS. */
export function lerPeriodos(texto: string): { ok: true; periodos: PeriodoDoProcesso[] } | { ok: false; erro: string } {
  const saida: PeriodoDoProcesso[] = [];
  const num = (v: string | undefined) => {
    const t = (v ?? "").trim();
    if (!t) return 0;
    const n = Number(t.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
  };
  for (const [i, bruta] of texto.split(/\r?\n/).entries()) {
    if (!bruta.trim()) continue;
    const [mes, cp, cp13, fgts] = bruta.split(/[;\t]/).map((x) => x.trim());
    const br = /^(\d{2})\/(\d{4})$/.exec(mes ?? "");
    const perRef = br ? `${br[2]}-${br[1]}` : (mes ?? "");
    const valores = [num(cp), num(cp13), num(fgts)];
    if (!MES.test(perRef) || valores.some((v) => Number.isNaN(v))) return { ok: false, erro: `Mês da linha ${i + 1}: use AAAA-MM; base do INSS; base do INSS do 13º; base do FGTS (valores com vírgula).` };
    if (saida.some((p) => p.perRef === perRef)) return { ok: false, erro: `O mês ${perRef} aparece duas vezes.` };
    saida.push({ perRef, vrBcCpMensal: valores[0], vrBcCp13: valores[1], vrBcFGTSProcTrab: valores[2] });
  }
  return { ok: true, periodos: saida.sort((a, b) => a.perRef.localeCompare(b.perRef)) };
}

export function pendenciasDoProcessoTrabalhista(p: ProcessoTrabalhista, hoje: string): Pendencia[] {
  const pend: Pendencia[] = [];
  const nr = digitos(p.nrProcTrab);
  if (!["1", "2", "3"].includes(p.origem)) pend.push(falta("colaborador", "Origem: 1 judicial trabalhista, 2 CCP/NINTER ou 3 Justiça Comum."));
  if ((p.origem === "1" || p.origem === "3") && nr.length !== 20) pend.push(falta("colaborador", `O processo judicial tem 20 algarismos (tem ${nr.length}).`));
  else if ((p.origem === "1" || p.origem === "3") && !processoJudicialValido(nr)) pend.push(falta("colaborador", DIGITO_DO_PROCESSO));
  if (p.origem === "2" && nr.length !== 15) pend.push(falta("colaborador", `O número da CCP/NINTER tem 15 algarismos (tem ${nr.length}).`));
  if (p.origem === "1" || p.origem === "3") {
    const j = p.judicial;
    if (!j || !DATA.test(j.dtSent) || j.dtSent > hoje) pend.push(falta("colaborador", "Informe a data da sentença (ou do acordo homologado), até hoje."));
    if (!j || !UFS.includes(j.uf) || !/^\d{7}$/.test(j.codMunic) || !/^\d{1,4}$/.test(j.idVara)) pend.push(falta("colaborador", "Informe a UF, o município (IBGE) e o código da vara."));
    // A partir de 27/04/2026: o 14º algarismo é 5 na Justiça do Trabalho e 4 ou 8 na Justiça Comum.
    if (j && j.dtSent >= "2026-04-27" && nr.length === 20) {
      if (p.origem === "1" && nr[13] !== "5") pend.push(falta("colaborador", "Processo da Justiça do Trabalho: o 14º algarismo do número é 5."));
      if (p.origem === "3" && nr[13] !== "4" && nr[13] !== "8") pend.push(falta("colaborador", "Processo da Justiça Comum: o 14º algarismo do número é 4 ou 8."));
    }
  }
  if (p.origem === "2") {
    const c = p.ccp;
    if (!c || !DATA.test(c.dtCCP) || c.dtCCP > hoje) pend.push(falta("colaborador", "Informe a data do acordo na CCP/NINTER, até hoje."));
    if (!c || !["1", "2", "3"].includes(c.tpCCP)) pend.push(falta("colaborador", "Âmbito da CCP: 1 empresa, 2 sindicato ou 3 NINTER."));
    if (c && (c.tpCCP === "2" || c.tpCCP === "3") && !cnpjValido(c.cnpjCCP)) pend.push(falta("colaborador", "Na CCP de sindicato ou no NINTER, informe o CNPJ do sindicato."));
  }
  if (!cpfValido(p.trabalhador.cpf)) pend.push(falta("colaborador", `${p.trabalhador.nome}: CPF inválido ou ausente.`));
  if (!p.trabalhador.matricula) pend.push(falta("colaborador", `${p.trabalhador.nome}: informe a matrícula do eSocial no contrato.`));
  if ((p.estabelecimentoTpInsc ?? "1") === "1" ? !cnpjValido(p.estabelecimento) : digitos(p.estabelecimento).length !== 14) pend.push(falta("empresa", "Inscrição do estabelecimento inválida."));
  if (!MES.test(p.compIni) || !MES.test(p.compFim) || p.compFim < p.compIni) pend.push(falta("colaborador", "Informe as competências inicial e final do processo (a final igual ou depois da inicial)."));
  else if (p.compFim > hoje.slice(0, 7)) pend.push(falta("colaborador", "A competência final não pode ser depois do mês atual."));
  if (!REPERCUSSOES.some(([c]) => c === p.indReperc)) pend.push(falta("colaborador", "Escolha a repercussão do processo."));
  for (const per of p.periodos) if (per.perRef < p.compIni || per.perRef > p.compFim) pend.push(falta("colaborador", `O mês ${per.perRef} está fora das competências do processo.`));
  if ((p.indReperc === "1" || p.indReperc === "5") && MES.test(p.compIni) && MES.test(p.compFim)) {
    const [ai, mi] = p.compIni.split("-").map(Number);
    const [af, mf] = p.compFim.split("-").map(Number);
    const meses = (af - ai) * 12 + (mf - mi) + 1;
    if (p.periodos.length !== meses) pend.push(aviso("colaborador", `Com repercussão tributária, o eSocial espera um mês para cada competência do processo (${meses}); há ${p.periodos.length}.`));
  }
  return pend;
}

export function eventoS2500(e: EmpregadorEsocial, p: ProcessoTrabalhista, novoId: GeradorDeId, hoje: string, retifica: string | null = null): EventoGerado {
  const pendencias = pendenciasDoProcessoTrabalhista(p, hoje);
  if (!cnpjValido(e.cnpj)) pendencias.push(falta("empresa", "CNPJ da empresa inválido ou ausente no cadastro."));
  const t = p.trabalhador;
  const empregado = t.categoria.startsWith("1");
  const id = novoId();
  const xml = envelope("S-2500", id, [
    ideEventoComRetificacao(retifica),
    ideEmpregador(e.cnpj),
    el("infoProcesso", [
      el("origem", p.origem),
      el("nrProcTrab", digitos(p.nrProcTrab)),
      el("obsProcTrab", p.observacao?.slice(0, 999)),
      el("dadosCompl", [
        p.origem !== "2" && p.judicial ? el("infoProcJud", [el("dtSent", p.judicial.dtSent), el("ufVara", p.judicial.uf), el("codMunic", p.judicial.codMunic), el("idVara", p.judicial.idVara)]) : null,
        p.origem === "2" && p.ccp ? el("infoCCP", [el("dtCCP", p.ccp.dtCCP), el("tpCCP", p.ccp.tpCCP), el("cnpjCCP", p.ccp.tpCCP === "1" ? null : digitos(p.ccp.cnpjCCP))]) : null,
      ]),
    ]),
    el("ideTrab", [
      el("cpfTrab", digitos(t.cpf)),
      el("infoContr", [
        el("tpContr", "1"),
        el("indContr", "S"),
        el("indReint", p.reintegracao ? "S" : "N"),
        el("indCateg", "N"),
        el("indNatAtiv", "N"),
        el("indMotDeslig", "N"),
        el("matricula", t.matricula),
        el("ideEstab", [
          el("tpInsc", p.estabelecimentoTpInsc ?? "1"),
          el("nrInsc", digitos(p.estabelecimento)),
          el("infoVlr", [
            el("compIni", p.compIni),
            el("compFim", p.compFim),
            el("indReperc", p.indReperc),
            ...p.periodos.map((per) =>
              el("idePeriodo", [
                el("perRef", per.perRef),
                el("baseCalculo", [
                  el("vrBcCpMensal", decimal(per.vrBcCpMensal)),
                  el("vrBcCp13", per.vrBcCp13 > 0 ? decimal(per.vrBcCp13) : null),
                  empregado ? el("infoAgNocivo", [el("grauExp", /^[1-4]$/.test(t.grauExp ?? "") ? t.grauExp : "1")]) : null,
                ]),
                per.vrBcFGTSProcTrab > 0 ? el("infoFGTS", [el("vrBcFGTSProcTrab", decimal(per.vrBcFGTSProcTrab))]) : null,
              ])
            ),
          ]),
        ]),
      ]),
    ]),
  ]);
  return { tipo: "S-2500", referencia: `${digitos(p.nrProcTrab)} · ${digitos(t.cpf) || t.nome}`, personId: t.personId, idEvento: id, xml, pendencias };
}

// ─── S-2501 Tributos do processo trabalhista ────────────────────────────────

/** Códigos de receita do IRRF no S-2501. */
export const CR_DO_IRRF: [string, string][] = [
  ["593656", "IRRF — decisão da Justiça do Trabalho"],
  ["056152", "IRRF — CCP/NINTER"],
  ["188951", "IRRF — rendimentos recebidos acumuladamente (RRA)"],
];

export type CalculoDoMes = { perRef: string; vrBcCpMensal: number; vrBcCp13: number; contribuicoes: { tpCR: string; vrCR: number }[] };
export type TributosDoProcesso = {
  nrProcTrab: string;
  perApurPgto: string;
  observacao: string | null;
  trabalhador: { personId: string; nome: string; cpf: string | null };
  calculos: CalculoDoMes[];
  irrf: { tpCR: string; vrCR: number; vrCR13: number | null } | null;
};

/**
 * Lê os meses e as contribuições colados, um mês por linha: AAAA-MM; base do
 * INSS; base do INSS do 13º; e os códigos de receita com o valor (CR=valor,
 * separados por espaço), da Tabela 29.
 */
export function lerCalculos(texto: string): { ok: true; calculos: CalculoDoMes[] } | { ok: false; erro: string } {
  const saida: CalculoDoMes[] = [];
  const num = (v: string) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100) / 100;
  for (const [i, bruta] of texto.split(/\r?\n/).entries()) {
    if (!bruta.trim()) continue;
    const [mes, cp, cp13, crs] = bruta.split(/[;\t]/).map((x) => x.trim());
    const br = /^(\d{2})\/(\d{4})$/.exec(mes ?? "");
    const perRef = br ? `${br[2]}-${br[1]}` : (mes ?? "");
    const base = num(cp || "0");
    const base13 = num(cp13 || "0");
    const contribuicoes: CalculoDoMes["contribuicoes"] = [];
    for (const par of (crs ?? "").split(/\s+/).filter(Boolean)) {
      const m = /^(\d{6})=([\d.,]+)$/.exec(par);
      if (!m || !(num(m[2]) > 0)) return { ok: false, erro: `Linha ${i + 1}: cada contribuição é CR=valor, com o código de 6 dígitos da Tabela 29 (ex.: 113851=850,00).` };
      contribuicoes.push({ tpCR: m[1], vrCR: num(m[2]) });
    }
    if (!MES.test(perRef) || !(base >= 0) || !(base13 >= 0)) return { ok: false, erro: `Linha ${i + 1}: use AAAA-MM; base do INSS; base do INSS do 13º; CR=valor.` };
    saida.push({ perRef, vrBcCpMensal: base, vrBcCp13: base13, contribuicoes });
  }
  return { ok: true, calculos: saida.sort((a, b) => a.perRef.localeCompare(b.perRef)) };
}

export function eventoS2501(e: EmpregadorEsocial, t: TributosDoProcesso, periodosDoS2500: readonly string[] | null, novoId: GeradorDeId, retifica: string | null = null): EventoGerado {
  const pendencias: Pendencia[] = [];
  if (!cnpjValido(e.cnpj)) pendencias.push(falta("empresa", "CNPJ da empresa inválido ou ausente no cadastro."));
  if (!cpfValido(t.trabalhador.cpf)) pendencias.push(falta("colaborador", `${t.trabalhador.nome}: CPF inválido ou ausente.`));
  const nr = digitos(t.nrProcTrab);
  if (nr.length !== 20 && nr.length !== 15) pendencias.push(falta("colaborador", "O número do processo tem 20 algarismos (ou 15 na CCP/NINTER)."));
  else if (nr.length === 20 && !processoJudicialValido(nr)) pendencias.push(falta("colaborador", DIGITO_DO_PROCESSO));
  if (!MES.test(t.perApurPgto)) pendencias.push(falta("colaborador", "Informe o mês do pagamento (perApurPgto)."));
  if (!periodosDoS2500) pendencias.push(falta("colaborador", "Gere antes o S-2500 deste processo para o trabalhador: o S-2501 só vale para processo declarado."));
  for (const c of t.calculos) if (periodosDoS2500 && !periodosDoS2500.includes(c.perRef)) pendencias.push(falta("colaborador", `O mês ${c.perRef} não está no S-2500 do processo.`));
  if (t.calculos.length === 0 && !t.irrf) pendencias.push(falta("colaborador", "Informe as contribuições de ao menos um mês ou o IRRF."));
  if (t.irrf && !CR_DO_IRRF.some(([c]) => c === t.irrf!.tpCR)) pendencias.push(falta("colaborador", "Código de receita do IRRF: 593656, 056152 ou 188951."));
  if (t.irrf?.tpCR === "188951" && t.irrf.vrCR13) pendencias.push(falta("colaborador", "No RRA (188951) não se informa o IRRF do 13º."));
  const id = novoId();
  const xml = envelope("S-2501", id, [
    ideEventoComRetificacao(retifica),
    ideEmpregador(e.cnpj),
    el("ideProc", [el("nrProcTrab", nr), el("perApurPgto", t.perApurPgto), el("obs", t.observacao?.slice(0, 999))]),
    comAtributos("ideTrab", { cpfTrab: digitos(t.trabalhador.cpf) }, [
      ...t.calculos.map((c) =>
        comAtributos(
          "calcTrib",
          { perRef: c.perRef, vrBcCpMensal: decimal(c.vrBcCpMensal), vrBcCp13: decimal(c.vrBcCp13) },
          c.contribuicoes.map((cr) => comAtributos("infoCRContrib", { tpCR: cr.tpCR, vrCR: decimal(cr.vrCR) }))
        )
      ),
      t.irrf ? comAtributos("infoCRIRRF", { tpCR: t.irrf.tpCR, vrCR: decimal(t.irrf.vrCR), vrCR13: t.irrf.vrCR13 ? decimal(t.irrf.vrCR13) : null }) : null,
    ]),
  ]);
  return { tipo: "S-2501", referencia: `${nr} · ${t.perApurPgto} · ${digitos(t.trabalhador.cpf) || t.trabalhador.nome}`, personId: t.trabalhador.personId, idEvento: id, xml, pendencias };
}

/** Os meses (perRef) do S-2500 de um processo, lidos do XML. */
export function periodosDoXmlDoS2500(xml: string): string[] {
  return [...xml.matchAll(/<idePeriodo><perRef>(\d{4}-\d{2})<\/perRef>/g)].map((m) => m[1]);
}
