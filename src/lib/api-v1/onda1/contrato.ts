import { z } from "zod";
import { consultaDaPaginacao } from "../paginacao";

// O contrato da leitura da onda 1 (07/12/2026, FUN-1161): os parâmetros que
// cada lista aceita e o formato do que sai. A rota confere a consulta com estes
// esquemas, e o OpenAPI (`../openapi.ts`) é gerado deles — o documento não
// envelhece calado. Puro, sem banco: o openapi.json não carrega o Prisma.

// ── Empresas ───────────────────────────────────────────────────────────────

export const STATUS_DA_EMPRESA = ["PROSPECT", "ACTIVE", "INACTIVE", "CHURNED"] as const;

export const consultaDeEmpresas = {
  ...consultaDaPaginacao,
  status: z.enum(STATUS_DA_EMPRESA).optional().describe("PROSPECT, ACTIVE, INACTIVE ou CHURNED."),
  cnpj: z.string().max(18).optional().describe("O CNPJ, com ou sem pontuação."),
  q: z.string().trim().min(2).max(120).optional().describe("Busca pela razão social, pelo nome fantasia ou pelo nome no Connect."),
};

export const saidaDaEmpresa = z.object({
  id: z.string(), number: z.number().describe("O número no escritório, o do endereço curto (empresa-301)."),
  name: z.string().describe("Como a empresa é chamada no Connect."), legalName: z.string(), tradeName: z.string().nullable(),
  kind: z.enum(["PESSOA_JURIDICA", "PESSOA_FISICA"]), cnpj: z.string().nullable().describe("Só os dígitos."),
  cpf: z.string().nullable().describe("O CPF do cliente pessoa física: mascarado (***.456.789-**) sem o escopo dados-pessoais:ler; inteiro com ele (fase 5)."),
  status: z.enum(STATUS_DA_EMPRESA), taxRegime: z.string().nullable(), mainCnae: z.string().nullable(), foundationDate: z.string().nullable(),
  address: z.object({ city: z.string().nullable(), state: z.string().nullable(), ibgeCode: z.string().nullable() }),
  stateRegistration: z.string().nullable(), municipalRegistration: z.string().nullable(),
  email: z.string().nullable(), phone: z.string().nullable(), website: z.string().nullable(),
  parentCompanyId: z.string().nullable().describe("A matriz, quando a empresa é filial."), externalId: z.string().nullable(),
  createdAt: z.string(), updatedAt: z.string(),
});

// ── Documentos fiscais ─────────────────────────────────────────────────────

export const TIPOS_DE_DOCUMENTO = { nfe: "NFE", nfce: "NFCE", cte: "CTE", nfse: "NFSE" } as const;
export type TipoDeDocumentoNaApi = keyof typeof TIPOS_DE_DOCUMENTO;
const LISTA_DE_TIPOS = Object.keys(TIPOS_DE_DOCUMENTO) as [TipoDeDocumentoNaApi, ...TipoDeDocumentoNaApi[]];

export const consultaDeDocumentosFiscais = {
  ...consultaDaPaginacao,
  empresa: z.string().max(64).optional().describe("O id da empresa (de /api/v1/empresas)."),
  competencia: z.string().regex(/^\d{4}-\d{2}$/, "Use AAAA-MM.").optional().describe("A competência, AAAA-MM."),
  tipo: z.enum(LISTA_DE_TIPOS).optional().describe("nfe, nfce, cte ou nfse."),
  sentido: z.enum(["entrada", "saida"]).optional().describe("Com `empresa`: saida é a nota que a empresa emitiu; entrada, a que ela recebeu."),
};

export const saidaDoDocumentoFiscal = z.object({
  id: z.string(), companyId: z.string(), type: z.enum(LISTA_DE_TIPOS),
  accessKey: z.string().nullable().describe("A chave de 44 dígitos; a NFS-e não tem."), number: z.string(), series: z.string().nullable(),
  issuer: z.object({ name: z.string(), document: z.string() }), recipient: z.object({ name: z.string().nullable(), document: z.string().nullable() }),
  direction: z.enum(["entrada", "saida"]).nullable().describe("saida: a empresa emitiu; entrada: recebeu."),
  amount: z.string().nullable().describe("O valor bruto, em reais, com ponto decimal."), netAmount: z.string().nullable(), retentionsTotal: z.string().nullable(),
  issuedAt: z.string(), competence: z.string(), origin: z.enum(["SPED", "UPLOAD", "OMIE"]), situation: z.enum(["AUTORIZADA", "CANCELADA"]),
  destination: z.enum(["PENDENTE", "LANCADO", "IGNORADO"]), cfops: z.array(z.string()), purpose: z.string().nullable(),
  removed: z.boolean().describe("A nota saiu da origem (o SPED a removeu)."),
  hasXml: z.boolean().describe("O XML pode ser baixado em /{id}/xml."),
  createdAt: z.string(), updatedAt: z.string(),
});

// ── Arquivos ───────────────────────────────────────────────────────────────

export const consultaDeArquivos = {
  ...consultaDaPaginacao,
  empresa: z.string().max(64).optional().describe("O id da empresa (de /api/v1/empresas)."),
  pasta: z.string().max(64).optional().describe("O id da pasta."),
};

export const saidaDoArquivo = z.object({
  id: z.string(), name: z.string(), mimeType: z.string(), sizeBytes: z.number(),
  companyId: z.string().nullable().describe("Nulo: pasta interna do escritório."),
  folder: z.object({
    id: z.string(),
    name: z.string(),
    /** Obsoleto: o primeiro de `sectors`. Fica para quem já lê a API. */
    sector: z.string().nullable(),
    /** Os setores que veem a pasta; vazia = quem vê a empresa vê a pasta. */
    sectors: z.array(z.string()),
    sharedWithPortal: z.boolean(),
  }),
  sentByClient: z.boolean().describe("O cliente mandou pelo portal."),
  expiresAt: z.string().nullable().describe("O vencimento do documento (AAAA-MM-DD), quando há."),
  createdAt: z.string(), updatedAt: z.string(),
  deletedAt: z.string().nullable().describe("Foi para a lixeira (o arquivo, ou a pasta dele)."),
});

// ── Chamados ───────────────────────────────────────────────────────────────

export const SITUACOES_DO_CHAMADO = [
  "AGUARDANDO_TRIAGEM", "ABERTO", "NA_FILA", "EM_ANDAMENTO", "AGUARDANDO_USUARIO", "AGUARDANDO_APROVACAO", "AGUARDANDO_REQUERENTE", "STANDBY",
  "EM_TESTE", "RESOLVIDO", "CANCELADO",
] as const;

export const consultaDeChamados = {
  ...consultaDaPaginacao,
  situacao: z.enum(SITUACOES_DO_CHAMADO).optional().describe("A situação, como ABERTO ou RESOLVIDO."),
  setor: z.string().max(40).optional().describe("O código do setor que atende (tech, por exemplo)."),
};

export const saidaDoChamado = z.object({
  id: z.string(), number: z.number(), title: z.string(),
  status: z.enum(SITUACOES_DO_CHAMADO), priority: z.enum(["BAIXA", "MEDIA", "ALTA", "URGENTE"]),
  category: z.object({ id: z.string(), name: z.string() }),
  requesterSector: z.string(), handlingSector: z.string(), approvalStatus: z.string(),
  createdAt: z.string(), updatedAt: z.string(), closedAt: z.string().nullable(), finalizedAt: z.string().nullable(),
});
export const saidaDoChamadoDetalhado = saidaDoChamado.extend({ description: z.string() });
