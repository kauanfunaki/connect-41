// A carga da pasta de rede para os Arquivos (MIG-1120, passo E) — regras puras.
//
// O robô (scripts/pasta-de-rede.mjs) lê as pastas de cliente da rede, que não
// seguem o modelo dos Arquivos, e decide, arquivo por arquivo, se entra e para
// onde vai. Este arquivo é .mjs para o robô importar sem build; os testes ficam
// em cargaDaRede.test.ts.
//
// Decisões do Kauan (06/12 e 11/12/2026, relatório do MIG-1120):
// - Societário e Cadastros → Societário, com as mesmas subpastas;
// - docs dos sócios → Societário › Documentos dos sócios (só o Societário);
// - IRPF, DIRF e DIRPF → Societário › IRPF (só o Societário);
// - contrato de prestação de serviços e distrato → "Contrato com a 41"
//   (Controladoria e Societário, pelo modelo);
// - RH e folha → Departamento Pessoal (só o DP, pelo modelo);
// - parcelamento e levantamento de débitos → "Débitos e parcelamentos"
//   (Societário e Fiscal, pelo modelo), com a pasta original dentro;
// - Contábil, ECD, ECF → Contábil, espelhando as subpastas (extratos inclusos);
// - Certidões → Certidões;
// - faturamento e planilha TAC → Contábil; protestos, anuências, matrículas,
//   procurações e filiais → Societário, com a pasta original dentro (16/12/2026);
// - pasta de MEIs: são de outras empresas, não entra na ficha desta (16/12/2026);
// - Fiscal: só RELATÓRIOS e DARF; o resto (XML, notas) já está no Connect;
// - nunca: certificado, executável, vídeo, temporário, PST/RAR/7Z, HTML/SVG;
// - sem corte por data; limite por arquivo de 100 MB (com os Arquivos no R2);
// - senha no nome: o arquivo entra com o nome limpo, e o nome original vai como
//   nota sigilosa da Controladoria (passo C). Aqui só se marca o caso.
//
// As origens das pastas do escritório e das cargas avulsas (DOCS BLD na matriz
// do grupo) não estão aqui: vêm da configuração local do robô, porque têm nome
// de cliente e caminho da rede, que não entram no repositório. Aqui fica só a
// regra do arquivo (`decidirArquivoDoEscritorio`).

/** Nome comparável: sem acento, sem caixa, com espaço simples e sem pontuação nas pontas. */
export function nomeComparavel(nome) {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tira o número de ordem que a rede põe na frente ("01 - Societário", "003_CONTÁBIL"). */
function semNumeroNaFrente(nome) {
  return nomeComparavel(nome).replace(/^\d{1,4}\s*/, "").trim();
}

export const PASTA = {
  societario: "Societário",
  contrato: "Contrato com a 41",
  docsSocios: "Documentos dos sócios",
  irpf: "IRPF",
  dp: "Departamento Pessoal",
  debitos: "Débitos e parcelamentos",
  contabil: "Contábil",
  fiscal: "Fiscal",
  certidoes: "Certidões",
};

/** Limite por arquivo da carga (decisão de 11/12/2026), com os Arquivos no R2. */
export const LIMITE_DA_CARGA = 100 * 1024 * 1024;

const EXTENSOES_BARRADAS = new Map([
  ...["pfx", "p12", "key", "pem", "cer", "crt", "der", "p7b"].map((e) => [e, "certificado digital"]),
  ...["exe", "dll", "msi", "bat", "cmd", "ps1", "vbs", "js", "jar", "com", "scr", "sys", "reg", "lnk", "app", "apk"].map((e) => [e, "programa ou script"]),
  ...["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "mp3", "wav"].map((e) => [e, "vídeo ou áudio"]),
  ...["pst", "ost", "rar", "7z", "iso", "bak", "sql", "db", "mdb", "accdb"].map((e) => [e, "backup ou base de sistema"]),
  ...["html", "htm", "svg", "xhtml", "mht"].map((e) => [e, "página da web"]),
]);

/** Arquivo de sistema ou cópia em curso, que nem conta como recusado. */
export function arquivoDeSistema(nome) {
  const n = String(nome ?? "").toLowerCase();
  return (
    n.startsWith("~$") ||
    n.startsWith("._") ||
    n.startsWith(".~") ||
    ["thumbs.db", "desktop.ini", ".ds_store"].includes(n) ||
    /\.(tmp|temp|part|crdownload|partial)$/.test(n)
  );
}

function extensao(nome) {
  const m = /\.([a-z0-9]{1,6})$/i.exec(String(nome ?? "").trim());
  return m ? m[1].toLowerCase() : "";
}

/** "senha", "pwd", "pass" como palavra no nome: o nome vira nota sigilosa. */
export function nomeTemSenha(nome) {
  return /(^|[^a-z])(senhas?|pwd|passw(or)?d?|pass)([^a-z]|$)/i.test(nomeComparavel(nome));
}

const RE = {
  societario: /^(societario|cadastros?)\b/,
  docsSocios: /^(docs?|dctos?|doctos?|documentos?)( dos?)? socios?\b/,
  irpf: /^(irpf|dirf|dirpf)\b/,
  contrato: /^(contratos?( de)?( prestacao)?|distratos?)\b/,
  dp: /^(rh|folhas?( de pagamento)?|departamento pessoal|dp)\b/,
  debitos: /^(parcelamentos?|levantamentos?( de)? debitos?|debitos?)\b/,
  contabil: /^(contabil|contabilidade|ecd|ecf|balancos?)\b/,
  certidoes: /^certidoes?\b/,
  contabilSolta: /^(faturamentos?|planilhas? tac)\b/,
  societarioSolta: /^((anuencias?|cartas? de anuencia)( de)?( protestos?)?|protestos?|matriculas?|procurac(ao|oes)|filia(l|is))\b/,
  fiscal: /^fiscal\b/,
  fiscalQueEntra: /^(relatorios?|darfs?)\b/,
  semDestino: /^(certificados?( digita(l|is))?|importacao questor|implantacao dominio)\b/,
  meis: /^meis?\b/,
  avaliar: /^(solicitacao|solicitacoes|devolucao|devolucoes|diversos)\b/,
};

/**
 * Para onde vai a pasta de 1º nível da pasta do cliente, e com que prioridade.
 * `null` = não tem destino (o motivo vem em `motivo`).
 * @param {string} primeira  o nome da pasta, como está na rede
 * @returns {{ destino: string[], manterNome: boolean, prioridade: 1|2|3 } | { destino: null, motivo: string }}
 */
export function destinoDaPrimeiraPasta(primeira) {
  const n = semNumeroNaFrente(primeira);
  if (RE.semDestino.test(n)) return { destino: null, motivo: "pasta de certificado ou de implantação de sistema" };
  if (RE.docsSocios.test(n)) return { destino: [PASTA.societario, PASTA.docsSocios], manterNome: false, prioridade: 1 };
  if (RE.irpf.test(n)) return { destino: [PASTA.societario, PASTA.irpf], manterNome: true, prioridade: 3 };
  if (RE.societario.test(n)) return { destino: [PASTA.societario], manterNome: false, prioridade: 1 };
  if (RE.contrato.test(n)) return { destino: [PASTA.contrato], manterNome: false, prioridade: 1 };
  if (RE.certidoes.test(n)) return { destino: [PASTA.certidoes], manterNome: false, prioridade: 1 };
  if (RE.dp.test(n)) return { destino: [PASTA.dp], manterNome: false, prioridade: 2 };
  if (RE.debitos.test(n)) return { destino: [PASTA.debitos], manterNome: true, prioridade: 2 };
  if (RE.contabil.test(n)) {
    const pastaDoContabil = n.startsWith("contabil");
    return { destino: [PASTA.contabil], manterNome: !pastaDoContabil, prioridade: 2 };
  }
  if (RE.fiscal.test(n)) return { destino: [PASTA.fiscal], manterNome: false, prioridade: 2 };
  if (RE.contabilSolta.test(n)) return { destino: [PASTA.contabil], manterNome: true, prioridade: 2 };
  if (RE.societarioSolta.test(n)) return { destino: [PASTA.societario], manterNome: true, prioridade: 1 };
  if (RE.meis.test(n)) return { destino: null, motivo: "documentos de MEIs: são de outras empresas, avaliar com a Controladoria" };
  if (RE.avaliar.test(n)) return { destino: null, motivo: "solicitação, devolução ou diversos: avaliar com o setor" };
  return { destino: null, motivo: "pasta fora do de-para" };
}

/**
 * Decide um arquivo da pasta de um cliente.
 * @param {{ partes: string[], tamanho: number, limite?: number }} entrada
 *   `partes`: o caminho a partir da pasta do cliente, com o arquivo no fim
 *   ("SOCIETÁRIO", "JUNTA", "contrato.pdf").
 * @returns {{ entra: true, pastas: string[], arquivo: string, prioridade: 1|2|3, temSenha: boolean }
 *         | { entra: false, motivo: string, ignorar?: boolean }}
 */
export function decidirArquivoDoCliente({ partes, tamanho, limite = LIMITE_DA_CARGA }) {
  const limpas = (partes ?? []).map((p) => String(p ?? "").trim()).filter(Boolean);
  const arquivo = limpas.at(-1) ?? "";
  if (!arquivo) return { entra: false, motivo: "caminho vazio" };
  if (arquivoDeSistema(arquivo)) return { entra: false, motivo: "arquivo temporário ou de sistema", ignorar: true };
  const barrada = EXTENSOES_BARRADAS.get(extensao(arquivo));
  if (barrada) return { entra: false, motivo: barrada };
  if (limpas.slice(0, -1).some((p) => RE.semDestino.test(semNumeroNaFrente(p)))) {
    return { entra: false, motivo: "pasta de certificado ou de implantação de sistema" };
  }
  if (limpas.length < 2) return { entra: false, motivo: "arquivo solto na pasta do cliente" };
  if (!(tamanho >= 0)) return { entra: false, motivo: "tamanho desconhecido" };
  if (tamanho === 0) return { entra: false, motivo: "arquivo vazio" };
  if (tamanho > limite) return { entra: false, motivo: `acima de ${Math.round(limite / 1024 / 1024)} MB` };

  const [primeira, ...resto] = limpas.slice(0, -1);
  const d = destinoDaPrimeiraPasta(primeira);
  if (!d.destino) return { entra: false, motivo: d.motivo };

  if (d.destino[0] === PASTA.fiscal) {
    const entra = resto.some((p) => RE.fiscalQueEntra.test(semNumeroNaFrente(p)));
    if (!entra) return { entra: false, motivo: "Fiscal: XML e notas já estão no Connect (só entram RELATÓRIOS e DARF)" };
  }

  const pastas = [...d.destino, ...(d.manterNome ? [primeira] : []), ...resto];
  return { entra: true, pastas, arquivo, prioridade: d.prioridade, temSenha: nomeTemSenha(arquivo) };
}

/**
 * A pasta de 1º nível da raiz da rede que nunca é cliente: ex-clientes,
 * baixadas, inativas, backups, pastas de sistema. Usada para não procurar
 * vínculo de empresa nelas.
 */
export function pastaDaRaizSemCliente(nome) {
  const n = semNumeroNaFrente(nome);
  return /\b(ex clientes?|ex funcionarios?|baixadas?|inativas?|bkp|backups?|certificados?)\b/.test(n);
}

/**
 * O resumo da prévia: conta por empresa e por pasta de destino o que entra, e
 * por motivo o que fica fora. Só números e nomes de pasta do Connect, nunca o
 * nome de um arquivo (o terminal e o Ops Center não recebem nome de arquivo).
 * @param {Array<{ empresa: string, decisao: ReturnType<typeof decidirArquivoDoCliente>, tamanho: number }>} itens
 */
export function resumirPrevia(itens) {
  const porEmpresa = new Map();
  const fora = new Map();
  let entram = 0, bytes = 0, comSenha = 0;
  for (const { empresa, decisao, tamanho } of itens) {
    if (decisao.entra) {
      entram++;
      bytes += tamanho;
      if (decisao.temSenha) comSenha++;
      const e = porEmpresa.get(empresa) ?? { arquivos: 0, bytes: 0, pastas: new Map() };
      e.arquivos++;
      e.bytes += tamanho;
      const raiz = decisao.pastas[0];
      e.pastas.set(raiz, (e.pastas.get(raiz) ?? 0) + 1);
      porEmpresa.set(empresa, e);
    } else if (!decisao.ignorar) {
      const f = fora.get(decisao.motivo) ?? { arquivos: 0, bytes: 0 };
      f.arquivos++;
      f.bytes += tamanho;
      fora.set(decisao.motivo, f);
    }
  }
  return {
    entram,
    bytes,
    comSenha,
    empresas: [...porEmpresa.entries()]
      .map(([empresa, e]) => ({ empresa, arquivos: e.arquivos, bytes: e.bytes, pastas: Object.fromEntries(e.pastas) }))
      .sort((a, b) => b.bytes - a.bytes),
    fora: [...fora.entries()].map(([motivo, f]) => ({ motivo, ...f })).sort((a, b) => b.arquivos - a.arquivos),
  };
}

// ─── Pastas do escritório (12/12/2026, MIG-1120, passo E) ────────────────────

/**
 * Decide um arquivo de uma pasta do escritório da rede ("TREINAMENTO",
 * "LICITAÇÕES"…), que vai para as Pastas do escritório do Connect. Mesmo
 * filtro de tipo e tamanho dos clientes, mas sem de-para: o caminho abaixo da
 * origem é espelhado dentro da pasta `destino`.
 * @param {{ destino: string, partes: string[], tamanho: number, limite?: number }} entrada
 *   `partes`: o caminho a partir da origem, com o arquivo no fim ("2026", "controle.xlsx").
 * @returns {{ entra: true, pastas: string[], arquivo: string, temSenha: boolean }
 *         | { entra: false, motivo: string, ignorar?: boolean }}
 */
export function decidirArquivoDoEscritorio({ destino, partes, tamanho, limite = LIMITE_DA_CARGA }) {
  const pasta = String(destino ?? "").trim();
  if (!pasta) return { entra: false, motivo: "pasta do escritório sem destino" };
  const limpas = (partes ?? []).map((p) => String(p ?? "").trim()).filter(Boolean);
  const arquivo = limpas.at(-1) ?? "";
  if (!arquivo) return { entra: false, motivo: "caminho vazio" };
  if (arquivoDeSistema(arquivo)) return { entra: false, motivo: "arquivo temporário ou de sistema", ignorar: true };
  const barrada = EXTENSOES_BARRADAS.get(extensao(arquivo));
  if (barrada) return { entra: false, motivo: barrada };
  if (!(tamanho >= 0)) return { entra: false, motivo: "tamanho desconhecido" };
  if (tamanho === 0) return { entra: false, motivo: "arquivo vazio" };
  if (tamanho > limite) return { entra: false, motivo: `acima de ${Math.round(limite / 1024 / 1024)} MB` };
  return { entra: true, pastas: [pasta, ...limpas.slice(0, -1)], arquivo, temSenha: nomeTemSenha(arquivo) };
}

// ─── Recusa por tamanho (12/12/2026) ─────────────────────────────────────────

const MB = 1024 * 1024;

/** O limite, em bytes, de uma recusa por tamanho ("Arquivo acima do limite de 10 MB."), ou `null`. */
export function limiteDaRecusa(texto) {
  const m = /acima do limite de (\d+) MB/i.exec(String(texto ?? ""));
  return m ? Number(m[1]) * MB : null;
}

/**
 * Tenta de novo um arquivo recusado por tamanho? Só quando o limite mudou
 * desde a recusa — senão a recusa vale, e o arquivo espera mudar.
 * - recusa do Connect (o registro tem `sha256`, o arquivo chegou a ir): vale
 *   o limite do servidor desta volta (`limiteDoServidor`, lido no GET da rota).
 *   Foi o caso do limite de 10 MB antes de os Arquivos irem para o bucket. Sem
 *   esse limite (Connect antigo), vale o do robô, como antes;
 * - recusa do próprio robô (sem `sha256`): o limite do robô mudou.
 * Como cada volta olha cada arquivo uma vez, é no máximo uma tentativa por volta.
 * @param {{ recusado?: string, sha256?: string, limite?: number } | undefined} registro
 * @param {{ limiteDoRobo: number, limiteDoServidor?: number | null }} limites
 */
export function tentarDeNovoPeloLimite(registro, { limiteDoRobo, limiteDoServidor = null }) {
  if (!registro?.recusado) return false;
  const daRecusa = limiteDaRecusa(registro.recusado);
  if (daRecusa === null) return false;
  if (registro.sha256 && limiteDoServidor) return daRecusa !== limiteDoServidor;
  return registro.limite !== limiteDoRobo;
}

// ─── Recusa por formato (16/12/2026) ─────────────────────────────────────────

/**
 * Tenta de novo um arquivo que o Connect recusou por formato? Só quando a
 * lista de formatos mudou desde a recusa: o Connect diz a versão dela no GET da
 * rota (`formatosDoServidor`), e a recusa guarda a versão daquela vez. Connect
 * antigo, que não diz a versão: a recusa vale.
 * @param {{ recusado?: string, sha256?: string, formatos?: string | null } | undefined} registro
 * @param {{ formatosDoServidor?: string | null }} servidor
 */
export function tentarDeNovoPeloFormato(registro, { formatosDoServidor = null }) {
  if (!registro?.recusado || !registro.sha256 || !formatosDoServidor) return false;
  if (!/formato não aceito/i.test(registro.recusado)) return false;
  return registro.formatos !== formatosDoServidor;
}

/**
 * A recusa guardada ainda vale nesta volta? Junta as duas regras acima.
 * @param {{ recusado?: string, sha256?: string, limite?: number, formatos?: string | null } | undefined} registro
 * @param {{ limiteDoRobo: number, limiteDoServidor?: number | null, formatosDoServidor?: string | null }} regras
 */
export function tentarDeNovo(registro, regras) {
  return tentarDeNovoPeloLimite(registro, regras) || tentarDeNovoPeloFormato(registro, regras);
}
