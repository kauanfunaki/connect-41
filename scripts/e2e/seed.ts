// Seed do banco de verificação (04/12/2026, Controle interno MEL-1044): dois
// escritórios fictícios, cada um com as contas de `e2e/perfis.json` e os dados
// de exemplo de `scripts/dados-de-exemplo/gerador.ts` (equipe, empresas, DP,
// Societário, Recrutamento, quadros, transferências, solicitações, Valora).
// Tudo inventado; os e-mails são @exemplo.invalido.
//
// Serve às capturas de tela do Playwright (`e2e/telas/`) e à bateria de
// isolamento entre escritórios (TES-1028): os ids de cada escritório saem em
// `e2e/.auth/seed.json`, para o teste do escritório A pedir o registro do B.
//
// Só roda num banco local chamado `connect41_verificacao`, vazio, com as
// tabelas já criadas pelo schema (ver docs/VERIFICACAO-VISUAL.md):
//
//   E2E_SENHA=<senha de teste> DATABASE_URL=mysql://…@127.0.0.1:3307/connect41_verificacao \
//     e2e/node_modules/.bin/tsx scripts/e2e/seed.ts

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getPrisma } from "../../src/lib/prisma";
import { hashPassword } from "../../src/lib/auth/password";
import { carregarDadosDeExemplo } from "../dados-de-exemplo/gerador";
import { MODULE_CATALOG } from "../../src/lib/module-catalog";

const BANCO = "connect41_verificacao";
const RAIZ = path.resolve(__dirname, "..", "..");

type Perfil = {
  perfil: string;
  escritorio: string;
  tipo: "equipe" | "portal";
  nome: string;
  email: string;
  papel?: "ADMIN" | "SECTOR_ADMIN" | "SECTOR_USER" | "READONLY";
  setores?: string[];
};
type Config = { escritorios: { slug: string; nome: string }[]; perfis: Perfil[] };

function conferirBanco(): void {
  const url = new URL(process.env.DATABASE_URL ?? "mysql://x@invalido/x");
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname.replace(/^\//, "") !== BANCO) {
    throw new Error(`Recusado: o seed de verificação só roda no banco local "${BANCO}".`);
  }
}

async function main() {
  conferirBanco();
  const senha = process.env.E2E_SENHA ?? "";
  if (senha.length < 12) throw new Error("Defina E2E_SENHA (12 caracteres ou mais) — a senha de teste das contas.");

  const config = JSON.parse(readFileSync(path.join(RAIZ, "e2e", "perfis.json"), "utf8")) as Config;
  const p = getPrisma();
  if (await p.tenant.findFirst({ where: { slug: { in: config.escritorios.map((e) => e.slug) } }, select: { id: true } })) {
    throw new Error("O banco de verificação já tem os escritórios de teste: recrie-o antes (o seed não duplica).");
  }
  const hash = await hashPassword(senha);
  const saida: Record<string, unknown> = { geradoEm: new Date().toISOString(), escritorios: {} as Record<string, unknown> };

  // 1. Os escritórios e as contas da equipe.
  const criados: { slug: string; nome: string; tenantId: string; usuarios: Record<string, string> }[] = [];
  for (const e of config.escritorios) {
    const tenant = await p.tenant.create({ data: { name: e.nome, slug: e.slug, plan: "enterprise", active: true }, select: { id: true } });
    const usuarios: Record<string, string> = {};
    for (const perfil of config.perfis.filter((x) => x.escritorio === e.slug && x.tipo === "equipe")) {
      const u = await p.user.create({
        data: {
          tenantId: tenant.id,
          name: perfil.nome,
          email: perfil.email,
          passwordHash: hash,
          role: perfil.papel ?? "SECTOR_USER",
          active: true,
          sectors: { create: (perfil.setores ?? []).map((sectorCode) => ({ sectorCode })) },
        },
        select: { id: true },
      });
      usuarios[perfil.perfil] = u.id;
    }
    criados.push({ slug: e.slug, nome: e.nome, tenantId: tenant.id, usuarios });
  }

  // 2. Os modelos de processo do Societário (órgãos e roteiros), que o
  //    `seed-societario.ts` grava em todo escritório do banco: sem eles o
  //    gerador deixa os processos de fora.
  const tsx = path.join(RAIZ, "e2e", "node_modules", "tsx", "dist", "cli.mjs");
  const societario = spawnSync(process.execPath, [tsx, path.join(RAIZ, "scripts", "seed-societario.ts"), "--aplicar"], { cwd: RAIZ, env: process.env, encoding: "utf8" });
  if (societario.status !== 0) throw new Error(`seed-societario falhou: ${(societario.stderr || societario.stdout).slice(-500)}`);
  console.log("✓ modelos de processo do Societário");

  // 3. Os dados de exemplo, as contas do portal e os ids para os testes.
  for (const { slug, nome, tenantId, usuarios } of criados) {
    const e = { slug, nome };
    const tenant = { id: tenantId };
    // O gerador põe o administrador do escritório como autor (o primeiro ADMIN ativo).
    await carregarDadosDeExemplo(p, tenant.id, { reunioes: false, log: (m) => console.log(`  [${e.slug}] ${m}`) });

    const empresas = await p.company.findMany({ where: { tenantId: tenant.id }, orderBy: { createdAt: "asc" }, select: { id: true, number: true } });
    for (const perfil of config.perfis.filter((x) => x.escritorio === e.slug && x.tipo === "portal")) {
      const c = await p.portalUser.create({
        data: {
          tenantId: tenant.id,
          name: perfil.nome,
          email: perfil.email,
          passwordHash: hash,
          active: true,
          empresas: { create: [{ tenantId: tenant.id, companyId: empresas[0].id, incluiFiliais: true }] },
        },
        select: { id: true },
      });
      usuarios[perfil.perfil] = c.id;
    }

    (saida.escritorios as Record<string, unknown>)[e.slug] = {
      tenantId: tenant.id,
      usuarios,
      empresas: empresas.map((x) => ({ id: x.id, numero: x.number })),
      pessoa: (await p.person.findFirst({ where: { tenantId: tenant.id }, orderBy: { createdAt: "asc" }, select: { id: true, number: true } })) ?? null,
      quadro: (await p.pipeline.findFirst({ where: { tenantId: tenant.id }, orderBy: { createdAt: "asc" }, select: { id: true } })) ?? null,
      processo: (await p.process.findFirst({ where: { tenantId: tenant.id }, orderBy: { createdAt: "asc" }, select: { id: true, number: true } })) ?? null,
      vaga: (await p.vaga.findFirst({ where: { tenantId: tenant.id }, orderBy: { createdAt: "asc" }, select: { id: true } })) ?? null,
    };
    console.log(`✓ ${e.nome}: ${empresas.length} empresas, ${Object.keys(usuarios).length} contas`);
  }

  // 4. Só na 2ª rodada do pente fino (05/12/2026, MEL-1083): o catálogo inteiro
  //    ligado no escritório Beta. Na 1ª rodada, as telas de módulo desligado
  //    por padrão (DRE, NFS-e, Honorários, Contábil Core, DP 2, Chamados…)
  //    caíam no "Não deu para abrir". O Alfa, das 22 imagens de referência e da
  //    bateria de isolamento, não muda.
  if (process.env.E2E_PENTE_FINO === "1") {
    const beta = criados.find((c) => c.slug === "e2e-beta");
    if (beta) {
      for (const m of MODULE_CATALOG) {
        await p.tenantModule.upsert({
          where: { tenantId_moduleCode: { tenantId: beta.tenantId, moduleCode: m.code } },
          create: { tenantId: beta.tenantId, moduleCode: m.code, enabled: true },
          update: { enabled: true },
        });
      }
      saida.penteFino = { escritorio: "e2e-beta", modulosLigados: MODULE_CATALOG.length };
      console.log(`✓ pente fino: ${MODULE_CATALOG.length} módulos ligados no Beta`);
    }
  }

  const pasta = path.join(RAIZ, "e2e", ".auth");
  mkdirSync(pasta, { recursive: true });
  writeFileSync(path.join(pasta, "seed.json"), JSON.stringify(saida, null, 2));
  console.log(`✓ ids em e2e/.auth/seed.json`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
