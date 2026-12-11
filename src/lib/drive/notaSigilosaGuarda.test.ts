import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

// A guarda da nota sigilosa (11/12/2026, MIG-1120 passo C).
//
// A nota (o nome original do arquivo, com a senha) não pode sair na listagem,
// na busca, no zip, no portal, na API nem em exportação. Em vez de conferir
// tela por tela, a guarda olha o código:
// 1. as colunas da nota só aparecem em src/lib/drive/notaSigilosaServidor.ts;
// 2. toda consulta ao DriveFile escolhe as colunas com `select` — sem ele, o
//    Prisma traria a linha inteira, nota cifrada inclusive.
// Quem precisar de uma consulta nova ao DriveFile escreve o `select`; quem
// precisar da nota passa pelo notaSigilosaServidor, que audita.

const RAIZ = join(__dirname, "..", "..", "..");
const SRC = join(RAIZ, "src");

/**
 * Os únicos arquivos que podem citar as colunas da nota: o servidor da nota e a
 * troca da chave dos segredos (src/lib/seguranca/recifrar.ts), que regrava o
 * cifrado com a chave nova sem abrir para ninguém e só imprime contagens.
 */
const PODEM_CITAR_A_NOTA = new Set(["src/lib/drive/notaSigilosaServidor.ts", "src/lib/seguranca/recifrar.ts"]);

function arquivosDoCodigo(pasta: string): string[] {
  const achados: string[] = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) {
      if (nome === "generated" || nome === "node_modules") continue;
      achados.push(...arquivosDoCodigo(caminho));
    } else if (/\.(ts|tsx|mjs|js)$/.test(nome) && !/\.test\.(ts|tsx)$/.test(nome)) {
      achados.push(caminho);
    }
  }
  return achados;
}

const rel = (f: string) => relative(RAIZ, f).split(sep).join("/");
const codigo = [...arquivosDoCodigo(SRC), ...arquivosDoCodigo(join(RAIZ, "scripts"))].map((f) => ({ arquivo: rel(f), texto: readFileSync(f, "utf8") }));

/** O texto dos argumentos de uma chamada, do "(" até o ")" que fecha. */
function argumentosDe(texto: string, abre: number): string {
  let nivel = 0;
  for (let i = abre; i < texto.length; i++) {
    if (texto[i] === "(") nivel++;
    else if (texto[i] === ")" && --nivel === 0) return texto.slice(abre + 1, i);
  }
  return texto.slice(abre + 1);
}

describe("a nota sigilosa não vaza do DriveFile", () => {
  it("as colunas da nota só aparecem no notaSigilosaServidor", () => {
    const fora = codigo.filter((c) => /sigilosaCifrada|sigilosaEm\b/.test(c.texto) && !PODEM_CITAR_A_NOTA.has(c.arquivo)).map((c) => c.arquivo);
    expect(fora).toEqual([]);
  });

  it("toda leitura e escrita do DriveFile escolhe as colunas com select (sem include)", () => {
    const CHAMADA = /\.driveFile\.(findMany|findFirst|findUnique|findFirstOrThrow|findUniqueOrThrow|create|update|upsert|delete)\(/g;
    const semSelect: string[] = [];
    let total = 0;
    for (const { arquivo, texto } of codigo) {
      for (const m of texto.matchAll(CHAMADA)) {
        total++;
        const args = argumentosDe(texto, m.index! + m[0].length - 1);
        if (!/\bselect\s*:/.test(args) || /\binclude\s*:/.test(args)) {
          semSelect.push(`${arquivo}: ${m[1]}(${args.replace(/\s+/g, " ").slice(0, 80)}…)`);
        }
      }
    }
    // A varredura acha as consultas (listagem, busca, zip, portal, API, lixeira…).
    expect(total).toBeGreaterThan(15);
    expect(semSelect).toEqual([]);
  });

  it("a busca de texto (SQL cru) não procura nem lê a nota", () => {
    const comSql = codigo.filter((c) => /drive_files/.test(c.texto));
    expect(comSql.length).toBeGreaterThan(0);
    for (const c of comSql) expect(c.texto).not.toMatch(/drive_files[^;`]*\*|SELECT\s+\*\s+FROM\s+drive_files/i);
  });
});
