// As demonstrações a partir do balancete importado da Domínio (18/12/2026, FUN-1467): o balancete com
// as sintéticas somadas, o Balanço patrimonial, a DRE, a DFC (método indireto) e a DLPA, com a análise
// vertical e a horizontal. Puro: sem banco e sem PDF — a tela, o PDF e os testes usam daqui.
//
// Dinheiro em centavos inteiros. Na entrada, a convenção do balancete importado: positivo é devedor,
// negativo é credor. Na saída, cada demonstração no sentido em que se lê: o Ativo positivo, o Passivo
// e o PL positivos quando credores, a receita positiva e a despesa negativa.
//
// Premissas (o Contábil não respondeu; ficou o mais seguro, e o relatório do PR repete):
// - O período é o do próprio balancete: o "saldo anterior" é o começo e o "saldo atual" é o fim. A DRE
//   é o movimento das contas de resultado no período (saldo atual − saldo anterior). O balancete
//   exportado do ano inteiro dá a DRE do ano; o do mês, a do mês.
// - A DFC e a DLPA comparam o começo e o fim do MESMO balancete (as duas pontas do período). Sem saldo
//   anterior nas contas patrimoniais, não há começo: a tela diz o motivo e não monta.
// - A análise horizontal compara com o último balancete importado ANTES desta competência.
// - O balancete com encerramento do resultado no período zera a DRE: a tela avisa.

import {
  CODIGO_PADRAO,
  linhaDaConta,
  MAPEAMENTO_PADRAO,
  NOME_DA_DEPRECIACAO,
  NOME_DO_DISPONIVEL,
  NOME_DO_GRUPO,
  NOME_DOS_LUCROS_ACUMULADOS,
  NOME_PADRAO_DO_GRUPO,
  nomeParaRegra,
  type GrupoDoBalanco,
  type LinhaDaDre,
  type MapeamentoDaDre,
} from "./mapeamento";
import { formatarNumero } from "@/lib/format";
import { valorBR, type ContaDoBalancete } from "./regras";

// ─── A árvore do balancete ──────────────────────────────────────────────────

/** As partes da classificação, sem zero à esquerda nas numéricas ("1.01.001" ≡ "1.1.1"). */
export function partesDaClassificacao(c: string): string[] {
  return c
    .split(".")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (/^\d+$/.test(p) ? String(Number(p)) : p));
}

const chaveDe = (c: string) => partesDaClassificacao(c).join(".");

/** Ordem do plano: parte a parte, número como número. */
export function compararClassificacao(a: string, b: string): number {
  const x = partesDaClassificacao(a);
  const y = partesDaClassificacao(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    const nx = Number(x[i]);
    const ny = Number(y[i]);
    if (Number.isFinite(nx) && Number.isFinite(ny)) return nx - ny;
    return x[i] < y[i] ? -1 : 1;
  }
  return x.length - y.length;
}

export type ContaNaArvore = ContaDoBalancete & {
  /** A classificação normalizada ("1.1.1"), a chave da árvore. */
  chave: string;
  nivel: number;
  sintetica: boolean;
  /** Sintética que o arquivo não trouxe: o Connect criou e somou. */
  criada: boolean;
};

/** Uma sintética do arquivo cuja soma das analíticas não bate. */
export type DiferencaDaSintetica = {
  classificacao: string;
  descricao: string;
  campo: "saldoAnterior" | "debito" | "credito" | "saldoAtual";
  noArquivo: number;
  soma: number;
};

export type BalanceteComSinteticas = {
  contas: ContaNaArvore[];
  /** O arquivo já trazia sintéticas (então foram conferidas, não duplicadas). */
  trouxeSinteticas: boolean;
  criadas: number;
  diferencas: DiferencaDaSintetica[];
  avisos: string[];
};

const CAMPOS = ["saldoAnterior", "debito", "credito", "saldoAtual"] as const;
const ROTULO_DO_CAMPO: Record<DiferencaDaSintetica["campo"], string> = { saldoAnterior: "saldo anterior", debito: "débito", credito: "crédito", saldoAtual: "saldo atual" };

/**
 * O balancete com as contas sintéticas, somadas pela classificação. A analítica é a conta que não tem
 * nenhuma outra abaixo dela; a sintética soma TODAS as analíticas abaixo, em qualquer nível. Se o
 * arquivo já trouxe a sintética, ela fica como veio e a soma só confere (a diferença vira aviso); a
 * que faltar, o Connect cria. A conta sem classificação fica no fim, fora das somas.
 */
export function balanceteComSinteticas(contas: readonly ContaDoBalancete[]): BalanceteComSinteticas {
  const avisos: string[] = [];
  const doArquivo = new Map<string, ContaDoBalancete>();
  const semClassificacao: ContaDoBalancete[] = [];
  let repetidas = 0;
  for (const c of contas) {
    const chave = chaveDe(c.classificacao);
    if (!chave) {
      semClassificacao.push(c);
      continue;
    }
    if (doArquivo.has(chave)) {
      repetidas += 1;
      continue;
    }
    doArquivo.set(chave, c);
  }
  if (repetidas) avisos.push(`${repetidas} conta${repetidas > 1 ? "s" : ""} com a classificação repetida no arquivo: valeu a primeira.`);
  if (semClassificacao.length) avisos.push(`${semClassificacao.length} conta${semClassificacao.length > 1 ? "s" : ""} sem classificação: fica${semClassificacao.length > 1 ? "m" : ""} no fim, fora das somas e das demonstrações.`);

  // Toda chave que é antepassada de outra é sintética.
  const antepassados = new Set<string>();
  for (const chave of doArquivo.keys()) {
    const p = chave.split(".");
    for (let k = 1; k < p.length; k++) antepassados.add(p.slice(0, k).join("."));
  }
  const somas = new Map<string, Record<(typeof CAMPOS)[number], number>>();
  for (const [chave, c] of doArquivo) {
    if (antepassados.has(chave)) continue;
    const p = chave.split(".");
    for (let k = 1; k < p.length; k++) {
      const a = p.slice(0, k).join(".");
      const s = somas.get(a) ?? { saldoAnterior: 0, debito: 0, credito: 0, saldoAtual: 0 };
      for (const campo of CAMPOS) s[campo] += c[campo];
      somas.set(a, s);
    }
  }

  const diferencas: DiferencaDaSintetica[] = [];
  const saida: ContaNaArvore[] = [];
  let trouxeSinteticas = false;
  let criadas = 0;
  for (const chave of new Set([...doArquivo.keys(), ...antepassados])) {
    const nivel = chave.split(".").length;
    const c = doArquivo.get(chave);
    const sintetica = antepassados.has(chave);
    if (c) {
      if (sintetica) {
        trouxeSinteticas = true;
        const s = somas.get(chave)!;
        for (const campo of CAMPOS) if (c[campo] !== s[campo]) diferencas.push({ classificacao: c.classificacao, descricao: c.descricao, campo, noArquivo: c[campo], soma: s[campo] });
      }
      saida.push({ ...c, chave, nivel, sintetica, criada: false });
    } else {
      criadas += 1;
      const s = somas.get(chave)!;
      saida.push({ codigo: null, classificacao: chave, descricao: NOME_PADRAO_DO_GRUPO[chave] ?? `Grupo ${chave}`, ...s, chave, nivel, sintetica: true, criada: true });
    }
  }
  saida.sort((a, b) => compararClassificacao(a.chave, b.chave));
  for (const c of semClassificacao) saida.push({ ...c, chave: "", nivel: 1, sintetica: false, criada: false });

  if (diferencas.length) {
    const contasComDiferenca = new Set(diferencas.map((d) => d.classificacao)).size;
    avisos.push(
      `${contasComDiferenca} sintética${contasComDiferenca > 1 ? "s" : ""} do arquivo não bate${contasComDiferenca > 1 ? "m" : ""} com a soma das analíticas: a tela mostra o valor do arquivo; as demonstrações usam a soma.`,
    );
  }
  const analiticas = saida.filter((c) => c.chave && !c.sintetica);
  const fechamento = analiticas.reduce((s, c) => s + c.saldoAtual, 0);
  if (analiticas.length && fechamento !== 0) avisos.push(`O balancete não fecha: a soma dos saldos devedores e credores das analíticas dá ${valorBR(fechamento)} ${fechamento > 0 ? "a mais no débito" : "a mais no crédito"}.`);
  if (doArquivo.size && [...doArquivo.keys()].every((k) => !k.includes("."))) avisos.push("A classificação do arquivo não tem pontos (como 1.1.01): sem os níveis, não há sintética para somar.");
  return { contas: saida, trouxeSinteticas, criadas, diferencas, avisos };
}

/** "saldo atual: 1.234,56 no arquivo, 1.200,00 na soma". */
export function textoDaDiferenca(d: DiferencaDaSintetica): string {
  return `${ROTULO_DO_CAMPO[d.campo]}: ${valorBR(d.noArquivo)} no arquivo, ${valorBR(d.soma)} na soma`;
}

// ─── Onde cada conta cai ────────────────────────────────────────────────────

type Arvore = {
  analiticas: ContaNaArvore[];
  porChave: Map<string, ContaNaArvore>;
  grupos: Record<GrupoDoBalanco, string | null>;
  raizesDoResultado: Set<string>;
};

const dentro = (chave: string, grupo: string | null) => !!grupo && (chave === grupo || chave.startsWith(grupo + "."));

function montarArvore(b: BalanceteComSinteticas): Arvore {
  const porChave = new Map(b.contas.filter((c) => c.chave).map((c) => [c.chave, c]));
  const analiticas = b.contas.filter((c) => c.chave && !c.sintetica);
  const segundoNivel = (raiz: string) => b.contas.filter((c) => c.nivel === 2 && c.chave.startsWith(raiz + "."));
  const acharGrupo = (g: GrupoDoBalanco, raiz: string): string | null => {
    const pelo = segundoNivel(raiz).find((c) => NOME_DO_GRUPO[g].test(nomeParaRegra(c.descricao)));
    if (pelo) return pelo.chave;
    const padrao = CODIGO_PADRAO[g];
    return porChave.has(padrao) ? padrao : null;
  };
  const grupos: Record<GrupoDoBalanco, string | null> = {
    ativoCirculante: acharGrupo("ativoCirculante", CODIGO_PADRAO.ativo),
    ativoNaoCirculante: acharGrupo("ativoNaoCirculante", CODIGO_PADRAO.ativo),
    passivoCirculante: acharGrupo("passivoCirculante", CODIGO_PADRAO.passivo),
    passivoNaoCirculante: acharGrupo("passivoNaoCirculante", CODIGO_PADRAO.passivo),
    patrimonioLiquido: acharGrupo("patrimonioLiquido", CODIGO_PADRAO.passivo),
  };
  const raizesDoResultado = new Set(b.contas.filter((c) => c.nivel === 1 && c.chave && c.chave !== CODIGO_PADRAO.ativo && c.chave !== CODIGO_PADRAO.passivo).map((c) => c.chave));
  return { analiticas, porChave, grupos, raizesDoResultado };
}

/** Os nomes dos grupos acima da conta, do pai para a raiz. */
function nomesAcima(chave: string, porChave: Map<string, ContaNaArvore>): string[] {
  const p = chave.split(".");
  const nomes: string[] = [];
  for (let k = p.length - 1; k >= 1; k--) {
    const g = porChave.get(p.slice(0, k).join("."));
    if (g) nomes.push(g.descricao);
  }
  return nomes;
}

type Onde = GrupoDoBalanco | "resultado" | "fora";

/** O grupo do Balanço da analítica. A do Ativo fora de AC é ANC; a do Passivo fora de PC e PL é PNC. */
function ondeEsta(chave: string, a: Arvore): Onde {
  const g = a.grupos;
  if (a.raizesDoResultado.has(chave.split(".")[0])) return "resultado";
  if (dentro(chave, g.ativoCirculante)) return "ativoCirculante";
  if (dentro(chave, g.patrimonioLiquido)) return "patrimonioLiquido";
  if (dentro(chave, g.passivoCirculante)) return "passivoCirculante";
  if (dentro(chave, CODIGO_PADRAO.ativo)) return "ativoNaoCirculante";
  if (dentro(chave, CODIGO_PADRAO.passivo)) return "passivoNaoCirculante";
  return "fora";
}

// ─── As linhas ──────────────────────────────────────────────────────────────

/** Uma linha de demonstração, já no sentido em que se lê. */
export type LinhaDaDemonstracao = {
  chave: string;
  rotulo: string;
  valor: number;
  /** 0 = grupo ou total; 1 = conta ou subgrupo dentro dele. */
  nivel: 0 | 1;
  total?: boolean;
  /** O mesmo valor no período de comparação (análise horizontal), quando houver. */
  anterior?: number | null;
  /** Análise vertical, em %. */
  av?: number | null;
  /** Análise horizontal, em %. */
  ah?: number | null;
};

/** A porcentagem, com uma casa, ou `null` sem base. */
export function porcentagem(parte: number, base: number): number | null {
  if (!base) return null;
  return Math.round((parte / base) * 1000) / 10;
}

/** A variação contra o anterior, em % sobre o valor absoluto do anterior. */
export function variacao(atual: number, anterior: number | null | undefined): number | null {
  if (anterior === null || anterior === undefined || anterior === 0) return null;
  return Math.round(((atual - anterior) / Math.abs(anterior)) * 1000) / 10;
}

/** Preenche o `anterior` e a análise horizontal pela chave da linha. */
export function comHorizontal(linhas: LinhaDaDemonstracao[], anteriores: readonly LinhaDaDemonstracao[] | null): LinhaDaDemonstracao[] {
  if (!anteriores) return linhas;
  const mapa = new Map(anteriores.map((l) => [l.chave, l.valor]));
  return linhas.map((l) => {
    const anterior = mapa.has(l.chave) ? mapa.get(l.chave)! : 0;
    return { ...l, anterior, ah: variacao(l.valor, anterior) };
  });
}

/** "1.234,56" ou "(1.234,56)" quando negativo, como nas demonstrações publicadas. */
export function valorDaDemonstracao(centavos: number): string {
  return centavos < 0 ? `(${valorBR(centavos)})` : valorBR(centavos);
}

/** "12,3%" ou "—". */
export function porcentagemBR(p: number | null | undefined): string {
  if (p === null || p === undefined) return "—";
  return `${formatarNumero(p, 1)}%`;
}

// ─── Balanço patrimonial ────────────────────────────────────────────────────

export type Balanco = {
  ativo: LinhaDaDemonstracao[];
  passivo: LinhaDaDemonstracao[];
  totalAtivo: number;
  totalPassivo: number;
  /** O resultado das contas de resultado ainda não encerrado no PL (credor positivo). */
  resultadoNaoEncerrado: number;
  avisos: string[];
};

type Ponta = "saldoAnterior" | "saldoAtual";

/** Soma das analíticas que satisfazem `filtro`, numa ponta, no sentido devedor (+). */
const somar = (contas: readonly ContaNaArvore[], ponta: Ponta, filtro: (c: ContaNaArvore) => boolean) => contas.reduce((s, c) => (filtro(c) ? s + c[ponta] : s), 0);

/** Os subgrupos logo abaixo do grupo, com a soma das analíticas (no sentido do lado). */
function subgrupos(grupo: string | null, a: Arvore, ponta: Ponta, sinal: 1 | -1, pertence: (c: ContaNaArvore) => boolean): LinhaDaDemonstracao[] {
  if (!grupo) return [];
  const nivel = grupo.split(".").length + 1;
  const filhos = [...a.porChave.values()].filter((c) => c.nivel === nivel && c.chave.startsWith(grupo + "."));
  return filhos
    .map((f) => ({ chave: `sub:${f.chave}`, rotulo: f.descricao || f.chave, valor: sinal * somar(a.analiticas, ponta, (c) => dentro(c.chave, f.chave) && pertence(c)) || 0, nivel: 1 as const }))
    .filter((l) => l.valor !== 0);
}

/** O Balanço numa ponta do balancete (o fim, por padrão). */
export function montarBalanco(b: BalanceteComSinteticas, ponta: Ponta = "saldoAtual"): Balanco {
  const a = montarArvore(b);
  const avisos: string[] = [];
  const no = (g: Onde) => (c: ContaNaArvore) => ondeEsta(c.chave, a) === g;
  const soma = (g: Onde) => somar(a.analiticas, ponta, no(g));
  const ac = soma("ativoCirculante");
  const anc = soma("ativoNaoCirculante");
  const pc = 0 - soma("passivoCirculante");
  const pnc = 0 - soma("passivoNaoCirculante");
  const pl = 0 - soma("patrimonioLiquido");
  const resultadoNaoEncerrado = 0 - soma("resultado");
  const totalAtivo = ac + anc;
  const totalPassivo = pc + pnc + pl + resultadoNaoEncerrado;
  if (!a.grupos.ativoCirculante) avisos.push("Não achei o Ativo circulante (1.1 ou o grupo com esse nome): todo o Ativo ficou como não circulante.");
  if (!a.grupos.passivoCirculante) avisos.push("Não achei o Passivo circulante (2.1 ou o grupo com esse nome): o Passivo fora do PL ficou como não circulante.");
  if (!a.grupos.patrimonioLiquido) avisos.push("Não achei o Patrimônio líquido (2.3 ou o grupo com esse nome).");
  if (totalAtivo !== totalPassivo) avisos.push(`O Ativo (${valorBR(totalAtivo)}) não bate com o Passivo mais o PL (${valorBR(totalPassivo)}): diferença de ${valorBR(totalAtivo - totalPassivo)}.`);

  const comAv = (linhas: LinhaDaDemonstracao[], total: number) => linhas.map((l) => ({ ...l, av: porcentagem(l.valor, total) }));
  const ativo = comAv(
    [
      { chave: "ativoCirculante", rotulo: "Ativo circulante", valor: ac, nivel: 0 },
      ...subgrupos(a.grupos.ativoCirculante, a, ponta, 1, no("ativoCirculante")),
      { chave: "ativoNaoCirculante", rotulo: "Ativo não circulante", valor: anc, nivel: 0 },
      ...subgrupos(a.grupos.ativoNaoCirculante, a, ponta, 1, no("ativoNaoCirculante")),
      { chave: "totalAtivo", rotulo: "Total do ativo", valor: totalAtivo, nivel: 0, total: true },
    ],
    totalAtivo,
  );
  const passivo = comAv(
    [
      { chave: "passivoCirculante", rotulo: "Passivo circulante", valor: pc, nivel: 0 },
      ...subgrupos(a.grupos.passivoCirculante, a, ponta, -1, no("passivoCirculante")),
      { chave: "passivoNaoCirculante", rotulo: "Passivo não circulante", valor: pnc, nivel: 0 },
      ...subgrupos(a.grupos.passivoNaoCirculante, a, ponta, -1, no("passivoNaoCirculante")),
      { chave: "patrimonioLiquido", rotulo: "Patrimônio líquido", valor: pl + resultadoNaoEncerrado, nivel: 0 },
      ...subgrupos(a.grupos.patrimonioLiquido, a, ponta, -1, no("patrimonioLiquido")),
      ...(resultadoNaoEncerrado ? [{ chave: "resultadoNaoEncerrado", rotulo: "Resultado do período (não encerrado)", valor: resultadoNaoEncerrado, nivel: 1 as const }] : []),
      { chave: "totalPassivo", rotulo: "Total do passivo e do patrimônio líquido", valor: totalPassivo, nivel: 0, total: true },
    ],
    totalPassivo,
  );
  return { ativo, passivo, totalAtivo, totalPassivo, resultadoNaoEncerrado, avisos };
}

// ─── DRE ────────────────────────────────────────────────────────────────────

export type ContaDaDre = { classificacao: string; descricao: string; linha: LinhaDaDre; valor: number };

export type Dre = {
  linhas: LinhaDaDemonstracao[];
  receitaLiquida: number;
  lucroLiquido: number;
  contas: ContaDaDre[];
  avisos: string[];
};

const ROTULO_DA_LINHA: Record<LinhaDaDre, string> = {
  receitaBruta: "Receita bruta",
  deducoes: "(−) Deduções da receita bruta",
  custos: "(−) Custos das vendas e dos serviços",
  despesasOperacionais: "(−) Despesas operacionais",
  outrasOperacionais: "Outras receitas e despesas operacionais",
  resultadoFinanceiro: "Resultado financeiro",
  irCsll: "(−) IR e CSLL",
  semClassificacao: "Contas sem classificação na DRE",
};

/**
 * A DRE do período do balancete: o movimento de cada analítica de resultado (saldo atual − saldo
 * anterior), credor positivo, somado na linha que o mapeamento dá.
 */
export function montarDre(b: BalanceteComSinteticas, mapeamento: MapeamentoDaDre = MAPEAMENTO_PADRAO): Dre {
  const a = montarArvore(b);
  const avisos: string[] = [];
  // O prefixo do mapeamento na mesma forma da chave da árvore ("3.01" ≡ "3.1").
  const m: MapeamentoDaDre = { porPrefixo: mapeamento.porPrefixo.map((p) => ({ ...p, prefixo: chaveDe(p.prefixo) })) };
  const contas: ContaDaDre[] = a.analiticas
    .filter((c) => ondeEsta(c.chave, a) === "resultado")
    .map((c) => ({ classificacao: c.classificacao, descricao: c.descricao, linha: linhaDaConta(c.chave, c.descricao, nomesAcima(c.chave, a.porChave), m), valor: c.saldoAnterior - c.saldoAtual }))
    .filter((c) => c.valor !== 0);
  const t = Object.fromEntries(([...new Set(contas.map((c) => c.linha))] as LinhaDaDre[]).map((l) => [l, contas.filter((c) => c.linha === l).reduce((s, c) => s + c.valor, 0)])) as Partial<Record<LinhaDaDre, number>>;
  const v = (l: LinhaDaDre) => t[l] ?? 0;
  const receitaLiquida = v("receitaBruta") + v("deducoes");
  const lucroBruto = receitaLiquida + v("custos");
  const resultadoOperacional = lucroBruto + v("despesasOperacionais") + v("outrasOperacionais");
  const antesDoIr = resultadoOperacional + v("resultadoFinanceiro") + v("semClassificacao");
  const lucroLiquido = antesDoIr + v("irCsll");
  const linha = (chave: LinhaDaDre): LinhaDaDemonstracao => ({ chave, rotulo: ROTULO_DA_LINHA[chave], valor: v(chave), nivel: 1 });
  const total = (chave: string, rotulo: string, valor: number): LinhaDaDemonstracao => ({ chave, rotulo, valor, nivel: 0, total: true });
  const linhas: LinhaDaDemonstracao[] = [
    linha("receitaBruta"),
    linha("deducoes"),
    total("receitaLiquida", "Receita líquida", receitaLiquida),
    linha("custos"),
    total("lucroBruto", "Lucro bruto", lucroBruto),
    linha("despesasOperacionais"),
    ...(v("outrasOperacionais") ? [linha("outrasOperacionais")] : []),
    total("resultadoOperacional", "Resultado operacional", resultadoOperacional),
    linha("resultadoFinanceiro"),
    ...(v("semClassificacao") ? [linha("semClassificacao")] : []),
    total("resultadoAntesDoIr", "Resultado antes do IR e da CSLL", antesDoIr),
    linha("irCsll"),
    total("lucroLiquido", lucroLiquido < 0 ? "Prejuízo líquido do período" : "Lucro líquido do período", lucroLiquido),
  ].map((l) => ({ ...l, av: porcentagem(l.valor, receitaLiquida) }));

  const sem = contas.filter((c) => c.linha === "semClassificacao");
  if (sem.length) avisos.push(`${sem.length} conta${sem.length > 1 ? "s" : ""} de resultado sem linha na DRE pelo nome (${sem.slice(0, 3).map((c) => c.classificacao || c.descricao).join(", ")}${sem.length > 3 ? "…" : ""}): entra${sem.length > 1 ? "m" : ""} em “${ROTULO_DA_LINHA.semClassificacao}”, antes do IR.`);
  const resultado = a.analiticas.filter((c) => ondeEsta(c.chave, a) === "resultado");
  if (resultado.length && contas.length === 0 && resultado.some((c) => c.debito || c.credito)) {
    avisos.push("As contas de resultado tiveram movimento, mas terminaram o período como começaram: o balancete parece trazer o encerramento do resultado. Exporte da Domínio sem o zeramento para ver a DRE.");
  }
  if (!a.raizesDoResultado.size && a.analiticas.length) avisos.push("O balancete não tem grupo de resultado (fora do 1 e do 2): a DRE fica vazia.");
  return { linhas, receitaLiquida, lucroLiquido, contas, avisos };
}

// ─── DFC (método indireto) e DLPA ──────────────────────────────────────────

export type Demonstracao = { linhas: LinhaDaDemonstracao[]; avisos: string[] } | { motivo: string };

/** O começo do período existe: alguma conta patrimonial tem saldo anterior. */
function temComeco(a: Arvore): boolean {
  return a.analiticas.some((c) => ondeEsta(c.chave, a) !== "resultado" && c.saldoAnterior !== 0);
}

/**
 * A DFC pelo método indireto, do começo ao fim do período do balancete. Cada variação vem das
 * analíticas (devedor +): o caixa é o grupo das disponibilidades; a depreciação acumulada volta ao
 * lucro; o resto do Ativo circulante e o Passivo circulante são o capital de giro; o Ativo não
 * circulante é o investimento; o Passivo não circulante e o PL (fora o resultado) são o financiamento.
 * As três somadas dão a variação do caixa sempre que o balancete fecha nas duas pontas.
 */
export function montarDfc(b: BalanceteComSinteticas, lucroLiquido: number): Demonstracao {
  const a = montarArvore(b);
  if (!a.analiticas.length) return { motivo: "Sem balancete importado nesta competência." };
  if (!temComeco(a)) return { motivo: "O balancete não traz saldo anterior nas contas patrimoniais: sem o começo do período, não há variação para a DFC. Exporte da Domínio o balancete com o saldo anterior." };
  const disponivel = [...a.porChave.values()].find((c) => c.sintetica && dentro(c.chave, a.grupos.ativoCirculante) && c.chave !== a.grupos.ativoCirculante && NOME_DO_DISPONIVEL.test(nomeParaRegra(c.descricao)));
  if (!disponivel) return { motivo: "Não achei o grupo das disponibilidades (Disponível, Disponibilidades ou Caixa e equivalentes) dentro do Ativo circulante: sem ele, a DFC não sabe o que é caixa." };
  const delta = (filtro: (c: ContaNaArvore) => boolean) => somar(a.analiticas, "saldoAtual", filtro) - somar(a.analiticas, "saldoAnterior", filtro);
  const onde = (c: ContaNaArvore) => ondeEsta(c.chave, a);
  const ehCaixa = (c: ContaNaArvore) => dentro(c.chave, disponivel.chave);
  const ehDepreciacao = (c: ContaNaArvore) => onde(c) === "ativoNaoCirculante" && [c.descricao, ...nomesAcima(c.chave, a.porChave)].some((n) => NOME_DA_DEPRECIACAO.test(nomeParaRegra(n)));

  const depreciacao = 0 - delta(ehDepreciacao);
  const ativosCirculantes = 0 - delta((c) => onde(c) === "ativoCirculante" && !ehCaixa(c));
  const passivosCirculantes = 0 - delta((c) => onde(c) === "passivoCirculante");
  const operacionais = lucroLiquido + depreciacao + ativosCirculantes + passivosCirculantes;
  const investimento = 0 - delta((c) => onde(c) === "ativoNaoCirculante" && !ehDepreciacao(c));
  const pnc = 0 - delta((c) => onde(c) === "passivoNaoCirculante");
  // O PL fora o resultado: a variação do PL mais a do resultado não encerrado, menos o lucro do período.
  const resultadoNoPeriodo = 0 - delta((c) => onde(c) === "resultado");
  const plSemResultado = 0 - delta((c) => onde(c) === "patrimonioLiquido") + resultadoNoPeriodo - lucroLiquido;
  const financiamento = pnc + plSemResultado;
  const variacaoDoCaixa = operacionais + investimento + financiamento;
  const caixaNoInicio = somar(a.analiticas, "saldoAnterior", ehCaixa);
  const caixaNoFim = somar(a.analiticas, "saldoAtual", ehCaixa);
  const avisos: string[] = [];
  if (caixaNoFim - caixaNoInicio !== variacaoDoCaixa)
    avisos.push(`A variação calculada (${valorDaDemonstracao(variacaoDoCaixa)}) não bate com a do caixa no balancete (${valorDaDemonstracao(caixaNoFim - caixaNoInicio)}): o balancete não fecha numa das pontas.`);
  const l = (chave: string, rotulo: string, valor: number, total = false): LinhaDaDemonstracao => ({ chave, rotulo, valor, nivel: total ? 0 : 1, ...(total ? { total } : {}) });
  return {
    linhas: [
      l("lucroLiquido", "Lucro (prejuízo) líquido do período", lucroLiquido),
      l("depreciacao", "(+) Depreciação, amortização e exaustão", depreciacao),
      l("ativosCirculantes", "Variação dos ativos circulantes (sem as disponibilidades)", ativosCirculantes),
      l("passivosCirculantes", "Variação dos passivos circulantes", passivosCirculantes),
      l("operacionais", "Caixa líquido das atividades operacionais", operacionais, true),
      l("investimento", "Aquisições e baixas do ativo não circulante", investimento),
      l("investimentos", "Caixa líquido das atividades de investimento", investimento, true),
      l("passivoNaoCirculante", "Variação do passivo não circulante", pnc),
      l("plSemResultado", "Variação do patrimônio líquido (sem o resultado)", plSemResultado),
      l("financiamento", "Caixa líquido das atividades de financiamento", financiamento, true),
      l("variacaoDoCaixa", "Variação líquida das disponibilidades", variacaoDoCaixa, true),
      l("caixaNoInicio", "Disponibilidades no início do período", caixaNoInicio),
      l("caixaNoFim", "Disponibilidades no fim do período", caixaNoFim),
    ],
    avisos,
  };
}

/**
 * A DLPA, do começo ao fim do período: os lucros ou prejuízos acumulados do PL somados ao resultado
 * ainda não encerrado (que é dele, só não foi transferido). O que mudou além do lucro do período —
 * distribuição, reservas, ajustes — vai numa linha só, porque o balancete não diz qual foi qual.
 */
export function montarDlpa(b: BalanceteComSinteticas, lucroLiquido: number): Demonstracao {
  const a = montarArvore(b);
  if (!a.analiticas.length) return { motivo: "Sem balancete importado nesta competência." };
  if (!temComeco(a)) return { motivo: "O balancete não traz saldo anterior nas contas patrimoniais: sem o começo do período, não há saldo inicial para a DLPA." };
  const ehLpa = (c: ContaNaArvore) => ondeEsta(c.chave, a) === "patrimonioLiquido" && [c.descricao, ...nomesAcima(c.chave, a.porChave)].some((n) => NOME_DOS_LUCROS_ACUMULADOS.test(nomeParaRegra(n)));
  if (!a.analiticas.some(ehLpa)) return { motivo: "Não achei a conta de lucros ou prejuízos acumulados dentro do Patrimônio líquido." };
  const ehResultado = (c: ContaNaArvore) => ondeEsta(c.chave, a) === "resultado";
  const saldo = (ponta: Ponta) => 0 - somar(a.analiticas, ponta, (c) => ehLpa(c) || ehResultado(c));
  const inicio = saldo("saldoAnterior");
  const fim = saldo("saldoAtual");
  const outras = fim - inicio - lucroLiquido;
  return {
    linhas: [
      { chave: "inicio", rotulo: "Saldo no início do período", valor: inicio, nivel: 0, total: true },
      { chave: "lucro", rotulo: "Lucro (prejuízo) líquido do período", valor: lucroLiquido, nivel: 1 },
      { chave: "outras", rotulo: "Distribuição de lucros, reservas e ajustes", valor: outras, nivel: 1 },
      { chave: "fim", rotulo: "Saldo no fim do período", valor: fim, nivel: 0, total: true },
    ],
    avisos: [],
  };
}

// ─── Tudo junto ─────────────────────────────────────────────────────────────

export type Demonstracoes = {
  balancete: BalanceteComSinteticas;
  balanco: Balanco;
  dre: Dre;
  dfc: Demonstracao;
  dlpa: Demonstracao;
  /** A competência de comparação da análise horizontal, se houve. */
  comparadoCom: string | null;
};

/**
 * As demonstrações do balancete, com a horizontal contra o balancete `anterior` (o último importado
 * antes desta competência), quando houver.
 */
export function montarDemonstracoes(
  contas: readonly ContaDoBalancete[],
  anterior: { competencia: string; contas: readonly ContaDoBalancete[] } | null,
  mapeamento: MapeamentoDaDre = MAPEAMENTO_PADRAO,
): Demonstracoes {
  const balancete = balanceteComSinteticas(contas);
  const balanco = montarBalanco(balancete);
  const dre = montarDre(balancete, mapeamento);
  if (anterior && anterior.contas.length) {
    const b0 = balanceteComSinteticas(anterior.contas);
    const balanco0 = montarBalanco(b0);
    const dre0 = montarDre(b0, mapeamento);
    balanco.ativo = comHorizontal(balanco.ativo, balanco0.ativo);
    balanco.passivo = comHorizontal(balanco.passivo, balanco0.passivo);
    dre.linhas = comHorizontal(dre.linhas, dre0.linhas);
  }
  return {
    balancete,
    balanco,
    dre,
    dfc: montarDfc(balancete, dre.lucroLiquido),
    dlpa: montarDlpa(balancete, dre.lucroLiquido),
    comparadoCom: anterior && anterior.contas.length ? anterior.competencia : null,
  };
}
