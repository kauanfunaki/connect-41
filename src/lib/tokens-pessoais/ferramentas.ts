import type { Escopo } from "./regras";

// A etapa "Configurar" do painel "Conectar IA" (02/12/2026, melhoria-957,
// escolha P4 · D2 do Kauan): o texto pronto para colar em cada ferramenta,
// já com o endereço do Connect e o token. Sem banco e sem React — o painel
// monta daqui, e o teste confere cada ferramenta.

export type FerramentaDeIA = "claude-code" | "codex" | "cursor" | "script";

export const ROTULO_DA_FERRAMENTA: Record<FerramentaDeIA, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  script: "Script",
};

export type ConfiguracaoDaFerramenta = {
  ferramenta: FerramentaDeIA;
  /** Onde colar e o que fazer depois, numa frase. */
  onde: string;
  /** O comando ou o trecho de configuração, pronto para copiar. */
  texto: string;
};

/**
 * As ferramentas que o token atende. O MCP é do Controle interno: o token só
 * do ranking da Academia não abre o MCP e fica só com o script.
 */
export function ferramentasDoToken(escopos: readonly Escopo[]): FerramentaDeIA[] {
  if (escopos.includes("controle-interno:ler")) return ["claude-code", "codex", "cursor", "script"];
  return escopos.includes("academia:ler") ? ["script"] : [];
}

/**
 * O comando do Claude Code. `--scope user` vale para todas as pastas: sem ele, o
 * servidor fica só na pasta onde o terminal estava (o Kauan rodou em
 * `C:\WINDOWS\system32`, e o Claude Code aberto no projeto não o enxergava).
 */
export function comandoDoClaudeCode(origem: string, token: string): string {
  return `claude mcp add --scope user --transport http connect ${origem}/api/mcp --header "Authorization: Bearer ${token}"`;
}

/** O texto de cada ferramenta, com o endereço (sem a barra do fim) e o token. */
export function configuracaoDaFerramenta(ferramenta: FerramentaDeIA, origem: string, token: string, escopos: readonly Escopo[]): ConfiguracaoDaFerramenta {
  const base = origem.replace(/\/+$/, "");
  const mcp = `${base}/api/mcp`;
  switch (ferramenta) {
    case "claude-code":
      return {
        ferramenta,
        onde: "Rode no terminal. Vale para todas as pastas; depois, abra uma sessão nova do Claude Code — o servidor só carrega quando a sessão começa.",
        texto: comandoDoClaudeCode(base, token),
      };
    case "codex":
      return {
        ferramenta,
        onde: "Acrescente ao fim do arquivo config.toml da pasta .codex do seu usuário (~/.codex/config.toml) e abra uma sessão nova do Codex.",
        texto: `[mcp_servers.connect]\nurl = "${mcp}"\nhttp_headers = { "Authorization" = "Bearer ${token}" }`,
      };
    case "cursor":
      return {
        ferramenta,
        onde: "Cole no arquivo mcp.json da pasta .cursor do seu usuário (~/.cursor/mcp.json). Se ele já tiver outros servidores, junte só o bloco \"connect\" dentro de \"mcpServers\".",
        texto: JSON.stringify({ mcpServers: { connect: { url: mcp, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
      };
    case "script": {
      // O token só do ranking não lê o Controle interno: o exemplo é o ranking.
      const doControle = escopos.includes("controle-interno:ler");
      return {
        ferramenta,
        onde: doControle
          ? "Teste no terminal: lista os itens do Controle interno que estão com você. No Windows, escreva curl.exe no lugar de curl."
          : "Teste no terminal: lê o ranking do mês da Academia (troque digitacao por numeros, logica ou atalhos). No Windows, escreva curl.exe no lugar de curl.",
        texto: doControle
          ? `curl -s "${base}/api/v1/controle-interno?assignee=me" -H "Authorization: Bearer ${token}"`
          : `curl -s "${base}/api/v1/academia/ranking?teste=digitacao" -H "Authorization: Bearer ${token}"`,
      };
    }
  }
}
