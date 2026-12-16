import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DependenciasDoEnvio } from "./porEmailServidor";
import type { ResultadoNoDestinatario } from "./porEmail";

// A guia por e-mail contra um MySQL de verdade (16/12/2026, FUN-1373): a trava
// da tentativa e a corrida só se provam no banco. Pulado sem a variável, que só
// aceita um banco descartável na própria máquina. Nenhum e-mail sai: o envio é
// uma função do teste. Nomes e CNPJs fictícios.

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

const url = process.env.GUIAS_TEST_DATABASE_URL;
if (url) {
  const u = new URL(url);
  if (u.hostname !== "127.0.0.1" || u.port !== "33391" || u.pathname !== "/connect41") throw new Error("O teste das guias exige o banco descartável na porta 33391.");
  process.env.DATABASE_URL = url;
}
const { getPrisma } = await import("@/lib/prisma");
const { cancelarEnvioAutomatico, confirmarQueChegou, definirAutomatico, enviarGuiaPorEmail, enviarGuiasAutomaticas } = await import("./porEmailServidor");
const { filaDeEnvio } = await import("./filaDeEnvio");

const AGORA = new Date("2026-12-16T15:00:00Z");
const antes = (min: number) => new Date(AGORA.getTime() - min * 60_000);
const PDF = Buffer.from("%PDF-1.4 ficticio");

describe.skipIf(!url)("a guia por e-mail com MySQL descartável", () => {
  const ids = { t: "", u: "", a: "", b: "", pastaA: "", pastaB: "" };
  let caixa: string[] = [];
  let resposta: (email: string) => ResultadoNoDestinatario | Promise<ResultadoNoDestinatario> = () => ({ situacao: "ENVIADO", motivo: null });
  let texto = "CNPJ 11.222.333/0001-81";
  const deps: DependenciasDoEnvio = {
    enviarEmail: async (i) => {
      caixa.push(`${i.para.email}|${i.descricao}|${i.substitui}`);
      return resposta(i.para.email);
    },
    temSmtp: async () => true,
    lerPdf: async () => PDF,
    textoDoPdf: async () => texto,
  };
  const enviar = (guiaId: string, extra: Partial<Parameters<typeof enviarGuiaPorEmail>[0]> = {}) => enviarGuiaPorEmail({ tenantId: ids.t, userId: ids.u, guiaId, agora: AGORA, ...extra }, deps);

  async function novaGuia(extra: { companyId?: string; criada?: Date; tipo?: string; vencimento?: string | null; pagaEm?: Date; pasta?: string; descricao?: string } = {}) {
    const db = getPrisma();
    const arquivo = await db.driveFile.create({
      data: { tenantId: ids.t, folderId: extra.pasta ?? (extra.companyId === ids.b ? ids.pastaB : ids.pastaA), name: "guia.pdf", storageKey: `${ids.t}/${crypto.randomUUID()}.pdf`, mimeType: "application/pdf", sizeBytes: PDF.length },
    });
    const tipo = extra.tipo ?? "DAS";
    const g = await db.guia.create({
      data: {
        tenantId: ids.t,
        companyId: extra.companyId ?? ids.a,
        tipo,
        descricao: extra.descricao ?? `${tipo} · 11/2026`,
        competencia: "2026-11",
        vencimento: extra.vencimento === undefined ? "2026-12-20" : extra.vencimento,
        valor: "100.00",
        origem: "SERPRO",
        driveFileId: arquivo.id,
        pagaEm: extra.pagaEm,
        createdAt: extra.criada ?? antes(60),
      },
    });
    return g.id;
  }
  const envios = (guiaId: string) => getPrisma().guiaEnvio.findMany({ where: { guiaId }, include: { destinatarios: { orderBy: { email: "asc" } } }, orderBy: { iniciadoEm: "asc" } });

  beforeAll(async () => {
    const db = getPrisma();
    const t = await db.tenant.create({ data: { name: "Guias QA", slug: `guias-qa-${Date.now()}` } });
    const u = await db.user.create({ data: { tenantId: t.id, name: "Fiscal Fictícia", email: "fiscal@example.invalid", passwordHash: "x", role: "ADMIN" } });
    const empresa = (number: number, cnpj: string, name: string) => db.company.create({ data: { tenantId: t.id, number, cnpj, name } });
    const a = await empresa(1, "11222333000181", "Empresa A");
    const b = await empresa(2, "44555666000181", "Empresa B");
    const pasta = (companyId: string) => db.driveFolder.create({ data: { tenantId: t.id, companyId, name: "Guias" } });
    Object.assign(ids, { t: t.id, u: u.id, a: a.id, b: b.id, pastaA: (await pasta(a.id)).id, pastaB: (await pasta(b.id)).id });
    for (const [name, email] of [["Ana", "ana@exemplo.test"], ["Bia", "bia@exemplo.test"]]) {
      await db.contact.create({ data: { tenantId: t.id, name, email, companies: { create: { tenantId: t.id, companyId: a.id, roles: "recebe_guias" } } } });
    }
  }, 60_000);
  beforeEach(async () => {
    await getPrisma().guia.deleteMany({ where: { tenantId: ids.t } });
    await getPrisma().company.updateMany({ where: { tenantId: ids.t }, data: { guiasPorEmailDesde: null } });
    caixa = [];
    resposta = () => ({ situacao: "ENVIADO", motivo: null });
    texto = "CNPJ 11.222.333/0001-81";
  });
  afterAll(async () => {
    if (url) await getPrisma().$disconnect();
  });

  it("manda um e-mail por contato e guarda para quem, quando e por quem", async () => {
    const g = await novaGuia();
    expect(await enviar(g)).toMatchObject({ ok: true, situacao: "ENVIADO", enviados: 2, total: 2 });
    expect(caixa).toHaveLength(2);
    const [e] = await envios(g);
    expect(e).toMatchObject({ situacao: "ENVIADO", automatico: false, feitoPorId: ids.u, chaveAberta: null });
    expect(e!.destinatarios.map((d) => [d.email, d.situacao, !!d.enviadoEm])).toEqual([["ana@exemplo.test", "ENVIADO", true], ["bia@exemplo.test", "ENVIADO", true]]);
    const f = await filaDeEnvio({ tenantId: ids.t, parte: "enviadas", agora: AGORA });
    expect(f.contagem).toEqual({ enviar: 0, "sem-destinatario": 0, conferir: 0, enviadas: 1 });
    expect(f.linhas[0]!.envio).toMatchObject({ por: "Fiscal Fictícia", situacao: "ENVIADO" });
  });

  it("dois cliques ao mesmo tempo, ou um depois do outro, mandam uma vez", async () => {
    const g = await novaGuia();
    const juntos = await Promise.all([enviar(g), enviar(g), enviar(g)]);
    expect(juntos.filter((r) => r.ok)).toHaveLength(1);
    expect(await enviar(g)).toMatchObject({ ok: false });
    expect(caixa).toHaveLength(2);
  });

  it("enviar de novo exige a última tentativa vista: o segundo clique é recusado", async () => {
    const g = await novaGuia();
    await enviar(g);
    const [primeiro] = await envios(g);
    expect(await enviar(g, { reenvioDe: primeiro!.id })).toMatchObject({ ok: true });
    expect(await enviar(g, { reenvioDe: primeiro!.id })).toMatchObject({ ok: false });
    expect(caixa).toHaveLength(4);
  });

  it("endereço recusado fica em parte, e o reenvio a quem falta não repete os outros", async () => {
    const g = await novaGuia();
    resposta = (e) => (e.startsWith("ana") ? { situacao: "RECUSADO", motivo: "550" } : { situacao: "ENVIADO", motivo: null });
    expect(await enviar(g)).toMatchObject({ ok: true, situacao: "PARCIAL", enviados: 1 });
    resposta = () => ({ situacao: "ENVIADO", motivo: null });
    caixa = [];
    const [e] = await envios(g);
    expect(await enviar(g, { reenvioDe: e!.id, soQuemFalta: true })).toMatchObject({ ok: true, total: 1 });
    expect(caixa).toEqual([expect.stringContaining("ana@")]);
  });

  it("sem resposta vai para conferência, ninguém reenvia sem dizer, e dá para confirmar que chegou", async () => {
    const g = await novaGuia();
    resposta = () => ({ situacao: "CONFERIR", motivo: "caiu" });
    expect(await enviar(g)).toMatchObject({ ok: false });
    // O segundo contato nem foi tentado.
    expect(caixa).toHaveLength(1);
    expect((await filaDeEnvio({ tenantId: ids.t, parte: "conferir", agora: AGORA })).contagem.conferir).toBe(1);
    expect(await enviar(g)).toMatchObject({ ok: false });
    const [e] = await envios(g);
    expect(await confirmarQueChegou({ tenantId: ids.t, userId: ids.u, envioId: e!.id })).toEqual({ ok: true });
    expect(await confirmarQueChegou({ tenantId: ids.t, userId: ids.u, envioId: e!.id })).toMatchObject({ ok: false });
    const [depois] = await envios(g);
    expect(depois!.situacao).toBe("PARCIAL");
  });

  it("guia paga, vencida, sem contato ou com PDF de outra pasta não sai", async () => {
    expect(await enviar(await novaGuia({ pagaEm: new Date() }))).toMatchObject({ ok: false });
    expect(await enviar(await novaGuia({ vencimento: "2026-12-10" }))).toMatchObject({ ok: false });
    expect(await enviar(await novaGuia({ companyId: ids.b }))).toMatchObject({ ok: false });
    // A guia da empresa A apontando para o arquivo da empresa B.
    expect(await enviar(await novaGuia({ pasta: ids.pastaB }))).toMatchObject({ ok: false, erro: expect.stringMatching(/PDF/) });
    expect(await enviarGuiaPorEmail({ tenantId: "outro", userId: ids.u, guiaId: await novaGuia(), agora: AGORA }, deps)).toMatchObject({ ok: false });
    expect(caixa).toEqual([]);
    const f = await filaDeEnvio({ tenantId: ids.t, parte: "sem-destinatario", agora: AGORA });
    expect(f.contagem["sem-destinatario"]).toBe(1);
  });

  it("o PDF com CNPJ de outra empresa pede confirmação da pessoa", async () => {
    const g = await novaGuia();
    texto = "CNPJ 99.888.777/0001-00";
    expect(await enviar(g)).toMatchObject({ ok: false, confirmar: true });
    expect(caixa).toEqual([]);
    expect(await enviar(g, { pdfConferido: true })).toMatchObject({ ok: true });
  });

  it("a reemitida tira a anterior da fila e diz que substitui só se a anterior foi", async () => {
    const velha = await novaGuia({ criada: antes(120) });
    await enviar(velha);
    caixa = [];
    const nova = await novaGuia({ criada: antes(30) });
    expect(await enviar(nova)).toMatchObject({ ok: true });
    expect(caixa[0]).toMatch(/\|true$/);
    const g1 = await novaGuia({ tipo: "DCTFWEB", criada: antes(20) });
    const g2 = await novaGuia({ tipo: "DCTFWEB", criada: antes(10) });
    expect(await enviar(g1)).toMatchObject({ ok: false, erro: expect.stringMatching(/mais nova/) });
    caixa = [];
    await enviar(g2);
    expect(caixa[0]).toMatch(/\|false$/);
  });

  describe("o automático", () => {
    const ligar = (desde: Date) => getPrisma().company.update({ where: { id: ids.a }, data: { guiasPorEmailDesde: desde } });

    it("manda só a guia de depois de ligado, passada a espera, e uma vez só em duas passadas juntas", async () => {
      await ligar(antes(90));
      const antiga = await novaGuia({ criada: antes(100), tipo: "DARF" });
      const naVez = await novaGuia({ criada: antes(20), tipo: "FGTS" });
      const esperando = await novaGuia({ criada: antes(5), tipo: "PARCELA" });
      const r = await Promise.all([enviarGuiasAutomaticas(ids.t, AGORA, deps), enviarGuiasAutomaticas(ids.t, AGORA, deps)]);
      expect(r[0]!.enviadas + r[1]!.enviadas).toBe(1);
      expect(caixa).toHaveLength(2);
      expect((await envios(naVez))[0]).toMatchObject({ situacao: "ENVIADO", automatico: true, feitoPorId: null });
      expect(await envios(antiga)).toEqual([]);
      expect(await envios(esperando)).toEqual([]);
      const log = await getPrisma().auditLog.findFirst({ where: { tenantId: ids.t, entityId: naVez } });
      expect(log).toMatchObject({ userId: null, actorName: "Guias por e-mail", action: "autorizacoes.guia_por_email" });
    });

    it("cancelada não sai, e cancelar depois de sair é recusado", async () => {
      await ligar(antes(90));
      const g = await novaGuia({ criada: antes(20) });
      expect(await cancelarEnvioAutomatico({ tenantId: ids.t, userId: ids.u, guiaId: g })).toEqual({ ok: true });
      expect(await enviarGuiasAutomaticas(ids.t, AGORA, deps)).toEqual({ enviadas: 0, aConferir: 0 });
      expect(await cancelarEnvioAutomatico({ tenantId: ids.t, userId: ids.u, guiaId: g })).toMatchObject({ ok: false });
      // A pessoa ainda manda quando quiser.
      expect(await enviar(g)).toMatchObject({ ok: true });
    });

    it("falha não é tentada de novo sozinha, e o PDF suspeito espera uma pessoa", async () => {
      await ligar(antes(90));
      const g = await novaGuia({ criada: antes(20) });
      texto = "CNPJ 99.888.777/0001-00";
      expect(await enviarGuiasAutomaticas(ids.t, AGORA, deps)).toEqual({ enviadas: 0, aConferir: 1 });
      texto = "";
      expect(await enviarGuiasAutomaticas(ids.t, AGORA, deps)).toEqual({ enviadas: 0, aConferir: 0 });
      expect(caixa).toEqual([]);
      expect((await envios(g))[0]).toMatchObject({ situacao: "FALHOU" });
    });

    it("sem contato a vez não é gasta; envio preso vai para conferência", async () => {
      await getPrisma().company.update({ where: { id: ids.b }, data: { guiasPorEmailDesde: antes(90) } });
      const semContato = await novaGuia({ companyId: ids.b, criada: antes(20) });
      await enviarGuiasAutomaticas(ids.t, AGORA, deps);
      expect(await envios(semContato)).toEqual([]);

      const presa = await novaGuia();
      await getPrisma().guiaEnvio.create({
        data: {
          tenantId: ids.t, guiaId: presa, situacao: "ENVIANDO", chaveAberta: presa, iniciadoEm: antes(31),
          destinatarios: { create: [{ nome: "Ana", email: "ana@exemplo.test", situacao: "ENVIANDO" }, { nome: "Bia", email: "bia@exemplo.test" }] },
        },
      });
      expect(await enviarGuiasAutomaticas(ids.t, AGORA, deps)).toEqual({ enviadas: 0, aConferir: 1 });
      const [e] = await envios(presa);
      expect(e).toMatchObject({ situacao: "CONFERIR", chaveAberta: null });
      expect(e!.destinatarios.map((d) => d.situacao)).toEqual(["CONFERIR", "FALHOU"]);
      expect(caixa).toEqual([]);
    });

    it("só liga a empresa com contato que recebe", async () => {
      expect(await definirAutomatico({ tenantId: ids.t, userId: ids.u, companyId: ids.b, ligar: true })).toMatchObject({ ok: false });
      expect(await definirAutomatico({ tenantId: ids.t, userId: ids.u, companyId: ids.a, ligar: true })).toEqual({ ok: true });
      expect(await definirAutomatico({ tenantId: ids.t, userId: ids.u, companyId: ids.a, ligar: false })).toEqual({ ok: true });
    });
  });
});
