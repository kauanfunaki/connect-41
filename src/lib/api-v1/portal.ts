import { documentoOpenApi } from "./openapi";
import { CODIGOS_DE_ERRO } from "./erros";

// O conteúdo do portal /desenvolvedores (08/12/2026, fase 4 da API, FUN-1219,
// decisão A de documentação do FUN-1151): a referência sai do mesmo documento
// OpenAPI que o /api/v1/openapi.json serve — o portal não envelhece calado —, e
// o guia e as receitas moram aqui, perto do código. Sem banco.

type Parametro = { name: string; in: string; required: boolean; description?: string };
type OperacaoNoDocumento = { summary: string; description?: string; tags: string[]; security?: unknown[]; "x-connect-scope"?: string; parameters?: Parametro[] };

export type OperacaoNoPortal = {
  metodo: string; caminho: string; resumo: string; descricao: string | null; escopo: string | null;
  credencial: "chave" | "token" | "qualquer" | "publica";
  parametros: { nome: string; onde: "consulta" | "caminho" | "cabeçalho"; obrigatorio: boolean; descricao: string | null }[];
};
export type GrupoDoPortal = { tag: string; descricao: string; operacoes: OperacaoNoPortal[] };

const ONDE: Record<string, OperacaoNoPortal["parametros"][number]["onde"]> = { query: "consulta", path: "caminho", header: "cabeçalho" };

function credencialDe(op: OperacaoNoDocumento): OperacaoNoPortal["credencial"] {
  const s = JSON.stringify(op.security ?? null);
  if (op.security && op.security.length === 0) return "publica";
  if (s.includes("tokenPessoal") && s.includes("chaveDoEscritorio")) return "qualquer";
  if (s.includes("chaveDoEscritorio")) return "chave";
  return "token";
}

/** As rotas da API agrupadas como no OpenAPI, na ordem das tags. */
export function referenciaDoPortal(base: string): GrupoDoPortal[] {
  const doc = documentoOpenApi(base);
  const grupos: GrupoDoPortal[] = doc.tags.map((t) => ({ tag: t.name, descricao: t.description, operacoes: [] }));
  for (const [caminho, metodos] of Object.entries(doc.paths)) {
    for (const [metodo, bruto] of Object.entries(metodos)) {
      const op = bruto as OperacaoNoDocumento;
      const grupo = grupos.find((g) => g.tag === op.tags[0]);
      grupo?.operacoes.push({
        metodo: metodo.toUpperCase(), caminho, resumo: op.summary, descricao: op.description ?? null, escopo: op["x-connect-scope"] ?? null,
        credencial: credencialDe(op),
        parametros: (op.parameters ?? []).map((p) => ({ nome: p.name, onde: ONDE[p.in] ?? "consulta", obrigatorio: p.required, descricao: p.description ?? null })),
      });
    }
  }
  return grupos.filter((g) => g.operacoes.length);
}

/** Os códigos de erro com o status, para a tabela do portal. */
export const ERROS_DO_PORTAL = Object.entries(CODIGOS_DE_ERRO).map(([codigo, status]) => ({ codigo, status }));

/** O guia de primeiros passos do TI do cliente: sete passos até a primeira sincronização. */
export const PRIMEIROS_PASSOS = [
  "O administrador do escritório confere que o plano tem a API e abre Administração › Integrações › API.",
  "Cria a chave com um nome que diga onde ela vai morar (\"Power BI da controladoria\"), só os escopos necessários e a validade.",
  "Copia a chave na hora para o cofre de senhas ou para a credencial da ferramenta. Ela não aparece de novo.",
  "Testa com GET /api/v1/eu: a resposta diz o escritório, os escopos, os limites e quanto já usou hoje.",
  "Faz a carga inicial seguindo o next_cursor até ele vir nulo, e guarda a hora do começo da leitura.",
  "Sincroniza só o que mudou, com updated_since igual à hora guardada, ou cadastra um webhook e deixa o Connect avisar.",
  "Na escrita, manda um Idempotency-Key por pedido; ao pedir ajuda, cita o X-Request-Id da resposta.",
] as const;

/** As receitas, com o endereço do Connect e a chave (a do sandbox, quando há). */
export function receitas(base: string, chave: string) {
  return {
    curl: `curl -s "${base}/api/v1/empresas?limit=200" \\\n  -H "Authorization: Bearer ${chave}"`,
    n8n: [
      "Nó HTTP Request:",
      `  URL: ${base}/api/v1/empresas`,
      "  Authentication: Generic Credential Type › Header Auth",
      `    Name: Authorization   Value: Bearer ${chave}`,
      "  Query Parameters: limit = 200, updated_since = {{ $json.ultimaLeitura }}",
      "  Pagination: Response Contains Next URL ›",
      `    ${base}/api/v1/empresas?limit=200&cursor={{ $response.body.next_cursor }}`,
      "    Complete When: {{ !$response.body.next_cursor }}",
    ].join("\n"),
    powerBi: [
      "let",
      `    Base = "${base}/api/v1/empresas?limit=200",`,
      `    Ler = (url) => Json.Document(Web.Contents(url, [Headers = [Authorization = "Bearer ${chave}"]])),`,
      "    Paginas = List.Generate(",
      "        () => Ler(Base),",
      "        each _ <> null,",
      "        each if _[next_cursor] = null then null else Ler(Base & \"&cursor=\" & _[next_cursor]),",
      "        each _[data]),",
      "    Linhas = List.Combine(Paginas),",
      "    Tabela = Table.FromRecords(Linhas)",
      "in",
      "    Tabela",
    ].join("\n"),
    webhook: [
      "import { createHmac, timingSafeEqual } from \"node:crypto\";",
      "",
      "// segredo: o whsec_… do cadastro; assinatura: o cabeçalho Connect-Signature; corpo: o texto cru do POST.",
      "export function assinaturaValida(segredo, assinatura, corpo) {",
      "  const partes = Object.fromEntries(assinatura.split(\",\").map((p) => p.split(\"=\")));",
      "  if (Math.abs(Date.now() / 1000 - Number(partes.t)) > 300) return false;",
      "  const esperado = createHmac(\"sha256\", segredo).update(`${partes.t}.${corpo}`).digest();",
      "  const recebido = Buffer.from(partes.v1 ?? \"\", \"hex\");",
      "  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);",
      "}",
    ].join("\n"),
  };
}
