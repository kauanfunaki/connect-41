// Importação dos contratos do consignado pelo arquivo do Crédito do Trabalhador
// (04/12/2026, funcionalidade-911).
//
// O arquivo: Portal Emprega Brasil › Crédito do Trabalhador › Arquivos de
// Empréstimos, por competência (ano e mês), em CSV, JSON ou XLS. Leiaute
// oficial do MTE (v1.0 e v1.4, servicos.mte.gov.br/empregador/manuais/
// leiauteArquivoEmprestimos*.html): uma linha por contrato com parcela a
// descontar na competência, de todos os estabelecimentos do empregador.
// - CSV separado por ";", com cabeçalho; as colunas têm os nomes do JSON
//   achatados com ponto ("ifConcessora.codigo").
// - JSON: lista de objetos com as mesmas chaves (achatadas ou aninhadas).
// - A v1.4 manda CPF e inscrição como texto, com os zeros à esquerda, e
//   acrescenta dataAdmissao; a v1.0 pode trazer o CPF sem os zeros (o
//   comunicado do MTE de 05/2025). Aqui o CPF volta a ter 11 dígitos.
// - Valores com ponto decimal; competências em mm/aaaa; datas em dd/mm/aaaa.
// - O arquivo não traz a situação do contrato: o quitado, o encerrado e o
//   portado simplesmente não vêm na competência seguinte.
//
// As colunas são lidas pelo nome, não pela posição: a ordem muda entre as
// versões, e o exemplo oficial das duas tem um campo a mais que o cabeçalho.
// O XLS antigo (binário) não é lido: baixe em CSV ou JSON (como a Domínio).
//
// Puro, sem banco.

import { parcelaNoMes, type ContratoConsignado } from "./consignado";
import type { Tabela } from "./importacaoPorPlanilha";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** As colunas do leiaute que o Connect usa, e as obrigatórias. */
const COLUNAS = {
  instituicao: "ifConcessora.codigo",
  nomeDaInstituicao: "ifConcessora.descricao",
  contrato: "contrato",
  cpf: "cpf",
  matricula: "matricula",
  nome: "nomeTrabalhador",
  inicio: "competenciaInicioDesconto",
  fim: "competenciaFimDesconto",
  parcelas: "totalParcelas",
  valorParcela: "valorParcela",
  competencia: "competencia",
} as const;
type Coluna = keyof typeof COLUNAS;
const OBRIGATORIAS: Coluna[] = ["instituicao", "contrato", "cpf", "inicio", "parcelas", "valorParcela"];

export type ContratoDoArquivo = {
  /** A linha no arquivo (a 1ª de dados é a 2 no CSV, a 1 no JSON). */
  linha: number;
  cpf: string;
  nome: string;
  matricula: string | null;
  instituicao: string;
  nomeDaInstituicao: string;
  contrato: string;
  valorParcela: number;
  parcelas: number;
  /** "AAAA-MM": o mês da 1ª parcela (competenciaInicioDesconto). */
  primeira: string;
  /** "AAAA-MM": o mês da última (competenciaFimDesconto), quando vem. */
  ultima: string | null;
  /** "AAAA-MM": a competência do arquivo, quando vem na linha. */
  competencia: string | null;
};

export type LeituraDoArquivo = { ok: true; contratos: ContratoDoArquivo[]; problemas: { linha: number; problema: string }[] } | { ok: false; erro: string };

const norm = (s: string) => s.trim().replace(/^"|"$/g, "").trim();
const chave = (s: string) => norm(s).toLowerCase().replace(/[^a-z0-9.]/g, "");

/** "12/2026" ou "2026-12" ou "202612" → "2026-12". */
export function lerCompetencia(bruto: string): string | null {
  const t = norm(bruto);
  let m = /^(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${m[2]}-${m[1].padStart(2, "0")}` : null;
  m = /^(\d{4})-?(\d{2})$/.exec(t);
  if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${m[1]}-${m[2]}` : null;
  return null;
}

/** Valor do arquivo: ponto decimal ("1000.5"); aceita também o formato brasileiro do Excel ("1.000,50"). */
export function lerValor(bruto: string): number | null {
  const t = norm(bruto).replace(/\s|R\$/g, "");
  if (!t) return null;
  const br = /,\d{1,2}$/.test(t) || (t.includes(",") && !t.includes("."));
  const n = Number(br ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** O campo do objeto do JSON: a chave achatada ("ifConcessora.codigo") ou o caminho aninhado. */
function campoDoJson(o: Record<string, unknown>, caminho: string): string {
  if (caminho in o) return o[caminho] == null ? "" : String(o[caminho]);
  let v: unknown = o;
  for (const p of caminho.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[p] : undefined;
  return v == null ? "" : String(v);
}

function lerLinha(linha: number, campo: (c: Coluna) => string): { contrato: ContratoDoArquivo } | { problema: string } {
  const cpf = campo("cpf").replace(/\D/g, "");
  if (!cpf || cpf.length > 11) return { problema: "CPF inválido." };
  const instituicao = campo("instituicao").replace(/\D/g, "").padStart(3, "0");
  if (instituicao.length !== 3 || instituicao === "000") return { problema: "Código da instituição (ifConcessora.codigo) inválido." };
  const contrato = campo("contrato").replace(/\s+/g, "");
  if (!contrato) return { problema: "Sem o número do contrato." };
  if (contrato.length > 40) return { problema: "Número do contrato com mais de 40 caracteres." };
  const valorParcela = lerValor(campo("valorParcela"));
  if (valorParcela === null || valorParcela <= 0) return { problema: "Valor da parcela inválido." };
  const parcelas = Number(norm(campo("parcelas")));
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 120) return { problema: "Total de parcelas fora de 1 a 120." };
  const primeira = lerCompetencia(campo("inicio"));
  if (!primeira) return { problema: "Competência de início do desconto inválida (mm/aaaa)." };
  const fimBruto = campo("fim");
  const ultima = fimBruto ? lerCompetencia(fimBruto) : null;
  const compBruto = campo("competencia");
  return {
    contrato: {
      linha,
      cpf: cpf.padStart(11, "0"),
      nome: norm(campo("nome")).slice(0, 120),
      matricula: norm(campo("matricula")) || null,
      instituicao,
      nomeDaInstituicao: (norm(campo("nomeDaInstituicao")) || `Banco ${instituicao}`).slice(0, 80),
      contrato,
      valorParcela: r2(valorParcela),
      parcelas,
      primeira,
      ultima,
      competencia: compBruto ? lerCompetencia(compBruto) : null,
    },
  };
}

function juntar(lidas: ({ contrato: ContratoDoArquivo } | { problema: string; linha: number })[]): LeituraDoArquivo {
  const contratos: ContratoDoArquivo[] = [];
  const problemas: { linha: number; problema: string }[] = [];
  for (const l of lidas) {
    if ("contrato" in l) contratos.push(l.contrato);
    else problemas.push({ linha: l.linha, problema: l.problema });
  }
  if (contratos.length === 0 && problemas.length === 0) return { ok: false, erro: "O arquivo não tem contratos." };
  return { ok: true, contratos, problemas };
}

/** O JSON do portal: a lista de contratos. */
export function lerJsonDoCreditoDoTrabalhador(texto: string): LeituraDoArquivo {
  let dados: unknown;
  try {
    dados = JSON.parse(texto.replace(/^﻿/, ""));
  } catch {
    return { ok: false, erro: "O JSON não pôde ser lido: baixe de novo no Emprega Brasil e envie sem abrir em outro programa." };
  }
  const lista = Array.isArray(dados) ? dados : dados && typeof dados === "object" ? (Object.values(dados).find(Array.isArray) as unknown[] | undefined) : undefined;
  if (!lista) return { ok: false, erro: "O JSON não é a lista de contratos do Crédito do Trabalhador." };
  const objetos = lista.filter((o): o is Record<string, unknown> => !!o && typeof o === "object");
  if (objetos.length > 0 && !OBRIGATORIAS.every((c) => campoDoJson(objetos[0], COLUNAS[c]) !== "" || COLUNAS[c] in objetos[0])) {
    return { ok: false, erro: "O JSON não tem as colunas do leiaute do Crédito do Trabalhador (cpf, contrato, ifConcessora.codigo, valorParcela…)." };
  }
  return juntar(
    objetos.map((o, i) => {
      const r = lerLinha(i + 1, (c) => campoDoJson(o, COLUNAS[c]));
      return "contrato" in r ? r : { problema: r.problema, linha: i + 1 };
    })
  );
}

/** O CSV (ou o Excel convertido) do portal: cabeçalho com os nomes do leiaute. */
export function lerTabelaDoCreditoDoTrabalhador(tabela: Tabela): LeituraDoArquivo {
  if (tabela.length < 2) return { ok: false, erro: "O arquivo não tem contratos." };
  const cabecalho = tabela[0].map(chave);
  const indice = Object.fromEntries((Object.keys(COLUNAS) as Coluna[]).map((c) => [c, cabecalho.indexOf(chave(COLUNAS[c]))])) as Record<Coluna, number>;
  const faltam = OBRIGATORIAS.filter((c) => indice[c] < 0).map((c) => COLUNAS[c]);
  if (faltam.length) return { ok: false, erro: `Não é o arquivo do Crédito do Trabalhador: faltam as colunas ${faltam.join(", ")}.` };
  return juntar(
    tabela.slice(1).map((celulas, i) => {
      const r = lerLinha(i + 2, (c) => (indice[c] >= 0 ? (celulas[indice[c]] ?? "") : ""));
      return "contrato" in r ? r : { problema: r.problema, linha: i + 2 };
    })
  );
}

// ─── Regras que aguardam o aval do Kauan ────────────────────────────────────

/**
 * AS DUAS REGRAS ABAIXO AGUARDAM O AVAL DO KAUAN (FUN-911, 04/12/2026). O
 * arquivo não traz a situação do contrato, então as duas são inferência; para
 * trocar, basta mudar o valor aqui (a prévia, a tela e a gravação leem daqui).
 *
 * - encerrarQuemNaoVeio: o contrato ativo da empresa, com parcela na
 *   competência, que não veio no arquivo dela (quitado, encerrado ou portado no
 *   portal). true = aparece como "não veio no arquivo desta competência" e é
 *   encerrado ao gravar, salvo se o operador marcar "manter"; false = só avisa,
 *   e o encerramento continua à mão.
 * - parcelaDiferenteAtualiza: o contrato já cadastrado que veio com parcela,
 *   número de parcelas, início ou instituição diferentes (renegociação no
 *   portal). true = o arquivo vale e atualiza o contrato; false = o Connect
 *   mantém o que tem e só avisa a diferença.
 */
export const REGRAS_A_CONFIRMAR: RegrasDaImportacao = { encerrarQuemNaoVeio: true, parcelaDiferenteAtualiza: true };
export type RegrasDaImportacao = { encerrarQuemNaoVeio: boolean; parcelaDiferenteAtualiza: boolean };

// ─── Prévia ─────────────────────────────────────────────────────────────────

export type PessoaDoConsignado = { id: string; nome: string; cpf: string | null };
export type ContratoExistente = ContratoConsignado & { personId: string };

export type AcaoDaLinha = "CRIAR" | "ATUALIZAR" | "IGUAL" | "SEM_PAR" | "PROBLEMA";

export type LinhaDaPreviaDoConsignado = {
  linha: number;
  acao: AcaoDaLinha;
  /** O colaborador da empresa que casou pelo CPF. */
  personId: string | null;
  pessoa: string;
  cpf: string;
  instituicao: string;
  nomeDaInstituicao: string;
  contrato: string;
  valorParcela: number | null;
  parcelas: number | null;
  primeira: string | null;
  /** O contrato do Connect que a linha atualiza. */
  existenteId: string | null;
  /** O que muda no contrato que já existe, ou o problema da linha. */
  detalhe: string | null;
};

export type ContratoAusente = { existenteId: string; personId: string; pessoa: string; instituicao: string; nomeDaInstituicao: string; contrato: string; valorParcela: number };

export type PreviaDoConsignado = {
  /** "AAAA-MM": a competência do arquivo. */
  competencia: string | null;
  linhas: LinhaDaPreviaDoConsignado[];
  /** Contratos ativos da empresa, com parcela na competência, que não vieram no arquivo. */
  ausentes: ContratoAusente[];
  /** As regras com que a prévia foi feita (REGRAS_A_CONFIRMAR): a tela e a gravação seguem as mesmas. */
  regras: RegrasDaImportacao;
};

const mesBr = (m: string) => m.split("-").reverse().join("/");
const mesesEntre = (de: string, ate: string) => {
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
};
const mesmoContrato = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/**
 * O que o arquivo faz nos contratos da empresa: casa cada linha com o
 * colaborador pelo CPF e com o contrato já cadastrado pelo número (do mesmo
 * colaborador), sem duplicar. A competência é a do arquivo; sem ela na linha,
 * a informada na tela.
 */
export function preverConsignados(
  leitura: Extract<LeituraDoArquivo, { ok: true }>,
  pessoas: readonly PessoaDoConsignado[],
  existentes: readonly ContratoExistente[],
  competenciaInformada: string | null,
  regras: RegrasDaImportacao = REGRAS_A_CONFIRMAR
): PreviaDoConsignado {
  const competencias = [...new Set(leitura.contratos.map((c) => c.competencia).filter((c): c is string => !!c))];
  const competencia = competencias.length === 1 ? competencias[0] : competenciaInformada;
  const porCpf = new Map(pessoas.filter((p) => p.cpf).map((p) => [p.cpf!.replace(/\D/g, "").padStart(11, "0"), p]));
  const nomeDe = new Map(pessoas.map((p) => [p.id, p.nome]));
  const linhas: LinhaDaPreviaDoConsignado[] = leitura.problemas.map((p) => ({
    linha: p.linha,
    acao: "PROBLEMA",
    personId: null,
    pessoa: "—",
    cpf: "",
    instituicao: "",
    nomeDaInstituicao: "",
    contrato: "",
    valorParcela: null,
    parcelas: null,
    primeira: null,
    existenteId: null,
    detalhe: p.problema,
  }));
  const vistos = new Set<string>();
  const casados = new Set<string>();
  for (const c of leitura.contratos) {
    const base = { linha: c.linha, cpf: c.cpf, instituicao: c.instituicao, nomeDaInstituicao: c.nomeDaInstituicao, contrato: c.contrato, valorParcela: c.valorParcela, parcelas: c.parcelas, primeira: c.primeira };
    const pessoa = porCpf.get(c.cpf);
    if (competencias.length > 1) {
      linhas.push({ ...base, acao: "PROBLEMA", personId: pessoa?.id ?? null, pessoa: pessoa?.nome ?? c.nome, existenteId: null, detalhe: "O arquivo mistura competências: baixe um arquivo por competência." });
      continue;
    }
    if (!pessoa) {
      linhas.push({ ...base, acao: "SEM_PAR", personId: null, pessoa: c.nome || "—", existenteId: null, detalhe: "CPF sem colaborador com contrato no DP 2 nesta empresa." });
      continue;
    }
    const k = `${pessoa.id}|${c.contrato.toUpperCase()}`;
    if (vistos.has(k)) {
      linhas.push({ ...base, acao: "PROBLEMA", personId: pessoa.id, pessoa: pessoa.nome, existenteId: null, detalhe: "Contrato repetido no arquivo: vale a primeira linha." });
      continue;
    }
    vistos.add(k);
    const avisos: string[] = [];
    if (c.ultima && mesesEntre(c.primeira, c.ultima) + 1 !== c.parcelas) avisos.push(`o arquivo diz ${c.parcelas} parcelas de ${mesBr(c.primeira)} a ${mesBr(c.ultima)}; o Connect conta ${c.parcelas} a partir de ${mesBr(c.primeira)}`);
    if (competencia && !parcelaNoMes({ id: "", ...c, encerrado: false }, Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7)))) {
      avisos.push(`pelo início e pelo número de parcelas, não haveria parcela em ${mesBr(competencia)}`);
    }
    const existente = existentes.find((e) => e.personId === pessoa.id && mesmoContrato(e.contrato, c.contrato));
    if (!existente) {
      linhas.push({ ...base, acao: "CRIAR", personId: pessoa.id, pessoa: pessoa.nome, existenteId: null, detalhe: avisos.length ? `Atenção: ${avisos.join("; ")}.` : null });
      continue;
    }
    casados.add(existente.id);
    const mudancas: string[] = [];
    if (existente.encerrado) mudancas.push("volta a descontar (estava encerrado)");
    const diferencas: string[] = [];
    if (existente.valorParcela !== c.valorParcela) diferencas.push(`parcela ${existente.valorParcela.toFixed(2).replace(".", ",")} → ${c.valorParcela.toFixed(2).replace(".", ",")}`);
    if (existente.parcelas !== c.parcelas) diferencas.push(`parcelas ${existente.parcelas} → ${c.parcelas}`);
    if (existente.primeira !== c.primeira) diferencas.push(`1ª parcela ${mesBr(existente.primeira)} → ${mesBr(c.primeira)}`);
    if (existente.instituicao !== c.instituicao) diferencas.push(`instituição ${existente.instituicao} → ${c.instituicao}`);
    // Regra a confirmar (parcelaDiferenteAtualiza): o arquivo vale, ou só avisa.
    if (regras.parcelaDiferenteAtualiza) mudancas.push(...diferencas);
    else if (diferencas.length) avisos.push(`o arquivo difere do Connect (${diferencas.join("; ")}); o Connect mantém o que tem`);
    const detalhe = [...mudancas, ...avisos.map((a) => `atenção: ${a}`)].join("; ");
    linhas.push({ ...base, acao: mudancas.length ? "ATUALIZAR" : "IGUAL", personId: pessoa.id, pessoa: pessoa.nome, existenteId: existente.id, detalhe: detalhe ? detalhe.charAt(0).toUpperCase() + detalhe.slice(1) + "." : null });
  }
  linhas.sort((a, b) => a.linha - b.linha);
  // Os contratos que deveriam descontar na competência e não vieram: quitados,
  // encerrados ou portados no portal (o arquivo não traz a situação).
  const ausentes: ContratoAusente[] = competencia
    ? existentes
        .filter((e) => !casados.has(e.id) && !e.encerrado && parcelaNoMes(e, Number(competencia.slice(0, 4)), Number(competencia.slice(5, 7))))
        .map((e) => ({ existenteId: e.id, personId: e.personId, pessoa: nomeDe.get(e.personId) ?? "—", instituicao: e.instituicao, nomeDaInstituicao: e.nomeDaInstituicao, contrato: e.contrato, valorParcela: e.valorParcela }))
    : [];
  return { competencia, linhas, ausentes, regras };
}
