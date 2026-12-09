import { describe, expect, it } from "vitest";
import { lerDataDoScript, lerJsonDoBackupManual, lerOndeGuardou, ehResultadoInformavel } from "./manual";

// O .json que o backup-manual.ps1 grava ao lado do .sql.gz (09/12/2026, FUN-1296).

const AGORA = new Date("2026-12-09T15:00:00-03:00");
const SHA = "3f9c0d1e".repeat(8);

/** Como o ConvertTo-Json do PowerShell 5.1 grava: UTF-8 com BOM e espaços depois dos dois-pontos. */
function doScript(campos: Record<string, unknown>) {
  return "\uFEFF" + JSON.stringify({ arquivo: "connect41_2026-12-09_0852.sql.gz", sha256: SHA, mysql: "9.7.0", ultima_migration: "20261208060000_x", contagens_producao: { companies: 412, users: 96 }, feito_em: "2026-12-09T08:52:10", ...campos }, null, 4).replaceAll('":', '":  ');
}

describe("o .json do backup manual", () => {
  it("o .json novo: resultado, tamanho, contagens e a hora do notebook lida como a de Brasília", () => {
    const r = lerJsonDoBackupManual(doScript({ resultado: "BACKUP OK", tamanho_bytes: 432_013_312 }), AGORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados).toMatchObject({ arquivo: "connect41_2026-12-09_0852.sql.gz", sha256: SHA, tamanho: 432_013_312, resultado: "ok", mysqlVersao: "9.7.0", contagens: { companies: 412, users: 96 } });
    expect(r.dados.feitoEm.toISOString()).toBe(new Date("2026-12-09T08:52:10-03:00").toISOString());
  });

  it("o .json de antes de 09/12/2026, sem resultado: desconhecido (a tela pede para escolher)", () => {
    const r = lerJsonDoBackupManual(doScript({}), AGORA);
    expect(r.ok && r.dados.resultado).toBe("desconhecido");
    expect(r.ok && r.dados.tamanho).toBeNull();
  });

  it.each([
    ["FALHOU", "falhou"],
    ["SEM RESTAURACAO", "sem_restauracao"],
    ["INCOMPLETO", "incompleto"],
  ])("resultado %s", (texto, esperado) => {
    const r = lerJsonDoBackupManual(doScript({ resultado: texto }), AGORA);
    expect(r.ok && r.dados.resultado).toBe(esperado);
  });

  it("só o nome do arquivo, sem a pasta do notebook; SHA-256 em minúsculas", () => {
    const r = lerJsonDoBackupManual(doScript({ arquivo: "C:\\Users\\x\\Backups\\connect41.sql.gz", sha256: SHA.toUpperCase() }), AGORA);
    expect(r.ok && r.dados.arquivo).toBe("connect41.sql.gz");
    expect(r.ok && r.dados.sha256).toBe(SHA);
  });

  it.each([
    ["não é JSON", "isto não é json"],
    ["é uma lista", "[]"],
    ["sem arquivo", doScript({ arquivo: "" })],
    ["SHA-256 curto", doScript({ sha256: "abc" })],
    ["SHA-256 com letra fora do hexadecimal", doScript({ sha256: "g".repeat(64) })],
    ["sem data", doScript({ feito_em: undefined })],
    ["data torta", doScript({ feito_em: "09/12/2026 08:52" })],
    ["data no futuro", doScript({ feito_em: "2026-12-12T08:52:10" })],
    ["data de antes do script", doScript({ feito_em: "2025-06-01T08:52:10" })],
    ["resultado inventado", doScript({ resultado: "QUASE OK" })],
    ["tamanho negativo", doScript({ tamanho_bytes: -1 })],
    ["grande demais", "x".repeat(70 * 1024)],
  ])("recusa: %s", (_, texto) => {
    const r = lerJsonDoBackupManual(texto, AGORA);
    expect(r.ok).toBe(false);
  });

  it("contagens: só número inteiro e nome limpo, no máximo 50", () => {
    const muitas = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`t${i}`, i]));
    const r = lerJsonDoBackupManual(doScript({ contagens_producao: { ...muitas, ruim: "12", negativa: -3 } }), AGORA);
    expect(r.ok && Object.keys(r.dados.contagens)).toHaveLength(50);
  });
});

describe("a data do script", () => {
  it("sem fuso é Brasília; com Z ou fuso, como veio; com frações de segundo", () => {
    expect(lerDataDoScript("2026-12-09T08:52:10")?.toISOString()).toBe("2026-12-09T11:52:10.000Z");
    expect(lerDataDoScript("2026-12-09T08:52:10Z")?.toISOString()).toBe("2026-12-09T08:52:10.000Z");
    expect(lerDataDoScript("2026-12-09T08:52:10.1234567-02:00")?.toISOString()).toBe("2026-12-09T10:52:10.000Z");
    for (const ruim of ["2026-12-09 08:52:10", "2026-12-09T08:52", "2026-13-09T08:52:10+0300", "aaaa-bb-ccTdd:ee:ff"]) expect(lerDataDoScript(ruim), ruim).toBeNull();
  });
});

describe("os campos da janela", () => {
  it("onde guardou: descrição de 3 a 300 letras", () => {
    expect(lerOndeGuardou("  Drive da empresa  ")).toBe("Drive da empresa");
    expect(lerOndeGuardou("ab")).toBeNull();
    expect(lerOndeGuardou(12)).toBeNull();
    expect(lerOndeGuardou("x".repeat(400))).toHaveLength(300);
  });

  it("o resultado que a pessoa escolhe só entre os três do script", () => {
    expect(ehResultadoInformavel("ok")).toBe(true);
    expect(ehResultadoInformavel("incompleto")).toBe(false);
    expect(ehResultadoInformavel("desconhecido")).toBe(false);
  });
});
