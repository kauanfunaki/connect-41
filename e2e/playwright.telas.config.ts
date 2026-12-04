import { defineConfig, devices } from "@playwright/test";

// As telas principais com login, nas larguras 375, 768, 1366 e 1920 px
// (04/12/2026, MEL-1044). Pede o Connect no ar com o banco de verificação e o
// seed de `scripts/e2e/seed.ts`. Roda no workflow `.github/workflows/telas.yml`.
//
// As imagens de referência ficam em telas/__telas__/<plataforma>/ e só as de
// Linux vão para o git: elas nascem no runner (o Windows desenha fonte e
// sombra de outro jeito). Ver docs/VERIFICACAO-VISUAL.md.

const LARGURAS = [
  { name: "375", device: devices["iPhone 13"], viewport: { width: 375, height: 812 } },
  { name: "768", device: devices["iPad Mini"], viewport: { width: 768, height: 1024 } },
  { name: "1366", device: devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } },
  { name: "1920", device: devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } },
];

export default defineConfig({
  testDir: "./telas",
  outputDir: "./resultados/telas/saida",
  snapshotPathTemplate: "{testDir}/__telas__/{platform}/{arg}-{projectName}{ext}",
  timeout: 90_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { outputFolder: "./resultados/telas/html", open: "never" }]],
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, threshold: 0.2 },
  },
  use: {
    baseURL: (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, ""),
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    colorScheme: "light",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "login", testMatch: /autenticar\.setup\.ts/ },
    ...LARGURAS.map((l) => ({
      name: l.name,
      // O pente fino (penteFino.spec.ts) só roda com TELAS_PENTE_FINO=1.
      testMatch: /(telas|penteFino)\.spec\.ts/,
      dependencies: ["login"],
      // Sem o browserName/defaultBrowserType do aparelho: tudo no Chromium.
      use: {
        userAgent: l.device.userAgent,
        deviceScaleFactor: 1,
        isMobile: l.device.isMobile,
        hasTouch: l.device.hasTouch,
        viewport: l.viewport,
      },
    })),
  ],
});
