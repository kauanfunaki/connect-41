import { describe, expect, it } from "vitest";
import { detalheDoNumero, hrefDaAbaDaConfiguracao, hrefDoCanal, lerAbaDaConfiguracao, numeroDoCanal } from "./telaDeConfiguracao";

describe("Configurações › Atendimento", () => {
  it("a aba Geral de antes cai em Canais, e o que não existe também", () => {
    expect(lerAbaDaConfiguracao(undefined)).toBe("canais");
    expect(lerAbaDaConfiguracao("geral")).toBe("canais");
    expect(lerAbaDaConfiguracao("xyz")).toBe("canais");
    expect(lerAbaDaConfiguracao("equipe")).toBe("equipe");
    expect(lerAbaDaConfiguracao("modelos")).toBe("modelos");
  });

  it("Canais é a primeira aba e não leva ?aba=", () => {
    expect(hrefDaAbaDaConfiguracao("canais")).toBe("/admin/atendimento");
    expect(hrefDaAbaDaConfiguracao("mensagens")).toBe("/admin/atendimento?aba=mensagens");
  });
});

describe("os dois canais", () => {
  const numeros = [
    { id: "e1", uso: "escritorio" as const, ligada: false },
    { id: "e2", uso: "escritorio" as const, ligada: true },
    { id: "r1", uso: "recrutamento" as const, ligada: false },
  ];

  it("no escritório vale o número escolhido na configuração", () => {
    expect(numeroDoCanal(numeros, "escritorio", "e1")?.id).toBe("e1");
  });

  it("sem escolha, o primeiro ligado; sem ligado, o primeiro conectado", () => {
    expect(numeroDoCanal(numeros, "escritorio", null)?.id).toBe("e2");
    expect(numeroDoCanal(numeros, "escritorio", "sumiu")?.id).toBe("e2");
    expect(numeroDoCanal(numeros, "recrutamento", null)?.id).toBe("r1");
    expect(numeroDoCanal(numeros.slice(0, 2), "recrutamento", null)).toBeNull();
  });

  it("o botão leva à página do número, ou à tela de WhatsApp para conectar", () => {
    expect(hrefDoCanal("escritorio", { id: "e2" })).toBe("/admin/whatsapp/e2");
    expect(hrefDoCanal("escritorio", null)).toBe("/admin/whatsapp");
    expect(hrefDoCanal("recrutamento", null)).toBe("/admin/whatsapp?aba=recrutamento");
  });

  it("o detalhe só aparece no número ligado que pede atenção", () => {
    const base = { ligada: true, faltando: [] as string[], lastError: null, saude: { nivel: "ok", motivos: [] as string[] } };
    expect(detalheDoNumero(null)).toBeNull();
    expect(detalheDoNumero({ ...base, ligada: false, lastError: "x" })).toBeNull();
    expect(detalheDoNumero({ ...base, faltando: ["Token"] })).toBe("Falta: Token");
    expect(detalheDoNumero({ ...base, lastError: "Caiu" })).toBe("Caiu");
    expect(detalheDoNumero({ ...base, saude: { nivel: "atencao", motivos: ["Sem mensagem há 3 dias"] } })).toBe("Sem mensagem há 3 dias");
    expect(detalheDoNumero(base)).toBeNull();
  });
});
