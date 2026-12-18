import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { REGRAS, contar, varrerSrc, varrerTexto, type Achado, type Contagem, type Regra } from "./varredura";

// O teste-guarda do design system (04/12/2026, Controle interno MEL-1033), no
// molde do `shell/jsDeTodaTela.test.ts`: varre o `src` e falha quando aparece
// o que `docs/DESIGN-SYSTEM.md` proíbe — valor fixo do Tailwind, cor cravada,
// texto e cor fora dos papéis e tokens, peça montada à mão onde há componente.
//
// O que já existia em 04/12 está em `congelados.json`, por arquivo, e só
// diminui: arquivo novo não entra nela, e quem melhora um arquivo baixa o
// número dele no mesmo PR (o teste pede, e o comando abaixo faz sozinho):
//
//   BAIXAR_CONGELADOS=1 npx vitest run src/components/designSystem
//
// As exceções permanentes, com motivo, ficam em `PERMITIDOS` (varredura.ts).
// Regras escritas: docs/DESIGN-SYSTEM.md, seção 5.

const ARQUIVO_CONGELADOS = path.join(__dirname, "congelados.json");
const REGRAS_EM_ORDEM = Object.keys(REGRAS) as Regra[];

function lerCongelados(): Contagem {
  const json = JSON.parse(readFileSync(ARQUIVO_CONGELADOS, "utf8")) as Record<string, unknown>;
  const c: Contagem = {};
  for (const regra of REGRAS_EM_ORDEM) c[regra] = (json[regra] as Record<string, number> | undefined) ?? {};
  return c;
}

function gravarCongelados(c: Contagem, leia: string) {
  const json: Record<string, unknown> = { _leia: leia };
  for (const regra of REGRAS_EM_ORDEM) {
    const daRegra = c[regra] ?? {};
    json[regra] = Object.fromEntries(Object.keys(daRegra).sort().map((k) => [k, daRegra[k]]));
  }
  writeFileSync(ARQUIVO_CONGELADOS, JSON.stringify(json, null, 2) + "\n");
}

describe("a varredura do design system", () => {
  const regras = (arquivo: string, texto: string) => varrerTexto(arquivo, texto).map((a) => `${a.regra} ${a.trecho}`);

  it("acha o valor fixo e deixa passar o token e a fração de grade", () => {
    expect(
      regras(
        "components/x/A.tsx",
        `<p className="text-[13px] p-[7px] w-[312px] text-[length:var(--fs-ui)] grid-cols-[1fr_auto] has-[:checked]:bg-surface max-[480px]:hidden" />`,
      ),
    ).toEqual(["texto-fixo text-[13px]", "medida-fixa p-[7px]", "medida-fixa w-[312px]"]);
  });

  it("acha a cor cravada, a paleta do Tailwind e o tamanho fora da escala", () => {
    expect(
      regras(
        "components/x/A.tsx",
        `<p style={{ color: "#5369cf", background: "rgba(0,0,0,.4)" }} className="bg-[#fff] text-sm hover:text-gray-500 bg-black/40 text-fg-muted" />`,
      ),
    ).toEqual([
      "cor-fixa bg-[#fff]",
      "cor-fixa #5369cf",
      "cor-fixa rgba(",
      "texto-fora-do-papel text-sm",
      "cor-fora-do-token hover:text-gray-500",
      "cor-fora-do-token bg-black",
    ]);
  });

  it("acha o botão à mão e a tabela fora do casco (os campos ficam com o ESLint)", () => {
    const texto = `<form><input type="checkbox" /><button type="submit">Ok</button><table /></form>`;
    expect(varrerTexto("components/x/A.tsx", texto).map((a) => a.regra)).toEqual(["botao-a-mao", "tabela-fora-do-casco"]);
    expect(varrerTexto("components/x/B.tsx", `<CascoDaTabela><table /></CascoDaTabela>`)).toEqual([]);
    expect(varrerTexto("components/ui/Button.tsx", `<button className="h-8" />`)).toEqual([]);
  });

  it("acha a prioridade desenhada fora do ui/Prioridade (MEL-1067)", () => {
    const texto = `const PRIORITY_COLOR = {};\nexport const TOM_DA_PRIORIDADE = {};\nconst x = TOM_DA_PRIORIDADE[p];\n<Selo tom="perigo">Prioridade urgente</Selo>\n<Prioridade nivel="alta" />\nconst HANDOFF_PRIORITY_LABEL = {};`;
    expect(regras("components/x/A.tsx", texto)).toEqual([
      "prioridade-fora-do-componente const PRIORITY_COLOR",
      "prioridade-fora-do-componente const TOM_DA_PRIORIDADE",
      "prioridade-fora-do-componente <Selo tom=\"perigo\">Prioridade",
    ]);
  });

  it("acha o h1 à mão e o FilterButton fora do FiltrosDaTela (MEL-1068)", () => {
    const texto = `<header><h1 className="text-title">Ficha</h1></header><FilterButton activeCount={1}><FilterButtonSection label="Tema" /></FilterButton>`;
    expect(varrerTexto("components/x/A.tsx", texto).map((a) => a.regra)).toEqual(["h1-a-mao", "filtro-a-mao"]);
    expect(varrerTexto("components/ui/PageHeader.tsx", `<h1>{title}</h1>`)).toEqual([]);
    expect(varrerTexto("components/shared/FiltrosDaTela.tsx", `<FilterButton activeCount={n} />`)).toEqual([]);
    expect(varrerTexto("components/site/PrimeiraDobra.tsx", `<h1 id="site-titulo" />`)).toEqual([]);
    expect(varrerTexto("components/x/B.tsx", `{/* o <h1> da tela é o do PageHeader */}<h2 />`)).toEqual([]);
  });

  it("acha o cartão à mão e deixa passar o bloco de apoio, a caixa de raio md e o Card (MEL-1322)", () => {
    const texto = [
      `<div className="rounded-lg border border-border bg-surface p-4 shadow-xs" />`,
      `<section aria-label="x" className={\`bg-surface border border-border rounded-xl \${a}\`} />`,
      `<div className="rounded-lg border border-border bg-surface-2 p-3" />`,
      `<div className="rounded-md border border-border bg-surface px-2" />`,
      `<div className="rounded-lg border-b bg-surface" />`,
      `<Card as="section" className="space-y-4 p-5" />`,
      `<li className="rounded-lg border border-border bg-surface p-3" />`,
      `<article className="flex flex-col rounded-lg border bg-surface p-4" />`,
      `<li className="border-b border-border bg-surface py-2" />`,
    ].join("\n");
    expect(varrerTexto("components/x/A.tsx", texto).map((a) => [a.regra, a.linha])).toEqual([
      ["medida-fixa", 2],
      ["cartao-a-mao", 1],
      ["cartao-a-mao", 2],
      ["cartao-a-mao", 7],
      ["cartao-a-mao", 8],
    ]);
    expect(varrerTexto("components/ui/Card.tsx", `<div className="bg-surface border border-border rounded-lg" />`)).toEqual([]);
  });

  it("acha a linha na largura toda só na tabela do casco (MEL-1322)", () => {
    const linhas = `<td colSpan={2} /><td colSpan={3} /><td colSpan="5" /><td colSpan={colunas.length} />`;
    expect(regras("components/x/A.tsx", `<CascoDaTabela><TabelaPadrao><table>${linhas}</table></TabelaPadrao></CascoDaTabela>`)).toEqual([
      "linha-na-largura-toda colSpan={3}",
      'linha-na-largura-toda colSpan="5"',
      "linha-na-largura-toda colSpan={colunas.length}",
    ]);
    // A .c41-tabela à mão não é casco (18/12/2026): a tabela cai no tabela-fora-do-casco, não aqui.
    expect(regras("components/x/B.tsx", `<div className="c41-tabela"><table>${linhas}</table></div>`)).toEqual(["tabela-fora-do-casco <table>"]);
  });

  it("não aceita a .c41-tabela à mão como casco, e aceita a constante CASCO_DA_TABELA (MEL-1473)", () => {
    expect(regras("components/x/A.tsx", `<div className="c41-tabela overflow-x-auto"><table /></div>`)).toEqual(["tabela-fora-do-casco <table>"]);
    expect(varrerTexto("components/x/A.tsx", `<div className={CASCO_DA_TABELA}><table /></div>`)).toEqual([]);
    expect(varrerTexto("components/shared/ListaResponsiva.tsx", `<div className="c41-tabela"><table /></div>`)).toEqual([]);
  });

  it("acha raio e sombra fora da escala (MEL-1473)", () => {
    expect(
      regras("components/x/A.tsx", `<div className="rounded-xl sm:rounded-2xl rounded-t-xl shadow-xl hover:shadow-2xl rounded-lg shadow-lg drop-shadow-xl max-w-xl" />`),
    ).toEqual([
      "medida-fixa rounded-xl",
      "medida-fixa sm:rounded-2xl",
      "medida-fixa rounded-t-xl",
      "medida-fixa shadow-xl",
      "medida-fixa hover:shadow-2xl",
    ]);
  });

  it("acha a coluna sem cabeçalho e deixa passar o CabecalhoDeAcoes (MEL-1322)", () => {
    const texto = `<tr><th>Nome</th><th></th><th /><th className="w-10">\n</th><th><span className="sr-only">Ações</span></th><CabecalhoDeAcoes /><td /></tr>`;
    expect(varrerTexto("components/x/A.tsx", texto).map((a) => a.regra)).toEqual(["coluna-sem-cabecalho", "coluna-sem-cabecalho", "coluna-sem-cabecalho"]);
    expect(varrerTexto("components/shared/ListaResponsiva.tsx", `<th className="w-px" />`)).toEqual([]);
  });

  it("acha o rodapé de janela montado à mão", () => {
    const rodape = (dentro: string) => `<Modal open>\n<div className="flex justify-end gap-2">\n  <Button variant="secondary" onClick={fechar}>${dentro}</Button>\n</div>\n</Modal>`;
    expect(varrerTexto("components/x/A.tsx", rodape("Cancelar")).map((a) => a.regra)).toEqual(["rodape-a-mao"]);
    expect(varrerTexto("components/x/A.tsx", rodape("Salvar")).map((a) => a.regra)).toEqual(["rodape-a-mao"]);
    expect(varrerTexto("components/x/A.tsx", `<SlideOver open>\n<div className={\`flex justify-end \${x}\`}>\n<Button>Ok</Button></div></SlideOver>`).map((a) => a.regra)).toEqual(["rodape-a-mao"]);
    expect(varrerTexto("components/x/A.tsx", `<Modal open>\n<div className="flex justify-end gap-2">\n<span>3 itens</span></div></Modal>`)).toEqual([]);
    expect(varrerTexto("components/x/A.tsx", rodape("Fechar").replace(/Modal/g, "Card"))).toEqual([]);
    expect(varrerTexto("components/ui/A.tsx", rodape("Fechar"))).toEqual([]);
  });

  it("acha o que saiu do padrão nas decisões de 18/12/2026: Badge, Dropdown e SearchableSelect (MEL-1473)", () => {
    const texto = `<Badge variant="info">Tipo</Badge><Dropdown trigger={t}><DropdownItem /></Dropdown><SearchableSelect name="x" options={[]} /><EscolhaComBusca name="y" /><Selo ponto="var(--c41-grupo-fiscal)">Fiscal</Selo>`;
    expect(regras("components/x/A.tsx", texto)).toEqual([
      "badge-obsoleto <Badge>",
      "dropdown-obsoleto <Dropdown>",
      "searchable-select-obsoleto <SearchableSelect>",
    ]);
    expect(varrerTexto("components/ui/FilterButton.tsx", `<Dropdown trigger={t} />`)).toEqual([]);
    expect(varrerTexto("components/shared/SeletorDeEmpresaQueNavega.tsx", `<SearchableSelect name="x" />`)).toEqual([]);
  });

  it("acha o SegmentedControl no papel de aba e deixa o de visão e escopo (MEL-1473)", () => {
    const recorte = `<CascoDaTabela recortes={\n  <SegmentedControl label="Situação" active={s} onChange={setS} items={[]} />\n}>`;
    expect(regras("components/x/A.tsx", recorte)).toEqual(["segmento-como-aba recortes={<SegmentedControl>"]);
    const painel = `<SegmentedControl label="Parte" active={a} onChange={setA} items={[]} /><div role="tabpanel">…</div>`;
    expect(regras("components/x/A.tsx", painel)).toEqual(["segmento-como-aba <SegmentedControl> + tabpanel"]);
    expect(varrerTexto("components/x/A.tsx", `<Tabs active={a} tabs={[]} />${painel}`)).toEqual([]);
    expect(varrerTexto("components/x/A.tsx", `<PageHeader action={<SegmentedControl label="Visão" active={v} items={[{ key: "lista", label: "Lista", href: "?v=lista" }]} />} />`)).toEqual([]);
  });

  it("ignora o comentário e mantém o número da linha", () => {
    const achados = varrerTexto("components/x/A.tsx", `// text-[13px]\n/* #fff\n */\nconst a = "text-[12px]"; // https://x.y/#fff`);
    expect(achados.map((a) => [a.linha, a.trecho])).toEqual([[4, "text-[12px]"]]);
  });
});

describe("guarda do design system: nada novo fora da lista congelada", () => {
  const achados = varrerSrc();
  const atual = contar(achados);
  const congelados = lerCongelados();

  if (process.env.BAIXAR_CONGELADOS === "1") {
    // Só baixa: o número de cada arquivo vira o menor entre o congelado e o de hoje.
    const baixados: Contagem = {};
    for (const regra of REGRAS_EM_ORDEM) {
      const daRegra: Record<string, number> = {};
      for (const [arquivo, n] of Object.entries(congelados[regra] ?? {})) {
        const hoje = Math.min(n, atual[regra]?.[arquivo] ?? 0);
        if (hoje > 0) daRegra[arquivo] = hoje;
      }
      baixados[regra] = daRegra;
    }
    const leia = (JSON.parse(readFileSync(ARQUIVO_CONGELADOS, "utf8")) as { _leia: string })._leia;
    gravarCongelados(baixados, leia);
    Object.assign(congelados, baixados);
  }

  // Regra nova entra com o legado do dia (10/12/2026, MEL-1322), como o
  // `h1-a-mao` entrou em 04/12: o levantamento é gravado de uma vez, e só para a
  // regra que ainda não tem chave no JSON — uma regra que já está lá nunca sobe
  // por aqui. Uso: CONGELAR_REGRA_NOVA=cartao-a-mao,coluna-sem-cabecalho npx vitest run src/components/designSystem
  const novas = (process.env.CONGELAR_REGRA_NOVA ?? "").split(",").map((r) => r.trim()).filter(Boolean);
  if (novas.length > 0) {
    const json = JSON.parse(readFileSync(ARQUIVO_CONGELADOS, "utf8")) as Record<string, unknown> & { _leia: string };
    for (const regra of novas) {
      if (!REGRAS_EM_ORDEM.includes(regra as Regra)) throw new Error(`CONGELAR_REGRA_NOVA: "${regra}" não é regra da varredura.`);
      if (regra in json) throw new Error(`CONGELAR_REGRA_NOVA: "${regra}" já tem legado no congelados.json, e ele só diminui.`);
      congelados[regra as Regra] = { ...(atual[regra as Regra] ?? {}) };
    }
    gravarCongelados(congelados, json._leia);
  }

  for (const regra of REGRAS_EM_ORDEM) {
    it(regra, () => {
      const permitidos = congelados[regra] ?? {};
      const porArquivo = new Map<string, Achado[]>();
      for (const a of achados) if (a.regra === regra) porArquivo.set(a.arquivo, [...(porArquivo.get(a.arquivo) ?? []), a]);

      const novos: string[] = [];
      for (const [arquivo, lista] of porArquivo) {
        const teto = permitidos[arquivo] ?? 0;
        if (lista.length <= teto) continue;
        novos.push(
          `${arquivo}: ${lista.length} (a lista congelada permite ${teto})\n` +
            lista.map((a) => `    ${a.arquivo}:${a.linha}  ${a.trecho}`).join("\n"),
        );
      }
      expect(
        novos,
        `\n${REGRAS[regra]}\n\nSe você só moveu ou renomeou o arquivo, mova a entrada dele em src/components/designSystem/congelados.json no mesmo PR. Exceção de verdade vai em PERMITIDOS (varredura.ts), com motivo.\n`,
      ).toEqual([]);

      const melhoraram = Object.entries(permitidos)
        .filter(([arquivo, n]) => (porArquivo.get(arquivo)?.length ?? 0) < n)
        .map(([arquivo, n]) => `${arquivo}: congelado ${n}, hoje ${porArquivo.get(arquivo)?.length ?? 0}`);
      expect(
        melhoraram,
        "\nEstes arquivos melhoraram: baixe o número deles na lista congelada no mesmo PR, para não voltar a subir.\n" +
          "  BAIXAR_CONGELADOS=1 npx vitest run src/components/designSystem\n",
      ).toEqual([]);
    });
  }
});
