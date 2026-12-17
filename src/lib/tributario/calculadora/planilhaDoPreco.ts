// A planilha do preço por item (17/12/2026, FUN-1434): o modelo para preencher,
// a leitura do que a pessoa subiu e o resultado em Excel.
//
// A aba "Itens" do resultado tem as mesmas colunas do modelo, então o arquivo
// baixado pode ser corrigido no Excel e subido de novo. A validação de cada
// linha é a do formulário (`lerItem`). Sem banco aqui.

import ExcelJS from "exceljs";
import { gerarPlanilhaDeTabelas, type AbaDaTabela, type CelulaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import {
  ANOS_DO_PRECO,
  MAXIMO_DE_ITENS_DO_PRECO,
  ROTULO_DO_REGIME,
  aliquotasDoPreco,
  calcularPrecoDoItem,
  itemInicial,
  lerItem,
  type ItemDigitadoDoPreco,
  type ItemDoPreco,
  type SimulacaoDePreco,
} from "./precoPorItem";

export const TAMANHO_MAXIMO_DA_PLANILHA_DE_PRECOS = 2 * 1024 * 1024;
const ABA_DOS_ITENS = "Itens";

export class PlanilhaDePrecosInvalida extends Error {}

type Chave = Exclude<keyof ItemDigitadoDoPreco, "id">;
type Coluna = { nome: string; chave: Chave; tipo: "texto" | "reais" | "percentual"; largura: number; celula: (i: ItemDoPreco) => CelulaDaTabela };

const emCentavos = (v: number) => Math.round(v * 100);

export const COLUNAS_DOS_ITENS: readonly Coluna[] = [
  { nome: "Nome", chave: "nome", tipo: "texto", largura: 34, celula: (i) => i.nome },
  { nome: "Tipo", chave: "tipo", tipo: "texto", largura: 12, celula: (i) => (i.tipo === "servico" ? "Serviço" : "Produto") },
  { nome: "Preço de hoje", chave: "precoHoje", tipo: "reais", largura: 15, celula: (i) => emCentavos(i.precoHoje) },
  { nome: "Custo", chave: "custo", tipo: "reais", largura: 13, celula: (i) => emCentavos(i.custo) },
  { nome: "Folha no custo (%)", chave: "folha", tipo: "percentual", largura: 18, celula: (i) => i.folha },
  { nome: "Margem desejada (%)", chave: "margem", tipo: "percentual", largura: 20, celula: (i) => i.margem },
  { nome: "Redução (%)", chave: "reducao", tipo: "percentual", largura: 13, celula: (i) => i.reducao },
  { nome: "Imposto Seletivo (%)", chave: "seletivo", tipo: "percentual", largura: 20, celula: (i) => i.seletivo },
  { nome: "ICMS ou ISS do item (%)", chave: "icmsIss", tipo: "percentual", largura: 23, celula: (i) => i.icmsIss },
  { nome: "PIS e Cofins do item (%)", chave: "pisCofins", tipo: "percentual", largura: 23, celula: (i) => i.pisCofins },
  { nome: "ICMS nas compras (%)", chave: "comprasIcms", tipo: "percentual", largura: 21, celula: (i) => i.comprasIcms },
  { nome: "IPI de hoje (%)", chave: "ipiHoje", tipo: "percentual", largura: 15, celula: (i) => i.ipiHoje },
  { nome: "IPI depois de 2027 (%)", chave: "ipiDepois", tipo: "percentual", largura: 22, celula: (i) => i.ipiDepois },
];

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\(%\)|\*/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

function abaDosItens(itens: readonly ItemDoPreco[]): AbaDaTabela {
  return {
    aba: ABA_DOS_ITENS,
    tabela: "Itens",
    colunas: COLUNAS_DOS_ITENS.map(({ nome, tipo, largura }) => ({ nome, tipo, largura })),
    linhas: itens.map((i) => COLUNAS_DOS_ITENS.map((c) => c.celula(i))),
  };
}

/** O modelo, com um produto e um serviço de exemplo para trocar. */
export function gerarModeloDePrecos(): Promise<Buffer> {
  const exemplo = (id: string, tipo: "produto" | "servico", nome: string, precoHoje: string, custo: string): ItemDoPreco => {
    const r = lerItem({ ...itemInicial(id, tipo), nome, precoHoje, custo });
    if (!r.ok) throw new Error("exemplo inválido");
    return r.dados;
  };
  return gerarPlanilhaDeTabelas({
    abas: [
      abaDosItens([exemplo("1", "produto", "Exemplo: camiseta", "80,00", "35,00"), exemplo("2", "servico", "Exemplo: instalação", "400,00", "180,00")]),
      {
        aba: "Como preencher",
        tabela: "Como_preencher",
        colunas: [
          { nome: "Coluna", tipo: "texto", largura: 26 },
          { nome: "O que pôr", tipo: "texto", largura: 110 },
        ],
        linhas: [
          ["Nome, Tipo, Preço de hoje e Custo", "Obrigatórios. Tipo é Produto ou Serviço. Troque ou apague as duas linhas de exemplo."],
          ["Custo", "Sem os impostos que a empresa já recupera nas compras."],
          ["Folha no custo (%)", "A parte do custo que é folha de pagamento. Em branco, vale 20."],
          ["Margem desejada (%)", "Em branco, mantém a margem de hoje."],
          ["Redução (%)", "Só 0, 30, 60 ou 100 (alíquota zero)."],
          ["ICMS ou ISS e PIS e Cofins do item", "Em branco, vale o da empresa. Zero quando já foi pago na compra (ICMS-ST ou monofásico)."],
        ],
      },
    ],
  });
}

function textoDaCelula(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return String(Math.round(v * 1e6) / 1e6).replace(".", ",");
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((p) => p.text).join("");
    if ("result" in v) return textoDaCelula(v.result as ExcelJS.CellValue);
    if ("text" in v) return String(v.text);
    return "";
  }
  return String(v);
}

export type PlanilhaDePrecosLida = { itens: Omit<ItemDigitadoDoPreco, "id">[]; erros: { linha: number; mensagem: string }[] };

export async function lerPlanilhaDePrecos(bytes: Uint8Array): Promise<PlanilhaDePrecosLida> {
  const livro = new ExcelJS.Workbook();
  try {
    await livro.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  } catch {
    throw new PlanilhaDePrecosInvalida("O arquivo não é uma planilha .xlsx. Use o modelo ou salve a sua como .xlsx.");
  }
  const aba = livro.worksheets.find((w) => normalizar(w.name) === normalizar(ABA_DOS_ITENS)) ?? livro.worksheets[0];
  if (!aba) throw new PlanilhaDePrecosInvalida("A planilha está vazia.");

  const porNome = new Map(COLUNAS_DOS_ITENS.map((c) => [normalizar(c.nome), c.chave]));
  const colunas = new Map<Chave, number>();
  let cabecalho = 0;
  for (let l = 1; l <= Math.min(5, aba.rowCount) && !cabecalho; l++) {
    const achadas = new Map<Chave, number>();
    aba.getRow(l).eachCell((celula, n) => {
      const chave = porNome.get(normalizar(textoDaCelula(celula.value)));
      if (chave && !achadas.has(chave)) achadas.set(chave, n);
    });
    if (achadas.has("nome")) {
      cabecalho = l;
      for (const [k, v] of achadas) colunas.set(k, v);
    }
  }
  const faltam = COLUNAS_DOS_ITENS.filter((c) => ["nome", "precoHoje", "custo"].includes(c.chave) && !colunas.has(c.chave)).map((c) => `“${c.nome}”`);
  if (faltam.length > 0) throw new PlanilhaDePrecosInvalida(`Não achei a coluna ${faltam.join(", ")} na aba “${aba.name}”. Use o modelo.`);

  const itens: PlanilhaDePrecosLida["itens"] = [];
  const erros: PlanilhaDePrecosLida["erros"] = [];
  for (let l = cabecalho + 1; l <= aba.rowCount; l++) {
    const linha = aba.getRow(l);
    const ler = (chave: Chave) => {
      const n = colunas.get(chave);
      return n ? textoDaCelula(linha.getCell(n).value).trim() : "";
    };
    if (COLUNAS_DOS_ITENS.every((c) => ler(c.chave) === "")) continue;
    if (itens.length + erros.length >= MAXIMO_DE_ITENS_DO_PRECO) {
      throw new PlanilhaDePrecosInvalida(`A planilha passa de ${MAXIMO_DE_ITENS_DO_PRECO} itens. Divida em duas.`);
    }
    const tipo = normalizar(ler("tipo"));
    if (tipo && !tipo.startsWith("prod") && !tipo.startsWith("serv")) {
      erros.push({ linha: l, mensagem: "O tipo é Produto ou Serviço." });
      continue;
    }
    const reducao = Number(ler("reducao").replace(/%/g, "").replace(",", ".") || "0");
    if (![0, 30, 60, 100].includes(reducao)) {
      erros.push({ linha: l, mensagem: "A redução é 0, 30, 60 ou 100." });
      continue;
    }
    const semSinal = (chave: Chave) => ler(chave).replace(/\s*%$/, "").replace(/^R\$\s*/, "");
    const digitado: ItemDigitadoDoPreco = {
      id: String(l),
      nome: ler("nome"),
      tipo: tipo.startsWith("serv") ? "servico" : "produto",
      reducao: reducao as ItemDigitadoDoPreco["reducao"],
      precoHoje: semSinal("precoHoje"),
      custo: semSinal("custo"),
      folha: semSinal("folha"),
      margem: semSinal("margem"),
      seletivo: semSinal("seletivo"),
      icmsIss: semSinal("icmsIss"),
      pisCofins: semSinal("pisCofins"),
      comprasIcms: semSinal("comprasIcms"),
      ipiHoje: semSinal("ipiHoje"),
      ipiDepois: semSinal("ipiDepois"),
    };
    const r = lerItem(digitado);
    if (!r.ok) {
      erros.push({ linha: l, mensagem: r.problemas.map((p) => p.mensagem).join(" ") });
      continue;
    }
    const { id: _id, ...semId } = digitado;
    void _id;
    itens.push(semId);
  }
  if (itens.length === 0 && erros.length === 0) throw new PlanilhaDePrecosInvalida("A planilha não tem nenhum item preenchido.");
  return { itens, erros };
}

const daOrigem = (o: "oficial" | "estimativa") => (o === "oficial" ? "Oficial" : "Estimativa");

/** O resultado: uma linha por item e ano, os itens (para subir de novo) e as premissas. */
export function gerarPlanilhaDePrecos({ perfil, itens }: SimulacaoDePreco): Promise<Buffer> {
  const linhas: CelulaDaTabela[][] = [];
  for (const item of itens) {
    const c = calcularPrecoDoItem(perfil, item);
    if (!c.ok) {
      linhas.push([item.nome, null, c.mensagem, ...Array<null>(12).fill(null)]);
      continue;
    }
    for (const a of c.resultado.anos) {
      linhas.push([
        item.nome,
        a.ano,
        a.aliquotas.origemCbs === "oficial" && a.aliquotas.origemIbs === "oficial" ? "Oficial" : "Estimativa",
        emCentavos(item.precoHoje),
        c.resultado.margemUsada,
        emCentavos(a.custo),
        emCentavos(a.naNota),
        emCentavos(a.icmsIss),
        emCentavos(a.seletivo),
        emCentavos(a.cbs),
        emCentavos(a.ibs),
        emCentavos(a.ipi),
        emCentavos(a.total),
        a.variacao,
        emCentavos(a.credito),
      ]);
    }
  }
  const simples = perfil.regime === "simples";
  const premissas: CelulaDaTabela[][] = [
    ["Regime", simples ? `${ROTULO_DO_REGIME.simples}, com CBS e IBS ${perfil.simplesPorFora ? "por fora do DAS" : "dentro do DAS"}` : ROTULO_DO_REGIME[perfil.regime]],
    ...(simples
      ? [
          ["DAS dos produtos (%)", String(perfil.dasProduto)],
          ["DAS dos serviços (%)", String(perfil.dasServico)],
        ]
      : [
          ["PIS e Cofins (%)", String(perfil.pisCofins)],
          ["ICMS (%)", String(perfil.icms)],
          ["ISS (%)", String(perfil.iss)],
        ]),
    ["PIS e Cofins dentro das compras (%)", String(perfil.comprasPisCofins)],
    ["Aumento dos custos por ano (%)", String(perfil.aumentoDosCustos)],
    ["CBS de referência (%)", String(perfil.cbsReferencia)],
    ["IBS de referência (%)", String(perfil.ibsReferencia)],
    ["Aviso", "Simulação. Os anos marcados como estimativa usam alíquotas que o Senado ainda não fixou."],
  ].map((l) => [l[0], l[0].includes("%") ? l[1].replace(".", ",") : l[1]]);

  const reais = (nome: string) => ({ nome, tipo: "reais" as const, largura: 16 });
  return gerarPlanilhaDeTabelas({
    abas: [
      {
        aba: "Preço por ano",
        tabela: "Preco_por_ano",
        colunas: [
          { nome: "Item", tipo: "texto", largura: 34 },
          { nome: "Ano", tipo: "inteiro" },
          { nome: "Alíquotas", tipo: "texto", largura: 14 },
          reais("Preço de hoje"),
          { nome: "Margem (%)", tipo: "percentual" },
          reais("Custo"),
          reais("Valor na nota"),
          reais("ICMS ou ISS"),
          reais("Imposto Seletivo"),
          reais("CBS"),
          reais("IBS"),
          reais("IPI"),
          reais("Total do cliente"),
          { nome: "Diferença (%)", tipo: "percentual", largura: 14 },
          reais("Crédito nas compras"),
        ],
        linhas,
      },
      abaDosItens(itens),
      {
        aba: "Alíquotas",
        tabela: "Aliquotas",
        colunas: [
          { nome: "Ano", tipo: "inteiro" },
          { nome: "CBS (%)", tipo: "percentual" },
          { nome: "CBS: de onde vem", tipo: "texto", largura: 18 },
          { nome: "IBS (%)", tipo: "percentual" },
          { nome: "IBS: de onde vem", tipo: "texto", largura: 18 },
        ],
        linhas: ANOS_DO_PRECO.map((ano) => {
          const a = aliquotasDoPreco(ano, perfil);
          return [ano, a.cbs, daOrigem(a.origemCbs), a.ibs, daOrigem(a.origemIbs)];
        }),
      },
      {
        aba: "Premissas",
        tabela: "Premissas",
        colunas: [
          { nome: "Premissa", tipo: "texto", largura: 36 },
          { nome: "Valor", tipo: "texto", largura: 90 },
        ],
        linhas: premissas,
      },
    ],
  });
}
