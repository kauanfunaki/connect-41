import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { itemInicial, lerItem, lerPerfil, perfilInicial, type ItemDigitadoDoPreco, type PerfilDigitado } from "@/lib/tributario/calculadora/precoPorItem";
import { PrecoAte2033 } from "./PrecoAte2033";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ success: () => {}, error: () => {}, show: () => {} }), useToastSeHouver: () => null }));

const nada = async () => ({ error: "não usado" });

function desenhar(perfil: Partial<PerfilDigitado>, itens: Partial<ItemDigitadoDoPreco>[], portal = false) {
  const p = lerPerfil({ ...perfilInicial(), ...perfil });
  if (!p.ok) throw new Error("perfil");
  const lidos = itens.map((i, n) => {
    const r = lerItem({ ...itemInicial(String(n + 1)), nome: `Item ${n + 1}`, precoHoje: "1.000,00", custo: "600,00", ...i });
    if (!r.ok) throw new Error("item");
    return r.dados;
  });
  const html = renderToStaticMarkup(
    <PrecoAte2033
      inicial={{ id: "s1", nome: "Tabela", companyId: null, revisao: 1, dados: { versao: 1, perfil: p.dados, itens: lidos } }}
      baixar={nada}
      ler={nada}
      guardar={portal ? undefined : { salvar: nada, empresas: [] }}
      portal={portal}
    />
  );
  return html.replace(/ /g, " ");
}

describe("PrecoAte2033", () => {
  it("mostra o preço de cada ano e separa o oficial da estimativa", () => {
    const html = desenhar({}, [{}]);
    for (const texto of ["R$ 1.015,91", "R$ 990,96", "24,06%", "+1,59%", "Custo para cliente empresa"]) expect(html).toContain(texto);
    // Só 2027 tem as duas alíquotas fixadas; os outros seis anos são estimativa.
    expect(html.match(/>Oficial</g)).toHaveLength(1);
    expect(html.match(/>Estimativa</g)).toHaveLength(6);
  });

  it("Simples dentro do DAS: sem coluna de CBS e IBS e sem as premissas", () => {
    const html = desenhar({ regime: "simples", dasProduto: "8" }, [{}]);
    expect(html).not.toContain("Custo para cliente empresa");
    expect(html).not.toContain("Premissas até 2033");
    expect(html).toContain("o preço só acompanha o aumento dos custos");
  });

  it("avisa o item que dá prejuízo hoje", () => {
    expect(desenhar({}, [{ custo: "900" }])).toContain("Hoje este item dá prejuízo");
  });

  it("no portal não há o que guardar, e o aviso pede para falar com a equipe", () => {
    const html = desenhar({}, [{}, {}], true);
    expect(html).not.toContain("Salvar simulação");
    expect(html).toContain("fale com a equipe do escritório");
    expect(desenhar({}, [{}])).toContain("Salvar simulação");
  });

  it("sem item, explica por onde começar", () => {
    expect(desenhar({}, [])).toContain("Nenhum item ainda");
  });
});
