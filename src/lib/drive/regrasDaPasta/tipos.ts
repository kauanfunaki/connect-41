// O catálogo dos tipos de regra da pasta (17/12/2026, FUN-1420): o que cada um
// faz, o que ele lê, o nome que ele dá e quais ajustes valem para ele. A tela,
// a fila e a prévia leem daqui. Puro: a janela "Regras desta pasta" importa.
//
// Cada tipo é um robô da pasta de rede que virou regra. A tabela "robô → tipo"
// está em docs/REGRAS-DOS-ARQUIVOS.md.

export const TIPOS_DE_REGRA = ["nfs", "nfe", "xml-cnpj", "danfe", "dominio-txt", "fatura-omie", "nota-recebida", "contrato", "folha", "rpa"] as const;
export type TipoDeRegra = (typeof TIPOS_DE_REGRA)[number];

export type GrupoDeRegra = "organizar" | "converter" | "ler";

export const GRUPOS_DE_REGRA: readonly { codigo: GrupoDeRegra; rotulo: string; explicacao: string }[] = [
  { codigo: "organizar", rotulo: "Renomear e organizar", explicacao: "O arquivo ganha um nome padrão ou vai para a pasta certa." },
  { codigo: "converter", rotulo: "Converter", explicacao: "O Connect cria um arquivo novo ao lado. O original fica como chegou." },
  { codigo: "ler", rotulo: "Ler e tirar os dados", explicacao: "O arquivo ganha um nome padrão, e os dados lidos viram uma planilha para baixar." },
];

export type FormatoDoArquivo = "pdf" | "xml" | "planilha";

export type DefinicaoDoTipo = {
  rotulo: string;
  grupo: GrupoDeRegra;
  /** O que acontece, numa frase, para quem não é técnico. */
  explicacao: string;
  formatos: readonly FormatoDoArquivo[];
  /** Como a tela fala do que chega: no plural e no singular. */
  arquivos: string;
  formato: string;
  /** Quem emite a nota, nos tipos que acham a empresa pelo CNPJ. */
  emitente: "prestador" | "emitente" | "fornecedor";
  /** Manda o documento à IA quando a leitura pronta não basta. Tem teto por mês. */
  usaIa: boolean;
  /** Cria um arquivo novo ao lado, e o original fica. `null` nos tipos que só renomeiam ou movem. */
  gera: string | null;
  /** Os ajustes que aparecem na janela. */
  ajustes: { moverParaEmpresa?: boolean; prefixo?: boolean; subpasta?: boolean; lerTudo?: boolean; omie?: boolean };
  /** Os dados lidos podem ser baixados numa planilha. */
  planilha: boolean;
};

export const DEFINICAO_DO_TIPO: Record<TipoDeRegra, DefinicaoDoTipo> = {
  nfs: {
    rotulo: "Notas de serviço (NFS-e)",
    grupo: "organizar",
    explicacao: "Lê cada nota de serviço e troca o nome do arquivo pelo número, a cidade, o valor ou quem contratou.",
    formatos: ["pdf", "xml"],
    arquivos: "PDFs e XMLs",
    formato: "PDF ou XML",
    emitente: "prestador",
    usaIa: false,
    gera: null,
    ajustes: { moverParaEmpresa: true, subpasta: true },
    planilha: true,
  },
  nfe: {
    rotulo: "Notas de saída (NF-e)",
    grupo: "organizar",
    explicacao: "Lê cada nota de produto que a empresa emitiu e troca o nome do arquivo pelo número e o destinatário.",
    formatos: ["pdf", "xml"],
    arquivos: "PDFs e XMLs",
    formato: "PDF ou XML",
    emitente: "emitente",
    usaIa: false,
    gera: null,
    ajustes: { moverParaEmpresa: true, subpasta: true },
    planilha: true,
  },
  "xml-cnpj": {
    rotulo: "Separar XMLs por empresa e mês",
    grupo: "organizar",
    explicacao: "Guarda cada XML na pasta do CNPJ de quem emitiu e, dentro dela, na do mês. O nome do arquivo não muda.",
    formatos: ["xml"],
    arquivos: "XMLs",
    formato: "XML",
    emitente: "emitente",
    usaIa: false,
    gera: null,
    ajustes: {},
    planilha: false,
  },
  danfe: {
    rotulo: "XML em PDF (DANFE e DACTE)",
    grupo: "converter",
    explicacao: "Para cada XML de NF-e ou de CT-e, cria o PDF para imprimir ou mandar ao cliente. O XML continua na pasta.",
    formatos: ["xml"],
    arquivos: "XMLs",
    formato: "XML",
    emitente: "emitente",
    usaIa: false,
    gera: "o PDF",
    ajustes: {},
    planilha: false,
  },
  "dominio-txt": {
    rotulo: "Planilha de lançamentos em TXT do Domínio",
    grupo: "converter",
    explicacao: "Pega a planilha de lançamentos da folha, no modelo do Domínio, e cria o TXT pronto para importar no Domínio.",
    formatos: ["planilha"],
    arquivos: "planilhas do Excel",
    formato: "planilha do Excel",
    emitente: "emitente",
    usaIa: false,
    gera: "o TXT",
    ajustes: {},
    planilha: false,
  },
  "fatura-omie": {
    rotulo: "Faturas de transporte em planilha do Omie",
    grupo: "converter",
    explicacao: "Lê o PDF de faturas (MaisFrete) e preenche o modelo de contas a receber do Omie, com uma linha por CT-e.",
    formatos: ["pdf"],
    arquivos: "PDFs",
    formato: "PDF",
    emitente: "emitente",
    usaIa: false,
    gera: "a planilha",
    ajustes: { omie: true },
    planilha: false,
  },
  "nota-recebida": {
    rotulo: "Notas recebidas de fornecedores",
    grupo: "ler",
    explicacao: "Lê a nota ou o recibo do fornecedor, renomeia com o número e o nome dele e guarda os valores para a planilha.",
    formatos: ["pdf"],
    arquivos: "PDFs",
    formato: "PDF",
    emitente: "fornecedor",
    usaIa: true,
    gera: null,
    ajustes: { prefixo: true, subpasta: true, lerTudo: true },
    planilha: true,
  },
  contrato: {
    rotulo: "Contratos",
    grupo: "ler",
    explicacao: "Lê o contrato, renomeia com as duas partes e o valor por mês e guarda a vigência e a forma de pagamento.",
    formatos: ["pdf"],
    arquivos: "PDFs",
    formato: "PDF",
    emitente: "fornecedor",
    usaIa: true,
    gera: null,
    ajustes: { prefixo: true, subpasta: true },
    planilha: true,
  },
  folha: {
    rotulo: "Folha de pagamento",
    grupo: "ler",
    explicacao: "Lê o espelho da folha do Domínio e guarda, de cada funcionário, os proventos, os descontos e o líquido.",
    formatos: ["pdf"],
    arquivos: "PDFs",
    formato: "PDF",
    emitente: "emitente",
    usaIa: false,
    gera: null,
    ajustes: { prefixo: true, subpasta: true },
    planilha: true,
  },
  rpa: {
    rotulo: "Recibos de autônomo (RPA)",
    grupo: "ler",
    explicacao: "Lê os recibos do PDF, confere se o bruto menos os descontos dá o líquido e renomeia com o mês e a quantidade.",
    formatos: ["pdf"],
    arquivos: "PDFs",
    formato: "PDF",
    emitente: "emitente",
    usaIa: false,
    gera: null,
    ajustes: { prefixo: true, subpasta: true },
    planilha: true,
  },
};

export function ehTipoDeRegra(tipo: string): tipo is TipoDeRegra {
  return (TIPOS_DE_REGRA as readonly string[]).includes(tipo);
}

// ─── Padrões de nome ─────────────────────────────────────────────────────────

export type PadraoDeNome = {
  codigo: string;
  tipo: TipoDeRegra;
  rotulo: string;
  /** Como o nome fica, para a tela mostrar. */
  modelo: string;
  exemplo: string;
  /** Serve também no "Renomear pelo padrão" da seleção múltipla: lê na hora, sem IA e sem gerar arquivo. */
  noLote: boolean;
};

export const PADROES_DE_NOME = [
  {
    codigo: "nfs-cidade-valor",
    tipo: "nfs",
    rotulo: "Número, cidade e valor",
    modelo: "NFS - {número} {CIDADE} - {valor}",
    exemplo: "NFS - 988 PINHAIS - 2.275,00.pdf",
    noLote: true,
  },
  {
    codigo: "nfse-tomador",
    tipo: "nfs",
    rotulo: "Número e tomador",
    modelo: "NFSE - {número} - {TOMADOR}",
    exemplo: "NFSE - 164 - EMPRESA EXEMPLO.pdf",
    noLote: true,
  },
  {
    codigo: "nfse-cnpj-valor",
    tipo: "nfs",
    rotulo: "Número, CNPJ do tomador e valor",
    modelo: "{número} - {CNPJ do tomador} - R$ {valor}",
    exemplo: "290 - 12345678000195 - R$ 1.234,00.pdf",
    noLote: true,
  },
  {
    codigo: "nfe-destinatario",
    tipo: "nfe",
    rotulo: "Número e destinatário",
    modelo: "NF {número} - {DESTINATÁRIO}",
    exemplo: "NF 1234 - EMPRESA EXEMPLO.pdf",
    noLote: true,
  },
  {
    codigo: "nfe-destinatario-valor",
    tipo: "nfe",
    rotulo: "Número, destinatário e valor",
    modelo: "NF {número} - {DESTINATÁRIO} - {valor}",
    exemplo: "NF 1234 - EMPRESA EXEMPLO - 2.275,00.pdf",
    noLote: true,
  },
  {
    codigo: "xml-cnpj-mes",
    tipo: "xml-cnpj",
    rotulo: "Pasta do CNPJ e do mês",
    modelo: "{CNPJ de quem emitiu} › {ano-mês}",
    exemplo: "12345678000195 › 2026-11 › nota.xml",
    noLote: false,
  },
  { codigo: "pdf-ao-lado", tipo: "danfe", rotulo: "O nome do XML", modelo: "{nome do XML}.pdf", exemplo: "nota-1234.pdf", noLote: false },
  {
    codigo: "txt-empresa-mes",
    tipo: "dominio-txt",
    rotulo: "Planilha, empresa e mês",
    modelo: "{nome da planilha}__empresa_{código}_{ano-mês}.txt",
    exemplo: "comissoes__empresa_6_2026-10.txt",
    noLote: false,
  },
  { codigo: "planilha-omie", tipo: "fatura-omie", rotulo: "O nome do PDF", modelo: "{nome do PDF}_OMIE.xlsx", exemplo: "faturas de novembro_OMIE.xlsx", noLote: false },
  {
    codigo: "recebida-numero-fornecedor",
    tipo: "nota-recebida",
    rotulo: "Número e fornecedor",
    modelo: "{NF ou NFS} {número} - {Fornecedor}",
    exemplo: "NF 1234 - Fornecedor Exemplo Ltda.pdf",
    noLote: false,
  },
  {
    codigo: "contrato-partes-valor",
    tipo: "contrato",
    rotulo: "As partes e o valor por mês",
    modelo: "CONTRATO - {Locador ou contratado} - {Locatário ou contratante} - {valor}",
    exemplo: "CONTRATO - Imobiliária Exemplo - Empresa Exemplo - R$ 390,00.pdf",
    noLote: false,
  },
  {
    codigo: "folha-empresa-data",
    tipo: "folha",
    rotulo: "Empresa, dia da leitura e funcionários",
    modelo: "{Empresa} - {dia-mês-ano da leitura} - {nº de funcionários}",
    exemplo: "Empresa Exemplo - 05-12-2026 - 12.pdf",
    noLote: false,
  },
  { codigo: "rpa-mes-quantidade", tipo: "rpa", rotulo: "Mês e quantidade", modelo: "RPA - {MÊS} - {nº} Recibos", exemplo: "RPA - NOVEMBRO - 4 Recibos.pdf", noLote: false },
] as const satisfies readonly PadraoDeNome[];

export type CodigoDoPadrao = (typeof PADROES_DE_NOME)[number]["codigo"];

/** O padrão com que cada tipo começa no formulário: o primeiro dele. */
export function padraoInicial(tipo: string): string {
  return PADROES_DE_NOME.find((p) => p.tipo === tipo)?.codigo ?? "";
}

export function padraoDeNome(codigo: string): PadraoDeNome | null {
  return PADROES_DE_NOME.find((p) => p.codigo === codigo) ?? null;
}

/** Os padrões do "Renomear pelo padrão" da seleção múltipla. */
export const PADROES_NO_LOTE: readonly PadraoDeNome[] = PADROES_DE_NOME.filter((p) => p.noLote);

// ─── Formatos ────────────────────────────────────────────────────────────────

/** Como cada formato é reconhecido: pelo tipo gravado ou pelo fim do nome. */
export const FORMATOS: Record<FormatoDoArquivo, { mimes: readonly string[]; fins: readonly string[] }> = {
  pdf: { mimes: ["application/pdf"], fins: [".pdf"] },
  xml: { mimes: ["application/xml", "text/xml"], fins: [".xml"] },
  planilha: { mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel"], fins: [".xlsx", ".xls"] },
};

export function temFormato(formato: FormatoDoArquivo, nome: string, mime: string): boolean {
  const f = FORMATOS[formato];
  return f.mimes.includes(mime) || f.fins.some((fim) => nome.toLowerCase().endsWith(fim));
}

/** O XML pelo tipo gravado ou pela extensão. */
export const ehXml = (nome: string, mime: string) => temFormato("xml", nome, mime);

/** O arquivo é de um formato que o tipo lê. */
export function arquivoEntraNaRegra(tipo: string, nome: string, mime: string): boolean {
  return ehTipoDeRegra(tipo) && DEFINICAO_DO_TIPO[tipo].formatos.some((f) => temFormato(f, nome, mime));
}

// ─── Ajustes de cada regra ───────────────────────────────────────────────────

/** O que não é comum a todos os tipos. Fica em `opcoes`, uma coluna só. */
export type OpcoesDaRegra = {
  /** Texto curto no começo do nome: "MATRIZ" dá "MATRIZ - NF 1234 - …". */
  prefixo: string;
  /** Depois de pronto, o arquivo vai para esta subpasta. Vazio: fica onde chegou. */
  subpasta: string;
  /** Teto de gasto com IA desta regra no mês, em centavos. */
  tetoIaCentavos: number;
  /** Lê também o endereço, as datas e os impostos, para a planilha sair completa. */
  lerTudo: boolean;
  /** O modelo do Omie escolhido na pasta. `null`: o que começa com "MODELO". */
  modeloId: string | null;
  omieCategoria: string;
  omieConta: string;
  /** Vazio: o nome da pasta. */
  omieProjeto: string;
};

export const TETO_DE_IA_PADRAO = 2_000;
export const TETO_DE_IA_MAXIMO = 50_000;
export const MAX_DO_PREFIXO = 30;
export const MAX_DA_SUBPASTA = 60;

export const OPCOES_PADRAO: OpcoesDaRegra = {
  prefixo: "",
  subpasta: "",
  tetoIaCentavos: TETO_DE_IA_PADRAO,
  lerTudo: true,
  modeloId: null,
  omieCategoria: "",
  omieConta: "",
  omieProjeto: "",
};

const texto = (v: unknown, maximo: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, maximo) : "");

/** As opções como estão no banco (ou como vieram da tela), com o padrão no que falta. */
export function lerOpcoes(bruto: unknown): OpcoesDaRegra {
  const o = typeof bruto === "object" && bruto !== null && !Array.isArray(bruto) ? (bruto as Record<string, unknown>) : {};
  const teto = Number(o.tetoIaCentavos);
  return {
    prefixo: texto(o.prefixo, MAX_DO_PREFIXO),
    subpasta: texto(o.subpasta, MAX_DA_SUBPASTA),
    tetoIaCentavos: Number.isFinite(teto) && teto >= 100 ? Math.min(Math.round(teto), TETO_DE_IA_MAXIMO) : TETO_DE_IA_PADRAO,
    lerTudo: o.lerTudo !== false,
    modeloId: typeof o.modeloId === "string" && o.modeloId ? o.modeloId.slice(0, 64) : null,
    omieCategoria: texto(o.omieCategoria, 120),
    omieConta: texto(o.omieConta, 120),
    omieProjeto: texto(o.omieProjeto, 120),
  };
}
