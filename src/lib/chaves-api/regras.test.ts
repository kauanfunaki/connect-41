import { describe, expect, it } from "vitest";
import {
  chaveDoCabecalho, ehRotaDaChave, ipPermitido, itemDeIp, lerEscoposDaChave, lerListaDeIps, novaChaveSchema, pareceChaveDoEscritorio,
  pistaDaChave, situacaoDaChave,
} from "./regras";

// A regra da chave do escritório (07/12/2026, FUN-1161), sem banco.

// Montada na hora: chave literal em teste barra o PR na varredura de segredos.
const chave = (prefixo: "c41k_" | "c41t_", par = "ab") => `${prefixo}${par.repeat(32)}`;

describe("formato da chave", () => {
  it("c41k_ na produção e c41t_ no teste, com 64 hexadecimais", () => {
    expect(chaveDoCabecalho(`Bearer ${chave("c41k_")}`)).toBe(chave("c41k_"));
    expect(chaveDoCabecalho(`bearer ${chave("c41t_")}`)).toBe(chave("c41t_"));
    expect(chaveDoCabecalho(`Bearer c41_${"ab".repeat(32)}`)).toBeNull();
    expect(chaveDoCabecalho(`Bearer ${chave("c41k_").slice(0, -2)}`)).toBeNull();
    expect(chaveDoCabecalho(`Basic ${chave("c41k_")}`)).toBeNull();
    expect(chaveDoCabecalho(null)).toBeNull();
  });

  it("a chave malformada ainda é reconhecida como da régua da chave, e o token pessoal não", () => {
    expect(pareceChaveDoEscritorio("Bearer c41k_xyz")).toBe(true);
    expect(pareceChaveDoEscritorio(`Bearer c41_${"ab".repeat(32)}`)).toBe(false);
  });

  it("a pista mostra o prefixo, quatro letras e o fim", () => {
    expect(pistaDaChave(`c41k_1234${"0".repeat(56)}wxyz`)).toBe("c41k_1234…wxyz");
  });

  it("as rotas da chave são as da onda 1, com o que vem depois", () => {
    expect(ehRotaDaChave("/api/v1/empresas")).toBe(true);
    expect(ehRotaDaChave("/api/v1/documentos-fiscais/x/xml")).toBe(true);
    expect(ehRotaDaChave("/api/v1/empresasx")).toBe(false);
    expect(ehRotaDaChave("/api/v1/controle-interno")).toBe(false);
  });
});

describe("lista de IPs", () => {
  it("aceita IPv4, faixa IPv4 em CIDR e IPv6 exato; recusa o resto", () => {
    expect(itemDeIp("200.10.0.1")).toBe("200.10.0.1");
    expect(itemDeIp("200.10.0.0/24")).toBe("200.10.0.0/24");
    expect(itemDeIp("::ffff:200.10.0.1")).toBe("200.10.0.1");
    expect(itemDeIp("2001:db8::1")).toBe("2001:db8::1");
    expect(itemDeIp("200.10.0.0/33")).toBeNull();
    expect(itemDeIp("256.1.1.1")).toBeNull();
    expect(itemDeIp("exemplo.com")).toBeNull();
    expect(lerListaDeIps("200.10.0.1, 200.10.0.1\n10.0.0.0/8 nada")).toEqual({ ips: ["200.10.0.1", "10.0.0.0/8"], invalidos: ["nada"] });
  });

  it("confere o IP pela lista; lista vazia libera, IP desconhecido com lista não passa", () => {
    expect(ipPermitido("1.2.3.4", [])).toBe(true);
    expect(ipPermitido(null, ["1.2.3.4"])).toBe(false);
    expect(ipPermitido("200.10.0.77", ["200.10.0.0/24"])).toBe(true);
    expect(ipPermitido("200.10.1.77", ["200.10.0.0/24"])).toBe(false);
    expect(ipPermitido("::ffff:200.10.0.77", ["200.10.0.0/24"])).toBe(true);
    expect(ipPermitido("9.9.9.9", ["0.0.0.0/0"])).toBe(true);
    expect(ipPermitido("2001:db8::1", ["2001:db8::1"])).toBe(true);
  });
});

describe("formulário", () => {
  it("escopos na ordem do catálogo, validade da lista, IPs lidos", () => {
    const r = novaChaveSchema.parse({ name: " Power BI ", scopes: ["chamados:ler", "empresas:ler"], days: "365", ips: "200.10.0.1" });
    expect(r).toEqual({ name: "Power BI", scopes: ["empresas:ler", "chamados:ler"], environment: "producao", days: 365, ips: ["200.10.0.1"] });
    expect(novaChaveSchema.safeParse({ name: "x", scopes: [], days: 365 }).success).toBe(false);
    expect(novaChaveSchema.safeParse({ name: "x", scopes: ["empresas:escrever"], days: 365 }).success).toBe(false);
    expect(novaChaveSchema.safeParse({ name: "x", scopes: ["empresas:ler"], days: 45 }).success).toBe(false);
    const ip = novaChaveSchema.safeParse({ name: "x", scopes: ["empresas:ler"], days: 0, ips: "servidor-do-erp" });
    expect(ip.success).toBe(false);
    expect(ip.error?.issues[0].message).toContain("servidor-do-erp");
  });

  it("o escopo gravado que não existe mais é ignorado", () => {
    expect(lerEscoposDaChave("empresas:ler,velho:ler,arquivos:ler")).toEqual(["empresas:ler", "arquivos:ler"]);
  });
});

describe("situação", () => {
  const agora = new Date("2026-12-07T12:00:00Z");
  it("revogada vence vencida, que vence em troca", () => {
    expect(situacaoDaChave({ expiresAt: null, revokedAt: null }, false, agora)).toBe("ativa");
    expect(situacaoDaChave({ expiresAt: new Date("2026-12-08T00:00:00Z"), revokedAt: null }, true, agora)).toBe("em_troca");
    expect(situacaoDaChave({ expiresAt: new Date("2026-12-01T00:00:00Z"), revokedAt: null }, true, agora)).toBe("vencida");
    expect(situacaoDaChave({ expiresAt: null, revokedAt: agora }, false, agora)).toBe("revogada");
  });
});
