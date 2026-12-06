import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// O OpenAPI da /api/v1 (06/12/2026, FUN-1160) contra o código: toda rota de
// src/app/api/v1 está no documento, e o documento não lista rota que não
// existe. Os campos descritos são os que a rota aceita.

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));

import { OPERACOES, documentoOpenApi } from "./openapi";
import { CAMPOS_DO_ITEM, filtrosApiSchema, resumoApiSchema } from "@/lib/tech-interno/api";
import { entradaAtualizar, entradaCriar, entradaListar, entradaResumo } from "@/lib/tech-interno/contrato";

const RAIZ = path.resolve(__dirname, "../../app/api/v1");

function rotasDoCodigo(pasta = RAIZ, saida: string[] = []): string[] {
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = path.join(pasta, item.name);
    if (item.isDirectory()) rotasDoCodigo(caminho, saida);
    else if (item.name === "route.ts") {
      const rota = "/api/v1/" + path.relative(RAIZ, pasta).split(path.sep).map(s => s.replace(/^\[(.+)\]$/, "{$1}")).join("/");
      const fonte = readFileSync(caminho, "utf8");
      for (const m of fonte.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) saida.push(`${m[1].toLowerCase()} ${rota}`);
    }
  }
  return saida;
}

type Operacao = { parameters?: { name: string; in: string; description?: string; required: boolean }[]; security?: unknown; "x-connect-scope"?: string; responses: Record<string, { headers?: unknown }> };
const operacao = (doc: ReturnType<typeof documentoOpenApi>, caminho: string, metodo: string) => doc.paths[caminho][metodo] as Operacao;

describe("OpenAPI da /api/v1", () => {
  it("lista exatamente as rotas que existem em src/app/api/v1", () => {
    const doCodigo = rotasDoCodigo().sort();
    const doDocumento = OPERACOES.map(o => `${o.metodo} ${o.caminho}`).sort();
    expect(doCodigo.length).toBeGreaterThan(5);
    expect(doDocumento).toEqual(doCodigo);
  });

  it("cada operação tem operationId único, e as que pedem escopo dizem qual", () => {
    const ids = OPERACOES.map(o => o.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    const doc = documentoOpenApi("https://connect.example.test");
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers).toEqual([{ url: "https://connect.example.test" }]);
    expect(operacao(doc, "/api/v1/academia/ranking", "get")["x-connect-scope"]).toBe("academia:ler");
    expect(operacao(doc, "/api/v1/openapi.json", "get").security).toEqual([]);
    expect(operacao(doc, "/api/v1/eu", "get")["x-connect-scope"]).toBeUndefined();
  });

  it("o documento vira JSON, sem $schema solto e com toda resposta de sucesso trazendo o X-Request-Id", () => {
    const texto = JSON.stringify(documentoOpenApi("https://connect.example.test"));
    expect(texto).not.toContain('"$schema"');
    const doc = JSON.parse(texto) as { paths: Record<string, Record<string, Operacao>> };
    for (const [caminho, metodos] of Object.entries(doc.paths)) {
      for (const [metodo, op] of Object.entries(metodos)) {
        const sucesso = Object.entries(op.responses).find(([c]) => c.startsWith("2"));
        expect(sucesso?.[1].headers, `${metodo} ${caminho}`).toBeTruthy();
      }
    }
  });

  it("os campos descritos são os que a rota aceita", () => {
    expect(Object.keys(entradaCriar).sort()).toEqual([...CAMPOS_DO_ITEM].sort());
    expect(Object.keys(entradaAtualizar).sort()).toEqual([...CAMPOS_DO_ITEM, "version"].sort());
    expect(Object.keys(entradaListar).sort()).toEqual(Object.keys(filtrosApiSchema.shape).sort());
    expect(Object.keys(entradaResumo).sort()).toEqual(Object.keys(resumoApiSchema.shape).sort());
  });

  it("a consulta vira parâmetro de query com a descrição do campo", () => {
    const doc = documentoOpenApi("https://connect.example.test");
    const q = operacao(doc, "/api/v1/controle-interno", "get").parameters?.find(p => p.name === "q");
    expect(q).toMatchObject({ in: "query", required: false });
    expect(q?.description).toContain("Busca");
    expect(operacao(doc, "/api/v1/academia/ranking", "get").parameters?.find(p => p.name === "teste")?.required).toBe(true);
    expect(operacao(doc, "/api/v1/controle-interno/{id}", "get").parameters?.find(p => p.name === "id")).toMatchObject({ in: "path", required: true });
  });
});
