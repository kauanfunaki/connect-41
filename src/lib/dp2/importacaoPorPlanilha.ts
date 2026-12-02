// Importação por planilha (01/12/2026, funcionalidade-860).
//
// Como na Domínio (Utilitários › Importação › de Arquivo Texto), com Excel ou
// CSV, e sempre com a prévia antes de gravar:
// - lançamentos da competência: uma linha por colaborador e rubrica (CPF ou
//   matrícula, código da rubrica, quantidade e valor) — ou o formato largo que
//   o DP já colava (uma coluna por rubrica, importacaoDeEventos.ts);
// - cadastros de colaboradores, para a implantação de cliente novo: a pessoa e
//   o contrato do DP 2, pelas mesmas regras do cadastro um a um.
// Importar de novo a mesma planilha não duplica: o lançamento da planilha
// substitui o anterior da mesma pessoa e rubrica.
//
// Puro, sem banco.

import { lerNumero } from "./entrada";
import { importarEventos, lerHoras, normalizar, rubricaDaColuna, type EventoImportado, type PessoaParaImportar, type RubricaParaImportar } from "./importacaoDeEventos";
import { regraDeLancamento } from "./rubricas";

export type Tabela = string[][];

// ─── Leitura do texto (CSV, colado do Excel) ────────────────────────────────

/** Divide uma linha de CSV respeitando as aspas ("a;b" fica numa célula). */
function dividir(linha: string, sep: string): string[] {
  const saida: string[] = [];
  let atual = "";
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      if (aspas && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else aspas = !aspas;
    } else if (c === sep && !aspas) {
      saida.push(atual);
      atual = "";
    } else atual += c;
  }
  saida.push(atual);
  return saida.map((s) => s.trim());
}

/** A tabela de um texto: tabulação (colado do Excel), ";" ou "," (CSV). Linhas vazias saem. */
export function tabelaDoTexto(texto: string): Tabela {
  const linhas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length === 0) return [];
  const primeira = linhas[0];
  const sep = primeira.includes("\t") ? "\t" : primeira.includes(";") ? ";" : ",";
  return linhas.map((l) => dividir(l, sep));
}

/** Uma célula do Excel como texto: data em AAAA-MM-DD, número com vírgula, fórmula pelo resultado. */
export function textoDaCelula(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "number") return String(v).replace(".", ",");
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    if (o.result !== undefined) return textoDaCelula(o.result);
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join("");
    if (typeof o.text === "string") return o.text;
  }
  return String(v).trim();
}

/** "15/03/2027", "2027-03-15" ou "15/03/27" → "2027-03-15"; nula se não é uma data que existe. */
export function lerData(bruto: string): string | null {
  const t = bruto.trim();
  let a: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t);
  if (iso) [a, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (br) [d, m, a] = [Number(br[1]), Number(br[2]), br[3].length === 2 ? 2000 + Number(br[3]) : Number(br[3])];
  else return null;
  const data = new Date(Date.UTC(a, m - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== m - 1 || data.getUTCDate() !== d) return null;
  return data.toISOString().slice(0, 10);
}

const indiceDe = (cabecalho: readonly string[], nomes: readonly string[]) => cabecalho.findIndex((c) => nomes.includes(normalizar(c)));

// ─── Lançamentos da competência ─────────────────────────────────────────────

export type PessoaDaPlanilha = PessoaParaImportar & { matricula: string | null };

export type LinhaDaPrevia = {
  linha: number;
  pessoa: string | null;
  rubrica: string | null;
  quantidade: number | null;
  valor: number | null;
  problema: string | null;
};

export type PreviaDeLancamentos = { formato: "LINHAS" | "COLUNAS"; linhas: LinhaDaPrevia[]; eventos: EventoImportado[] };

const COLUNAS_PESSOA = { cpf: ["cpf"], matricula: ["matricula", "matr", "registro", "chapa"], nome: ["nome", "colaborador", "funcionario", "empregado"] };
const COLUNAS_RUBRICA = ["rubrica", "codigo da rubrica", "evento", "verba", "codigo"];
const COLUNAS_QUANTIDADE = ["quantidade", "qtd", "horas", "dias", "referencia", "percentual", "%"];
const COLUNAS_VALOR = ["valor", "valor (r$)", "r$"];

/**
 * A prévia dos lançamentos: no formato de linhas (com a coluna Rubrica), uma
 * linha por pessoa e rubrica; sem ela, o formato largo de sempre (uma coluna
 * por rubrica). A mesma pessoa e rubrica repetida soma.
 */
export function preverLancamentos(tabela: Tabela, rubricas: readonly RubricaParaImportar[], pessoas: readonly PessoaDaPlanilha[]): PreviaDeLancamentos {
  if (tabela.length < 2) return { formato: "LINHAS", linhas: [{ linha: 1, pessoa: null, rubrica: null, quantidade: null, valor: null, problema: "A planilha precisa do cabeçalho e de ao menos uma linha." }], eventos: [] };
  const cabecalho = tabela[0];
  const iRubrica = indiceDe(cabecalho, COLUNAS_RUBRICA);
  if (iRubrica < 0) return preverNoFormatoLargo(tabela, rubricas, pessoas);

  const iCpf = indiceDe(cabecalho, COLUNAS_PESSOA.cpf);
  const iMatricula = indiceDe(cabecalho, COLUNAS_PESSOA.matricula);
  const iNome = indiceDe(cabecalho, COLUNAS_PESSOA.nome);
  const iQuantidade = indiceDe(cabecalho, COLUNAS_QUANTIDADE);
  const iValor = indiceDe(cabecalho, COLUNAS_VALOR);
  if (iCpf < 0 && iMatricula < 0 && iNome < 0) {
    return { formato: "LINHAS", linhas: [{ linha: 1, pessoa: null, rubrica: null, quantidade: null, valor: null, problema: "O cabeçalho precisa de uma coluna CPF, Matrícula ou Nome." }], eventos: [] };
  }
  const porCpf = new Map(pessoas.filter((p) => p.cpf).map((p) => [p.cpf!.replace(/\D/g, ""), p]));
  const porMatricula = new Map(pessoas.filter((p) => p.matricula).map((p) => [normalizar(p.matricula!), p]));
  const linhas: LinhaDaPrevia[] = [];
  const somados = new Map<string, EventoImportado>();
  tabela.slice(1).forEach((partes, i) => {
    const n = i + 2;
    const cel = (k: number) => (k >= 0 ? (partes[k] ?? "").trim() : "");
    if (partes.every((p) => !p.trim())) return;
    const cpf = cel(iCpf).replace(/\D/g, "");
    const matricula = cel(iMatricula);
    const nome = cel(iNome);
    let pessoa = cpf ? porCpf.get(cpf.padStart(11, "0")) : undefined;
    if (!pessoa && matricula) pessoa = porMatricula.get(normalizar(matricula));
    if (!pessoa && nome) {
      const achadas = pessoas.filter((p) => normalizar(p.nome) === normalizar(nome));
      if (achadas.length === 1) pessoa = achadas[0];
    }
    const rubrica = rubricaDaColuna(cel(iRubrica), rubricas);
    const base = { linha: n, pessoa: pessoa?.nome ?? (nome || cpf || matricula || null), rubrica: rubrica ? `${rubrica.codigo} · ${rubrica.nome}` : cel(iRubrica) || null };
    if (!pessoa) return linhas.push({ ...base, quantidade: null, valor: null, problema: "Colaborador não encontrado nesta empresa (com contrato no DP 2)." });
    if (!rubrica) return linhas.push({ ...base, quantidade: null, valor: null, problema: "Rubrica não encontrada ou que não se lança no mês." });
    const porQuantidade = regraDeLancamento(rubrica).porQuantidade;
    const bruto = porQuantidade ? cel(iQuantidade) || cel(iValor) : cel(iValor) || cel(iQuantidade);
    const numero = porQuantidade ? lerHoras(bruto) : lerNumero(bruto);
    if (numero === null || numero <= 0) {
      return linhas.push({ ...base, quantidade: null, valor: null, problema: porQuantidade ? `Informe a quantidade (${rubrica.lancamento === "DIAS" ? "dias" : "horas"}).` : "Informe o valor." });
    }
    const chave = `${pessoa.id}|${rubrica.id}`;
    const ja = somados.get(chave);
    if (ja) {
      if (porQuantidade) ja.quantidade = Math.round(((ja.quantidade ?? 0) + numero) * 100) / 100;
      else ja.valor = Math.round(((ja.valor ?? 0) + numero) * 100) / 100;
      return linhas.push({ ...base, quantidade: porQuantidade ? numero : null, valor: porQuantidade ? null : numero, problema: null });
    }
    somados.set(chave, { personId: pessoa.id, rubricaId: rubrica.id, quantidade: porQuantidade ? numero : null, valor: porQuantidade ? null : numero });
    linhas.push({ ...base, quantidade: porQuantidade ? numero : null, valor: porQuantidade ? null : numero, problema: null });
  });
  return { formato: "LINHAS", linhas, eventos: [...somados.values()] };
}

/** O formato largo (uma coluna por rubrica), pelo leitor que a tela já usava. */
function preverNoFormatoLargo(tabela: Tabela, rubricas: readonly RubricaParaImportar[], pessoas: readonly PessoaDaPlanilha[]): PreviaDeLancamentos {
  const r = importarEventos(tabela.map((l) => l.join("\t")).join("\n"), rubricas, pessoas);
  const nomeDa = new Map(pessoas.map((p) => [p.id, p.nome]));
  const rubricaDa = new Map(rubricas.map((x) => [x.id, `${x.codigo} · ${x.nome}`]));
  const linhas: LinhaDaPrevia[] = r.eventos.map((e) => ({ linha: 0, pessoa: nomeDa.get(e.personId) ?? null, rubrica: rubricaDa.get(e.rubricaId) ?? null, quantidade: e.quantidade, valor: e.valor, problema: null }));
  for (const aviso of r.avisos) {
    const n = Number(/^Linha (\d+)/.exec(aviso)?.[1] ?? 0);
    linhas.push({ linha: n, pessoa: null, rubrica: null, quantidade: null, valor: null, problema: aviso.replace(/^Linha \d+(, )?:? ?/, "") });
  }
  for (const c of r.colunas.filter((x) => !x.rubrica)) linhas.push({ linha: 1, pessoa: null, rubrica: c.cabecalho, quantidade: null, valor: null, problema: "Coluna sem rubrica correspondente: ignorada." });
  return { formato: "COLUNAS", linhas, eventos: r.eventos };
}

// ─── Cadastros de colaboradores ─────────────────────────────────────────────

export type CadastroLido = {
  nome: string;
  cpf: string;
  nascimento: string | null;
  admissao: string;
  cargo: string;
  salario: number;
  categoria: string;
  tipoSalario: "MENSAL" | "HORISTA";
  horasMensais: number;
  matricula: string;
  email: string;
  dependentesIrrf: number;
  filhosSalarioFamilia: number;
};

export type LinhaDeCadastro = { linha: number; nome: string; cpf: string; cadastro: CadastroLido | null; problema: string | null };

const COLUNAS_CADASTRO = {
  nome: ["nome", "colaborador", "nome completo"],
  cpf: ["cpf"],
  nascimento: ["nascimento", "data de nascimento", "dt nascimento"],
  admissao: ["admissao", "data de admissao", "dt admissao"],
  cargo: ["cargo", "funcao"],
  salario: ["salario", "salario base", "salario (r$)"],
  categoria: ["categoria", "categoria esocial"],
  tipoSalario: ["tipo de salario", "tipo salario", "tipo"],
  horasMensais: ["horas mensais", "horas por mes", "jornada mensal"],
  matricula: ["matricula", "registro"],
  email: ["e-mail", "email"],
  dependentesIrrf: ["dependentes irrf", "dependentes ir", "dependentes"],
  filhosSalarioFamilia: ["filhos salario-familia", "filhos salario familia", "salario-familia", "filhos"],
};

/** O CPF tem os dígitos verificadores certos? */
export function cpfConfere(cpf: string): boolean {
  const d = cpf.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/**
 * A prévia dos cadastros: cada linha conferida (nome, CPF, admissão, salário)
 * e o CPF que já existe no escritório recusado. `cpfsExistentes`: CPF (só
 * dígitos) → nome de quem já tem.
 */
export function preverCadastros(tabela: Tabela, cpfsExistentes: ReadonlyMap<string, string>): LinhaDeCadastro[] {
  if (tabela.length < 2) return [{ linha: 1, nome: "", cpf: "", cadastro: null, problema: "A planilha precisa do cabeçalho e de ao menos um colaborador." }];
  const cab = tabela[0];
  const i = Object.fromEntries(Object.entries(COLUNAS_CADASTRO).map(([k, nomes]) => [k, indiceDe(cab, nomes)])) as Record<keyof typeof COLUNAS_CADASTRO, number>;
  if (i.nome < 0 || i.cpf < 0 || i.admissao < 0 || i.salario < 0) {
    return [{ linha: 1, nome: "", cpf: "", cadastro: null, problema: "O cabeçalho precisa ao menos de Nome, CPF, Admissão e Salário (baixe o modelo)." }];
  }
  const vistos = new Set<string>();
  const saida: LinhaDeCadastro[] = [];
  tabela.slice(1).forEach((partes, k) => {
    if (partes.every((p) => !p.trim())) return;
    const cel = (j: number) => (j >= 0 ? (partes[j] ?? "").trim() : "");
    const linha = k + 2;
    const nome = cel(i.nome).replace(/\s+/g, " ");
    const cpf = cel(i.cpf).replace(/\D/g, "").padStart(11, "0");
    const recusa = (problema: string): LinhaDeCadastro => ({ linha, nome, cpf, cadastro: null, problema });
    if (nome.length < 3) return saida.push(recusa("Informe o nome completo."));
    if (!cpfConfere(cpf)) return saida.push(recusa("CPF inválido."));
    if (cpfsExistentes.has(cpf)) return saida.push(recusa(`CPF já cadastrado (${cpfsExistentes.get(cpf)}).`));
    if (vistos.has(cpf)) return saida.push(recusa("CPF repetido na planilha."));
    const admissao = lerData(cel(i.admissao));
    if (!admissao) return saida.push(recusa("Admissão: use DD/MM/AAAA."));
    const nascimentoBruto = cel(i.nascimento);
    const nascimento = nascimentoBruto ? lerData(nascimentoBruto) : null;
    if (nascimentoBruto && !nascimento) return saida.push(recusa("Nascimento: use DD/MM/AAAA."));
    const salario = lerNumero(cel(i.salario));
    if (salario === null || salario <= 0) return saida.push(recusa("Informe o salário."));
    const categoria = cel(i.categoria).replace(/\D/g, "") || "101";
    if (!/^\d{3}$/.test(categoria)) return saida.push(recusa("Categoria do eSocial com 3 dígitos (ex.: 101)."));
    const tipoSalario = /hor/i.test(cel(i.tipoSalario)) ? "HORISTA" : "MENSAL";
    const horas = cel(i.horasMensais) ? lerNumero(cel(i.horasMensais)) : 220;
    if (horas === null || !Number.isInteger(horas) || horas < 1 || horas > 300) return saida.push(recusa("Horas mensais entre 1 e 300."));
    const inteiro = (j: number) => {
      const v = cel(j) ? lerNumero(cel(j)) : 0;
      return v !== null && Number.isInteger(v) && v >= 0 && v <= 30 ? v : null;
    };
    const dependentesIrrf = inteiro(i.dependentesIrrf);
    const filhosSalarioFamilia = inteiro(i.filhosSalarioFamilia);
    if (dependentesIrrf === null || filhosSalarioFamilia === null) return saida.push(recusa("Dependentes e filhos: números inteiros de 0 a 30."));
    vistos.add(cpf);
    saida.push({
      linha,
      nome,
      cpf,
      problema: null,
      cadastro: { nome, cpf, nascimento, admissao, cargo: cel(i.cargo).slice(0, 120), salario, categoria, tipoSalario, horasMensais: horas, matricula: cel(i.matricula).slice(0, 30), email: cel(i.email).slice(0, 120), dependentesIrrf, filhosSalarioFamilia },
    });
  });
  return saida;
}

// ─── Modelos para baixar ────────────────────────────────────────────────────

export const MODELO_DE_LANCAMENTOS = {
  colunas: ["CPF", "Matrícula", "Nome", "Rubrica", "Quantidade", "Valor"],
  exemplos: [
    ["123.456.789-09", "", "Joana Ribeiro", "002", "10:30", ""],
    ["123.456.789-09", "", "Joana Ribeiro", "009", "", "250,00"],
    ["", "15", "Carlos Lima", "050", "1", ""],
  ],
  ajuda: "Uma linha por colaborador e rubrica. Colaborador pelo CPF, pela matrícula ou pelo nome exato. Rubrica pelo código (DP 2 › Rubricas). Quantidade: horas (10:30 ou 10,5), dias ou %; Valor: em reais. Importar de novo troca o lançamento anterior da mesma pessoa e rubrica.",
};

export const MODELO_DE_CADASTROS = {
  colunas: ["Nome", "CPF", "Nascimento", "Admissão", "Cargo", "Salário", "Categoria", "Tipo de salário", "Horas mensais", "Matrícula", "E-mail", "Dependentes IRRF", "Filhos salário-família"],
  exemplos: [["Maria da Silva", "529.982.247-25", "10/05/1990", "01/03/2027", "Auxiliar administrativo", "2.300,00", "101", "Mensal", "220", "16", "maria@exemplo.com.br", "1", "0"]],
  ajuda: "Uma linha por colaborador. Obrigatórios: Nome, CPF, Admissão e Salário. Categoria do eSocial (101 = empregado; vazio vale 101). Tipo de salário: Mensal ou Horista. O resto do contrato se completa depois em DP 2 › Colaboradores.",
};
