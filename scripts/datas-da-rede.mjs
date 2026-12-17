#!/usr/bin/env node
// Manda ao Connect a data de modificação dos arquivos que a carga da pasta de
// rede já enviou (17/12/2026, MEL-1418). Não lê a rede nem reenvia arquivo: as
// datas estão nos arquivos de estado do robô (`…-estado.json`). Pode repetir.
//
// Uso, na pasta do Connect: node scripts/datas-da-rede.mjs [--config=.local/pasta-de-rede.json] [--pasta=.local]

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const arg = (n, p) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? p;
const config = JSON.parse(readFileSync(arg("config", ".local/pasta-de-rede.json"), "utf8"));
const raiz = arg("pasta", ".local");
const estados = readdirSync(raiz, { recursive: true }).map(String).filter((f) => f.endsWith("-estado.json"));
if (estados.length === 0) throw new Error(`Nenhum arquivo de estado (…-estado.json) em ${raiz}.`);

const datas = new Map();
for (const f of estados) {
  const { arquivos = {} } = JSON.parse(readFileSync(join(raiz, f), "utf8"));
  for (const a of Object.values(arquivos)) {
    const mtime = Math.floor(Number(String(a.marca ?? "").split(":")[1]));
    if (a.enviado && a.sha256 && mtime > 0) datas.set(a.sha256, Math.min(datas.get(a.sha256) ?? Infinity, mtime));
  }
}
console.log(`${estados.length} arquivos de estado, ${datas.size} datas.`);

const lista = [...datas];
const LOTE = 5000;
let gravadas = 0;
for (let i = 0; i < lista.length; i += LOTE) {
  const r = await fetch(`${config.baseUrl.replace(/\/$/, "")}/api/ops/watchers/${encodeURIComponent(config.slug)}/arquivos/datas`, {
    method: "POST",
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
    body: JSON.stringify({ datas: lista.slice(i, i + LOTE) }),
    signal: AbortSignal.timeout(120_000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`O Connect recusou: ${d.error || `HTTP ${r.status}`}. Rode de novo: ele recomeça sem duplicar nada.`);
  gravadas += d.gravadas;
  console.log(`${Math.min(i + LOTE, lista.length)} de ${lista.length} · ${gravadas} arquivos com a data certa`);
}
console.log("Pronto.");
