// Os eventos do eSocial que o DP 2 gera (12/11/2026, fase 3a): tabelas
// (S-1000, S-1005, S-1010, S-1020) e periódicos (S-1200, S-1210, S-1299).
//
// Cada gerador devolve o XML do evento (sem assinatura) e as pendências: o que
// falta no cadastro para o evento passar no eSocial, em português e com o
// lugar onde se corrige. Pendência que "bloqueia" deixa o evento fora do lote;
// a de "conferir" é um código que o Connect sugeriu e o DP deve confirmar.
//
// ⚠️ Os eventos seguem o leiaute S-1.3 de memória do manual, sem a validação
// contra os XSD oficiais (que entra junto com o envio). Antes do primeiro
// envio, cada evento deve passar pelo validador do XSD e pela produção
// restrita.
//
// Puro, sem banco.

import type { PlanoParaS1210 } from "../planoDeSaude";
import { semVinculo } from "../categorias";
import { el, serializar, decimal, type No } from "./xml";
import { cnaeDoEsocial, cnpjValido, cpfValido, digitos, idDoEvento, raizDoCnpj } from "./documentos";
import {
  AMBIENTE,
  LOTACAO_PADRAO,
  lotacaoDoTomador,
  PROCESSO_DE_EMISSAO,
  TABELA_DE_RUBRICAS,
  TAG_DO_EVENTO,
  VERSAO_DO_PROCESSO,
  namespaceDoEvento,
  type TipoDeEvento,
} from "./leiaute";

export type Pendencia = { onde: "empresa" | "colaborador" | "rubrica" | "competencia"; texto: string; link: string | null; bloqueia: boolean };

export type EventoGerado = {
  tipo: TipoDeEvento;
  /** O que o evento descreve: "2026-11", o código da rubrica, o CPF… */
  referencia: string;
  personId: string | null;
  idEvento: string;
  xml: string;
  pendencias: Pendencia[];
  /** O evento da fila que este retifica, exclui (S-3000) ou reabre (S-1298). Funcionalidade-754. */
  alvoId?: string | null;
};

export type EmpregadorEsocial = {
  cnpj: string;
  nome: string;
  /** Classificação tributária (Tabela 8), já resolvida, ou nula. */
  classTrib: string | null;
  cnae: string | null;
  ratAliquota: number;
  fap: number;
  fpas: string | null;
  codTercs: string | null;
  /** "AAAA-MM": desde quando as tabelas valem. */
  iniValid: string;
  /**
   * Empregador doméstico (01/12/2026, funcionalidade-777): pessoa física com
   * empregado doméstico (categoria 104). O `cnpj` guarda então o CPF; os
   * eventos saem com tpInsc 2, o estabelecimento pelo CAEPF (os 9 primeiros
   * dígitos do CPF + 00000), a lotação tipo 24 (FPAS 868) e o indGuia 1 (DAE).
   */
  domestico?: boolean;
  /** Empresa desonerada (CPRB, Lei 12.546/2011): indDesFolha 1 no S-1000 e o infoSubstPatr no S-1280 (funcionalidade-769). */
  desonerada?: boolean;
  /** O endereço do local de trabalho do doméstico (localTempDom do S-2200). */
  enderecoDomestico?: { logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cep: string | null; codMunic: string | null; uf: string | null } | null;
};

export type RubricaEsocial = {
  codigo: string;
  nome: string;
  tipo: "PROVENTO" | "DESCONTO" | "INFORMATIVA";
  papel: string | null;
  incideInss: boolean;
  incideFgts: boolean;
  incideIrrf: boolean;
  naturezaEsocial: string | null;
  codIncCP: string | null;
  codIncIRRF: string | null;
  codIncFGTS: string | null;
};

export type ItemDaRemuneracao = {
  codigo: string;
  tipo: string;
  referencia: string;
  valor: number;
  quantidade: number | null;
  /** Consignado do Crédito do Trabalhador (funcionalidade-750): o grupo descFolha, tpDesc 1. */
  descFolha?: { instFinanc: string; nrDoc: string };
};

export type TrabalhadorEsocial = {
  personId: string;
  nome: string;
  cpf: string | null;
  matricula: string | null;
  categoria: string;
  itens: ItemDaRemuneracao[];
  liquido: number;
  /** "AAAA-MM-DD": vai no S-1200 do trabalhador sem vínculo que não tem S-2300 (sem matrícula). */
  nascimento?: string | null;
  /**
   * Mais de um vínculo (funcionalidade-769): o indMV do cálculo e a remuneração
   * em cada outra empresa (ideTrabalhador/infoMV no S-1200).
   */
  infoMV?: { indMV: 1 | 2 | 3; outras: { tpInsc: 1 | 2; nrInsc: string; codCateg: string; valor: number }[] } | null;
  /**
   * Diferenças de meses anteriores (funcionalidade-760): o grupo infoPerAnt, um
   * ideADC por instrumento e um idePeriodo por mês de referência.
   */
  perAnt?: PeriodosAnteriores[];
  /**
   * Informações complementares do IRRF (funcionalidade-762): a previdência
   * complementar deduzida e o que o titular e cada dependente pagaram ao plano
   * de saúde. Vão no infoIRComplem do S-1210.
   */
  irComplementar?: { previdencia: { cnpj: string | null; valor: number } | null; planos: PlanoParaS1210[]; semCpf: string[] } | null;
  /** Grau de exposição a agente nocivo (funcionalidade-763): vai no infoAgNocivo/grauExp do empregado (1 = não exposto). */
  grauExp?: string | null;
  /** A lotação do tomador em que a pessoa está alocada no mês (funcionalidade-772); sem ela, a lotação da empresa. */
  codLotacao?: string | null;
};

/** Um instrumento (convenção, acordo, dissídio…) e as diferenças de cada mês. */
export type PeriodosAnteriores = {
  /** tpAcConv: A, B, C, D, G, J… */
  instrumento: string;
  dataInstrumento: string | null;
  descricao: string;
  periodos: { perRef: string; itens: ItemDaRemuneracao[] }[];
};

/** Gera o Id e o carimbo de um evento; o sequencial evita Id repetido no mesmo segundo. */
export type GeradorDeId = () => string;

export function geradorDeId(cnpj: string, quando: Date): GeradorDeId {
  let seq = 0;
  return () => idDoEvento(cnpj, quando, ++seq);
}

/** O último sequencial usado por raiz de CNPJ e segundo, compartilhado entre os geradores do servidor. */
const sequenciaisDoSegundo = new Map<string, number>();

/**
 * O gerador do servidor, com o carimbo de agora: o sequencial continua o do
 * mesmo CNPJ no mesmo segundo, para que dois eventos gerados em seguida (a
 * alteração da hora-aula em grupo gera um S-2206 por professor) não repitam
 * o Id.
 */
export function geradorDeIdAgora(cnpj: string): GeradorDeId {
  const quando = new Date();
  const chave = idDoEvento(cnpj, quando, 0);
  if (!sequenciaisDoSegundo.has(chave) && sequenciaisDoSegundo.size > 200) sequenciaisDoSegundo.clear();
  return () => {
    const seq = (sequenciaisDoSegundo.get(chave) ?? 0) + 1;
    sequenciaisDoSegundo.set(chave, seq);
    return idDoEvento(cnpj, quando, seq);
  };
}

// ─── Classificação tributária e incidências ─────────────────────────────────

/**
 * Tabela 8: 01 Simples com a contribuição patronal substituída (anexos I a
 * III e V), 02 Simples sem substituição (anexo IV), 04 MEI, 99 demais pessoas
 * jurídicas. O resto (imunes, produtor rural, doméstico) o DP informa.
 */
export function classificacaoTributaria(regime: string | null, patronalNoDas: boolean, informada: string | null): string | null {
  if (informada && /^\d{2}$/.test(informada)) return informada;
  switch (regime) {
    case "SIMPLES_NACIONAL":
      return patronalNoDas ? "01" : "02";
    case "MEI":
      return "04";
    case "LUCRO_PRESUMIDO":
    case "LUCRO_REAL":
      return "99";
    default:
      return null;
  }
}

/** Optante do Simples Nacional pela classificação tributária (01, 02 ou 03). */
export function ehSimples(classTrib: string | null): boolean {
  return classTrib === "01" || classTrib === "02" || classTrib === "03";
}

/**
 * Os códigos de incidência da rubrica (Tabelas 21 a 23 do leiaute), sugeridos
 * pelo papel e pelas incidências do DP 2 quando o escritório não informou.
 * `conferir` lista os campos sugeridos sem certeza.
 */
export function incidencias(r: RubricaEsocial): { cp: string; irrf: string; fgts: string; conferir: string[] } {
  const conferir: string[] = [];
  const decimo = r.papel === "DECIMO_PRIMEIRA" || r.papel === "DECIMO_SEGUNDA" || r.papel === "DECIMO_ADIANTADO";
  let cp = r.incideInss ? (decimo ? "12" : "11") : "00";
  if (r.papel === "INSS" || r.papel === "INSS_DIFERENCA") cp = "31";
  if (r.papel === "INSS_DECIMO") cp = "32";
  if (r.papel === "SALARIO_FAMILIA" || r.papel === "SALARIO_FAMILIA_RETROATIVO") cp = "51";
  // Sem IRRF, 09 (verba que transita pela folha sem ser rendimento tributável):
  // o 00 saiu da Tabela 21 e o eSocial recusa com a ocorrência 1352 (07/12/2026).
  let irrf = r.incideIrrf ? (decimo ? "12" : "11") : "09";
  if (r.papel === "IRRF") irrf = "31";
  if (r.papel === "IRRF_DECIMO") irrf = "32";
  if (r.papel === "INSS" || r.papel === "INSS_DECIMO" || r.papel === "INSS_DIFERENCA" || r.papel === "PENSAO" || r.papel === "SALARIO_FAMILIA" || r.papel === "SALARIO_FAMILIA_RETROATIVO" || (!r.papel && !r.incideIrrf)) {
    conferir.push("IRRF");
  }
  // eConsignado (natureza 9253): o FGTS vai 31, obrigatório e só para ela (ocorrência 1917, 07/12/2026).
  const fgts = r.papel === "CONSIGNADO" || r.naturezaEsocial === "9253" ? "31" : r.incideFgts ? (decimo ? "12" : "11") : "00";
  return {
    cp: r.codIncCP ?? cp,
    irrf: r.codIncIRRF ?? irrf,
    fgts: r.codIncFGTS ?? fgts,
    conferir: conferir.filter((c) => (c === "IRRF" ? !r.codIncIRRF : true)),
  };
}

const TIPO_DA_RUBRICA: Record<RubricaEsocial["tipo"], string> = { PROVENTO: "1", DESCONTO: "2", INFORMATIVA: "3" };

// ─── Montagem comum ─────────────────────────────────────────────────────────

export function ideEmpregador(cnpj: string): No | null {
  // Pessoa física (o empregador doméstico, funcionalidade-777): o CPF inteiro.
  if (digitos(cnpj).length === 11) return el("ideEmpregador", [el("tpInsc", "2"), el("nrInsc", digitos(cnpj))]);
  return el("ideEmpregador", [el("tpInsc", "1"), el("nrInsc", raizDoCnpj(cnpj))]);
}

/** O estabelecimento do S-1200 (ideEstabLot): o CNPJ, ou o CAEPF do empregador doméstico (CPF com 9 dígitos + 00000). */
export function estabDoEmpregador(e: Pick<EmpregadorEsocial, "cnpj" | "domestico">): { tpInsc: string; nrInsc: string } {
  if (e.domestico) return { tpInsc: "3", nrInsc: `${digitos(e.cnpj).slice(0, 9)}00000` };
  return { tpInsc: "1", nrInsc: digitos(e.cnpj) };
}

/** indGuia 1 (DAE) nos periódicos e no desligamento do empregador doméstico. */
export const indGuiaDoEmpregador = (e: Pick<EmpregadorEsocial, "domestico">) => el("indGuia", e.domestico ? "1" : null);

function ideEventoDeTabela(): No | null {
  return el("ideEvento", [el("tpAmb", AMBIENTE), el("procEmi", PROCESSO_DE_EMISSAO), el("verProc", VERSAO_DO_PROCESSO)]);
}

export function envelope(tipo: TipoDeEvento, id: string, corpo: (No | null)[]): string {
  return serializar(el("eSocial", [el(TAG_DO_EVENTO[tipo], corpo, { Id: id })], { xmlns: namespaceDoEvento(tipo) }));
}

export function pendenciasDoEmpregador(e: EmpregadorEsocial): Pendencia[] {
  const p: Pendencia[] = [];
  if (e.domestico) {
    if (!cpfValido(e.cnpj)) p.push({ onde: "empresa", texto: "CPF do empregador doméstico inválido ou ausente no cadastro.", link: null, bloqueia: true });
    return p;
  }
  if (!cnpjValido(e.cnpj)) p.push({ onde: "empresa", texto: "CNPJ da empresa inválido ou ausente no cadastro.", link: null, bloqueia: true });
  return p;
}

// ─── Tabelas ────────────────────────────────────────────────────────────────

export function eventoS1000(e: EmpregadorEsocial, novoId: GeradorDeId): EventoGerado {
  const pendencias = pendenciasDoEmpregador(e);
  if (!e.classTrib) {
    pendencias.push({ onde: "empresa", texto: "Classificação tributária não identificada pelo regime: informe em Configuração da empresa.", link: "/dp2/configuracao", bloqueia: true });
  }
  const id = novoId();
  const xml = envelope("S-1000", id, [
    ideEventoDeTabela(),
    ideEmpregador(e.cnpj),
    el("infoEmpregador", [
      el("inclusao", [
        el("idePeriodo", [el("iniValid", e.iniValid)]),
        // indCoop e indConstr: obrigatórios para pessoa jurídica (a produção restrita
        // recusou o S-1000 sem o indCoop em 07/12/2026). 0 = não é cooperativa nem
        // construtora; o doméstico (pessoa física) não informa.
        // indOptRegEletron saiu: a NT S-1.3 07/2026 (rev.) diz que o campo "deixará
        // de ser informado" (produção restrita em 09/11/2026, produção em 23/11/2026).
        el("infoCadastro", [el("classTrib", e.classTrib), e.domestico ? null : el("indCoop", "0"), e.domestico ? null : el("indConstr", "0"), el("indDesFolha", e.desonerada && !e.domestico ? "1" : "0")]),
      ]),
    ]),
  ]);
  return { tipo: "S-1000", referencia: e.iniValid, personId: null, idEvento: id, xml, pendencias };
}

/**
 * O início da validade que vale para a tabela no eSocial, lido do XML aceito:
 * o da novaValidade, quando o último aceito foi uma alteração de validade.
 */
export function validadeAceita(xml: string): string | null {
  const todos = [...xml.matchAll(/<iniValid>([^<]*)<\/iniValid>/g)].map((m) => m[1]);
  return todos.at(-1) ?? null;
}

/**
 * A tabela já aceita com outro início de validade vira alteração com
 * novaValidade (07/12/2026): a inclusão repetida o eSocial recusa, e sem isso
 * não havia como levar o início para trás (a admissão de 2024 com o S-1000 de
 * 12/2026 volta com a ocorrência 130). A inclusão e a alteração têm os mesmos
 * grupos na mesma ordem; a alteração ganha a novaValidade no fim.
 */
export function comoAlteracaoDeValidade(ev: EventoGerado, vigente: string): EventoGerado {
  const nova = /<iniValid>([^<]*)<\/iniValid>/.exec(ev.xml)?.[1];
  if (!nova || nova === vigente || !ev.xml.includes("<inclusao>")) return ev;
  const xml = ev.xml
    .replace("<inclusao>", "<alteracao>")
    .replace(`<iniValid>${nova}</iniValid>`, `<iniValid>${vigente}</iniValid>`)
    .replace("</inclusao>", `<novaValidade><iniValid>${nova}</iniValid></novaValidade></alteracao>`);
  return { ...ev, xml };
}

export function eventoS1005(e: EmpregadorEsocial, novoId: GeradorDeId): EventoGerado {
  const pendencias = pendenciasDoEmpregador(e);
  const cnae = cnaeDoEsocial(e.cnae);
  if (!cnae) pendencias.push({ onde: "empresa", texto: "CNAE principal com 7 dígitos ausente no cadastro da empresa.", link: null, bloqueia: true });
  const id = novoId();
  const xml = envelope("S-1005", id, [
    ideEventoDeTabela(),
    ideEmpregador(e.cnpj),
    el("infoEstab", [
      el("inclusao", [
        el("ideEstab", [el("tpInsc", "1"), el("nrInsc", digitos(e.cnpj)), el("iniValid", e.iniValid)]),
        // aliqRat e fap só vão com processo (procAdmJudRat/procAdmJudFap): sem
        // ele, o eSocial usa o RAT do CNAE e o FAP da tabela da Receita e recusa
        // o valor informado (ocorrências 1504 e 1737 na produção restrita,
        // 07/12/2026). O Connect ainda não guarda esses processos.
        el("dadosEstab", [el("cnaePrep", cnae), { tag: "aliqGilrat", filhos: [] }]),
      ]),
    ]),
  ]);
  return { tipo: "S-1005", referencia: digitos(e.cnpj), personId: null, idEvento: id, xml, pendencias };
}

/**
 * A lotação tributária. Sem tomador, a da empresa (tipo 01). Com tomador
 * (funcionalidade-772), a da pessoa jurídica tomadora da cessão de mão de obra
 * ou do trabalho temporário (tipo 04, com o CNPJ do tomador), com o FPAS e os
 * terceiros da própria empresa.
 */
export function eventoS1020(e: EmpregadorEsocial, novoId: GeradorDeId, tomador?: { cnpj: string; nome: string }): EventoGerado {
  const pendencias = pendenciasDoEmpregador(e);
  const codLotacao = tomador ? lotacaoDoTomador(tomador.cnpj) : LOTACAO_PADRAO;
  if (e.domestico && !tomador) {
    // Empregador doméstico (Tabela 10, tipo 24; Tabela 04, FPAS 868): sem inscrição da lotação.
    const idDom = novoId();
    const xmlDom = envelope("S-1020", idDom, [
      ideEventoDeTabela(),
      ideEmpregador(e.cnpj),
      el("infoLotacao", [
        el("inclusao", [
          el("ideLotacao", [el("codLotacao", codLotacao), el("iniValid", e.iniValid)]),
          el("dadosLotacao", [el("tpLotacao", "24"), el("fpasLotacao", [el("fpas", "868"), el("codTercs", "0000")])]),
        ]),
      ]),
    ]);
    return { tipo: "S-1020", referencia: LOTACAO_PADRAO, personId: null, idEvento: idDom, xml: xmlDom, pendencias };
  }
  if (!/^\d{3}$/.test(e.fpas ?? "")) pendencias.push({ onde: "empresa", texto: "Código FPAS (3 dígitos) ausente: informe em Configuração da empresa.", link: "/dp2/configuracao", bloqueia: true });
  // Simples Nacional (classTrib 01 a 04): o terceiros vai 0000, seja qual for o
  // configurado; o eSocial recusa outro código com a ocorrência 247 (07/12/2026).
  const simples = ["01", "02", "03", "04"].includes(e.classTrib ?? "");
  const codTercs = simples ? "0000" : e.codTercs;
  if (!/^\d{4}$/.test(codTercs ?? "")) pendencias.push({ onde: "empresa", texto: "Código de terceiros (4 dígitos) ausente: informe em Configuração da empresa.", link: "/dp2/configuracao", bloqueia: true });
  const id = novoId();
  const xml = envelope("S-1020", id, [
    ideEventoDeTabela(),
    ideEmpregador(e.cnpj),
    el("infoLotacao", [
      el("inclusao", [
        el("ideLotacao", [el("codLotacao", codLotacao), el("iniValid", e.iniValid)]),
        el("dadosLotacao", [
          el("tpLotacao", tomador ? "04" : "01"),
          tomador ? el("tpInsc", "1") : null,
          tomador ? el("nrInsc", digitos(tomador.cnpj)) : null,
          el("fpasLotacao", [el("fpas", e.fpas), el("codTercs", codTercs)]),
        ]),
      ]),
    ]),
  ]);
  return { tipo: "S-1020", referencia: tomador ? `${codLotacao} · ${tomador.nome.slice(0, 60)}` : LOTACAO_PADRAO, personId: null, idEvento: id, xml, pendencias };
}

export function eventoS1010(e: EmpregadorEsocial, r: RubricaEsocial, novoId: GeradorDeId): EventoGerado {
  const pendencias = pendenciasDoEmpregador(e);
  const linkDaRubrica = "/dp2/rubricas";
  if (!/^\d{4}$/.test(r.naturezaEsocial ?? "")) {
    pendencias.push({ onde: "rubrica", texto: `Rubrica ${r.codigo} · ${r.nome}: informe a natureza (Tabela 3 do eSocial, 4 dígitos).`, link: linkDaRubrica, bloqueia: true });
  }
  const inc = incidencias(r);
  for (const c of inc.conferir) {
    pendencias.push({ onde: "rubrica", texto: `Rubrica ${r.codigo} · ${r.nome}: confira o código de incidência de ${c} sugerido.`, link: linkDaRubrica, bloqueia: false });
  }
  const id = novoId();
  const xml = envelope("S-1010", id, [
    ideEventoDeTabela(),
    ideEmpregador(e.cnpj),
    el("infoRubrica", [
      el("inclusao", [
        el("ideRubrica", [el("codRubr", r.codigo), el("ideTabRubr", TABELA_DE_RUBRICAS), el("iniValid", e.iniValid)]),
        el("dadosRubrica", [
          el("dscRubr", r.nome.slice(0, 100)),
          el("natRubr", r.naturezaEsocial),
          el("tpRubr", TIPO_DA_RUBRICA[r.tipo]),
          el("codIncCP", inc.cp),
          el("codIncIRRF", inc.irrf),
          el("codIncFGTS", inc.fgts),
        ]),
      ]),
    ]),
  ]);
  return { tipo: "S-1010", referencia: r.codigo, personId: null, idEvento: id, xml, pendencias };
}

// ─── Periódicos ─────────────────────────────────────────────────────────────

/** O identificador do demonstrativo do mês, que liga o S-1200 ao S-1210. */
/** perApur "AAAA" é a apuração anual (13º); "AAAA-MM", a mensal. */
export const apuracaoAnual = (perApur: string) => /^\d{4}$/.test(perApur);

/** O identificador do demonstrativo: FOLHA202611 no mês, DECIMO2026 no 13º. */
export function ideDmDev(perApur: string): string {
  return apuracaoAnual(perApur) ? `DECIMO${perApur}` : `FOLHA${perApur.replace("-", "")}`;
}

function pendenciasDoTrabalhador(t: TrabalhadorEsocial): Pendencia[] {
  const link = `/dp2/colaboradores?pessoa=${t.personId}`;
  const p: Pendencia[] = [];
  if (!cpfValido(t.cpf)) p.push({ onde: "colaborador", texto: `${t.nome}: CPF inválido ou ausente.`, link, bloqueia: true });
  // Sócio e autônomo podem ficar sem S-2300: sem matrícula, o S-1200 leva nome e
  // nascimento. Estagiário e empregado sempre têm o evento de início, com matrícula.
  const semS2300 = semVinculo(t.categoria) && t.categoria !== "901" && !t.matricula;
  if (!t.matricula && !semS2300) p.push({ onde: "colaborador", texto: `${t.nome}: informe a matrícula do eSocial no contrato.`, link, bloqueia: true });
  if (semS2300 && !t.nascimento) p.push({ onde: "colaborador", texto: `${t.nome}: sem data de nascimento no cadastro (vai no S-1200 de quem não tem S-2300).`, link: `/pessoas/${t.personId}`, bloqueia: true });
  return p;
}

/**
 * O S-1200 do trabalhador. Com `retifica` (o recibo do S-1200 aceito da mesma
 * pessoa e período), sai como retificação: indRetif 2 e nrRecibo (leiaute
 * S-1.3; período já fechado no eSocial pede o S-1298 antes). Funcionalidade-754.
 */
export function eventoS1200(e: EmpregadorEsocial, perApur: string, t: TrabalhadorEsocial, novoId: GeradorDeId, retifica: string | null = null): EventoGerado {
  const pendencias = [...pendenciasDoEmpregador(e), ...pendenciasDoTrabalhador(t)];
  // Uma linha por rubrica: horas extras lançadas pelo DP e informadas pelo
  // cliente são a mesma rubrica no demonstrativo, com quantidade e valor somados.
  const porRubrica = new Map<string, ItemDaRemuneracao>();
  for (const i of t.itens) {
    if (!(i.valor > 0)) continue;
    const atual = porRubrica.get(i.codigo);
    if (!atual) porRubrica.set(i.codigo, { ...i });
    else {
      atual.valor = Math.round((atual.valor + i.valor) * 100) / 100;
      atual.quantidade = atual.quantidade !== null && i.quantidade !== null ? Math.round((atual.quantidade + i.quantidade) * 100) / 100 : null;
    }
  }
  const itens = [...porRubrica.values()];
  const perAnt = (t.perAnt ?? []).filter((a) => a.periodos.some((p) => p.itens.some((i) => i.valor > 0)));
  if (itens.length === 0 && perAnt.length === 0) pendencias.push({ onde: "competencia", texto: `${t.nome}: sem rubricas com valor no mês.`, link: null, bloqueia: true });
  if (perAnt.length > 0) {
    pendencias.push({
      onde: "competencia",
      texto: `${t.nome}: diferenças de meses anteriores no grupo infoPerAnt (${perAnt.map((a) => `${a.instrumento} ${a.periodos.map((p) => p.perRef).join(", ")}`).join("; ")}). Confira o instrumento e os meses antes do envio.`,
      link: null,
      bloqueia: false,
    });
  }
  const remunDosItens = (lista: readonly ItemDaRemuneracao[]) =>
    lista
      .filter((i) => i.valor > 0)
      .map((i) =>
        el("itensRemun", [
          el("codRubr", i.codigo),
          el("ideTabRubr", TABELA_DE_RUBRICAS),
          el("qtdRubr", i.quantidade !== null && i.quantidade > 0 ? decimal(i.quantidade) : null),
          el("vrRubr", decimal(i.valor)),
          el("indApurIR", "0"),
        ])
      );
  const id = novoId();
  const xml = envelope("S-1200", id, [
    el("ideEvento", [
      el("indRetif", retifica ? "2" : "1"),
      el("nrRecibo", retifica),
      el("indApuracao", apuracaoAnual(perApur) ? "2" : "1"),
      el("perApur", perApur),
      indGuiaDoEmpregador(e),
      el("tpAmb", AMBIENTE),
      el("procEmi", PROCESSO_DE_EMISSAO),
      el("verProc", VERSAO_DO_PROCESSO),
    ]),
    ideEmpregador(e.cnpj),
    el("ideTrabalhador", [
      el("cpfTrab", digitos(t.cpf)),
      t.infoMV && t.infoMV.outras.length > 0
        ? el("infoMV", [
            el("indMV", String(t.infoMV.indMV)),
            ...t.infoMV.outras.map((o) =>
              el("remunOutrEmpr", [el("tpInsc", String(o.tpInsc)), el("nrInsc", digitos(o.nrInsc)), el("codCateg", o.codCateg), el("vlrRemunOE", decimal(o.valor))])
            ),
          ])
        : null,
      semVinculo(t.categoria) && !t.matricula ? el("infoComplem", [el("nmTrab", t.nome.slice(0, 70)), el("dtNascto", t.nascimento ?? null)]) : null,
    ]),
    el("dmDev", [
      el("ideDmDev", ideDmDev(perApur)),
      el("codCateg", t.categoria),
      el("infoPerApur", [
        el("ideEstabLot", [
          el("tpInsc", estabDoEmpregador(e).tpInsc),
          el("nrInsc", estabDoEmpregador(e).nrInsc),
          el("codLotacao", t.codLotacao || LOTACAO_PADRAO),
          el("remunPerApur", [
            el("matricula", t.matricula),
            ...itens.map((i) =>
              el("itensRemun", [
                el("codRubr", i.codigo),
                el("ideTabRubr", TABELA_DE_RUBRICAS),
                el("qtdRubr", i.quantidade !== null && i.quantidade > 0 ? decimal(i.quantidade) : null),
                el("vrRubr", decimal(i.valor)),
                el("indApurIR", "0"),
                i.descFolha ? el("descFolha", [el("tpDesc", "1"), el("instFinanc", i.descFolha.instFinanc), el("nrDoc", i.descFolha.nrDoc)]) : null,
              ])
            ),
            // Empregado (categorias 1xx): o grau de exposição a agente nocivo, do contrato (aposentadoria especial).
            t.categoria.startsWith("1") ? el("infoAgNocivo", [el("grauExp", /^[1-4]$/.test(t.grauExp ?? "") ? t.grauExp : "1")]) : null,
          ]),
        ]),
      ]),
      perAnt.length
        ? el(
            "infoPerAnt",
            perAnt.slice(0, 8).map((a) =>
              el("ideADC", [
                el("dtAcConv", a.dataInstrumento),
                el("tpAcConv", a.instrumento),
                el("dsc", a.descricao.slice(0, 255)),
                el("remunSuc", "N"),
                ...a.periodos.map((p) =>
                  el("idePeriodo", [
                    el("perRef", p.perRef),
                    el("ideEstabLot", [el("tpInsc", estabDoEmpregador(e).tpInsc), el("nrInsc", estabDoEmpregador(e).nrInsc), el("codLotacao", LOTACAO_PADRAO), el("remunPerAnt", [el("matricula", t.matricula), ...remunDosItens(p.itens)])]),
                  ])
                ),
              ])
            )
          )
        : null,
    ]),
  ]);
  return { tipo: "S-1200", referencia: `${perApur} · ${digitos(t.cpf) || t.nome}`, personId: t.personId, idEvento: id, xml, pendencias };
}

/**
 * O pagamento. `perApur` é o mês em que se pagou; `perRef`, o período do
 * demonstrativo pago (o mesmo mês na folha; o ano no 13º).
 */
/** Código de receita do IRRF sobre o trabalho assalariado (tpCR do infoIRCR). */
export const CODIGO_DA_RECEITA_DO_IRRF = "056107";

/** Um infoPgto de um S-1210 já enviado (para juntar no mesmo perApur). */
export type PagamentoDoS1210 = { dtPgto: string; tpPgto: string; perRef: string; ideDmDev: string; vrLiq: string };

/** Os infoPgto de um S-1210: o eSocial aceita um S-1210 por CPF e mês do pagamento (ocorrência 106, 07/12/2026). */
export function pagamentosDoS1210(xml: string): PagamentoDoS1210[] {
  const campo = (bloco: string, tag: string) => bloco.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? "";
  return [...xml.matchAll(/<infoPgto>([\s\S]*?)<\/infoPgto>/g)].map((m) => ({
    dtPgto: campo(m[1], "dtPgto"),
    tpPgto: campo(m[1], "tpPgto"),
    perRef: campo(m[1], "perRef"),
    ideDmDev: campo(m[1], "ideDmDev"),
    vrLiq: campo(m[1], "vrLiq"),
  }));
}

export function eventoS1210(
  e: EmpregadorEsocial,
  perApur: string,
  dtPgto: string | null,
  t: TrabalhadorEsocial,
  novoId: GeradorDeId,
  perRef: string = perApur,
  retifica: string | null = null,
  outrosPagamentos: readonly PagamentoDoS1210[] = []
): EventoGerado {
  const pendencias = [...pendenciasDoEmpregador(e), ...pendenciasDoTrabalhador(t).filter((p) => !p.texto.includes("matrícula") && !p.texto.includes("nascimento"))];
  if (!dtPgto) pendencias.push({ onde: "competencia", texto: "Informe a data do pagamento ao gerar os periódicos.", link: null, bloqueia: true });
  // Previdência complementar e plano de saúde (funcionalidade-762): o infoIRComplem.
  const ir = t.irComplementar;
  const previdencia = ir?.previdencia && ir.previdencia.valor > 0 ? ir.previdencia : null;
  if (previdencia && !previdencia.cnpj) {
    pendencias.push({ onde: "colaborador", texto: `${t.nome}: informe no contrato o CNPJ da entidade de previdência complementar; sem ele a dedução não vai no S-1210.`, link: null, bloqueia: false });
  }
  for (const nome of ir?.semCpf ?? []) {
    pendencias.push({ onde: "colaborador", texto: `${t.nome}: o dependente ${nome} está no plano de saúde sem CPF e ficou fora do S-1210. Informe o CPF no cadastro de dependentes.`, link: null, bloqueia: false });
  }
  const planos = ir?.planos ?? [];
  // O CPF do infoDepSau precisa estar no RET (S-2200/S-2205) ou no infoDep do
  // próprio S-1210 (ocorrência 1861). O dependente cadastrado depois da admissão
  // não está no RET: vai no infoDep, uma vez por CPF (08/12/2026).
  const dependentesDosPlanos = [...new Map(planos.flatMap((p) => p.dependentes).filter((d) => d.cpf).map((d) => [d.cpf, d])).values()];
  const infoIRComplem =
    previdencia?.cnpj || planos.length
      ? el("infoIRComplem", [
          ...dependentesDosPlanos.map((d) =>
            el("infoDep", [
              el("cpfDep", d.cpf),
              el("dtNascto", d.nascimento ?? null),
              el("nome", d.nome.trim().slice(0, 70) || null),
              el("depIRRF", d.tpDepIrrf ? "S" : null),
              el("tpDep", d.tpDepIrrf ?? null),
              el("descrDep", d.tpDepIrrf === "99" ? "Outro dependente" : null),
            ])
          ),
          previdencia?.cnpj
            ? el("infoIRCR", [el("tpCR", CODIGO_DA_RECEITA_DO_IRRF), el("previdCompl", [el("tpPrev", "1"), el("cnpjEntidPC", digitos(previdencia.cnpj)), el("vlrDedPC", decimal(previdencia.valor))])])
            : null,
          ...planos.map((p) =>
            el("planSaude", [
              el("cnpjOper", digitos(p.cnpjOperadora)),
              el("regANS", p.registroAns),
              el("vlrSaudeTit", decimal(p.titular)),
              ...p.dependentes.map((d) => el("infoDepSau", [el("cpfDep", d.cpf), el("vlrSaudeDep", decimal(d.valor))])),
            ])
          ),
        ])
      : null;
  const id = novoId();
  const xml = envelope("S-1210", id, [
    el("ideEvento", [el("indRetif", retifica ? "2" : "1"), el("nrRecibo", retifica), el("perApur", perApur), indGuiaDoEmpregador(e), el("tpAmb", AMBIENTE), el("procEmi", PROCESSO_DE_EMISSAO), el("verProc", VERSAO_DO_PROCESSO)]),
    ideEmpregador(e.cnpj),
    el("ideBenef", [
      el("cpfBenef", digitos(t.cpf)),
      // Os pagamentos de outras folhas no mesmo mês (folha de novembro paga em dezembro) vão juntos.
      ...outrosPagamentos.map((p) => el("infoPgto", [el("dtPgto", p.dtPgto), el("tpPgto", p.tpPgto), el("perRef", p.perRef), el("ideDmDev", p.ideDmDev), el("vrLiq", p.vrLiq)])),
      el("infoPgto", [el("dtPgto", dtPgto), el("tpPgto", "1"), el("perRef", perRef), el("ideDmDev", ideDmDev(perRef)), el("vrLiq", decimal(t.liquido))]),
      infoIRComplem,
    ]),
  ]);
  return { tipo: "S-1210", referencia: `${perRef} · ${digitos(t.cpf) || t.nome}`, personId: t.personId, idEvento: id, xml, pendencias };
}

/**
 * S-1280, informações complementares aos periódicos (08/12/2026, funcionalidade-769,
 * parte 3). Leiaute S-1.3 (NT 07/2026):
 * - empresa desonerada (indDesFolha 1 no S-1000): infoSubstPatr com
 *   indSubstPatr 1 e percRedContrib 0. Na reoneração gradual da Lei
 *   14.973/2024, o próprio eSocial aplica a alíquota do ano;
 * - Simples com o anexo IV junto de outros anexos (classTrib 03): infoAtivConcom
 *   com o fatorMes e o fator13 (a parte da receita do anexo IV, em %).
 * O evento só é aceito com classTrib 03 ou com a desoneração (REGRA_EVE_FOPAG_INFO_COMPAT_CLASSTRIB);
 * o anual (perApur AAAA) só a partir de 1º de dezembro (REGRA_REMUN_ANUAL_DEZEMBRO).
 */
export function eventoS1280(
  e: EmpregadorEsocial,
  perApur: string,
  info: { desonerada: boolean; concomitante: { fatorMes: number; fator13: number } | null },
  novoId: GeradorDeId,
  retifica: string | null = null
): EventoGerado {
  const pendencias = pendenciasDoEmpregador(e);
  if (info.desonerada && !["02", "03", "99"].includes(e.classTrib ?? "")) {
    pendencias.push({ onde: "empresa", texto: "A desoneração só vale com a classificação tributária 02, 03 ou 99 no S-1000.", link: "/dp2/configuracao", bloqueia: true });
  }
  const id = novoId();
  const xml = envelope("S-1280", id, [
    el("ideEvento", [
      el("indRetif", retifica ? "2" : "1"),
      el("nrRecibo", retifica),
      el("indApuracao", apuracaoAnual(perApur) ? "2" : "1"),
      el("perApur", perApur),
      indGuiaDoEmpregador(e),
      el("tpAmb", AMBIENTE),
      el("procEmi", PROCESSO_DE_EMISSAO),
      el("verProc", VERSAO_DO_PROCESSO),
    ]),
    ideEmpregador(e.cnpj),
    info.desonerada ? el("infoSubstPatr", [el("indSubstPatr", "1"), el("percRedContrib", decimal(0))]) : null,
    info.concomitante ? el("infoAtivConcom", [el("fatorMes", decimal(info.concomitante.fatorMes)), el("fator13", decimal(info.concomitante.fator13))]) : null,
  ]);
  return { tipo: "S-1280", referencia: perApur, personId: null, idEvento: id, xml, pendencias };
}

export function eventoS1299(e: EmpregadorEsocial, perApur: string, comRemuneracao: boolean, novoId: GeradorDeId, comPagamentos = false, comInfoComplementar = false): EventoGerado {
  const id = novoId();
  const xml = envelope("S-1299", id, [
    el("ideEvento", [
      el("indApuracao", apuracaoAnual(perApur) ? "2" : "1"),
      el("perApur", perApur),
      indGuiaDoEmpregador(e),
      el("tpAmb", AMBIENTE),
      el("procEmi", PROCESSO_DE_EMISSAO),
      el("verProc", VERSAO_DO_PROCESSO),
    ]),
    ideEmpregador(e.cnpj),
    // evtPgtos é obrigatório no leiaute S-1.3 (recusa de esquema na produção restrita, 07/12/2026).
    el("infoFech", [el("evtRemun", comRemuneracao ? "S" : "N"), el("evtPgtos", comPagamentos ? "S" : "N"), el("evtComProd", "N"), el("evtContratAvNP", "N"), el("evtInfoComplPer", comInfoComplementar ? "S" : "N")]),
  ]);
  return { tipo: "S-1299", referencia: perApur, personId: null, idEvento: id, xml, pendencias: pendenciasDoEmpregador(e) };
}

// ─── Reabertura e exclusão (25/11/2026, funcionalidade-754) ─────────────────

/** S-1298: reabre o período já fechado (S-1299 aceito) para retificar os periódicos. Leiaute S-1.3. */
export function eventoS1298(e: EmpregadorEsocial, perApur: string, novoId: GeradorDeId): EventoGerado {
  const id = novoId();
  const xml = envelope("S-1298", id, [
    el("ideEvento", [
      el("indApuracao", apuracaoAnual(perApur) ? "2" : "1"),
      el("perApur", perApur),
      indGuiaDoEmpregador(e),
      el("tpAmb", AMBIENTE),
      el("procEmi", PROCESSO_DE_EMISSAO),
      el("verProc", VERSAO_DO_PROCESSO),
    ]),
    ideEmpregador(e.cnpj),
  ]);
  return { tipo: "S-1298", referencia: perApur, personId: null, idEvento: id, xml, pendencias: pendenciasDoEmpregador(e) };
}

const numeroDoEvento = (tipo: string) => Number(tipo.replace(/\D/g, ""));
/** Eventos que o S-3000 exclui e que identificam o trabalhador (S-2190 a S-2420, S-8200, S-8299, S-1200 a S-1210). */
export function exclusaoPedeTrabalhador(tipo: string): boolean {
  const n = numeroDoEvento(tipo);
  return (n >= 2190 && n <= 2420) || n === 8200 || n === 8299 || (n >= 1200 && n <= 1210);
}
/** Periódicos (S-1200 a S-1280 e S-1300): a exclusão leva o período de apuração. */
export function exclusaoPedePeriodo(tipo: string): boolean {
  const n = numeroDoEvento(tipo);
  return (n >= 1200 && n <= 1280) || n === 1300;
}
/** O indicativo de apuração só vai para S-1200, S-1202, S-1207, S-1280 e S-1300 (não para o S-1210). */
const exclusaoPedeIndApuracao = (tipo: string) => ["S-1200", "S-1202", "S-1207", "S-1280", "S-1300"].includes(tipo);
/** O que o S-3000 pode excluir: os periódicos e os não periódicos de trabalhador. Tabelas excluem pelo próprio evento; o S-1299 se desfaz com o S-1298. */
export function podeExcluirPeloS3000(tipo: string): boolean {
  return tipo !== "S-1299" && (exclusaoPedePeriodo(tipo) || exclusaoPedeTrabalhador(tipo));
}

/** O nº do recibo do eSocial: dígitos e pontos (ex.: 1.2.0000000000000000001). */
export function reciboValido(v: string): boolean {
  return /^\d[\d.]{4,38}\d$/.test(v.trim());
}

export type EventoAExcluir = { tipo: string; recibo: string | null; cpf: string | null; perApur: string | null };

/**
 * S-3000: exclui um evento aceito, pelo recibo (leiaute S-1.3, NT 08/2026):
 * ideTrabalhador nos de trabalhador; ideFolhaPagto nos periódicos, com o
 * indApuracao só em S-1200/1202/1207/1280/1300.
 */
export function eventoS3000(e: EmpregadorEsocial, alvo: EventoAExcluir, novoId: GeradorDeId): EventoGerado {
  const pendencias = [...pendenciasDoEmpregador(e)];
  if (!podeExcluirPeloS3000(alvo.tipo)) pendencias.push({ onde: "competencia", texto: `O ${alvo.tipo} não se exclui pelo S-3000.`, link: null, bloqueia: true });
  if (!alvo.recibo) pendencias.push({ onde: "competencia", texto: `Sem o recibo do ${alvo.tipo} a excluir.`, link: null, bloqueia: true });
  const comTrabalhador = exclusaoPedeTrabalhador(alvo.tipo);
  const comPeriodo = exclusaoPedePeriodo(alvo.tipo);
  if (comTrabalhador && !cpfValido(alvo.cpf)) pendencias.push({ onde: "colaborador", texto: `O ${alvo.tipo} a excluir é de trabalhador: falta o CPF.`, link: null, bloqueia: true });
  if (comPeriodo && !alvo.perApur) pendencias.push({ onde: "competencia", texto: `O ${alvo.tipo} a excluir é periódico: falta o período de apuração.`, link: null, bloqueia: true });
  const id = novoId();
  const xml = envelope("S-3000", id, [
    el("ideEvento", [el("tpAmb", AMBIENTE), el("procEmi", PROCESSO_DE_EMISSAO), el("verProc", VERSAO_DO_PROCESSO)]),
    ideEmpregador(e.cnpj),
    el("infoExclusao", [
      el("tpEvento", alvo.tipo),
      el("nrRecEvt", alvo.recibo),
      comTrabalhador ? el("ideTrabalhador", [el("cpfTrab", digitos(alvo.cpf))]) : null,
      comPeriodo && alvo.perApur
        ? el("ideFolhaPagto", [exclusaoPedeIndApuracao(alvo.tipo) ? el("indApuracao", apuracaoAnual(alvo.perApur) ? "2" : "1") : null, el("perApur", alvo.perApur)])
        : null,
    ]),
  ]);
  return { tipo: "S-3000", referencia: `${alvo.tipo} · ${alvo.recibo ?? "sem recibo"}`, personId: null, idEvento: id, xml, pendencias };
}

// ─── Lote (para conferência; o envio assina cada evento antes) ──────────────

/** Os eventos num envelope de lote, para conferir e validar. Não é o arquivo de envio: falta a assinatura. */
export function loteParaConferencia(cnpjEmpregador: string, cnpjTransmissor: string, grupo: "1" | "2" | "3", eventos: readonly { idEvento: string; xml: string }[]): string {
  const corpo =
    `<eSocial xmlns="http://www.esocial.gov.br/schema/lote/eventos/envio/v1_1_1"><envioLoteEventos grupo="${grupo}">` +
    `<ideEmpregador><tpInsc>1</tpInsc><nrInsc>${raizDoCnpj(cnpjEmpregador)}</nrInsc></ideEmpregador>` +
    `<ideTransmissor><tpInsc>1</tpInsc><nrInsc>${digitos(cnpjTransmissor)}</nrInsc></ideTransmissor>` +
    `<eventos>${eventos.map((e) => `<evento Id="${e.idEvento}">${e.xml}</evento>`).join("")}</eventos>` +
    `</envioLoteEventos></eSocial>`;
  return `<?xml version="1.0" encoding="UTF-8"?>${corpo}`;
}
