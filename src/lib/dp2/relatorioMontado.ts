// Relatório montado pelo DP (01/12/2026, funcionalidade-865): o Gerenciador
// de Relatórios da Domínio. O DP escolhe as colunas — do cadastro da pessoa,
// do contrato do DP 2, dos totais do cálculo e de cada rubrica da competência
// —, filtra e baixa em Excel. O pedido inteiro vai no endereço (col=…&sit=…),
// então o link guarda o relatório e pode ser repassado.
//
// Puro, sem banco: o servidor entrega as pessoas já lidas (PessoaDoRelatorio).

import ExcelJS from "exceljs";
import { r2 } from "@/lib/rescisao/constantes";

export type CalculoDaPessoa = {
  proventos: number;
  descontos: number;
  liquido: number;
  baseInss: number;
  inss: number;
  baseIrrf: number;
  irrf: number;
  baseFgts: number;
  fgts: number;
  encargos: number;
  provisoes: number;
  itens: readonly { codigo: string; valor: number }[];
};

export type PessoaDoRelatorio = {
  id: string;
  nome: string;
  cpf: string | null;
  /** Datas em "AAAA-MM-DD". */
  nascimento: string | null;
  email: string | null;
  telefone: string | null;
  pis: string | null;
  admissao: string | null;
  desligamento: string | null;
  ativo: boolean;
  cidade: string | null;
  uf: string | null;
  escolaridade: string | null;
  cargo: string | null;
  departamento: string | null;
  vinculo: {
    matricula: string | null;
    categoria: string;
    salario: number;
    tipoSalario: string;
    horasMensais: number;
    dependentesIrrf: number;
    filhosSalarioFamilia: number;
    insalubridade: string;
    periculosidade: boolean;
    valeTransporte: boolean;
    funcaoId: string | null;
    funcao: string | null;
    centroDeCustoId: string | null;
    centroDeCusto: string | null;
    departamento: string | null;
    banco: string | null;
    agencia: string | null;
    conta: string | null;
  } | null;
  /** O cálculo da pessoa na competência do pedido; null se não há. */
  calculo: CalculoDaPessoa | null;
};

export type Formato = "texto" | "data" | "moeda" | "numero";
export type Valor = string | number | null;
export type GrupoDaColuna = "Cadastro" | "Contrato" | "Cálculo da competência";

type DefinicaoDaColuna = { chave: string; titulo: string; grupo: GrupoDaColuna; formato: Formato; valor: (p: PessoaDoRelatorio) => Valor };

const cpfFormatado = (c: string | null) => {
  const d = (c ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (c ?? null);
};
const simNao = (b: boolean | undefined) => (b === undefined ? null : b ? "Sim" : "Não");
const NOME_DA_INSALUBRIDADE: Record<string, string> = { NENHUM: "Não", MINIMO: "Mínimo (10%)", MEDIO: "Médio (20%)", MAXIMO: "Máximo (40%)" };
const NOME_DO_TIPO_DE_SALARIO: Record<string, string> = { MENSAL: "Mensal", HORISTA: "Horista", HORA_AULA: "Hora-aula" };

/** As colunas fixas, na ordem da tela. As de rubrica ("r:<código>") se juntam a elas. */
export const COLUNAS: readonly DefinicaoDaColuna[] = [
  { chave: "nome", titulo: "Nome", grupo: "Cadastro", formato: "texto", valor: (p) => p.nome },
  { chave: "cpf", titulo: "CPF", grupo: "Cadastro", formato: "texto", valor: (p) => cpfFormatado(p.cpf) },
  { chave: "pis", titulo: "PIS", grupo: "Cadastro", formato: "texto", valor: (p) => p.pis },
  { chave: "nascimento", titulo: "Nascimento", grupo: "Cadastro", formato: "data", valor: (p) => p.nascimento },
  { chave: "email", titulo: "E-mail", grupo: "Cadastro", formato: "texto", valor: (p) => p.email },
  { chave: "telefone", titulo: "Telefone", grupo: "Cadastro", formato: "texto", valor: (p) => p.telefone },
  { chave: "cidade", titulo: "Cidade", grupo: "Cadastro", formato: "texto", valor: (p) => p.cidade },
  { chave: "uf", titulo: "UF", grupo: "Cadastro", formato: "texto", valor: (p) => p.uf },
  { chave: "escolaridade", titulo: "Escolaridade", grupo: "Cadastro", formato: "texto", valor: (p) => p.escolaridade },
  { chave: "admissao", titulo: "Admissão", grupo: "Cadastro", formato: "data", valor: (p) => p.admissao },
  { chave: "desligamento", titulo: "Desligamento", grupo: "Cadastro", formato: "data", valor: (p) => p.desligamento },
  { chave: "situacao", titulo: "Situação", grupo: "Cadastro", formato: "texto", valor: (p) => (p.ativo ? "Ativo" : "Desligado") },
  { chave: "cargo", titulo: "Cargo", grupo: "Cadastro", formato: "texto", valor: (p) => p.cargo },
  { chave: "departamentoCadastro", titulo: "Departamento (cadastro)", grupo: "Cadastro", formato: "texto", valor: (p) => p.departamento },
  { chave: "matricula", titulo: "Matrícula", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.matricula ?? null },
  { chave: "categoria", titulo: "Categoria eSocial", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.categoria ?? null },
  { chave: "salario", titulo: "Salário", grupo: "Contrato", formato: "moeda", valor: (p) => p.vinculo?.salario ?? null },
  { chave: "tipoSalario", titulo: "Tipo de salário", grupo: "Contrato", formato: "texto", valor: (p) => (p.vinculo ? (NOME_DO_TIPO_DE_SALARIO[p.vinculo.tipoSalario] ?? p.vinculo.tipoSalario) : null) },
  { chave: "horasMensais", titulo: "Horas por mês", grupo: "Contrato", formato: "numero", valor: (p) => p.vinculo?.horasMensais ?? null },
  { chave: "funcao", titulo: "Função", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.funcao ?? null },
  { chave: "departamento", titulo: "Departamento", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.departamento ?? null },
  { chave: "centroDeCusto", titulo: "Centro de custo", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.centroDeCusto ?? null },
  { chave: "dependentesIrrf", titulo: "Dependentes do IRRF", grupo: "Contrato", formato: "numero", valor: (p) => p.vinculo?.dependentesIrrf ?? null },
  { chave: "filhosSalarioFamilia", titulo: "Filhos (salário-família)", grupo: "Contrato", formato: "numero", valor: (p) => p.vinculo?.filhosSalarioFamilia ?? null },
  { chave: "insalubridade", titulo: "Insalubridade", grupo: "Contrato", formato: "texto", valor: (p) => (p.vinculo ? (NOME_DA_INSALUBRIDADE[p.vinculo.insalubridade] ?? p.vinculo.insalubridade) : null) },
  { chave: "periculosidade", titulo: "Periculosidade", grupo: "Contrato", formato: "texto", valor: (p) => simNao(p.vinculo?.periculosidade) },
  { chave: "valeTransporte", titulo: "Vale-transporte", grupo: "Contrato", formato: "texto", valor: (p) => simNao(p.vinculo?.valeTransporte) },
  { chave: "banco", titulo: "Banco", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.banco ?? null },
  { chave: "agencia", titulo: "Agência", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.agencia ?? null },
  { chave: "conta", titulo: "Conta", grupo: "Contrato", formato: "texto", valor: (p) => p.vinculo?.conta ?? null },
  { chave: "proventos", titulo: "Proventos", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.proventos ?? null },
  { chave: "descontos", titulo: "Descontos", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.descontos ?? null },
  { chave: "liquido", titulo: "Líquido", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.liquido ?? null },
  { chave: "baseInss", titulo: "Base do INSS", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.baseInss ?? null },
  { chave: "inss", titulo: "INSS", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.inss ?? null },
  { chave: "baseIrrf", titulo: "Base do IRRF", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.baseIrrf ?? null },
  { chave: "irrf", titulo: "IRRF", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.irrf ?? null },
  { chave: "baseFgts", titulo: "Base do FGTS", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.baseFgts ?? null },
  { chave: "fgts", titulo: "FGTS", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.fgts ?? null },
  { chave: "encargos", titulo: "Encargos da empresa", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.encargos ?? null },
  { chave: "provisoes", titulo: "Provisões", grupo: "Cálculo da competência", formato: "moeda", valor: (p) => p.calculo?.provisoes ?? null },
];

const POR_CHAVE = new Map(COLUNAS.map((c) => [c.chave, c]));
export const GRUPOS: readonly GrupoDaColuna[] = ["Cadastro", "Contrato", "Cálculo da competência"];
// As colunas com que a tabela abre (09/12/2026, MEL-1280, D-IND-1): Nome, Admissão, Cargo, Salário e Líquido.
export const COLUNAS_PADRAO = ["nome", "admissao", "cargo", "salario", "liquido"];

const PREFIXO_DE_RUBRICA = "r:";
const ehColunaDeRubrica = (chave: string) => /^r:[\w.-]{1,20}$/.test(chave);
export const colunaDaRubrica = (codigo: string) => `${PREFIXO_DE_RUBRICA}${codigo}`;

export type Situacao = "ATIVOS" | "DESLIGADOS" | "TODOS";

export type PedidoDoRelatorio = {
  colunas: string[];
  /** "AAAA-MM": a competência mensal dos totais do cálculo e das rubricas; null = a última calculada. */
  competencia: string | null;
  situacao: Situacao;
  categoria: string | null;
  centroDeCusto: string | null;
  funcao: string | null;
  departamento: string | null;
  /** Admitidos de / até ("AAAA-MM-DD"). */
  admitidosDe: string | null;
  admitidosAte: string | null;
  /** Só quem tem cálculo na competência. */
  soComCalculo: boolean;
  /** Coluna da ordem (uma das escolhidas); null = nome. */
  ordem: string | null;
};

type Parametros = Record<string, string | string[] | undefined>;

const umSo = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;
const lista = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const data = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** O pedido a partir do endereço (searchParams da tela ou da rota da planilha). */
export function lerPedido(p: Parametros): PedidoDoRelatorio {
  const vistas = new Set<string>();
  const colunas = lista(p.col)
    .flatMap((c) => c.split(","))
    .map((c) => c.trim())
    .filter((c) => (POR_CHAVE.has(c) || ehColunaDeRubrica(c)) && !vistas.has(c) && vistas.add(c));
  const sit = umSo(p.sit);
  const competencia = umSo(p.comp);
  const ordem = umSo(p.ordem);
  const escolhidas = colunas.length ? colunas : COLUNAS_PADRAO;
  return {
    colunas: escolhidas,
    competencia: competencia && /^\d{4}-(0[1-9]|1[0-2])$/.test(competencia) ? competencia : null,
    situacao: sit === "DESLIGADOS" || sit === "TODOS" ? sit : "ATIVOS",
    categoria: umSo(p.cat),
    centroDeCusto: umSo(p.cc),
    funcao: umSo(p.fun),
    departamento: umSo(p.dep),
    admitidosDe: data(umSo(p.adDe)),
    admitidosAte: data(umSo(p.adAte)),
    soComCalculo: umSo(p.calc) === "1",
    ordem: ordem && escolhidas.includes(ordem) ? ordem : null,
  };
}

/** O pedido de volta em parâmetros do endereço (o link da planilha e o "guardar o link"). */
export function parametrosDoPedido(p: PedidoDoRelatorio, extra: Record<string, string> = {}): URLSearchParams {
  const q = new URLSearchParams(extra);
  for (const c of p.colunas) q.append("col", c);
  if (p.competencia) q.set("comp", p.competencia);
  if (p.situacao !== "ATIVOS") q.set("sit", p.situacao);
  if (p.categoria) q.set("cat", p.categoria);
  if (p.centroDeCusto) q.set("cc", p.centroDeCusto);
  if (p.funcao) q.set("fun", p.funcao);
  if (p.departamento) q.set("dep", p.departamento);
  if (p.admitidosDe) q.set("adDe", p.admitidosDe);
  if (p.admitidosAte) q.set("adAte", p.admitidosAte);
  if (p.soComCalculo) q.set("calc", "1");
  if (p.ordem) q.set("ordem", p.ordem);
  return q;
}

/**
 * As colunas que levam o salário ou os valores da folha: as em dinheiro e as
 * de rubrica. Com o salário restrito (src/lib/dp2/salarioRestrito.ts) elas
 * saem da tela, do pedido e da planilha (08/12/2026, BUG-1273).
 */
export const ehColunaDeValor = (chave: string): boolean => ehColunaDeRubrica(chave) || POR_CHAVE.get(chave)?.formato === "moeda";

/** As colunas fixas que quem tem o salário restrito pode escolher. */
export const COLUNAS_SEM_VALORES: readonly DefinicaoDaColuna[] = COLUNAS.filter((c) => !ehColunaDeValor(c.chave));

/**
 * O pedido sem as colunas de valor, para quem tem o salário restrito. Se não
 * sobra nenhuma (o padrão tem o salário), fica o padrão sem o salário.
 */
export function pedidoSemValores(p: PedidoDoRelatorio): PedidoDoRelatorio {
  const sobram = p.colunas.filter((c) => !ehColunaDeValor(c));
  const colunas = sobram.length ? sobram : COLUNAS_PADRAO.filter((c) => !ehColunaDeValor(c));
  return { ...p, colunas, ordem: p.ordem && colunas.includes(p.ordem) ? p.ordem : null };
}

export type ColunaDoRelatorio = { chave: string; titulo: string; formato: Formato };
export type RelatorioMontado = { colunas: ColunaDoRelatorio[]; linhas: Valor[][]; pessoas: number; salariosDeTiposDiferentes: boolean };

/** Quem passa nos filtros do pedido. */
export function filtrarPessoas(pessoas: readonly PessoaDoRelatorio[], p: PedidoDoRelatorio): PessoaDoRelatorio[] {
  const dep = p.departamento?.toLocaleLowerCase("pt-BR") ?? null;
  return pessoas.filter((x) => {
    if (p.situacao === "ATIVOS" && !x.ativo) return false;
    if (p.situacao === "DESLIGADOS" && x.ativo) return false;
    if (p.categoria && x.vinculo?.categoria !== p.categoria) return false;
    if (p.centroDeCusto && x.vinculo?.centroDeCustoId !== p.centroDeCusto) return false;
    if (p.funcao && x.vinculo?.funcaoId !== p.funcao) return false;
    if (dep && !(x.vinculo?.departamento ?? x.departamento ?? "").toLocaleLowerCase("pt-BR").includes(dep)) return false;
    if (p.admitidosDe && (!x.admissao || x.admissao < p.admitidosDe)) return false;
    if (p.admitidosAte && (!x.admissao || x.admissao > p.admitidosAte)) return false;
    if (p.soComCalculo && !x.calculo) return false;
    return true;
  });
}

function definicao(chave: string, nomesDasRubricas: ReadonlyMap<string, string>): ColunaDoRelatorio & { valor: (p: PessoaDoRelatorio) => Valor } {
  const fixa = POR_CHAVE.get(chave);
  if (fixa) return fixa;
  const codigo = chave.slice(PREFIXO_DE_RUBRICA.length);
  const nome = nomesDasRubricas.get(codigo);
  return {
    chave,
    titulo: nome ? `${codigo} · ${nome}` : `Rubrica ${codigo}`,
    formato: "moeda",
    // A mesma rubrica pode sair em mais de uma linha (ex.: férias de dois períodos): soma.
    valor: (p) => {
      if (!p.calculo) return null;
      const doCodigo = p.calculo.itens.filter((i) => i.codigo === codigo);
      return doCodigo.length ? r2(doCodigo.reduce((s, i) => s + i.valor, 0)) : null;
    },
  };
}

function comparar(a: Valor, b: Valor): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true });
}

export function montarRelatorio(pessoas: readonly PessoaDoRelatorio[], p: PedidoDoRelatorio, nomesDasRubricas: ReadonlyMap<string, string> = new Map()): RelatorioMontado {
  const defs = p.colunas.map((c) => definicao(c, nomesDasRubricas));
  const filtradas = filtrarPessoas(pessoas, p);
  const linhas = filtradas.map((x) => ({ nome: x.nome, valores: defs.map((d) => d.valor(x)) }));
  const iOrdem = p.ordem ? p.colunas.indexOf(p.ordem) : -1;
  linhas.sort((a, b) => (iOrdem >= 0 ? comparar(a.valores[iOrdem], b.valores[iOrdem]) : 0) || a.nome.localeCompare(b.nome, "pt-BR"));
  const tiposDeSalario = new Set(filtradas.flatMap(({ vinculo }) => vinculo?.salario != null ? [vinculo.tipoSalario] : []));
  return { colunas: defs.map(({ chave, titulo, formato }) => ({ chave, titulo, formato })), linhas: linhas.map((l) => l.valores), pessoas: filtradas.length, salariosDeTiposDiferentes: tiposDeSalario.size > 1 };
}

/** Os totais das colunas em dinheiro (a linha de total da tabela e da planilha). */
export function totaisDoRelatorio(r: RelatorioMontado): Valor[] {
  return r.colunas.map((c, i) => {
    if (c.formato !== "moeda" || (c.chave === "salario" && r.salariosDeTiposDiferentes)) return null;
    return r2(r.linhas.reduce((s, l) => s + (typeof l[i] === "number" ? (l[i] as number) : 0), 0));
  });
}

const NOME_DA_SITUACAO: Record<Situacao, string> = { ATIVOS: "ativos", DESLIGADOS: "desligados", TODOS: "ativos e desligados" };
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Os filtros em texto, para o topo da planilha e da tela. */
export function descreverFiltros(p: PedidoDoRelatorio, nomes: { centroDeCusto?: string | null; funcao?: string | null; competencia?: string | null } = {}): string[] {
  const f = [`Colaboradores ${NOME_DA_SITUACAO[p.situacao]}`];
  if (nomes.competencia) f.push(`Competência do cálculo: ${nomes.competencia}`);
  if (p.categoria) f.push(`Categoria ${p.categoria}`);
  if (p.centroDeCusto) f.push(`Centro de custo: ${nomes.centroDeCusto ?? p.centroDeCusto}`);
  if (p.funcao) f.push(`Função: ${nomes.funcao ?? p.funcao}`);
  if (p.departamento) f.push(`Departamento contém "${p.departamento}"`);
  if (p.admitidosDe || p.admitidosAte) f.push(`Admitidos ${p.admitidosDe ? `de ${dataBr(p.admitidosDe)} ` : ""}${p.admitidosAte ? `até ${dataBr(p.admitidosAte)}` : ""}`.trim());
  if (p.soComCalculo) f.push("Só quem tem cálculo na competência");
  return f;
}

const FORMATO_NO_EXCEL: Record<Formato, string | undefined> = { texto: "@", data: "dd/mm/yyyy", moeda: "#,##0.00;[Red]-#,##0.00", numero: "#,##0.##" };

export async function planilhaDoRelatorio(titulo: string, filtros: readonly string[], r: RelatorioMontado): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Connect · DP";
  const ws = wb.addWorksheet("Relatório");
  ws.addRow([titulo]).font = { bold: true, size: 12 };
  ws.addRow([filtros.join(" · ")]);
  ws.addRow([`${r.pessoas} colaborador(es)`]);
  ws.addRow([]);
  const cab = ws.addRow(r.colunas.map((c) => c.titulo));
  cab.font = { bold: true };
  const linhaDoCabecalho = cab.number;
  for (const l of r.linhas) {
    ws.addRow(l.map((v, i) => (r.colunas[i].formato === "data" && typeof v === "string" ? new Date(`${v}T00:00:00Z`) : v)));
  }
  const tot = totaisDoRelatorio(r);
  if (tot.some((valor) => valor !== null) && r.linhas.length > 0) {
    tot[0] = tot[0] ?? "Total";
    ws.addRow(tot).font = { bold: true };
  }
  r.colunas.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.min(45, Math.max(10, c.titulo.length + 2, c.formato === "texto" ? 18 : 12));
    const fmt = FORMATO_NO_EXCEL[c.formato];
    if (fmt) col.eachCell({ includeEmpty: false }, (cell, n) => {
      if (n > linhaDoCabecalho) cell.numFmt = fmt;
    });
  });
  ws.autoFilter = { from: { row: linhaDoCabecalho, column: 1 }, to: { row: linhaDoCabecalho, column: Math.max(1, r.colunas.length) } };
  ws.views = [{ state: "frozen", ySplit: linhaDoCabecalho }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
