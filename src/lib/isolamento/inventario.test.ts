import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { montarInventario, type InventarioConferido } from "./inventario";
import { CASOS_EXPLICITOS, RODADA_DO_SUPER_ADMIN } from "./casos";

// O inventário da bateria de isolamento entre escritórios (TES-1028). Roda no CI
// comum, sem banco: rota, Server Action ou página com [id] nova que não esteja no
// `inventario.json` faz este teste falhar, para a bateria (bateria.test.ts, que
// percorre o inventário com o escritório A pedindo o registro do B) não envelhecer.
//
// Entrou rota ou action nova? Rode
//   ATUALIZAR_ISOLAMENTO=1 npx vitest run src/lib/isolamento/inventario.test.ts
// (PowerShell: $env:ATUALIZAR_ISOLAMENTO=1; npx vitest run src/lib/isolamento/inventario.test.ts)
// e confira no diff do inventario.json: a entrada nova nasce "generico" (a bateria
// monta a chamada pelos nomes dos parâmetros e campos). Se ela recebe o id de um
// jeito que o genérico não alcança, escreva o caso em casos.ts; se não lida com
// registro de escritório nenhum, troque por "isento: <motivo>". Se o genérico já
// a cobre e o id do outro não chega ao banco por um motivo conhecido (a empresa é
// conferida na lista da sessão, em memória), "revisado: <motivo>" (TES-1117).

const RAIZ = path.resolve(__dirname, "..", "..", "..");
const ARQUIVO = path.join(__dirname, "inventario.json");

/** O inventario.json, lido direto (sem conferir antes se existe): ausente vale vazio. */
function lerConferido(): InventarioConferido {
  try {
    return JSON.parse(readFileSync(ARQUIVO, "utf8")) as InventarioConferido;
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw erro;
  }
}

describe("inventário da bateria de isolamento", () => {
  const atual = montarInventario(RAIZ);
  let conferido = lerConferido();

  if (process.env.ATUALIZAR_ISOLAMENTO === "1") {
    const novo: InventarioConferido = {};
    for (const e of atual) {
      const antes = conferido[e.chave];
      novo[e.chave] = CASOS_EXPLICITOS[e.chave] ? "explicito" : antes && antes !== "explicito" ? antes : "generico";
    }
    writeFileSync(ARQUIVO, JSON.stringify(novo, null, 2) + "\n");
    conferido = novo;
  }

  it("acha as rotas, as Server Actions e as páginas com [id]", () => {
    const por = (t: string) => atual.filter((e) => e.tipo === t).length;
    expect(por("rota")).toBeGreaterThan(200);
    expect(por("action")).toBeGreaterThan(500);
    expect(por("pagina")).toBeGreaterThan(80);
  });

  it("toda entrada do código está no inventario.json (e nada sobra lá)", () => {
    const chaves = new Set(atual.map((e) => e.chave));
    const novas = [...chaves].filter((c) => !(c in conferido));
    const sumiram = Object.keys(conferido).filter((c) => !chaves.has(c));
    const msg = [
      novas.length ? `Sem caso na bateria de isolamento (${novas.length}):\n  ${novas.join("\n  ")}` : "",
      sumiram.length ? `No inventario.json, mas não existem mais (${sumiram.length}):\n  ${sumiram.join("\n  ")}` : "",
      "Rode ATUALIZAR_ISOLAMENTO=1 npx vitest run src/lib/isolamento/inventario.test.ts e confira o diff.",
    ].filter(Boolean).join("\n");
    expect(novas.length + sumiram.length, msg).toBe(0);
  });

  it("caso explícito só para entrada que existe, e marcado como tal", () => {
    for (const chave of Object.keys(CASOS_EXPLICITOS)) {
      expect(chave in conferido, `casos.ts cita ${chave}, que não está no inventário`).toBe(true);
      expect(conferido[chave], chave).toBe("explicito");
    }
  });

  it("a rodada do Super Admin só cita entrada que existe e que roda na bateria (TES-1117)", () => {
    for (const chave of RODADA_DO_SUPER_ADMIN) {
      expect(chave in conferido, `RODADA_DO_SUPER_ADMIN cita ${chave}, que não está no inventário`).toBe(true);
      expect(conferido[chave]?.startsWith("isento:"), `${chave} está isenta: não roda na bateria`).toBe(false);
    }
  });

  it("isenção sempre com o motivo", () => {
    for (const [chave, c] of Object.entries(conferido)) {
      expect(["generico", "explicito"].includes(c) || /^(isento|revisado): .{8,}/.test(c), `${chave}: "${c}"`).toBe(true);
    }
  });
});
