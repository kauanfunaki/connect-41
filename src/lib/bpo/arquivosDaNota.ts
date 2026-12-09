// O PDF e o XML de cada nota das Notas emitidas (09/12/2026, MEL-1293, retorno
// do BPO no CHA-21). Regra pura; quem busca é `arquivosDaNotaServidor.ts`, e
// a rota é /api/notas-emitidas/[id]?formato=pdf|xml.
//
// ─── De onde vem cada arquivo ────────────────────────────────────────────────
//
// A nota é uma linha do acervo do Fiscal (`fiscal_documents`), e o arquivo sai
// de um destes lugares, nesta ordem:
//
// 1. **O motor do SPED** — a nota que o SPED tem com o XML guardado
//    (`spedTipo` + `spedIdentificador`, `renderizavel`): o PDF pela rota de PDF
//    do motor e o XML pela de XML em lote, como o Documentos fiscais e a API
//    v1 já fazem. Não gasta chamada do Omie.
// 2. **O Omie** — a NF-e/NFC-e lida do Omie (`omieIdNF`, o `compl.nIdNF` do
//    `ListarNF`): `produtos/dfedocs` › `ObterNfe` com `nIdNfe`, que devolve
//    `cXmlNfe` (o XML da nota) e `cPdf` (o link do DANFE). Documentação
//    pública conferida em 09/12/2026: https://app.omie.com.br/api/v1/produtos/dfedocs/
//    (também `ObterCTe`, `ObterCupom`, `ObterDanfeSimp` e `ObterPedVenda`;
//    nenhum método de NFS-e).
// 3. **O link da NFS-e emitida pelo Connect** (`omie_emissoes.nfseUrl`, o
//    `danfe` do `StatusOS`): só o PDF. O Omie não tem rota de XML de NFS-e —
//    `servicos/nfse` › `ListarNFSEs` não traz link nem XML (conferido na
//    mesma data em https://app.omie.com.br/api/v1/servicos/nfse/).
//
// Sem nenhum deles, a opção aparece desabilitada, com o motivo.
//
// ─── O link do Omie ──────────────────────────────────────────────────────────
//
// O `cPdf` é um link temporário. O servidor busca os bytes e devolve o arquivo
// (o "Baixar" baixa, com o nome da nota) só quando o link é https e de um
// endereço do Omie (`omie.com.br`); fora disso, a rota redireciona para ele,
// e o navegador abre o PDF — o Connect não busca endereço qualquer. O
// `cXmlNfe` costuma vir com o próprio XML; se vier link, vale a mesma regra. O
// Omie simulado do localhost responde com `data:` (PDF e XML de exemplo).

export const FORMATOS_DO_ARQUIVO = ["pdf", "xml"] as const;
export type FormatoDoArquivo = (typeof FORMATOS_DO_ARQUIVO)[number];

export function formatoDaUrl(v: string | null | undefined): FormatoDoArquivo | null {
  return (FORMATOS_DO_ARQUIVO as readonly string[]).includes(v ?? "") ? (v as FormatoDoArquivo) : null;
}

/** O que a regra precisa saber da nota. */
export type NotaParaArquivo = {
  tipo: string;
  numero: string;
  serie: string | null;
  chave: string | null;
  renderizavel: boolean;
  spedTipo: string | null;
  spedIdentificador: string | null;
  omieIdNF: string | null;
  /** O link da NFS-e emitida pelo Connect via Omie, quando foi assim. */
  nfseUrl: string | null;
};

export type FonteDoArquivo = "sped" | "omie_nfe" | "link_nfse";

const TIPOS_DO_MOTOR = new Set(["nfe", "cte", "nfse"]);

/** A nota que o motor do SPED tem com o XML guardado. */
export function temNoMotor(n: Pick<NotaParaArquivo, "renderizavel" | "spedTipo" | "spedIdentificador">): boolean {
  return n.renderizavel && !!n.spedTipo && TIPOS_DO_MOTOR.has(n.spedTipo) && !!n.spedIdentificador?.trim();
}

/** Texto não vazio só com 0–9, sem regex (o Semgrep barra regex em entrada do usuário). */
function soDigitos(texto: string): boolean {
  if (!texto) return false;
  for (const c of texto) if (c < "0" || c > "9") return false;
  return true;
}

const idDoOmie = (v: string | null) => {
  const id = (v ?? "").trim();
  return id.length <= 20 && soDigitos(id);
};
const ehNfe = (tipo: string) => tipo === "NFE" || tipo === "NFCE";

/** De onde sai o arquivo da nota, ou nulo quando não há de onde. */
export function fonteDoArquivo(n: NotaParaArquivo, formato: FormatoDoArquivo): FonteDoArquivo | null {
  if (temNoMotor(n)) return "sped";
  if (ehNfe(n.tipo) && idDoOmie(n.omieIdNF)) return "omie_nfe";
  if (formato === "pdf" && n.tipo === "NFSE" && n.nfseUrl && n.nfseUrl.trim().toLowerCase().startsWith("https://")) return "link_nfse";
  return null;
}

/** Por que a nota não tem o arquivo — o texto da opção desabilitada. */
export function motivoSemArquivo(n: NotaParaArquivo, formato: FormatoDoArquivo): string {
  if (n.tipo === "NFSE") {
    return formato === "xml"
      ? "O Omie não entrega o XML da NFS-e, e o SPED não tem esta nota com o XML."
      : "Sem o PDF desta NFS-e: ela não foi emitida pelo Connect e o SPED não a tem com o XML.";
  }
  return "Nem o SPED nem o Omie têm o arquivo desta nota.";
}

/** A linha de apoio da opção que baixa: de onde o arquivo vem. */
export const DE_ONDE_VEM: Record<FonteDoArquivo, string> = {
  sped: "Do acervo do SPED.",
  omie_nfe: "Do Omie da empresa.",
  link_nfse: "Do link da NFS-e no Omie.",
};

export type OpcaoDoArquivo = { disponivel: boolean; descricao: string };

/** As duas opções da linha: se há de onde baixar, com a origem, ou o motivo quando não há. */
export function arquivosDaNota(n: NotaParaArquivo): Record<FormatoDoArquivo, OpcaoDoArquivo> {
  const um = (f: FormatoDoArquivo): OpcaoDoArquivo => {
    const fonte = fonteDoArquivo(n, f);
    return fonte ? { disponivel: true, descricao: DE_ONDE_VEM[fonte] } : { disponivel: false, descricao: motivoSemArquivo(n, f) };
  };
  return { pdf: um("pdf"), xml: um("xml") };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** O que o `ObterNfe` devolveu: o XML (ou o link dele) e o link do PDF. */
export function lerObterNfe(corpo: unknown): { xml: string | null; pdf: string | null } {
  const o = obj(corpo);
  return { xml: texto(o.cXmlNfe) || null, pdf: texto(o.cPdf) || null };
}

export type ConteudoDoCampo = { tipo: "bytes"; bytes: Uint8Array } | { tipo: "link"; url: string };

function deBase64(b64: string): Uint8Array | null {
  const limpo = b64.replace(/\s+/g, "");
  if (!limpo || !/^[A-Za-z0-9+/]+=*$/.test(limpo)) return null;
  return new Uint8Array(Buffer.from(limpo, "base64"));
}

/**
 * O campo do Omie vira arquivo: o próprio XML (texto que começa com `<`), um
 * `data:` em base64, o base64 puro de um PDF (`JVBER`, "%PDF") ou de um XML
 * (`PD94`, "<?x"), ou um link https. O resto é nulo — melhor "sem arquivo" que
 * entregar o que não se sabe o que é.
 */
export function conteudoDoCampo(valor: string | null): ConteudoDoCampo | null {
  const v = (valor ?? "").trim();
  if (!v) return null;
  if (v.startsWith("<")) return { tipo: "bytes", bytes: new TextEncoder().encode(v) };
  const data = /^data:[\w.+/-]*(?:;[\w=.-]+)*;base64,([\s\S]*)$/i.exec(v);
  if (data) {
    const bytes = deBase64(data[1]!);
    return bytes && bytes.length > 0 ? { tipo: "bytes", bytes } : null;
  }
  if (/^https:\/\//i.test(v)) return { tipo: "link", url: v };
  if (/^(JVBER|PD94)/.test(v)) {
    const bytes = deBase64(v);
    return bytes && bytes.length > 0 ? { tipo: "bytes", bytes } : null;
  }
  return null;
}

/** O link que o servidor busca (https de um endereço do Omie); o resto vira redirecionamento. */
export function linkDoOmie(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return u.protocol === "https:" && !u.username && !u.password && (host === "omie.com.br" || host.endsWith(".omie.com.br"));
  } catch {
    return false;
  }
}

const SIGLA: Record<string, string> = { NFE: "nfe", NFCE: "nfce", NFSE: "nfse" };

/** O nome do arquivo baixado: a chave de acesso, quando há; senão tipo, número e série. */
export function nomeDoArquivo(n: Pick<NotaParaArquivo, "tipo" | "numero" | "serie" | "chave">, formato: FormatoDoArquivo): string {
  const base = n.chave && n.chave.length === 44 && soDigitos(n.chave) ? `${SIGLA[n.tipo] ?? "nota"}-${n.chave}` : `${SIGLA[n.tipo] ?? "nota"}-${n.numero}${n.serie ? `-${n.serie}` : ""}`;
  return `${base.replace(/[^0-9A-Za-z._-]/g, "_").slice(0, 100)}.${formato}`;
}

export const TIPO_DO_CONTEUDO: Record<FormatoDoArquivo, string> = { pdf: "application/pdf", xml: "application/xml; charset=utf-8" };
