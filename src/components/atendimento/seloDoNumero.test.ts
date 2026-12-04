import { describe, expect, it } from "vitest";
import { situacaoDoNumero } from "@/components/admin/whatsapp/pecas";
import { avaliarConexao } from "@/lib/whatsapp/saude";
import { seloDoNumero } from "./seloDoNumero";

const agora = new Date("2026-12-04T12:00:00.000Z");

/** A situação como a página monta: a saúde da tela de WhatsApp e o motivo só quando há problema. */
function situacao(estado: "conectado" | "desconectado" | null, ligada = true) {
  const saude = avaliarConexao(
    { ligada, estado: estado ? { estado, detalhe: null } : null, ultimaFalha: null, esperandoRobo: 0 },
    agora
  );
  return {
    ...situacaoDoNumero({ conectada: true, ligada, faltando: [], saude }),
    motivo: ligada && saude.nivel !== "ok" ? (saude.motivos[0] ?? null) : null,
  };
}

describe("seloDoNumero — o número na aba Geral do Atendimento (bug-1025)", () => {
  it("número ligado e desconectado na Evolution não aparece como \"Ligado\"", () => {
    const s = seloDoNumero({ ligada: true, erro: null, situacao: situacao("desconectado") });
    expect(s.rotulo).toBe("Número desconectado");
    expect(s.tom).toBe("perigo");
    expect(s.frase).toContain("leia o QR code de novo");
  });

  it("número conectado mostra \"Conectado\", sem frase", () => {
    const s = seloDoNumero({ ligada: true, erro: null, situacao: situacao("conectado") });
    expect(s).toEqual({ tom: "sucesso", rotulo: "Conectado", frase: null });
  });

  it("integração desligada continua \"Desligado\"", () => {
    const s = seloDoNumero({ ligada: false, erro: null, situacao: situacao(null, false) });
    expect(s.rotulo).toBe("Desligado");
    expect(s.frase).toBeNull();
  });

  it("sem a consulta ao provedor (outras abas), cai na chave de ligar e no último erro", () => {
    expect(seloDoNumero({ ligada: true, erro: "timeout" })).toEqual({ tom: "sucesso", rotulo: "Ligado", frase: "Último erro: timeout" });
  });
});
