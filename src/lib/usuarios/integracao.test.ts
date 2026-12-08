import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyPassword } from "@/lib/auth/password";
import { EMAIL_DA_INTEGRACAO, NOME_DA_INTEGRACAO, SEM_SENHA, nomeDaIntegracaoComChave } from "./integracao";

// O usuário técnico "Integração" (08/12/2026, FUN-1217): um por escritório,
// sem entrar, fora das listas de pessoas.

const db = vi.hoisted(() => ({ user: { findFirst: vi.fn(), create: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));

const { garantirUsuarioDaIntegracao } = await import("./integracaoServidor");

const repetido = () => Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("o técnico do escritório", () => {
  it("nasce uma vez: a segunda chamada acha o que existe", async () => {
    db.user.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "integ-a" });
    db.user.create.mockResolvedValue({ id: "integ-a" });
    expect(await garantirUsuarioDaIntegracao("esc-a")).toEqual({ id: "integ-a" });
    expect(await garantirUsuarioDaIntegracao("esc-a")).toEqual({ id: "integ-a" });
    expect(db.user.create).toHaveBeenCalledTimes(1);
    expect(db.user.create.mock.calls[0][0].data).toEqual({
      tenantId: "esc-a", name: NOME_DA_INTEGRACAO, email: EMAIL_DA_INTEGRACAO, passwordHash: SEM_SENHA, role: "SECTOR_ADMIN", active: false, technical: true,
    });
  });

  it("duas chamadas ao mesmo tempo: a que perde lê o técnico que a outra criou", async () => {
    db.user.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "integ-a" });
    db.user.create.mockRejectedValue(repetido());
    expect(await garantirUsuarioDaIntegracao("esc-a")).toEqual({ id: "integ-a" });
  });

  it("isolamento: o técnico é procurado e criado só no escritório pedido", async () => {
    db.user.findFirst.mockResolvedValue(null);
    db.user.create.mockResolvedValue({ id: "integ-b" });
    await garantirUsuarioDaIntegracao("esc-b");
    for (const [a] of db.user.findFirst.mock.calls) expect(a.where).toEqual({ tenantId: "esc-b", technical: true });
    expect(db.user.create.mock.calls[0][0].data.tenantId).toBe("esc-b");
  });

  it("não entra: nenhuma senha confere com o hash dele", async () => {
    expect(await verifyPassword("", SEM_SENHA)).toBe(false);
    expect(await verifyPassword(SEM_SENHA, SEM_SENHA)).toBe(false);
  });

  it("na Auditoria, com o nome da chave", () => {
    expect(nomeDaIntegracaoComChave("Integração", "ERP do escritório")).toBe("Integração (chave ERP do escritório)");
    expect(nomeDaIntegracaoComChave("Integração", null)).toBe("Integração");
  });
});

// ── Guarda: o técnico não aparece nas listas de pessoas ─────────────────────
//
// Ele é gravado inativo: a lista que lê só as contas ativas já o deixa de fora
// (responsável, menção, aprovador, avisos do setor, contagem do plano). A que
// lê também as inativas precisa de `technical: false`; a que procura por id
// (o nome de quem agiu) pode achá-lo, e é o certo. Lista nova de usuários que
// não se encaixa em nenhum dos três entra aqui com o motivo.

const RAIZ = join(process.cwd(), "src");
const FORA_DA_REGRA: Record<string, string> = {
  "app/(app)/admin/usuarios/actions.ts": "a desativação em massa reaproveita o `where` com `technical: false`",
  "app/(app)/admin/workspaces/[id]/page.tsx": "só os Super Admins de outros escritórios",
  "app/(app)/transferencias/page.tsx": "só quem é responsável em alguma transferência",
  "app/(app)/transferencias/[id]/page.tsx": "os nomes da atividade; o \"@\" filtra as ativas",
  "components/admin/permissoes/AbaDoSuperAdmin.tsx": "só os Super Admins",
  "lib/chamados/consultas.ts": "a busca por nome de quem abriu: o chamado da Integração aparece",
  "lib/demonstracao/bpo/gravar.ts": "a equipe fictícia, por e-mail",
  "lib/demonstracao/bpo/limpeza.ts": "a equipe fictícia, por e-mail",
  "lib/meuDia/blocosDaEquipe.ts": "o `where` montado antes já tem `active: true`",
};

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "generated" ? [] : arquivos(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

/** O texto da chamada, do `(` ao `)` que fecha. */
function chamada(texto: string, inicio: number): string {
  let nivel = 0;
  for (let i = inicio; i < texto.length; i++) {
    if (texto[i] === "(") nivel++;
    else if (texto[i] === ")" && --nivel === 0) return texto.slice(inicio, i + 1);
  }
  return texto.slice(inicio);
}

describe("o técnico fora das listas de pessoas", () => {
  it("toda lista de usuários lê só as ativas, tira o técnico ou procura por id", () => {
    const soltas: string[] = [];
    for (const arquivo of arquivos(RAIZ)) {
      const nome = relative(RAIZ, arquivo).split(sep).join("/");
      const texto = readFileSync(arquivo, "utf8");
      for (const m of texto.matchAll(/\.user\.(findMany|count|groupBy)\(/g)) {
        const corpo = chamada(texto, m.index + m[0].length - 1);
        if (/active: true|technical: false|id: \{ in\b/.test(corpo)) continue;
        if (FORA_DA_REGRA[nome]) continue;
        soltas.push(`${nome}: ${corpo.slice(0, 120).replace(/\s+/g, " ")}`);
      }
    }
    expect(soltas).toEqual([]);
  }, 60_000);

  it("Usuários, Permissões e a conta da ficha tiram o técnico", () => {
    for (const nome of ["app/(app)/admin/usuarios/page.tsx", "components/admin/permissoes/AbaDasPessoas.tsx", "components/pessoas/AcessoDaPessoa.tsx"]) {
      expect(readFileSync(join(RAIZ, nome), "utf8"), nome).toContain("technical: false");
    }
  });
});
