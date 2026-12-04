import { mkdirSync } from "node:fs";
import { test as setup } from "@playwright/test";
import { entrar, PASTA_AUTH, perfis } from "./entrar";

// Uma sessão por perfil de `e2e/perfis.json`, antes das telas (projeto "login"
// do playwright.telas.config.ts).

mkdirSync(PASTA_AUTH, { recursive: true });

for (const p of perfis()) {
  setup(`entrar como ${p.perfil}`, async ({ page }) => {
    await entrar(page, p);
  });
}
