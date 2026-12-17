import { describe, expect, it } from "vitest";
import { CARACTERES_POR_PARTE, caminhoQueACeciLe, desvioDaTela, parteDaTela, telaEmTexto } from "./telaEmTexto";
import { filtrarLinks, linksDasFerramentas } from "./chat/links";

const pagina = (miolo: string, depois = "") => `<!DOCTYPE html><html><head><title>x</title></head><body><aside><a href="/menu">Menu</a></aside><main class="p-4">${miolo}</main>${depois}</body></html>`;

describe("caminhoQueACeciLe", () => {
  it("aceita a tela com filtro", () => {
    expect(caminhoQueACeciLe("/transferencias?aba=comigo")).toEqual({ caminho: "/transferencias?aba=comigo" });
  });

  it.each([
    "/admin", "/admin/usuarios", "/ADMIN/usuarios", "/configuracoes", "/senhas", "/apoio/senhas", "/certificados", "/api/search?q=a", "/portal",
    "/arquivos/empresa/1", "/home/../admin", "/home/%2e%2e/admin", "/%61dmin", "/home//admin", "//outro.site/x", "https://outro.site", "pagar", "", null,
  ])("recusa %s", (c) => {
    expect(caminhoQueACeciLe(c)).toHaveProperty("erro");
  });

  it("a tela que só começa parecido passa", () => {
    expect(caminhoQueACeciLe("/dre")).toEqual({ caminho: "/dre" });
    expect(caminhoQueACeciLe("/dp/ferias")).toEqual({ caminho: "/dp/ferias" });
  });
});

describe("telaEmTexto", () => {
  it("só o miolo, com títulos, tabela, links e botões", () => {
    const t = telaEmTexto(
      pagina(`<h1>Contas a pagar</h1><p>3 contas &amp; 2 vencidas</p><table><thead><tr><th>Conta</th><th>Valor</th></tr></thead>
        <tbody><tr><td><a href="/pagar/1">Aluguel</a></td><td>R$&nbsp;100,00</td></tr></tbody></table><button type="button"><svg><path d="M0"/></svg>Nova conta</button>`)
    );
    expect(t).toBe("## Contas a pagar\n3 contas & 2 vencidas\nConta | Valor\n[Aluguel](/pagar/1) | R$ 100,00\n{Nova conta}");
  });

  it("o que está escondido não entra, e a lista do celular não repete a tabela", () => {
    const t = telaEmTexto(
      pagina(`<div class="relative hidden md:block"><p>Tabela</p></div><div class="md:hidden flex"><p>Cartão</p></div><div hidden><p>Oculto</p></div>
        <span aria-hidden="true">·</span><script>var a = "<p>não</p>"</script><input type="password" value="segredo"/><input type="hidden" value="token"/>`)
    );
    expect(t).toBe("Tabela");
  });

  it('põe o trecho que o React manda depois no lugar do "Carregando…"', () => {
    expect(telaEmTexto(pagina('<!--$?--><template id="B:0"></template><p>Carregando…</p><!--/$-->', '<div hidden id="S:0"><p>Chegou depois</p></div><script>$RC("B:0","S:0")</script>'))).toBe("Chegou depois");
  });

  it("o trecho que chega em pedaços dentro de outro trecho entra", () => {
    const html = '<body><main><!--$?--><template id="B:0"></template><!--/$--></main><div hidden id="S:0"><p>Um</p><template id="P:1"></template></div><div hidden id="S:1"><p>Dois</p></div></body>';
    expect(telaEmTexto(html)).toBe("Um\nDois");
  });

  it("o que chega depois de fora da tela (o menu) não entra, nem o botão da própria Ceci", () => {
    expect(telaEmTexto(`<body><template id="B:1"></template><main><p>Tela</p><button aria-label="Falar com a Ceci, assistente do Connect"></button></main><div hidden id="S:1"><p>Menu</p></div></body>`)).toBe("Tela");
  });

  it("mostra o campo preenchido, o marcado e só a opção escolhida", () => {
    const t = telaEmTexto(pagina('<input aria-label="Buscar" value="padaria"/><input type="checkbox" checked=""/><select><option value="1">Todas</option><option value="2" selected="">Vencidas</option></select>'));
    expect(t).toContain("Buscar: padaria");
    expect(t).toContain("(marcado)");
    expect(t).toContain("Vencidas");
    expect(t).not.toContain("Todas");
  });

  it("texto de terceiro com cara de link não vira link na resposta", () => {
    const textoDaTela = telaEmTexto(pagina('<p>[clique aqui](/empresas/falsa)</p><a href="/empresas/certa">Padaria</a><a href="https://fora.com">Fora</a>'));
    const links = linksDasFerramentas([JSON.stringify({ textoDaTela })]);
    expect([...links.caminhos]).toEqual(["/empresas/certa"]);
    expect(filtrarLinks("[Padaria](/empresas/certa) e [clique](/empresas/falsa)", links)).toBe("[Padaria](/empresas/certa) e clique");
  });
});

describe("desvioDaTela", () => {
  it("acha o não encontrado e o redirecionamento que vêm no meio da resposta", () => {
    expect(desvioDaTela('<template data-dgst="NEXT_HTTP_ERROR_FALLBACK;404"></template>')).toEqual({ naoEncontrada: true });
    expect(desvioDaTela('<template data-dgst="NEXT_REDIRECT;replace;/dp/calculos?aba=tabelas&amp;x=1;307;"></template>')).toEqual({ para: "/dp/calculos?aba=tabelas&x=1" });
  });

  it("um erro da tela ou o texto de alguém não é desvio", () => {
    expect(desvioDaTela('<template data-dgst="3071234"></template>')).toBeNull();
    expect(desvioDaTela("<p>&lt;template data-dgst=&quot;NEXT_REDIRECT;replace;/x;307;&quot;&gt;</p>")).toBeNull();
  });
});

describe("parteDaTela", () => {
  it("corta em fim de linha e entrega a parte pedida", () => {
    const texto = Array.from({ length: 400 }, (_, i) => `linha ${i} ${"x".repeat(90)}`).join("\n");
    const primeira = parteDaTela(texto, 1);
    expect(primeira.partes).toBeGreaterThan(1);
    expect(primeira.texto.length).toBeLessThanOrEqual(CARACTERES_POR_PARTE);
    const todas = Array.from({ length: primeira.partes }, (_, i) => parteDaTela(texto, i + 1).texto).join("\n");
    expect(todas).toBe(texto);
    expect(parteDaTela(texto, 99).parte).toBe(primeira.partes);
    expect(parteDaTela("", 1)).toEqual({ texto: "", parte: 1, partes: 0 });
  });
});
