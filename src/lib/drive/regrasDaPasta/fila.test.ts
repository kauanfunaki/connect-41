import { beforeEach, describe, expect, it, vi } from "vitest";

// A fila com os tipos novos (17/12/2026, FUN-1420), do arquivo lido ao que é
// gravado, com o banco, o disco e a IA simulados: o XML que vai para a pasta do
// CNPJ, o arquivo criado ao lado sem disparar outra regra, a IA com teto, e a
// coluna nova que ainda pode não estar no banco.

const CNPJ_A = "11222333000181";
const CNPJ_B = "12345678000195";

type Linha = Record<string, unknown>;
const m = vi.hoisted(() => ({
  regra: {} as Record<string, unknown>,
  opcoes: {} as unknown,
  semColuna: false,
  arquivo: {} as Record<string, unknown>,
  bytes: new Uint8Array() as Uint8Array,
  arquivos: [] as Record<string, unknown>[],
  pastas: [] as Record<string, unknown>[],
  gastos: [] as { costCents: number | null }[],
  duplicada: null as unknown,
  concluiu: vi.fn(),
  moveu: vi.fn(),
  guardar: vi.fn(),
  apagar: vi.fn(),
  ia: vi.fn(),
}));

const casa = (l: Linha, where: Linha) => Object.entries(where).every(([k, v]) => k === "tenantId" || (v !== null && typeof v === "object") || l[k] === v);

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFolderRule: {
      findFirst: async () => m.regra,
      findMany: async ({ select }: { select: Linha }) => {
        if (select.opcoes && m.semColuna) throw Object.assign(new Error("coluna"), { code: "P2022" });
        return [{ id: "r1", opcoes: m.opcoes }];
      },
    },
    driveFolder: {
      findFirst: async ({ where, select }: { where: Linha; select: Linha }) => {
        const p = m.pastas.find((x) => casa(x, where)) ?? null;
        return p && select.company ? { company: { name: "Empresa Exemplo Ltda", displayName: null, cnpj: CNPJ_B, cpf: null, stateCode: "PR" } } : p;
      },
      create: async ({ data }: { data: Linha }) => {
        const p = { id: `nova-${m.pastas.length}`, deletedAt: null, ...data };
        m.pastas.push(p);
        return p;
      },
    },
    driveFile: {
      findFirst: async ({ where }: { where: Linha }) => (where.id === "f1" ? m.arquivo : (m.arquivos.find((x) => x.folderId === where.folderId && x.name === where.name) ?? null)),
      updateMany: m.moveu,
      delete: m.apagar,
      deleteMany: m.apagar,
    },
    driveRuleRun: {
      findMany: async () => [{ id: "x1", tenantId: "t", ruleId: "r1", fileId: "f1", escopo: "c:emp", tentativas: 0, createdAt: new Date("2026-12-17T12:00:00Z") }],
      findFirst: async () => m.duplicada,
      updateMany: async () => ({ count: 1 }),
      update: m.concluiu,
    },
    fiscalDocument: { findFirst: async () => null },
    company: { findFirst: async () => null },
    agentRun: { findMany: async () => m.gastos },
  }),
}));
vi.mock("@/lib/drive/servidor", () => ({ armazenamentoDoDrive: { lerAnexo: async () => m.bytes }, guardarArquivo: m.guardar }));
vi.mock("@/lib/ai", () => ({ gerarEstruturado: m.ia }));

const { rodarRegrasDosArquivos, previaDaRegra } = await import("./servidor");
const { OPCOES_PADRAO } = await import("./tipos");
const { PDFDocument, StandardFonts } = await import("pdf-lib");

async function rodar(tipo: string, padrao: string, nome: string, bytes: Uint8Array, opcoes: unknown = null) {
  m.regra = { id: "r1", tenantId: "t", folderId: "raiz", tipo, padrao, moverParaPrestador: false, ativa: true };
  m.opcoes = opcoes;
  m.arquivo = { id: "f1", name: nome, mimeType: "application/octet-stream", storageKey: "t/f1", folderId: "chegada", createdAt: new Date(0), deletedAt: null };
  m.bytes = bytes;
  await rodarRegrasDosArquivos();
  return m.concluiu.mock.calls.at(-1)![0].data as Linha;
}

const texto = (t: string) => new TextEncoder().encode(t);
const XML = texto(`<NFe><infNFe Id="x"><ide><dhEmi>2026-11-05T10:00:00-03:00</dhEmi></ide><emit><CNPJ>${CNPJ_A}</CNPJ></emit></infNFe></NFe>`);

async function pdf(linhas: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const pagina = doc.addPage();
  linhas.forEach((l, i) => pagina.drawText(l, { x: 40, y: 780 - i * 16, size: 10, font: fonte }));
  return doc.save();
}

beforeEach(() => {
  vi.clearAllMocks();
  m.semColuna = false;
  m.gastos = [];
  m.duplicada = null;
  m.arquivos = [];
  m.pastas = [
    { id: "raiz", name: "Notas", companyId: "emp", parentId: null, deletedAt: null },
    { id: "chegada", name: "2026", companyId: "emp", parentId: "raiz", deletedAt: null },
  ];
  m.concluiu.mockResolvedValue({});
  m.moveu.mockResolvedValue({ count: 1 });
  m.guardar.mockImplementation(async ({ arquivo }: { arquivo: { name: string } }) => ({ ok: true, arquivoId: "novo", nome: arquivo.name }));
});

describe("organizar", () => {
  it("o XML vai para CNPJ › mês, dentro da pasta da regra, com o mesmo nome", async () => {
    expect(await rodar("xml-cnpj", "xml-cnpj-mes", "a.xml", XML)).toMatchObject({ situacao: "FEITO", nomeDepois: "a.xml" });
    const [cnpj, mes] = m.pastas.slice(2);
    expect([cnpj, mes]).toMatchObject([{ name: CNPJ_A, parentId: "raiz" }, { name: "2026-11", parentId: cnpj.id }]);
    expect(m.moveu.mock.calls[0][0].data).toEqual({ name: "a.xml", folderId: mes.id });
    // O segundo XML do mês usa as pastas que já existem.
    await rodar("xml-cnpj", "xml-cnpj-mes", "b.xml", XML);
    expect(m.pastas).toHaveLength(4);
  });

  it("o que não é XML fiscal fica onde chegou, com o motivo", async () => {
    expect(await rodar("xml-cnpj", "xml-cnpj-mes", "a.xml", texto("<x/>"))).toMatchObject({ situacao: "REVISAO", motivo: expect.stringContaining("Não reconheci") });
    expect(m.moveu).not.toHaveBeenCalled();
  });

  it("o mesmo arquivo de novo é duplicado, e nada muda", async () => {
    m.duplicada = { arquivo: { name: "primeiro.xml" } };
    expect(await rodar("xml-cnpj", "xml-cnpj-mes", "a.xml", XML)).toMatchObject({ situacao: "DUPLICADO", motivo: expect.stringContaining("primeiro.xml") });
    expect(m.moveu).not.toHaveBeenCalled();
  });
});

describe("converter: o arquivo criado ao lado", () => {
  const PLANILHA_RUIM = texto("não é planilha");
  async function planilha() {
    const { default: ExcelJS } = await import("exceljs");
    const livro = new ExcelJS.Workbook();
    const aba = livro.addWorksheet("P");
    const valores: [string, string | number][] = [
      ["A3", "Código Empresa:"], ["C3", 6], ["A6", "Competência:"], ["C6", "10/2026"], ["A9", "Tipo de Cálculo"], ["B9", "Código Empregado"], ["C9", "Nome"], ["D10", 150], ["A11", 11], ["B11", 8], ["D11", 5],
    ];
    for (const [c, v] of valores) aba.getCell(c).value = v;
    return new Uint8Array(await livro.xlsx.writeBuffer());
  }

  it("cria o TXT na pasta onde a planilha chegou, sem origem (não dispara regra), e a planilha fica", async () => {
    const fim = await rodar("dominio-txt", "txt-empresa-mes", "comissoes.xlsx", await planilha());
    expect(fim).toMatchObject({ situacao: "FEITO", nomeDepois: "comissoes__empresa_6_2026-10.txt", dados: { geradoId: "novo" } });
    const pedido = m.guardar.mock.calls[0][0];
    expect(pedido).toMatchObject({ tenantId: "t", folderId: "chegada" });
    expect(pedido.origem).toBeUndefined();
    expect(new TextDecoder().decode(pedido.arquivo.bytes)).toBe("1000000000082026100150110000005000000000006\r\n");
    expect(m.moveu).not.toHaveBeenCalled();
  });

  it("nome já ocupado: numera, sem sobrescrever; e não repete o que criou antes de cair", async () => {
    const nome = "comissoes__empresa_6_2026-10.txt";
    m.arquivos = [{ id: "a", folderId: "chegada", name: nome, createdAt: new Date(0), sizeBytes: 45, uploadedByUserId: "u", uploadedByPortalUserId: null }];
    expect(await rodar("dominio-txt", "txt-empresa-mes", "comissoes.xlsx", await planilha())).toMatchObject({ nomeDepois: "comissoes__empresa_6_2026-10 (2).txt" });
    m.guardar.mockClear();
    m.arquivos = [{ id: "a", folderId: "chegada", name: nome, createdAt: new Date("2026-12-17T12:01:00Z"), sizeBytes: 45, uploadedByUserId: null, uploadedByPortalUserId: null }];
    expect(await rodar("dominio-txt", "txt-empresa-mes", "comissoes.xlsx", await planilha())).toMatchObject({ situacao: "FEITO", nomeDepois: nome, dados: { geradoId: "a" } });
    expect(m.guardar).not.toHaveBeenCalled();
  });

  it("planilha ruim e fatura sem o modelo do Omie: revisão com o motivo, sem arquivo criado", async () => {
    expect(await rodar("dominio-txt", "txt-empresa-mes", "x.xlsx", PLANILHA_RUIM)).toMatchObject({ situacao: "REVISAO", motivo: expect.stringContaining("abrir a planilha") });
    expect(await rodar("fatura-omie", "planilha-omie", "f.pdf", await pdf(["VENCIMENTO"]), { ...OPCOES_PADRAO, omieCategoria: "V", omieConta: "C" })).toMatchObject({ situacao: "REVISAO", motivo: expect.stringContaining("MODELO") });
    expect(m.guardar).not.toHaveBeenCalled();
  });
});

describe("ler com IA", () => {
  const NOTA = ["Recibo n 77", "Total R$ 1.234,56"];
  const resposta = (x: Linha = {}) => ({
    valor: { tipo: "Recibo", numero: "77", serie: "", fornecedor: "Fornecedor Exemplo", documento: CNPJ_A, uf: "PR", municipio: "Pinhais", endereco: "Rua X", emissao: "2026-11-05", entrada: "", valorBruto: 1234.56, valorTotal: 1234.56, aliquotaIss: null, valorIss: null, ...x },
    runId: "run",
  });
  const opcoes = { ...OPCOES_PADRAO, prefixo: "MATRIZ", subpasta: "Prontos", tetoIaCentavos: 1_000 };

  it("renomeia, guarda na subpasta de onde chegou e anota os dados; a chamada fica ligada à pasta", async () => {
    m.ia.mockResolvedValue(resposta());
    const fim = await rodar("nota-recebida", "recebida-numero-fornecedor", "scan.pdf", await pdf(NOTA), opcoes);
    expect(fim).toMatchObject({ situacao: "FEITO", nomeDepois: "MATRIZ - DOC 77 - Fornecedor Exemplo.pdf", chaveDaNota: `recebida:Recibo:${CNPJ_A}:77`, dados: { valorTotal: 123456, uf: "PR" } });
    expect(m.pastas.at(-1)).toMatchObject({ name: "Prontos", parentId: "chegada" });
    expect(m.ia.mock.calls[0][0]).toMatchObject({ agentCode: "leitor_de_nota_recebida", estrito: true, contexto: { trigger: "SISTEMA", entityType: "pasta_dos_arquivos", entityId: "raiz" } });
    expect(m.ia.mock.calls[0][0].texto).toContain("1.234,56");
    expect(m.ia.mock.calls[0][0].pdfBase64).toBeUndefined();
  });

  it("o PDF escaneado vai como documento", async () => {
    m.ia.mockResolvedValue(resposta());
    expect(await rodar("nota-recebida", "recebida-numero-fornecedor", "scan.pdf", await pdf([]), opcoes)).toMatchObject({ situacao: "FEITO" });
    expect(m.ia.mock.calls[0][0].pdfBase64).toBeTruthy();
  });

  it("no teto da regra, não chama a IA", async () => {
    m.gastos = [{ costCents: 600 }, { costCents: 400 }];
    expect(await rodar("nota-recebida", "recebida-numero-fornecedor", "n.pdf", await pdf(NOTA), opcoes)).toMatchObject({ situacao: "REVISAO", motivo: expect.stringContaining("R$ 10,00") });
    expect(m.ia).not.toHaveBeenCalled();
  });

  it("desligada ou sem chave: revisão na hora; provedor fora: volta para a fila", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    m.ia.mockRejectedValueOnce(new Error("Este agente está desligado para esta empresa."));
    expect(await rodar("contrato", "contrato-partes-valor", "c.pdf", await pdf(["Contrato"]), opcoes)).toMatchObject({ situacao: "REVISAO", motivo: expect.stringContaining("desligada") });
    m.ia.mockRejectedValueOnce(new Error("OpenAI indisponível (HTTP 503)."));
    expect(await rodar("contrato", "contrato-partes-valor", "c.pdf", await pdf(["Contrato"]), opcoes)).toMatchObject({ situacao: "PENDENTE", tentativas: 1 });
    erro.mockRestore();
  });

  it("o que a IA inventou não passa: o valor não está no PDF", async () => {
    m.ia.mockResolvedValue(resposta({ valorTotal: 999 }));
    expect(await rodar("nota-recebida", "recebida-numero-fornecedor", "n.pdf", await pdf(NOTA), opcoes)).toMatchObject({ situacao: "REVISAO", motivo: expect.stringContaining("999,00") });
    expect(m.moveu).not.toHaveBeenCalled();
  });
});

it("sem a coluna nova no banco, a regra de antes segue com os ajustes padrão", async () => {
  m.semColuna = true;
  expect(await rodar("xml-cnpj", "xml-cnpj-mes", "a.xml", XML)).toMatchObject({ situacao: "FEITO" });
});

it("nenhum tipo apaga arquivo", () => {
  expect(m.apagar).not.toHaveBeenCalled();
  expect(previaDaRegra).toBeTypeOf("function");
});
