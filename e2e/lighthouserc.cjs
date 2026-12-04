// Lighthouse CI nas telas públicas do Connect (04/12/2026, Controle interno
// MEL-1041). Roda no workflow `.github/workflows/lighthouse.yml`, contra o
// build de produção servido no próprio runner, sem banco.
//
// Nesta primeira etapa nada barra o PR: os limites são "warn". O relatório de
// cada tela fica no artefato do job e o resumo, na página do job.
//
// Local (com o servidor já no ar):
//   cd e2e && BASE_URL=http://localhost:3100 npx lhci autorun --config=./lighthouserc.cjs

const TELAS_PUBLICAS = require("./telasPublicas.json");

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3100").replace(/\/$/, "");

module.exports = {
  ci: {
    collect: {
      url: TELAS_PUBLICAS.map((t) => BASE_URL + t.caminho),
      numberOfRuns: 1,
      settings: {
        // As telas públicas são as do celular (portal, carreiras, login no
        // APK): o padrão do Lighthouse, que emula um celular.
        onlyCategories: ["accessibility", "best-practices", "performance", "seo"],
        chromeFlags: "--no-sandbox --headless=new",
      },
    },
    assert: {
      assertions: {
        "categories:accessibility": ["warn", { minScore: 0.9 }],
        "categories:best-practices": ["warn", { minScore: 0.9 }],
      },
    },
    upload: {
      target: "filesystem",
      outputDir: "./resultados/lighthouse",
      reportFilenamePattern: "%%PATHNAME%%-%%DATETIME%%-report.%%EXTENSION%%",
    },
  },
};
