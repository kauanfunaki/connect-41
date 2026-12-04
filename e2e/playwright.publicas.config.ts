import { defineConfig, devices } from "@playwright/test";

// axe nas telas públicas (04/12/2026, MEL-1041): as mesmas do Lighthouse, sem
// login e sem banco. Roda no workflow `.github/workflows/lighthouse.yml`.
//
// Local (com o servidor já no ar):
//   cd e2e && BASE_URL=http://localhost:3100 npx playwright test -c playwright.publicas.config.ts

export default defineConfig({
  testDir: "./publicas",
  outputDir: "./resultados/publicas/saida",
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  // A primeira visita a cada tela num servidor recém-ligado é a mais lenta.
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { outputFolder: "./resultados/publicas/html", open: "never" }]],
  use: {
    baseURL: (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, ""),
    trace: "off",
  },
  projects: [
    { name: "celular", use: { ...devices["Pixel 7"] } },
    { name: "computador", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
  ],
});
