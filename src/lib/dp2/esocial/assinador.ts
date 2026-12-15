// O combinado entre o Connect (no navegador) e o Assinador do Connect, o
// programa do Windows que usa o certificado ligado no CertDigital (13/11/2026,
// funcionalidades 668 e 671). MEDIDA TEMPORÁRIA: sai quando a assinatura
// definitiva (CertificadoConnect ou certificado no servidor) entrar.
//
// O código do Assinador está em `ferramentas/assinador/`. Ele atende só em
// 127.0.0.1 e só aceita as origens do Connect (cabeçalho Origin).

export const ENDERECO_DO_ASSINADOR = "http://127.0.0.1:47141";

export type CertificadoNoWindows = {
  thumbprint: string;
  nome: string;
  /** CNPJ ou CPF do titular, só dígitos. */
  documento: string | null;
  validoAte: string;
  /** A chave abriu sem pedir nada: o certificado está ligado de verdade. */
  chaveAcessivel: boolean;
};

type Falha = { ok: false; erro: string };

export type StatusDoAssinador = { ok: true; versao: string; certificados: CertificadoNoWindows[] };
export type RespostaDaConsulta = { ok: true; certificado: string; cdResposta: number; descResposta: string; qtdeTotal: number | null; identificadores: { id: string; nrRec: string | null }[] } | Falha;
export type RespostaDoDownload = { ok: true; certificado: string; cdResposta: number; descResposta: string; xml: string } | Falha;

const SEM_ASSINADOR =
  "O Assinador do Connect não respondeu neste computador. Baixe o Assinador pelo botão abaixo e abra o arquivo: ele se instala e fica ativo neste computador.";

async function chamar<T>(caminho: string, corpo?: unknown, tempo = 4 * 60_000): Promise<T | Falha> {
  try {
    const r = await fetch(`${ENDERECO_DO_ASSINADOR}${caminho}`, {
      method: corpo === undefined ? "GET" : "POST",
      headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(tempo),
    });
    if (r.status === 403) return { ok: false, erro: "O Assinador recusou este endereço do Connect. Peça ao TI para conferir a configuração dele." };
    return (await r.json()) as T;
  } catch {
    return { ok: false, erro: SEM_ASSINADOR };
  }
}

export const statusDoAssinador = () => chamar<StatusDoAssinador>("/status", undefined, 3000);

export const consultarTrabalhador = (p: { cnpj: string; cpf: string; dtIni: string; dtFim: string; thumbprint: string }) =>
  chamar<RespostaDaConsulta>("/esocial/consultar-trabalhador", p);

export const baixarEventos = (p: { cnpj: string; ids: string[]; thumbprint: string }) => chamar<RespostaDoDownload>("/esocial/baixar", p);

export type OcorrenciaDoEsocial = { codigo: string | null; descricao: string | null; tipo: string | null; localizacao: string | null };
export type RespostaDoEnvioDoLote = { ok: true; certificado: string; ambiente: string; cdResposta: number; descResposta: string; protocolo: string | null; ocorrencias: OcorrenciaDoEsocial[] } | Falha;
export type RespostaDaConsultaDoLote =
  | { ok: true; certificado: string; cdResposta: number; descResposta: string; ocorrencias: OcorrenciaDoEsocial[]; eventos: { id: string; cdResposta: number; descResposta: string; nrRecibo: string | null; ocorrencias: OcorrenciaDoEsocial[] }[] }
  | Falha;

/** Assina e envia o lote (só produção restrita: o Assinador recusa outro ambiente). Funcionalidade-668. */
/** ambiente: "1" produção, "2" produção restrita (FUN-1353); o Assinador anterior ao 1.3.0 só conhece o 2. */
export const enviarLote = (p: { cnpj: string; grupo: string; ambiente: "1" | "2"; eventos: { id: string; xml: string }[]; thumbprint: string }) =>
  chamar<RespostaDoEnvioDoLote>("/esocial/enviar-lote", p);

/** O retorno do processamento do lote, pelo protocolo. */
export const consultarLote = (p: { cnpj: string; protocolo: string; ambiente: "1" | "2"; thumbprint: string }) => chamar<RespostaDaConsultaDoLote>("/esocial/consultar-lote", p);

/** O certificado que combina com a empresa (mesma raiz do CNPJ), se estiver ligado. */
export function certificadoDaEmpresa(certs: CertificadoNoWindows[], cnpj: string | null): CertificadoNoWindows | undefined {
  const doc = (cnpj ?? "").replace(/\D/g, "");
  // Empregador pessoa física (doméstico, funcionalidade-777): o e-CPF dele.
  if (doc.length === 11) return certs.find((c) => c.chaveAcessivel && c.documento === doc);
  const raiz = doc.slice(0, 8);
  return certs.find((c) => c.chaveAcessivel && raiz.length === 8 && c.documento?.length === 14 && c.documento.startsWith(raiz));
}

// ─── Consignado pela API da Dataprev (08/12/2026, funcionalidade-1105) ──────

export type RespostaDoConsignado = { ok: true; certificado: string; ambiente: "producao" | "homologacao"; semContratos: boolean; json: string } | Falha;

/**
 * Os contratos do consignado da competência ("AAAA-MM") na Dataprev, com o
 * certificado ligado (o e-CNPJ da empresa ou um com procuração dela). Só
 * leitura; o JSON vem como o arquivo do Emprega Brasil. `homologacao`: a
 * Dataprev devolve dados simulados, para testar sem dados reais.
 */
export const consultarConsignadosNaDataprev = (p: { cnpj: string; competencia: string; thumbprint: string; homologacao: boolean }) =>
  chamar<RespostaDoConsignado>("/consignado/consultar", p, 2 * 60_000);

/** Fora da produção (o Connect em 127.0.0.1 ou localhost), a consulta vai à homologação da Dataprev. */
export const dataprevEmHomologacao = (host: string) => host === "127.0.0.1" || host === "localhost" || host.endsWith(".localhost");
