import { describe, expect, it } from "vitest";
import { comandoDoClaudeCode, configuracaoDaFerramenta, ferramentasDoToken } from "./ferramentas";

// O painel "Conectar IA" (02/12/2026, melhoria-957): o texto de cada ferramenta.
const ORIGEM = "https://app.exemplo.com.br";
const TOKEN = `c41_${"ab".repeat(32)}`;
const CONTROLE = ["controle-interno:ler", "controle-interno:escrever"] as const;

describe("as ferramentas do token", () => {
  it("o token do Controle interno vai para as quatro; o do ranking, só para o script", () => {
    expect(ferramentasDoToken([...CONTROLE])).toEqual(["claude-code", "codex", "cursor", "script"]);
    expect(ferramentasDoToken(["controle-interno:ler"])).toEqual(["claude-code", "codex", "cursor", "script"]);
    expect(ferramentasDoToken(["academia:ler"])).toEqual(["script"]);
    expect(ferramentasDoToken([])).toEqual([]);
  });
});

describe("a configuração de cada ferramenta", () => {
  it("o Claude Code com --scope user, para valer em todas as pastas", () => {
    expect(comandoDoClaudeCode(ORIGEM, "c41_abc")).toBe('claude mcp add --scope user --transport http connect https://app.exemplo.com.br/api/mcp --header "Authorization: Bearer c41_abc"');
    expect(configuracaoDaFerramenta("claude-code", ORIGEM, "c41_abc", CONTROLE).texto).toBe(comandoDoClaudeCode(ORIGEM, "c41_abc"));
  });

  it("o Codex no config.toml, com o cabeçalho fixo", () => {
    expect(configuracaoDaFerramenta("codex", ORIGEM, TOKEN, CONTROLE).texto).toBe(
      `[mcp_servers.connect]\nurl = "https://app.exemplo.com.br/api/mcp"\nhttp_headers = { "Authorization" = "Bearer ${TOKEN}" }`,
    );
  });

  it("o Cursor num mcp.json válido", () => {
    const json = JSON.parse(configuracaoDaFerramenta("cursor", ORIGEM, TOKEN, CONTROLE).texto);
    expect(json).toEqual({ mcpServers: { connect: { url: "https://app.exemplo.com.br/api/mcp", headers: { Authorization: `Bearer ${TOKEN}` } } } });
  });

  it("o script lê o Controle interno; com o token do ranking, o ranking", () => {
    expect(configuracaoDaFerramenta("script", ORIGEM, TOKEN, CONTROLE).texto).toBe(
      `curl -s "https://app.exemplo.com.br/api/v1/controle-interno?assignee=me" -H "Authorization: Bearer ${TOKEN}"`,
    );
    expect(configuracaoDaFerramenta("script", ORIGEM, TOKEN, ["academia:ler"]).texto).toBe(
      `curl -s "https://app.exemplo.com.br/api/v1/academia/ranking?teste=digitacao" -H "Authorization: Bearer ${TOKEN}"`,
    );
  });

  it("a barra do fim do endereço não dobra no caminho", () => {
    for (const f of ["claude-code", "codex", "cursor", "script"] as const) {
      const { texto, onde } = configuracaoDaFerramenta(f, `${ORIGEM}/`, TOKEN, CONTROLE);
      expect(texto, f).not.toContain(".br//");
      expect(texto, f).toContain(TOKEN);
      expect(onde, f).not.toBe("");
    }
  });
});
