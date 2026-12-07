// Relatórios cadastrais do DP 2 (07/12/2026, funcionalidade-748), como os da
// Domínio em Relatórios › Cadastrais:
// - relação de empregados da empresa, em PDF e Excel (ativos ou todos);
// - ficha do colaborador em PDF: dados pessoais, documentos, endereço, contrato
//   e dependentes. Os dados bancários ficam de fora.
//
// Puro, sem banco.

import ExcelJS from "exceljs";
import { pdfDeBlocos, type BlocoDoPdf } from "./tabelaPdf";

export type EmpregadoDaRelacao = {
  nome: string;
  cpf: string | null;
  pis: string | null;
  admissao: string | null;
  desligamento: string | null;
  cargo: string | null;
  departamento: string | null;
  salario: number | null;
  tipoSalario: string | null;
  situacao: string;
};

const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const cpfFormatado = (c: string | null) => (c && c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : (c ?? ""));
export const NOME_DA_SITUACAO: Record<string, string> = { ATIVO: "Ativo", AFASTADO: "Afastado", EM_FERIAS: "Em férias", DESLIGADO: "Desligado", ADMISSAO_EM_ANDAMENTO: "Em admissão" };
const salarioDe = (e: EmpregadoDaRelacao) => (e.salario == null ? null : e.salario);
const tipoDoSalario = (t: string | null) => (t === "HORISTA" ? "por hora" : t === "HORA_AULA" ? "hora-aula" : "mensal");

export const ordenarRelacao = (lista: readonly EmpregadoDaRelacao[]) => [...lista].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

export function blocosDaRelacao(titulo: string, lista: readonly EmpregadoDaRelacao[]): BlocoDoPdf[] {
  const pessoas = ordenarRelacao(lista);
  return [
    { tipo: "titulo", texto: `Relação de empregados · ${titulo}` },
    {
      tipo: "tabela",
      colunas: [
        { titulo: "Nome", peso: 4 },
        { titulo: "CPF", peso: 1.6 },
        { titulo: "PIS", peso: 1.5 },
        { titulo: "Admissão", peso: 1.2 },
        { titulo: "Cargo", peso: 2.6 },
        { titulo: "Departamento", peso: 1.8 },
        { titulo: "Salário", peso: 1.4, direita: true },
        { titulo: "Tipo", peso: 1 },
        { titulo: "Situação", peso: 1.2 },
        { titulo: "Desligamento", peso: 1.3 },
      ],
      linhas: pessoas.map((e) => ({
        celulas: [e.nome, cpfFormatado(e.cpf), e.pis ?? "", br(e.admissao), e.cargo ?? "", e.departamento ?? "", salarioDe(e), tipoDoSalario(e.tipoSalario), NOME_DA_SITUACAO[e.situacao] ?? e.situacao, br(e.desligamento)],
      })),
    },
    { tipo: "texto", cinza: true, texto: `${pessoas.length} empregado(s).` },
  ];
}

export function pdfDaRelacao(titulo: string, lista: readonly EmpregadoDaRelacao[]) {
  return pdfDeBlocos(blocosDaRelacao(titulo, lista), { paisagem: true, rodape: `Relação de empregados - ${titulo}` });
}

export async function planilhaDaRelacao(titulo: string, lista: readonly EmpregadoDaRelacao[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Connect · DP 2";
  const ws = wb.addWorksheet("Empregados");
  ws.addRow([`Relação de empregados · ${titulo}`]).font = { bold: true, size: 12 };
  ws.addRow([]);
  const cab = ws.addRow(["Nome", "CPF", "PIS", "Admissão", "Cargo", "Departamento", "Salário", "Tipo do salário", "Situação", "Desligamento"]);
  cab.font = { bold: true };
  for (const e of ordenarRelacao(lista)) {
    ws.addRow([e.nome, cpfFormatado(e.cpf), e.pis ?? "", br(e.admissao), e.cargo ?? "", e.departamento ?? "", salarioDe(e), tipoDoSalario(e.tipoSalario), NOME_DA_SITUACAO[e.situacao] ?? e.situacao, br(e.desligamento)]);
  }
  [36, 16, 16, 12, 30, 20, 14, 14, 12, 14].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.getColumn(7).numFmt = "#,##0.00";
  ws.views = [{ state: "frozen", ySplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type FichaCadastral = EmpregadoDaRelacao & {
  empresa: string;
  nascimento: string | null;
  email: string | null;
  telefone: string | null;
  rg: string | null;
  ctps: string | null;
  ctpsSerie: string | null;
  escolaridade: string | null;
  endereco: string | null;
  horasMensais: number | null;
  insalubridade: string | null;
  periculosidade: boolean;
  valeTransporte: boolean;
  dependentes: readonly { nome: string; nascimento: string | null; relacao: string; irrf: boolean; salarioFamilia: boolean }[];
};

const sim = (b: boolean) => (b ? "Sim" : "Não");

export function blocosDaFicha(f: FichaCadastral): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: `Ficha do colaborador · ${f.nome}` },
    { tipo: "texto", cinza: true, texto: f.empresa },
    { tipo: "espaco" },
    { tipo: "texto", negrito: true, texto: "Dados pessoais" },
    {
      tipo: "pares",
      pares: [
        ["Nome", f.nome],
        ["Nascimento", br(f.nascimento)],
        ["Escolaridade", f.escolaridade ?? ""],
        ["E-mail", f.email ?? ""],
        ["Telefone", f.telefone ?? ""],
        ["Endereço", f.endereco ?? ""],
      ],
    },
    { tipo: "texto", negrito: true, texto: "Documentos" },
    {
      tipo: "pares",
      pares: [
        ["CPF", cpfFormatado(f.cpf)],
        ["RG", f.rg ?? ""],
        ["PIS/NIS", f.pis ?? ""],
        ["CTPS / série", [f.ctps, f.ctpsSerie].filter(Boolean).join(" / ")],
      ],
    },
    { tipo: "texto", negrito: true, texto: "Contrato" },
    {
      tipo: "pares",
      pares: [
        ["Situação", NOME_DA_SITUACAO[f.situacao] ?? f.situacao],
        ["Admissão", br(f.admissao)],
        ["Desligamento", br(f.desligamento)],
        ["Cargo", f.cargo ?? ""],
        ["Departamento", f.departamento ?? ""],
        [`Salário (${tipoDoSalario(f.tipoSalario)})`, f.salario],
        ["Horas por mês", f.horasMensais == null ? "" : String(f.horasMensais)],
        ["Insalubridade", f.insalubridade && f.insalubridade !== "NENHUM" ? f.insalubridade.toLowerCase() : "Não"],
        ["Periculosidade", sim(f.periculosidade)],
        ["Vale-transporte", sim(f.valeTransporte)],
      ],
    },
    { tipo: "texto", negrito: true, texto: "Dependentes" },
    f.dependentes.length
      ? {
          tipo: "tabela",
          colunas: [
            { titulo: "Nome", peso: 4 },
            { titulo: "Parentesco", peso: 1.6 },
            { titulo: "Nascimento", peso: 1.3 },
            { titulo: "IRRF", peso: 0.8 },
            { titulo: "Salário-família", peso: 1.3 },
          ],
          linhas: f.dependentes.map((d) => ({ celulas: [d.nome, d.relacao.charAt(0) + d.relacao.slice(1).toLowerCase(), br(d.nascimento), sim(d.irrf), sim(d.salarioFamilia)] })),
        }
      : { tipo: "texto", texto: "Nenhum dependente cadastrado." },
  ];
}

export function pdfDaFichaCadastral(f: FichaCadastral) {
  return pdfDeBlocos(blocosDaFicha(f), { rodape: `Ficha do colaborador - ${f.nome}` });
}
