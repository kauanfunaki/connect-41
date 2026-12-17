// "Baixar planilha" do que uma regra leu (17/12/2026, FUN-1420). Os robôs do n8n
// gravavam uma linha por documento numa planilha do Google ("Log Notas", "Folhas
// Lidas", "Contratos Lidos", "Recibos Lidos"), e é dela que o BPO trabalha. Aqui
// os dados ficam na execução da regra, e a planilha sai com as mesmas colunas, na
// mesma ordem. Puro: recebe as execuções, devolve a aba.

import type { AbaDaTabela, CelulaDaTabela, ColunaDaTabela, TipoDaColuna } from "@/lib/planilha/tabelaDoExcel";
import type { ContratoLido } from "./contrato";
import { documentoFormatado, lerReais } from "./dinheiro";
import { DESCONTOS_DA_FOLHA, DESPESA_ODONTOLOGICA, type FolhaLida } from "./folha";
import type { NotaRecebida } from "./notaRecebida";
import type { ReciboLido } from "./rpa";
import { DEFINICAO_DO_TIPO, type TipoDeRegra } from "./tipos";

export type ExecucaoLida = { arquivo: string; /** "AAAA-MM-DD", no fuso do Brasil. */ lidoEm: string; dados: unknown };

const col = (nome: string, tipo: TipoDaColuna = "texto", largura?: number): ColunaDaTabela => ({ nome, tipo, largura });

/** `campo` só existe nos dados deste tipo: a execução de antes de a regra trocar de tipo fica fora da planilha. */
type Planilha = { campo: string; colunas: ColunaDaTabela[]; linhas: (e: ExecucaoLida) => CelulaDaTabela[][] };

/** "05/11/2026" → "2026-11-05". */
const iso = (dia: string | null) => (dia ? dia.split("/").reverse().join("-") : null);

// Da coluna "CPF/CNPJ" em diante é o leiaute que o BPO cola no Domínio: não mudar a ordem.
const NOTA_RECEBIDA: Planilha = {
  campo: "fornecedor",
  colunas: [
    col("Variação nos Valores?"),
    col("Tipo Nota"),
    col("Nome Arquivo", "texto", 44),
    col("Data Lançamento", "data"),
    col("Valor Total da Nota", "reais"),
    col("Chave Única", "texto", 34),
    col("CPF/CNPJ"),
    col("Razão Social", "texto", 40),
    col("UF", "texto", 6),
    col("Município"),
    col("Endereço", "texto", 40),
    col("Número Documento"),
    col("Série", "texto", 8),
    col("Data de Emissão", "data"),
    col("Data de Entrada", "data"),
    col("Situação (0- Regular / 2- Cancelada)", "inteiro"),
    col("Acumulador"),
    col("CFOP"),
    col("Valor Serviços", "reais"),
    col("Valor Descontos", "reais"),
    col("Valor Contábil", "reais"),
    col("Base de Calculo", "reais"),
    col("Alíquota ISS", "decimal"),
    col("Valor ISS Normal", "reais"),
    col("Valor ISS Retido", "reais"),
    col("Valor IRRF", "reais"),
    col("Valor PIS", "reais"),
    col("Valor COFINS", "reais"),
    col("Valor CSLL", "reais"),
    col("Valor CRF", "reais"),
    col("Valor INSS", "reais"),
    col("Código do Item"),
    col("Quantidade"),
    col("Valor Unitário"),
  ],
  linhas: (e) => {
    const n = e.dados as NotaRecebida & { cfop: string | null };
    const variou = n.valorTotal !== null && n.valorBruto !== null ? (n.valorTotal === n.valorBruto ? "NAO" : "SIM") : null;
    const inicio = [variou, n.tipo, e.arquivo, e.lidoEm, n.valorTotal, [n.documento ?? "", n.numero ?? "", n.serie ?? "1", n.emissao ?? ""].join("|")];
    const fornecedor = [documentoFormatado(n.documento), n.fornecedor, n.uf, n.municipio, n.endereco, n.numero, n.serie, iso(n.emissao), iso(n.entrada)];
    // As retenções saem zeradas, como na planilha de hoje: a leitura não as traz, e quem lança confere.
    const valores = [0, "99", n.cfop ?? "0", n.valorBruto, 0, n.valorBruto, n.valorBruto, n.aliquotaIss ?? 0, n.valorIss ?? 0, 0, 0, 0, 0, 0, 0, 0];
    return [[...inicio, ...fornecedor, ...valores, null, null, null]];
  },
};

const CONTRATO: Planilha = {
  campo: "locador",
  colunas: [
    col("Nome do Locatário", "texto", 40),
    col("CNPJ do Locatário"),
    col("Nome do Locador", "texto", 40),
    col("CNPJ do Locador"),
    col("Valor Mensal", "reais"),
    col("Forma de Pagamento", "texto", 44),
    col("Vigência do Contrato", "texto", 44),
    col("Nome do Arquivo", "texto", 44),
    col("Lido em", "data"),
  ],
  linhas: (e) => {
    const c = e.dados as ContratoLido;
    return [[c.locatario, documentoFormatado(c.documentoDoLocatario), c.locador, documentoFormatado(c.documentoDoLocador), lerReais(c.valorMensal), c.formaDePagamento, c.vigencia, e.arquivo, e.lidoEm]];
  },
};

const COLUNAS_DE_DESCONTO = Object.entries(DESCONTOS_DA_FOLHA).flatMap(([codigo, nome]) => (codigo === "211" ? [nome, DESPESA_ODONTOLOGICA] : [nome]));

const FOLHA: Planilha = {
  campo: "funcionarios",
  colunas: [
    col("Nome do Arquivo", "texto", 40),
    col("Empresa", "texto", 36),
    col("CNPJ/CEI"),
    col("IE"),
    col("Código Funcionário"),
    col("Nome do Funcionário", "texto", 36),
    col("CPF do Funcionário"),
    col("PIS do Funcionário"),
    col("Cargo do Funcionário", "texto", 28),
    col("Total de Proventos", "reais"),
    ...COLUNAS_DE_DESCONTO.map((nome) => col(nome, "reais")),
    col("Valor Líquido", "reais"),
    col("Lido em", "data"),
  ],
  linhas: (e) => {
    const f = e.dados as FolhaLida;
    return f.funcionarios.map((p) => [
      e.arquivo,
      f.empresa,
      f.cnpj,
      f.ie,
      p.codigo,
      p.nome,
      p.cpf,
      p.pis,
      p.cargo,
      lerReais(p.proventos),
      ...COLUNAS_DE_DESCONTO.map((nome) => lerReais(p.descontos[nome])),
      lerReais(p.liquido),
      e.lidoEm,
    ]);
  },
};

const RPA: Planilha = {
  campo: "recibos",
  colunas: [
    col("Nome do Arquivo", "texto", 40),
    col("Ordem do Recibo", "inteiro"),
    col("Nome da Empresa", "texto", 36),
    col("CNPJ da Empresa"),
    col("Nome do Autônomo", "texto", 36),
    col("CPF do Autônomo"),
    col("Data do Serviço", "data"),
    col("Valor Bruto", "reais"),
    col("Descontos", "reais"),
    col("Valor Líquido", "reais"),
    col("Lido em", "data"),
  ],
  linhas: (e) =>
    (e.dados as { recibos: ReciboLido[] }).recibos.map((r, i) => [
      e.arquivo,
      i + 1,
      r.empresa,
      documentoFormatado(r.cnpj),
      r.autonomo,
      documentoFormatado(r.cpf),
      iso(r.data),
      lerReais(r.bruto),
      lerReais(r.descontos),
      lerReais(r.liquido),
      e.lidoEm,
    ]),
};

type NotaLida = { numero?: string | null; cidade?: string | null; valor?: string | null; cancelada?: boolean; chaveDeAcesso?: string | null } & Record<string, unknown>;
const texto = (v: unknown) => (typeof v === "string" ? v : null);

/** As notas de serviço e as de saída: quem emitiu, para quem e o valor. */
const notas = (quem: "prestador" | "emitente", paraQuem: "tomador" | "destinatario"): Planilha => ({
  campo: paraQuem,
  colunas: [
    col("Nome do Arquivo", "texto", 44),
    col("Número"),
    col(quem === "prestador" ? "Prestador" : "Emitente", "texto", 36),
    col("CNPJ de quem emitiu"),
    col(quem === "prestador" ? "Tomador" : "Destinatário", "texto", 36),
    col("CNPJ de quem recebeu"),
    quem === "prestador" ? col("Cidade") : col("Chave de acesso", "texto", 48),
    col("Valor", "reais"),
    col("Cancelada?"),
    col("Lido em", "data"),
  ],
  linhas: (e) => {
    const n = e.dados as NotaLida;
    return [
      [
        e.arquivo,
        n.numero ?? null,
        texto(n[quem]),
        documentoFormatado(texto(n[`${quem}Documento`])),
        texto(n[paraQuem]),
        documentoFormatado(texto(n[`${paraQuem}Documento`])),
        (quem === "prestador" ? n.cidade : n.chaveDeAcesso) ?? null,
        lerReais(n.valor),
        n.cancelada ? "SIM" : "NAO",
        e.lidoEm,
      ],
    ];
  },
});

const PLANILHAS: Partial<Record<TipoDeRegra, Planilha>> = {
  nfs: notas("prestador", "tomador"),
  nfe: notas("emitente", "destinatario"),
  "nota-recebida": NOTA_RECEBIDA,
  contrato: CONTRATO,
  folha: FOLHA,
  rpa: RPA,
};

/** A aba com o que a regra leu, ou `null` no tipo que não tem planilha. */
export function abaDoLido(tipo: TipoDeRegra, execucoes: readonly ExecucaoLida[]): AbaDaTabela | null {
  const p = PLANILHAS[tipo];
  if (!p) return null;
  return {
    aba: DEFINICAO_DO_TIPO[tipo].rotulo.replace(/[\\/?*[\]:]/g, " "),
    tabela: `Lido_${tipo}`,
    colunas: p.colunas,
    linhas: execucoes.flatMap((e) => (typeof e.dados === "object" && e.dados !== null && p.campo in e.dados ? p.linhas(e) : [])),
    semLinhas: "A regra ainda não leu nenhum arquivo.",
  };
}
