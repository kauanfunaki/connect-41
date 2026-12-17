#!/usr/bin/env node
// O robô da pasta de rede (21/10/2026): lê a pasta de rede dos clientes no
// escritório e manda para os Arquivos do Connect o que é novo ou mudou.
//
//   <raiz>/<CNPJ> - <nome>/<pasta do modelo>/<subpastas…>/<arquivo>
//
// Roda numa máquina do escritório que enxerga a rede. Não apaga, não move e não
// renomeia nada na rede: só lê. Cada volta (a cada 5 minutos, por padrão):
// - manda o heartbeat da automação, como o scripts/ops-heartbeat.mjs;
// - percorre as pastas das empresas (as da lista `empresas`, se houver);
// - só manda arquivo que ficou parado (mesmo tamanho e data) desde a volta
//   anterior: arquivo ainda sendo copiado espera a próxima;
// - lembra, no estado local, o que já foi (caminho + SHA-256). O servidor
//   também confere: reenviar não duplica.
// Recusa do Connect (pasta fora do modelo, empresa fora do piloto, tipo não
// aceito) fica no estado e no Ops Center e só é tentada de novo quando o
// arquivo muda. Falha de rede ou do servidor tenta de novo na volta seguinte.
//
// Uso: node scripts/pasta-de-rede.mjs --config=.local/pasta-de-rede.json [--previa | --once | --watch | --status | --stop]
// Roteiro completo em docs/PASTA-DE-REDE.md.
//
// MODO CARGA (MIG-1120, passo E; "modo": "carga" na configuração). Para as
// pastas de cliente que não seguem o modelo (a Contabilidade):
// - a empresa vem do vínculo de nome dos Honorários (MIG-622), perguntado ao
//   Connect, além do CNPJ no começo do nome;
// - cada arquivo passa pelo de-para e pelo filtro de src/lib/drive/cargaDaRede.mjs
//   (Societário, Contrato com a 41, Documentos dos sócios, DP, Débitos e
//   parcelamentos, Contábil, Certidões; do Fiscal só RELATÓRIOS e DARF; nunca
//   certificado, programa, vídeo, backup);
// - "prioridades" e "empresas" na configuração escolhem o lote;
// - --previa só lê a rede: no terminal saem só contagens, e o relatório com os
//   nomes vai para um arquivo local ao lado do estado, fora do git;
// - nome com senha: o servidor separa (nota sigilosa); aqui ele nunca vai para
//   o log nem para o estado.
// "extras" leva pastas fora da raiz para uma empresa e uma raiz da carga (a DOCS
// BLD para a matriz do grupo, em "BPO"): [{ "origem": "<caminho>", "pastaDaEmpresa":
// "<nome da pasta do cliente, como na raiz>", "destino": "BPO" }].
// "pastasDoEscritorio" leva pastas do escritório (sem empresa) para as Pastas do
// escritório do Connect (12/12/2026): [{ "origem": "<caminho>", "destino": "<nome
// da pasta no Connect>", "setores": ["contabil"] }]. A pasta criada é da
// Controladoria e dos setores da lista; o caminho abaixo da origem é espelhado,
// com o mesmo filtro de tipo e tamanho, sem o de-para de cliente.
//
// Recusa por tamanho (12/12/2026): a cada volta o robô lê o limite do Connect
// (GET na rota dos arquivos) e tenta de novo, uma vez, o que foi recusado com
// outro limite — o de 10 MB de antes do bucket. O mesmo vale para a recusa por
// formato, quando a lista de formatos do Connect muda (16/12/2026; `tentarDeNovo`).

import { createHash } from "node:crypto";
import { access, mkdir, open, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import {
  decidirArquivoDoCliente,
  decidirArquivoDoEscritorio,
  nomeTemSenha,
  pastaDaRaizSemCliente,
  resumirPrevia,
  tentarDeNovo,
} from "../src/lib/drive/cargaDaRede.mjs";

const args = new Set(process.argv.slice(2).map((a) => a.split("=")[0]));
const value = (name, fallback = null) => {
  const hit = process.argv.find((arg) => arg.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : fallback;
};
const configPath = resolve(value("--config", process.env.PASTA_DE_REDE_CONFIG || ".local/pasta-de-rede.json"));
const statePath = resolve(value("--state", process.env.PASTA_DE_REDE_STATE || configPath.replace(/\.json$/, "") + "-estado.json"));
const lockPath = `${statePath}.lock`;
const previaPath = statePath.replace(/-estado\.json$/, "") + "-previa.json";
const stopPath = `${statePath}.stop`;
const MB = 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...m) => console.log(`[pasta-de-rede] ${new Date().toISOString()}`, ...m);

// As mesmas regras de src/lib/drive/pastaDeRede.ts.
function cnpjDaPastaDaEmpresa(nome) {
  const m = /^\s*(\d{2}\.?\d{3}\.?\d{3}[/ ]?\d{4}-?\d{2})(?!\d)/.exec(nome);
  if (!m) return null;
  const d = m[1].replace(/\D/g, "");
  return d.length === 14 ? d : null;
}
function arquivoIgnorado(nome) {
  const n = nome.toLowerCase();
  return n.startsWith("~$") || n.startsWith("._") || n.startsWith(".~") || ["thumbs.db", "desktop.ini", ".ds_store"].includes(n) || /\.(tmp|temp|part|crdownload|partial|lnk)$/.test(n);
}

async function loadConfig() {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  for (const k of ["baseUrl", "slug", "token", "raiz"]) if (!config[k]) throw new Error(`Configuração incompleta: falta "${k}".`);
  if (!/^https?:\/\//i.test(config.baseUrl)) throw new Error("baseUrl deve ser HTTP(S).");
  const empresas = Array.isArray(config.empresas) ? config.empresas.map((c) => String(c).replace(/\D/g, "")).filter((c) => c.length === 14) : null;
  return {
    ...config,
    baseUrl: config.baseUrl.replace(/\/$/, ""),
    raiz: resolve(config.raiz),
    empresas: empresas?.length ? new Set(empresas) : null,
    intervaloMs: Math.max(60_000, Number(config.intervaloMs) || 5 * 60_000),
    modo: config.modo === "carga" ? "carga" : "cnpj",
    prioridades: Array.isArray(config.prioridades) && config.prioridades.length ? new Set(config.prioridades.map(Number)) : new Set([1, 2, 3]),
    pastasDeEmpresa: Array.isArray(config.pastasDeEmpresa) && config.pastasDeEmpresa.length ? new Set(config.pastasDeEmpresa.map(String)) : null,
    extras: Array.isArray(config.extras) ? config.extras.filter((x) => x && x.origem && x.pastaDaEmpresa && x.destino) : [],
    pastasDoEscritorio: Array.isArray(config.pastasDoEscritorio)
      ? config.pastasDoEscritorio
          .filter((x) => x && x.origem && String(x.destino ?? "").trim())
          .map((x) => ({
            origem: String(x.origem),
            destino: String(x.destino).trim(),
            setores: (Array.isArray(x.setores) ? x.setores : String(x.setores ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean),
          }))
      : [],
    timeoutMs: Number(config.timeoutMs) || 60_000,
    // O limite por arquivo do Connect (11/12/2026, MIG-1120 passo D): 100 MB com
    // os Arquivos no bucket R2, 10 MB no disco. O robô não sabe qual vale lá; o
    // Connect recusa o que passar do dele (413), e a recusa fica no estado.
    tamanhoMaximo: (Number(config.tamanhoMaximoMb) || 100) * MB,
  };
}

async function readState() {
  try {
    const s = JSON.parse(await readFile(statePath, "utf8"));
    return { arquivos: {}, vistos: {}, ...s };
  } catch {
    return { arquivos: {}, vistos: {} };
  }
}
async function saveState(state) {
  await mkdir(dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp`;
  await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  // Troca de uma vez: o robô que cai no meio não deixa o estado pela metade.
  await rename(tmp, statePath);
}

async function* percorrer(dir) {
  let itens;
  try {
    itens = await readdir(dir, { withFileTypes: true });
  } catch (e) {
    log(`não consegui ler ${dir}: ${e.code || e.message}`);
    return;
  }
  for (const item of itens) {
    const caminho = join(dir, item.name);
    if (item.isDirectory()) yield* percorrer(caminho);
    else if (item.isFile()) yield caminho;
  }
}

async function sha256DoArquivo(caminho) {
  return createHash("sha256").update(await readFile(caminho)).digest("hex");
}

async function heartbeat(config) {
  try {
    const r = await fetch(`${config.baseUrl}/api/ops/watchers/${encodeURIComponent(config.slug)}/heartbeat`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) log(`heartbeat HTTP ${r.status}`);
  } catch (e) {
    log(`heartbeat falhou: ${e.message}`);
  }
}

/**
 * O limite por arquivo e a versão da lista de formatos do Connect agora (GET na
 * rota dos arquivos). Cada um é `null` quando o Connect é anterior a ele
 * (12/12 e 16/12/2026) ou não respondeu.
 */
async function regrasDoServidor(config) {
  const semResposta = { limiteDoServidor: null, formatosDoServidor: null };
  try {
    const r = await fetch(`${config.baseUrl}/api/ops/watchers/${encodeURIComponent(config.slug)}/arquivos`, {
      headers: { authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) return semResposta;
    const dados = await r.json().catch(() => ({}));
    return {
      limiteDoServidor: Number(dados.limiteBytes) > 0 ? Number(dados.limiteBytes) : null,
      formatosDoServidor: typeof dados.formatos === "string" && dados.formatos ? dados.formatos : null,
    };
  } catch {
    return semResposta;
  }
}

/** "ok" | "duplicado" | { recusado: string } | { falha: string } */
async function enviar(config, { cnpj, empresaId, escritorio, caminho, absoluto, sha256 }) {
  let conteudo;
  try {
    conteudo = await readFile(absoluto);
  } catch (e) {
    return { falha: e.code || e.message };
  }
  const corpo = new FormData();
  corpo.set("cnpj", cnpj ?? "");
  if (empresaId) corpo.set("empresaId", empresaId);
  // As pastas do escritório: sem empresa, com os setores da pasta criada.
  if (escritorio) {
    corpo.set("escopo", "escritorio");
    corpo.set("setores", escritorio.setores.join(","));
  }
  corpo.set("caminho", caminho);
  corpo.set("sha256", sha256);
  // A "Data de modificação" da lista dos Arquivos (17/12/2026, MEL-1418).
  const data = await stat(absoluto).catch(() => null);
  if (data) corpo.set("modificadoEm", String(Math.floor(data.mtimeMs)));
  corpo.set("arquivo", new Blob([conteudo]), basename(absoluto));
  try {
    const r = await fetch(`${config.baseUrl}/api/ops/watchers/${encodeURIComponent(config.slug)}/arquivos`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}` },
      body: corpo,
      // O arquivo grande leva mais tempo: pelo menos 1 segundo a cada 128 KB.
      signal: AbortSignal.timeout(Math.max(config.timeoutMs, Math.ceil(corpo.get("arquivo").size / (128 * 1024)) * 1000)),
    });
    const dados = await r.json().catch(() => ({}));
    if (r.ok) return dados.duplicado ? "duplicado" : "ok";
    const erro = String(dados.error || `HTTP ${r.status}`).slice(0, 300);
    // 401 (chave) e 409 (em curso) e 5xx tentam de novo; o resto é recusa do conteúdo.
    if (r.status === 401 || r.status === 409 || r.status === 429 || r.status >= 500) return { falha: erro };
    return { recusado: erro };
  } catch (e) {
    return { falha: e.message };
  }
}

async function volta(config) {
  await heartbeat(config);
  const limites = { limiteDoRobo: config.tamanhoMaximo, ...(await regrasDoServidor(config)) };
  const state = await readState();
  const vistosAgora = {};
  const contagem = { enviados: 0, duplicados: 0, recusados: 0, falhas: 0, esperando: 0 };

  let empresas;
  try {
    empresas = await readdir(config.raiz, { withFileTypes: true });
  } catch (e) {
    throw new Error(`não consegui abrir a raiz ${config.raiz}: ${e.code || e.message}`);
  }
  for (const pasta of empresas) {
    if (!pasta.isDirectory()) continue;
    const cnpj = cnpjDaPastaDaEmpresa(pasta.name);
    if (!cnpj || (config.empresas && !config.empresas.has(cnpj))) continue;
    const base = join(config.raiz, pasta.name);
    for await (const absoluto of percorrer(base)) {
      const nome = basename(absoluto);
      if (arquivoIgnorado(nome)) continue;
      const caminho = relative(base, absoluto).split(sep).join("/");
      const chave = `${cnpj}/${caminho}`;
      let info;
      try {
        info = await stat(absoluto);
      } catch {
        continue;
      }
      if (info.size > config.tamanhoMaximo) {
        if (state.arquivos[chave]?.marca !== `${info.size}:${info.mtimeMs}`) {
          state.arquivos[chave] = { marca: `${info.size}:${info.mtimeMs}`, recusado: `Arquivo acima do limite de ${Math.floor(config.tamanhoMaximo / MB)} MB.`, limite: config.tamanhoMaximo, em: new Date().toISOString() };
          contagem.recusados++;
        }
        continue;
      }
      const marca = `${info.size}:${info.mtimeMs}`;
      vistosAgora[chave] = marca;
      // A recusa pelo tamanho vale para o limite daquela vez: com o limite novo
      // (100 MB com o bucket, 11/12/2026), o arquivo que ficou de fora vai de novo.
      const ja = tentarDeNovo(state.arquivos[chave], limites) ? undefined : state.arquivos[chave];
      if (ja?.marca === marca && (ja.enviado || ja.recusado)) continue;
      // Parado desde a volta anterior? Senão pode estar sendo copiado.
      if (state.vistos[chave] !== marca) {
        contagem.esperando++;
        continue;
      }
      let sha256;
      try {
        sha256 = await sha256DoArquivo(absoluto);
      } catch (e) {
        contagem.falhas++;
        log(`não consegui abrir, tento na próxima volta: ${chave} — ${e.code || e.message}`);
        continue;
      }
      if (ja?.sha256 === sha256 && (ja.enviado || ja.recusado)) {
        state.arquivos[chave] = { ...ja, marca };
        continue;
      }
      const r = await enviar(config, { cnpj, caminho, absoluto, sha256 });
      const em = new Date().toISOString();
      if (r === "ok" || r === "duplicado") {
        state.arquivos[chave] = { marca, sha256, enviado: em };
        contagem[r === "ok" ? "enviados" : "duplicados"]++;
        if (r === "ok") log(`enviado: ${chave}`);
      } else if (r.recusado) {
        state.arquivos[chave] = { marca, sha256, recusado: r.recusado, limite: config.tamanhoMaximo, formatos: limites.formatosDoServidor, em };
        contagem.recusados++;
        log(`recusado: ${chave} — ${r.recusado}`);
      } else {
        contagem.falhas++;
        log(`falhou, tento na próxima volta: ${chave} — ${r.falha}`);
      }
      await saveState({ ...state, vistos: { ...state.vistos, ...vistosAgora } });
    }
  }
  state.vistos = vistosAgora;
  state.ultimaVolta = { em: new Date().toISOString(), ...contagem };
  await saveState(state);
  log(`volta: ${JSON.stringify(contagem)}`);
  return contagem;
}

// ─── Modo carga (MIG-1120, passo E) ──────────────────────────────────────────

/** O caminho para o log e o estado: com senha no nome do arquivo, o nome sai. */
function caminhoParaLog(caminho) {
  const partes = caminho.split("/");
  if (nomeTemSenha(partes.at(-1))) partes[partes.length - 1] = "[nome com senha]";
  return partes.join("/");
}
function chaveDoEstado(empresa, caminho) {
  const c = `${empresa}/${caminho}`;
  return nomeTemSenha(basename(caminho)) ? `${empresa}/#${createHash("sha256").update(c).digest("hex").slice(0, 32)}` : c;
}

/** Pergunta ao Connect a empresa de cada pasta (vínculo de nome ou CNPJ). */
async function empresasDasPastas(config, nomes) {
  const mapa = new Map();
  for (let i = 0; i < nomes.length; i += 500) {
    const r = await fetch(`${config.baseUrl}/api/ops/watchers/${encodeURIComponent(config.slug)}/arquivos/empresas`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
      body: JSON.stringify({ pastas: nomes.slice(i, i + 500) }),
      signal: AbortSignal.timeout(60_000),
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`não consegui perguntar as empresas: ${dados.error || `HTTP ${r.status}`}`);
    for (const e of dados.empresas ?? []) mapa.set(e.pasta, e);
  }
  return mapa;
}

/**
 * Cada arquivo que a carga olharia: { empresa (pasta), absoluto, partes, info }.
 * As pastas da raiz e os extras; nada é aberto aqui, só listado.
 */
async function* arquivosDaCarga(config) {
  const raizes = await readdir(config.raiz, { withFileTypes: true });
  for (const pasta of raizes) {
    if (!pasta.isDirectory() || pastaDaRaizSemCliente(pasta.name)) continue;
    if (config.pastasDeEmpresa && !config.pastasDeEmpresa.has(pasta.name)) continue;
    const base = join(config.raiz, pasta.name);
    for await (const absoluto of percorrer(base)) {
      yield { empresa: pasta.name, absoluto, partes: relative(base, absoluto).split(sep), extra: null };
    }
  }
  for (const x of config.extras) {
    if (config.pastasDeEmpresa && !config.pastasDeEmpresa.has(x.pastaDaEmpresa)) continue;
    const base = resolve(x.origem);
    for await (const absoluto of percorrer(base)) {
      yield { empresa: x.pastaDaEmpresa, absoluto, partes: [x.destino, basename(base), ...relative(base, absoluto).split(sep)], extra: x };
    }
  }
}

/** A decisão de um arquivo: os extras já vêm com o destino; os outros passam pelo de-para. */
function decidir(item, tamanho, limite) {
  if (!item.extra) return decidirArquivoDoCliente({ partes: item.partes, tamanho, limite });
  const d = decidirArquivoDoCliente({ partes: ["SOCIETARIO", ...item.partes.slice(1)], tamanho, limite });
  return d.entra ? { ...d, pastas: item.partes.slice(0, -1), prioridade: 2 } : d;
}

/**
 * Cada arquivo das pastas do escritório (12/12/2026): { pasta (a da
 * configuração), absoluto, partes abaixo da origem }. Só listado, nada aberto.
 */
async function* arquivosDoEscritorio(config) {
  for (const pasta of config.pastasDoEscritorio) {
    const base = resolve(pasta.origem);
    for await (const absoluto of percorrer(base)) {
      yield { pasta, absoluto, partes: relative(base, absoluto).split(sep) };
    }
  }
}

/** A chave do estado das pastas do escritório: à parte das pastas de cliente. */
const ESTADO_DO_ESCRITORIO = "#escritorio";

async function previa(config) {
  const limite = config.tamanhoMaximo;
  const itens = [];
  const empresasVistas = new Set();
  const acimaDoLimite = [];
  for await (const item of arquivosDaCarga(config)) {
    let info;
    try {
      info = await stat(item.absoluto);
    } catch {
      continue;
    }
    const decisao = decidir(item, info.size, limite);
    if (decisao.entra && !config.prioridades.has(decisao.prioridade)) continue;
    empresasVistas.add(item.empresa);
    if (!decisao.entra && decisao.motivo?.startsWith("acima de")) acimaDoLimite.push({ empresa: item.empresa, caminho: caminhoParaLog(item.partes.join("/")), bytes: info.size });
    itens.push({ empresa: item.empresa, decisao, tamanho: info.size });
  }
  // As pastas do escritório contam à parte: não têm empresa nem prioridade.
  const doEscritorio = [];
  for await (const item of arquivosDoEscritorio(config)) {
    let info;
    try {
      info = await stat(item.absoluto);
    } catch {
      continue;
    }
    const decisao = decidirArquivoDoEscritorio({ destino: item.pasta.destino, partes: item.partes, tamanho: info.size, limite });
    if (!decisao.entra && decisao.motivo?.startsWith("acima de")) acimaDoLimite.push({ pastaDoEscritorio: item.pasta.destino, caminho: caminhoParaLog(item.partes.join("/")), bytes: info.size });
    doEscritorio.push({ empresa: item.pasta.destino, decisao, tamanho: info.size });
  }
  const empresas = await empresasDasPastas(config, [...empresasVistas]);
  const semEmpresa = [...empresasVistas].filter((n) => !empresas.get(n)?.empresaId);
  const desligadas = [...empresasVistas].filter((n) => empresas.get(n)?.empresaId && !empresas.get(n).ligada);
  const resumo = resumirPrevia(itens.map((i) => (empresas.get(i.empresa)?.empresaId ? i : { ...i, decisao: { entra: false, motivo: "pasta sem empresa no Connect (vínculo dos Honorários)" } })));
  const resumoDoEscritorio = resumirPrevia(doEscritorio);
  const relatorio = {
    em: new Date().toISOString(),
    raiz: config.raiz,
    prioridades: [...config.prioridades],
    ...resumo,
    empresas: resumo.empresas.map((e) => ({ ...e, empresaNoConnect: empresas.get(e.empresa)?.empresa ?? null, ligada: !!empresas.get(e.empresa)?.ligada })),
    pastasSemEmpresa: semEmpresa,
    empresasForaDoPiloto: desligadas.map((n) => ({ pasta: n, empresa: empresas.get(n).empresa })),
    pastasDoEscritorio: {
      entram: resumoDoEscritorio.entram,
      bytes: resumoDoEscritorio.bytes,
      comSenha: resumoDoEscritorio.comSenha,
      pastas: resumoDoEscritorio.empresas.map((e) => ({
        destino: e.empresa,
        setores: ["controladoria", ...(config.pastasDoEscritorio.find((p) => p.destino === e.empresa)?.setores ?? [])],
        arquivos: e.arquivos,
        bytes: e.bytes,
      })),
      fora: resumoDoEscritorio.fora,
    },
    acimaDoLimite,
  };
  await mkdir(dirname(previaPath), { recursive: true });
  await writeFile(previaPath, `${JSON.stringify(relatorio, null, 2)}\n`, { mode: 0o600 });
  const gb = (b) => (b / 1024 ** 3).toFixed(2).replace(".", ",");
  console.log(`Prévia: ${resumo.entram} arquivos (${gb(resumo.bytes)} GB) entram, de ${relatorio.empresas.length} empresas; ${resumo.comSenha} com senha no nome (viram nota sigilosa).`);
  console.log(`Ficam fora: ${resumo.fora.reduce((s, f) => s + f.arquivos, 0)} arquivos. Por motivo:`);
  for (const f of resumo.fora) console.log(`  ${String(f.arquivos).padStart(8)}  ${gb(f.bytes).padStart(7)} GB  ${f.motivo}`);
  console.log(`Pastas sem empresa no Connect: ${semEmpresa.length}. Empresas fora do piloto (ligar em Administração › Arquivos): ${desligadas.length}.`);
  if (config.pastasDoEscritorio.length) {
    const fora = resumoDoEscritorio.fora.reduce((s, f) => s + f.arquivos, 0);
    console.log(
      `Pastas do escritório: ${resumoDoEscritorio.entram} arquivos (${gb(resumoDoEscritorio.bytes)} GB) entram em ${relatorio.pastasDoEscritorio.pastas.length} pastas; ${resumoDoEscritorio.comSenha} com senha no nome; ${fora} ficam fora.`
    );
  }
  console.log(`Relatório com os nomes (só nesta máquina): ${previaPath}`);
  return relatorio;
}

/**
 * Manda um arquivo da carga, se for a vez dele (parado desde a volta
 * anterior, e novo ou mudado), e anota no estado o que deu.
 */
async function cargaDeUmArquivo(config, volta, { chave, absoluto, info, caminho, paraLog, destino }) {
  const { state, vistosAgora, contagem, limites } = volta;
  const marca = `${info.size}:${info.mtimeMs}`;
  vistosAgora[chave] = marca;
  // A recusa pelo tamanho com outro limite do Connect (10 MB antes do bucket) vai de novo.
  const ja = tentarDeNovo(state.arquivos[chave], limites) ? undefined : state.arquivos[chave];
  if (ja?.marca === marca && (ja.enviado || ja.recusado)) return;
  if (state.vistos[chave] !== marca) {
    contagem.esperando++;
    return;
  }
  let sha256;
  try {
    sha256 = await sha256DoArquivo(absoluto);
  } catch (e) {
    contagem.falhas++;
    log(`não consegui abrir, tento na próxima volta: ${paraLog} — ${e.code || e.message}`);
    return;
  }
  if (ja?.sha256 === sha256 && (ja.enviado || ja.recusado)) {
    state.arquivos[chave] = { ...ja, marca };
    return;
  }
  const r = await enviar(config, { ...destino, caminho, absoluto, sha256 });
  const em = new Date().toISOString();
  if (r === "ok" || r === "duplicado") {
    state.arquivos[chave] = { marca, sha256, enviado: em };
    contagem[r === "ok" ? "enviados" : "duplicados"]++;
    if (r === "ok") log(`enviado: ${paraLog}`);
  } else if (r.recusado) {
    state.arquivos[chave] = { marca, sha256, recusado: r.recusado, limite: config.tamanhoMaximo, formatos: limites.formatosDoServidor, em };
    contagem.recusados++;
    log(`recusado: ${paraLog} — ${r.recusado}`);
  } else {
    contagem.falhas++;
    log(`falhou, tento na próxima volta: ${paraLog} — ${r.falha}`);
  }
  await saveState({ ...state, vistos: { ...state.vistos, ...vistosAgora } });
}

async function voltaDaCarga(config) {
  await heartbeat(config);
  const volta = {
    state: await readState(),
    vistosAgora: {},
    contagem: { enviados: 0, duplicados: 0, recusados: 0, falhas: 0, esperando: 0, fora: 0 },
    limites: { limiteDoRobo: config.tamanhoMaximo, ...(await regrasDoServidor(config)) },
  };
  const { state, vistosAgora, contagem } = volta;
  const limite = config.tamanhoMaximo;
  const empresas = new Map();
  const nomesDaRaiz = (await readdir(config.raiz, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  const pedidas = [...new Set([...nomesDaRaiz.filter((n) => !pastaDaRaizSemCliente(n) && (!config.pastasDeEmpresa || config.pastasDeEmpresa.has(n))), ...config.extras.map((x) => x.pastaDaEmpresa)])];
  if (pedidas.length) for (const [k, v] of await empresasDasPastas(config, pedidas)) empresas.set(k, v);

  for await (const item of arquivosDaCarga(config)) {
    const empresa = empresas.get(item.empresa);
    if (!empresa?.empresaId || !empresa.ligada) continue;
    // Fora pelo caminho ou pelo tipo: nem pergunta o tamanho. São os XML do
    // Fiscal, centenas de milhares, e cada pergunta é uma ida à rede.
    const peloCaminho = decidir(item, 1, limite);
    if (!peloCaminho.entra) {
      if (!peloCaminho.ignorar) contagem.fora++;
      continue;
    }
    let info;
    try {
      info = await stat(item.absoluto);
    } catch {
      continue;
    }
    const decisao = decidir(item, info.size, limite);
    if (!decisao.entra) {
      if (!decisao.ignorar) contagem.fora++;
      continue;
    }
    if (!config.prioridades.has(decisao.prioridade)) continue;
    const caminho = [...decisao.pastas, decisao.arquivo].join("/");
    await cargaDeUmArquivo(config, volta, {
      chave: chaveDoEstado(item.empresa, caminho),
      absoluto: item.absoluto,
      info,
      caminho,
      paraLog: `${item.empresa}/${caminhoParaLog(caminho)}`,
      destino: { empresaId: empresa.empresaId },
    });
  }

  // As pastas do escritório (12/12/2026): sem empresa, com os setores da pasta.
  for await (const item of arquivosDoEscritorio(config)) {
    let info;
    try {
      info = await stat(item.absoluto);
    } catch {
      continue;
    }
    const decisao = decidirArquivoDoEscritorio({ destino: item.pasta.destino, partes: item.partes, tamanho: info.size, limite });
    if (!decisao.entra) {
      if (!decisao.ignorar) contagem.fora++;
      continue;
    }
    const caminho = [...decisao.pastas, decisao.arquivo].join("/");
    await cargaDeUmArquivo(config, volta, {
      chave: chaveDoEstado(ESTADO_DO_ESCRITORIO, caminho),
      absoluto: item.absoluto,
      info,
      caminho,
      paraLog: `escritório/${caminhoParaLog(caminho)}`,
      destino: { escritorio: { setores: item.pasta.setores } },
    });
  }

  state.vistos = vistosAgora;
  state.ultimaVolta = { em: new Date().toISOString(), ...contagem };
  await saveState(state);
  log(`volta da carga: ${JSON.stringify(contagem)}`);
  return contagem;
}

async function acquireLock() {
  await mkdir(dirname(lockPath), { recursive: true });
  try {
    return await open(lockPath, "wx");
  } catch {
    throw new Error("Já existe um robô rodando com esta configuração.");
  }
}

async function watch() {
  const lock = await acquireLock();
  const stop = async () => {
    await lock.close();
    await unlink(lockPath).catch(() => {});
    await unlink(stopPath).catch(() => {});
    log("parado");
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  const config = await loadConfig();
  log(`lendo ${config.raiz} a cada ${Math.round(config.intervaloMs / 1000)}s`);
  while (true) {
    try {
      await (config.modo === "carga" ? voltaDaCarga(config) : volta(config));
    } catch (e) {
      log(`volta falhou: ${e.message}`);
    }
    // Dorme em pedaços para atender o --stop sem esperar a volta inteira.
    for (let t = 0; t < config.intervaloMs; t += 5_000) {
      await sleep(5_000);
      try {
        await access(stopPath);
        return stop();
      } catch {}
    }
  }
}

async function createConfig() {
  await mkdir(dirname(configPath), { recursive: true });
  try {
    await access(configPath);
    throw new Error(`Arquivo já existe: ${configPath}`);
  } catch (e) {
    if (e.message.startsWith("Arquivo já existe")) throw e;
  }
  const exemplo = {
    baseUrl: "https://connect.41contabil.com.br",
    slug: "pasta-de-rede",
    token: "ops_chave-gerada-no-ops-center",
    raiz: "\\\\servidor\\clientes",
    empresas: ["12.345.678/0001-90"],
    intervaloMs: 300000,
  };
  await writeFile(configPath, `${JSON.stringify(exemplo, null, 2)}\n`, { mode: 0o600 });
  console.log(`Configuração criada em ${configPath}. Preencha a chave e a raiz aqui, nunca no repositório.`);
}

async function status() {
  let rodando = false;
  try {
    await access(lockPath);
    rodando = true;
  } catch {}
  const s = await readState();
  const recusados = Object.entries(s.arquivos).filter(([, v]) => v.recusado).map(([k, v]) => ({ arquivo: k, motivo: v.recusado }));
  const enviados = Object.values(s.arquivos).filter((v) => v.enviado).length;
  console.log(JSON.stringify({ configPath, statePath, rodando, ultimaVolta: s.ultimaVolta ?? null, enviados, recusados }, null, 2));
}

try {
  if (args.has("--previa")) {
    const config = await loadConfig();
    if (config.modo !== "carga") throw new Error('A prévia é do modo carga: ponha "modo": "carga" na configuração.');
    await previa(config);
  } else if (args.has("--once")) {
    const config = await loadConfig();
    const c = await (config.modo === "carga" ? voltaDaCarga(config) : volta(config));
    process.exitCode = c.falhas ? 1 : 0;
  } else if (args.has("--watch") || args.has("--start")) await watch();
  else if (args.has("--status")) await status();
  else if (args.has("--stop")) {
    await mkdir(dirname(stopPath), { recursive: true });
    await writeFile(stopPath, `${new Date().toISOString()}\n`, { mode: 0o600 });
    console.log("Parada pedida; o robô encerra em até 5 segundos.");
  } else if (args.has("--config")) await createConfig();
  else console.log("Uso: --config[=arquivo] (cria) | --previa | --once | --watch | --status | --stop");
} catch (error) {
  console.error(`[pasta-de-rede] ${error.message}`);
  process.exitCode = 1;
}
