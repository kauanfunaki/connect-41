// A ECD (SPED Contábil) do razão próprio (18/12/2026, FUN-897): os registros
// do arquivo que o PVA da Receita importa, e a conferência antes de baixar.
// Puro: o servidor (`ecdServidor.ts`) traz o plano, os lotes e os saldos.
//
// Leiaute 9 (ano-calendário 2020 em diante), como o conhecemos: o site do SPED
// não abriu em 18/12/2026 para conferir campo a campo. O que precisa ser
// conferido no PVA está no relatório da entrega e na Ajuda.
//
// Premissas (o setor Contábil não confirmou; escolhido o mais seguro):
// - Escrituração centralizada (IND_CENTRALIZADA 0) na matriz: os lotes das
//   filiais entram no livro da matriz, e o 0020 (só da descentralizada) não sai.
// - Livro Diário geral (I010 "G"), original (IND_FIN_ESC 0), situação normal
//   no início do ano (IND_SIT_INI_PER 0), sem grande porte, sem SCP, sem
//   mudança de plano de contas. Sem 0150 (o Connect não guarda participantes),
//   sem centro de custo (o do lote é texto livre e pediria o I100) e sem
//   histórico padronizado (pediria o I075): o histórico vai inteiro no I250.
// - COD_CTA é a classificação; no balanço e na DRE cada analítica é a linha de
//   detalhe (I052 com ela mesma) e as sintéticas são os totalizadores.
// - Natureza (COD_NAT): grupo 1 ativo; grupo 2 passivo, ou PL quando a conta ou
//   uma de cima diz "patrimônio líquido"; grupos de resultado (os mesmos do
//   zeramento) resultado; "compensação" na descrição, compensação; resto 09.
// - O lote do zeramento é o lançamento de encerramento (IND_LCTO "E") e as
//   contas de resultado antes dele saem no I350/I355.
// - A DRE do exercício anterior (VL_CTA_INI do J150) sai do razão próprio: até
//   o Connect ter o ano anterior, sai zerada.

import { compararClassificacao, paiDaClassificacao, type Natureza } from "./plano";
import { ehContaDeResultado } from "./encerramento";

export const VERSAO_DO_LEIAUTE = "9.00";

export type ContaDaEcd = { id: string; classificacao: string; descricao: string; analitica: boolean; nivel: number; referencial: string | null };
export type PartidaDaEcd = { contaId: string; natureza: Natureza; centavos: number; historico: string };
export type LoteDaEcd = { numero: string; dataKey: string; encerramento: boolean; partidas: PartidaDaEcd[] };
export type EmpresaDaEcd = {
  nome: string; cnpj: string; uf: string; ie: string; codMunicipio: string; im: string; nire: string;
  /** Data do arquivamento dos atos constitutivos (AAAA-MM-DD). */
  dataArquivamento: string | null;
  cidade: string;
};
export type SignatarioDaEcd = {
  nome: string; cpf: string; qualificacao: string; codigo: string; crc: string; ufCrc: string; email: string; fone: string; responsavelLegal: boolean;
};
export type EntradaDaEcd = {
  ano: number;
  numeroLivro: number;
  /** COD_PLAN_REF: "1", "2" ou "" (sem plano referencial). */
  planoReferencial: string;
  empresa: EmpresaDaEcd;
  contas: readonly ContaDaEcd[];
  /** Saldo (D − C) de cada conta antes de 1º de janeiro. */
  saldosIniciais: ReadonlyMap<string, number>;
  /** Os lotes do ano, de todos os estabelecimentos. */
  lotes: readonly LoteDaEcd[];
  /** O movimento (D − C) de cada conta no ano anterior, sem o encerramento: a DRE anterior. */
  resultadoAnterior: ReadonlyMap<string, number>;
  signatarios: readonly SignatarioDaEcd[];
  gruposDeResultado: readonly string[];
  /** Meses ainda abertos, já descritos ("01/2026 na matriz"). */
  mesesAbertos: readonly string[];
};

export type CodigoDeNatureza = "01" | "02" | "03" | "04" | "05" | "09";

// ─── Formatação ─────────────────────────────────────────────────────────────

/** Texto de campo: sem "|" e sem quebra de linha. */
export function campo(v: string | number | null | undefined): string {
  return String(v ?? "").replace(/[|\r\n]+/g, " ").replace(/\s{2,}/g, " ").trim();
}

/** Valor sem sinal, com vírgula e duas casas, sem separador de milhar: "1234,56". */
export function valorDaEcd(centavos: number): string {
  const a = Math.abs(Math.round(centavos));
  return `${Math.floor(a / 100)},${String(a % 100).padStart(2, "0")}`;
}

/** D (devedor) ou C (credor); zero sai "D". */
export const indicadorDc = (centavos: number): "D" | "C" => (centavos < 0 ? "C" : "D");

/** "2026-03-31" → "31032026". */
export function dataDaEcd(dataKey: string | null | undefined): string {
  if (!dataKey) return "";
  const [a, m, d] = dataKey.split("-");
  return `${d}${m}${a}`;
}

const linha = (...campos: (string | number | null | undefined)[]) => `|${campos.map(campo).join("|")}|`;
const somenteDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

// ─── Natureza e hierarquia ──────────────────────────────────────────────────

/** COD_NAT da conta (ver as premissas no topo). */
export function naturezaDaEcd(conta: Pick<ContaDaEcd, "classificacao" | "descricao">, porClassificacao: ReadonlyMap<string, Pick<ContaDaEcd, "descricao">>, grupos: readonly string[]): CodigoDeNatureza {
  const descricoes: string[] = [conta.descricao];
  for (let cls = paiDaClassificacao(conta.classificacao); cls; cls = paiDaClassificacao(cls)) {
    const c = porClassificacao.get(cls);
    if (c) descricoes.push(c.descricao);
  }
  if (descricoes.some((d) => /compensa[cç]/i.test(d))) return "05";
  const grupo = conta.classificacao.split(".")[0];
  if (grupo === "1") return "01";
  if (grupo === "2") return descricoes.some((d) => /patrim[oô]nio\s+l[ií]quido/i.test(d)) ? "03" : "02";
  if (ehContaDeResultado(conta.classificacao, grupos)) return "04";
  return "09";
}

/** A conta de cima que existe na lista ("1.1.1" de "1.1.1.01" se existir; senão a seguinte). */
function superiorExistente(classificacao: string, existe: (cls: string) => boolean): string | null {
  for (let cls = paiDaClassificacao(classificacao); cls; cls = paiDaClassificacao(cls)) if (existe(cls)) return cls;
  return null;
}

// ─── Saldos ─────────────────────────────────────────────────────────────────

type Movimento = { debitos: number; creditos: number };
const mesDoLote = (dataKey: string) => Number(dataKey.slice(5, 7));
const ordenarLotes = (lotes: readonly LoteDaEcd[]) => [...lotes].sort((a, b) => (a.dataKey < b.dataKey ? -1 : a.dataKey > b.dataKey ? 1 : a.numero.localeCompare(b.numero, "pt-BR", { numeric: true })));

export type SaldoMensal = { mes: number; contaId: string; inicial: number; debitos: number; creditos: number; final: number };

/** O I155: o saldo de cada analítica mês a mês, com o encerramento junto. */
export function saldosMensais(saldosIniciais: ReadonlyMap<string, number>, lotes: readonly LoteDaEcd[]): SaldoMensal[] {
  const porMes = new Map<number, Map<string, Movimento>>();
  for (const l of lotes) {
    const m = mesDoLote(l.dataKey);
    const doMes = porMes.get(m) ?? new Map<string, Movimento>();
    porMes.set(m, doMes);
    for (const p of l.partidas) {
      const mov = doMes.get(p.contaId) ?? { debitos: 0, creditos: 0 };
      if (p.natureza === "D") mov.debitos += p.centavos; else mov.creditos += p.centavos;
      doMes.set(p.contaId, mov);
    }
  }
  const corrente = new Map(saldosIniciais);
  const saida: SaldoMensal[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const doMes = porMes.get(mes) ?? new Map<string, Movimento>();
    const contas = new Set([...corrente.keys(), ...doMes.keys()]);
    for (const contaId of contas) {
      const inicial = corrente.get(contaId) ?? 0;
      const mov = doMes.get(contaId) ?? { debitos: 0, creditos: 0 };
      const final = inicial + mov.debitos - mov.creditos;
      corrente.set(contaId, final);
      if (inicial || mov.debitos || mov.creditos) saida.push({ mes, contaId, inicial, debitos: mov.debitos, creditos: mov.creditos, final });
    }
  }
  return saida;
}

/** O saldo final de cada conta depois de todos os lotes do ano. */
function saldosFinais(saldosIniciais: ReadonlyMap<string, number>, lotes: readonly LoteDaEcd[], filtro: (l: LoteDaEcd) => boolean = () => true): Map<string, number> {
  const saldos = new Map(saldosIniciais);
  for (const l of lotes) {
    if (!filtro(l)) continue;
    for (const p of l.partidas) saldos.set(p.contaId, (saldos.get(p.contaId) ?? 0) + (p.natureza === "D" ? p.centavos : -p.centavos));
  }
  return saldos;
}

// ─── Conferência ────────────────────────────────────────────────────────────

export type ProblemaDaEcd = { tom: "erro" | "atencao"; titulo: string; itens: string[] };

/** O que precisa ser visto antes de baixar. "erro" impede o arquivo; "atencao" sai, mas o PVA vai apontar. */
export function conferirEcd(e: EntradaDaEcd): ProblemaDaEcd[] {
  const problemas: ProblemaDaEcd[] = [];
  const porId = new Map(e.contas.map((c) => [c.id, c]));
  const porClassificacao = new Map(e.contas.map((c) => [c.classificacao, c]));

  if (somenteDigitos(e.empresa.cnpj).length !== 14) problemas.push({ tom: "erro", titulo: "A empresa está sem CNPJ no cadastro.", itens: [] });
  const faltando = [!e.empresa.uf && "UF", !somenteDigitos(e.empresa.codMunicipio) && "código IBGE do município"].filter(Boolean) as string[];
  if (faltando.length) problemas.push({ tom: "atencao", titulo: `O cadastro da empresa está sem ${faltando.join(" e ")} (registro 0000).`, itens: [] });

  if (e.mesesAbertos.length) problemas.push({ tom: "erro", titulo: "Há meses do ano ainda abertos. Feche todos em Lançamentos contábeis › Encerramento antes de gerar a ECD.", itens: [...e.mesesAbertos] });

  const desbalanceados: string[] = [];
  const contaRuim: string[] = [];
  for (const l of e.lotes) {
    let d = 0;
    let c = 0;
    for (const p of l.partidas) {
      if (p.natureza === "D") d += p.centavos; else c += p.centavos;
      const conta = porId.get(p.contaId);
      if (!conta || !conta.analitica) contaRuim.push(`Lote ${l.numero}: ${conta ? `${conta.classificacao} é sintética` : "conta fora do plano"}`);
    }
    if (l.partidas.length < 2 || d !== c) desbalanceados.push(`Lote ${l.numero} de ${dataDaEcd(l.dataKey).replace(/(\d{2})(\d{2})(\d{4})/, "$1/$2/$3")}: débitos ${valorDaEcd(d)}, créditos ${valorDaEcd(c)}`);
  }
  if (desbalanceados.length) problemas.push({ tom: "erro", titulo: "Lotes com débitos diferentes dos créditos.", itens: desbalanceados });
  if (contaRuim.length) problemas.push({ tom: "erro", titulo: "Partidas em conta sintética ou fora do plano.", itens: [...new Set(contaRuim)] });

  const somaInicial = [...e.saldosIniciais.values()].reduce((s, v) => s + v, 0);
  if (somaInicial !== 0) problemas.push({ tom: "erro", titulo: `Os saldos de abertura não fecham: sobram ${valorDaEcd(somaInicial)} ${indicadorDc(somaInicial)} antes de 1º de janeiro.`, itens: [] });

  // Analíticas com movimento ou saldo no ano sem referencial.
  const usadas = new Set<string>([...e.saldosIniciais.entries()].filter(([, v]) => v).map(([id]) => id));
  for (const l of e.lotes) for (const p of l.partidas) usadas.add(p.contaId);
  const semReferencial = [...usadas].map((id) => porId.get(id)).filter((c): c is ContaDaEcd => !!c && c.analitica && !c.referencial && ["01", "02", "03", "04"].includes(naturezaDaEcd(c, porClassificacao, e.gruposDeResultado)));
  if (!e.planoReferencial) problemas.push({ tom: "atencao", titulo: "A empresa está sem plano referencial: a ECD sai sem o mapeamento (I051). Escolha o plano em Lançamentos contábeis › Plano de contas.", itens: [] });
  else if (semReferencial.length) {
    problemas.push({
      tom: "atencao",
      titulo: "Contas analíticas com movimento sem conta referencial. Informe em Lançamentos contábeis › Plano de contas.",
      itens: semReferencial.sort((a, b) => compararClassificacao(a.classificacao, b.classificacao)).map((c) => `${c.classificacao} ${c.descricao}`),
    });
  }

  if (!e.lotes.some((l) => l.encerramento)) problemas.push({ tom: "atencao", titulo: "Nenhum zeramento do resultado no ano: o I350/I355 não sai e o resultado não chega ao patrimônio líquido.", itens: [] });

  // Balanço: ativo = passivo + PL depois do encerramento.
  const finais = saldosFinais(e.saldosIniciais, e.lotes);
  let ativo = 0;
  let passivo = 0;
  for (const [id, saldo] of finais) {
    const c = porId.get(id);
    if (!c || !c.analitica) continue;
    const nat = naturezaDaEcd(c, porClassificacao, e.gruposDeResultado);
    if (nat === "01") ativo += saldo;
    else if (nat === "02" || nat === "03") passivo -= saldo;
  }
  if (ativo !== passivo) {
    problemas.push({ tom: "erro", titulo: `O balanço não fecha em 31/12: ativo ${valorDaEcd(ativo)}, passivo e PL ${valorDaEcd(passivo)}. Lance o zeramento do resultado (Encerramento) e confira as contas de resultado fora dos grupos.`, itens: [] });
  }

  const contador = e.signatarios.find((s) => s.codigo === "900");
  const responsavel = e.signatarios.find((s) => s.responsavelLegal);
  const faltaNoSignatario: string[] = [];
  if (!contador?.nome || somenteDigitos(contador.cpf).length !== 11) faltaNoSignatario.push("contador (nome e CPF): cadastro da empresa › SPED");
  else if (!contador.crc) faltaNoSignatario.push("CRC do contador");
  if (!responsavel?.nome || somenteDigitos(responsavel.cpf).length !== 11) faltaNoSignatario.push("responsável legal (nome e CPF): cadastro da empresa › Sócios");
  if (faltaNoSignatario.length) problemas.push({ tom: "atencao", titulo: "Os signatários (J930) saem com campos em branco; complete no PVA ou no cadastro.", itens: faltaNoSignatario });
  if (contador && !contador.email) problemas.push({ tom: "atencao", titulo: "O e-mail e o telefone do contador e o número e a validade da certidão do CRC não estão no Connect: complete no PVA antes de assinar.", itens: [] });

  return problemas;
}

// ─── Registros ──────────────────────────────────────────────────────────────

export const DESCRICAO_DOS_REGISTROS: Record<string, string> = {
  "0000": "Abertura do arquivo e identificação da empresa",
  "0001": "Abertura do bloco 0",
  "0007": "Outras inscrições cadastrais",
  "0990": "Encerramento do bloco 0",
  I001: "Abertura do bloco I",
  I010: "Identificação da escrituração",
  I030: "Termo de abertura",
  I050: "Plano de contas",
  I051: "Plano de contas referencial",
  I052: "Código de aglutinação",
  I150: "Saldos periódicos (mês)",
  I155: "Saldos periódicos por conta",
  I200: "Lançamentos",
  I250: "Partidas dos lançamentos",
  I350: "Data dos saldos antes do encerramento",
  I355: "Saldos das contas de resultado antes do encerramento",
  I990: "Encerramento do bloco I",
  J001: "Abertura do bloco J",
  J005: "Demonstrações contábeis",
  J100: "Balanço patrimonial",
  J150: "Demonstração do resultado",
  J900: "Termo de encerramento",
  J930: "Signatários",
  J990: "Encerramento do bloco J",
  "9001": "Abertura do bloco 9",
  "9900": "Registros do arquivo",
  "9990": "Encerramento do bloco 9",
  "9999": "Encerramento do arquivo",
};

const MARCA_DO_TOTAL = "@@QTD_LIN@@";

export type ArquivoDaEcd = { linhas: string[]; contagem: { registro: string; quantidade: number }[] };

/** As linhas do arquivo, na ordem do leiaute, com o bloco 9 contado. */
export function registrosDaEcd(e: EntradaDaEcd): ArquivoDaEcd {
  const ano = e.ano;
  const dtIni = `${ano}-01-01`;
  const dtFin = `${ano}-12-31`;
  const porId = new Map(e.contas.map((c) => [c.id, c]));
  const porClassificacao = new Map(e.contas.map((c) => [c.classificacao, c]));
  const natureza = (c: ContaDaEcd) => naturezaDaEcd(c, porClassificacao, e.gruposDeResultado);
  const lotes = ordenarLotes(e.lotes);
  const emp = e.empresa;

  // ── Bloco 0
  const bloco0: string[] = [
    linha(
      "0000", "LECD", dataDaEcd(dtIni), dataDaEcd(dtFin), emp.nome, somenteDigitos(emp.cnpj), emp.uf, somenteDigitos(emp.ie), somenteDigitos(emp.codMunicipio), emp.im,
      "", "0", emp.nire ? "1" : "0", "0", "", "0", "0", "", "N", "N", "0", "0", e.planoReferencial,
    ),
    linha("0001", "0"),
    linha("0007", "00", ""),
  ];
  bloco0.push(linha("0990", bloco0.length + 1));

  // ── Bloco I
  const blocoI: string[] = [linha("I001", "0"), linha("I010", "G", VERSAO_DO_LEIAUTE)];
  blocoI.push(linha("I030", "TERMO DE ABERTURA", e.numeroLivro, "LIVRO DIARIO", MARCA_DO_TOTAL, emp.nome, somenteDigitos(emp.nire), somenteDigitos(emp.cnpj), dataDaEcd(emp.dataArquivamento), "", emp.cidade, dataDaEcd(dtFin)));

  // As contas usadas no ano (saldo ou movimento) e as de cima delas.
  const usadas = new Set<string>();
  for (const [id, v] of e.saldosIniciais) if (v) usadas.add(id);
  for (const l of lotes) for (const p of l.partidas) usadas.add(p.contaId);
  const noPlano = new Set<string>();
  for (const id of usadas) {
    const c = porId.get(id);
    if (!c) continue;
    for (let cls: string | null = c.classificacao; cls; cls = paiDaClassificacao(cls)) if (porClassificacao.has(cls)) noPlano.add(cls);
  }
  const contasDoArquivo = [...noPlano].map((cls) => porClassificacao.get(cls)!).sort((a, b) => compararClassificacao(a.classificacao, b.classificacao));

  // Balanço e DRE: quem entra (para o I052 sair junto do I050).
  const finais = saldosFinais(e.saldosIniciais, lotes);
  const doResultado = saldosFinais(new Map(), lotes, (l) => !l.encerramento);
  const somaNaArvore = (valores: ReadonlyMap<string, number>, filtro: (c: ContaDaEcd) => boolean) => {
    const somas = new Map<string, number>();
    for (const [id, v] of valores) {
      const c = porId.get(id);
      if (!c || !c.analitica || !v || !filtro(c)) continue;
      for (let cls: string | null = c.classificacao; cls; cls = paiDaClassificacao(cls)) {
        if (cls !== c.classificacao && !noPlano.has(cls)) continue;
        somas.set(cls, (somas.get(cls) ?? 0) + v);
      }
    }
    return somas;
  };
  const patrimonial = (c: ContaDaEcd) => ["01", "02", "03"].includes(natureza(c));
  const deResultado = (c: ContaDaEcd) => natureza(c) === "04";
  const balancoIni = somaNaArvore(e.saldosIniciais, patrimonial);
  const balancoFim = somaNaArvore(finais, patrimonial);
  const dreAtual = somaNaArvore(doResultado, deResultado);
  const dreAnterior = somaNaArvore(e.resultadoAnterior, deResultado);
  const noBalanco = new Set([...balancoIni.keys(), ...balancoFim.keys()]);
  const naDre = new Set([...dreAtual.keys(), ...dreAnterior.keys()]);

  for (const c of contasDoArquivo) {
    blocoI.push(linha("I050", dataDaEcd(dtIni), natureza(c), c.analitica ? "A" : "S", c.nivel, c.classificacao, paiDaClassificacao(c.classificacao) ?? "", c.descricao));
    if (!c.analitica) continue;
    if (e.planoReferencial && c.referencial && ["01", "02", "03", "04"].includes(natureza(c))) blocoI.push(linha("I051", "", c.referencial));
    if (noBalanco.has(c.classificacao) || naDre.has(c.classificacao)) blocoI.push(linha("I052", "", c.classificacao));
  }

  const ultimoDia = (mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const mensais = saldosMensais(e.saldosIniciais, lotes).filter((s) => porId.get(s.contaId)?.analitica);
  for (let mes = 1; mes <= 12; mes++) {
    const doMes = mensais.filter((s) => s.mes === mes).sort((a, b) => compararClassificacao(porId.get(a.contaId)!.classificacao, porId.get(b.contaId)!.classificacao));
    const mm = String(mes).padStart(2, "0");
    blocoI.push(linha("I150", dataDaEcd(`${ano}-${mm}-01`), dataDaEcd(`${ano}-${mm}-${ultimoDia(mes)}`)));
    for (const s of doMes) {
      blocoI.push(linha("I155", porId.get(s.contaId)!.classificacao, "", valorDaEcd(s.inicial), indicadorDc(s.inicial), valorDaEcd(s.debitos), valorDaEcd(s.creditos), valorDaEcd(s.final), indicadorDc(s.final)));
    }
  }

  for (const l of lotes) {
    const valor = l.partidas.filter((p) => p.natureza === "D").reduce((s, p) => s + p.centavos, 0);
    blocoI.push(linha("I200", l.numero, dataDaEcd(l.dataKey), valorDaEcd(valor), l.encerramento ? "E" : "N", ""));
    for (const p of l.partidas) blocoI.push(linha("I250", porId.get(p.contaId)?.classificacao ?? "", "", valorDaEcd(p.centavos), p.natureza, "", "", p.historico, ""));
  }

  // I350/I355: em cada data de encerramento, as contas de resultado antes dele.
  const datasDeEncerramento = [...new Set(lotes.filter((l) => l.encerramento).map((l) => l.dataKey))].sort();
  for (const data of datasDeEncerramento) {
    const antes = saldosFinais(e.saldosIniciais, lotes, (l) => l.dataKey < data || (l.dataKey === data && !l.encerramento));
    const linhas = [...antes.entries()]
      .map(([id, v]) => ({ c: porId.get(id), v }))
      .filter((x): x is { c: ContaDaEcd; v: number } => !!x.c && x.c.analitica && !!x.v && deResultado(x.c))
      .sort((a, b) => compararClassificacao(a.c.classificacao, b.c.classificacao));
    if (!linhas.length) continue;
    blocoI.push(linha("I350", dataDaEcd(data)));
    for (const x of linhas) blocoI.push(linha("I355", x.c.classificacao, "", valorDaEcd(x.v), indicadorDc(x.v)));
  }
  blocoI.push(linha("I990", blocoI.length + 1));

  // ── Bloco J
  const blocoJ: string[] = [linha("J001", "0"), linha("J005", dataDaEcd(dtIni), dataDaEcd(dtFin), "1", "")];
  const nivelNa = (lista: ReadonlySet<string>) => {
    const niveis = new Map<string, number>();
    const nivel = (cls: string): number => {
      const ja = niveis.get(cls);
      if (ja) return ja;
      const sup = superiorExistente(cls, (x) => lista.has(x));
      const n = sup ? nivel(sup) + 1 : 1;
      niveis.set(cls, n);
      return n;
    };
    return (cls: string) => ({ nivel: nivel(cls), superior: superiorExistente(cls, (x) => lista.has(x)) ?? "" });
  };
  const doBalanco = nivelNa(noBalanco);
  for (const cls of [...noBalanco].sort(compararClassificacao)) {
    const c = porClassificacao.get(cls)!;
    const { nivel, superior } = doBalanco(cls);
    const ini = balancoIni.get(cls) ?? 0;
    const fim = balancoFim.get(cls) ?? 0;
    blocoJ.push(linha("J100", cls, c.analitica ? "D" : "T", nivel, superior, cls.split(".")[0] === "1" ? "A" : "P", c.descricao, valorDaEcd(ini), indicadorDc(ini), valorDaEcd(fim), indicadorDc(fim), ""));
  }
  const daDre = nivelNa(naDre);
  let ordem = 0;
  for (const cls of [...naDre].sort(compararClassificacao)) {
    const c = porClassificacao.get(cls)!;
    const { nivel, superior } = daDre(cls);
    const atual = dreAtual.get(cls) ?? 0;
    const anterior = dreAnterior.get(cls) ?? 0;
    const grupo = (atual || anterior) < 0 ? "R" : "D";
    blocoJ.push(linha("J150", ++ordem, cls, c.analitica ? "D" : "T", nivel, superior, c.descricao, valorDaEcd(anterior), indicadorDc(anterior), valorDaEcd(atual), indicadorDc(atual), grupo, ""));
  }
  blocoJ.push(linha("J900", "TERMO DE ENCERRAMENTO", e.numeroLivro, "LIVRO DIARIO", emp.nome, MARCA_DO_TOTAL, dataDaEcd(dtIni), dataDaEcd(dtFin)));
  for (const s of e.signatarios) {
    blocoJ.push(linha("J930", s.nome, somenteDigitos(s.cpf), s.qualificacao, s.codigo, s.crc, s.email, s.fone, s.ufCrc, "", "", s.responsavelLegal ? "S" : "N"));
  }
  blocoJ.push(linha("J990", blocoJ.length + 1));

  // ── Bloco 9
  const antesDo9 = [...bloco0, ...blocoI, ...blocoJ];
  const contagem = new Map<string, number>();
  for (const l of antesDo9) {
    const reg = l.slice(1, 5);
    contagem.set(reg, (contagem.get(reg) ?? 0) + 1);
  }
  contagem.set("9001", 1);
  contagem.set("9990", 1);
  contagem.set("9999", 1);
  contagem.set("9900", contagem.size + 1);
  const ordemDoArquivo = [...contagem.keys()];
  const bloco9: string[] = [linha("9001", "0"), ...ordemDoArquivo.map((reg) => linha("9900", reg, contagem.get(reg)!))];
  bloco9.push(linha("9990", bloco9.length + 2));
  const total = antesDo9.length + bloco9.length + 1;
  bloco9.push(linha("9999", total));
  const linhas = [...antesDo9, ...bloco9].map((l) => l.replace(MARCA_DO_TOTAL, String(total)));
  return { linhas, contagem: ordemDoArquivo.map((registro) => ({ registro, quantidade: contagem.get(registro)! })) };
}

/** O arquivo em ISO-8859-1, linha a linha com CRLF; o que não cabe no Latin-1 vira "?". */
export function arquivoDaEcd(linhas: readonly string[]): Buffer {
  const texto = linhas.join("\r\n") + "\r\n";
  const b = Buffer.alloc(texto.length);
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    b[i] = c <= 0xff ? c : 0x3f;
  }
  return b;
}

/** O código de qualificação do responsável legal pelo cargo do cadastro (tabela do DNRC; 999 é "outros"). */
export function qualificacaoDoResponsavel(cargo: string | null | undefined): { codigo: string; qualificacao: string } {
  const c = (cargo ?? "").trim();
  if (/diretor|presidente/i.test(c)) return { codigo: "203", qualificacao: c || "Diretor" };
  if (/administra|s[oó]cio/i.test(c)) return { codigo: "205", qualificacao: c || "Administrador" };
  if (/titular|empres[aá]rio/i.test(c)) return { codigo: "801", qualificacao: c || "Empresário" };
  if (/procurador/i.test(c)) return { codigo: "309", qualificacao: c };
  if (!c) return { codigo: "205", qualificacao: "Administrador" };
  return { codigo: "999", qualificacao: c };
}
