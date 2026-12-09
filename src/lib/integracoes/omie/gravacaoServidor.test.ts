import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// A base para gravar no Omie (08/12/2026, MEL-1150 fase 1, módulo 1), com um
// Omie de mentira — nenhuma chamada sai daqui. O "serviço" é o de contas a
// pagar, como a documentação o descreve (IncluirContaPagar com
// `codigo_lancamento_integracao`, ConsultarContaPagar pelo mesmo código); o
// módulo 4 é que vai usá-lo de verdade.

const logAudit = vi.fn<(a: unknown) => Promise<void>>(async () => undefined);
vi.mock("@/lib/audit", () => ({ logAudit: (a: unknown) => logAudit(a) }));

const modulo = { ligado: true, setores: ["bpo"] as string[] | null };
vi.mock("@/lib/modules", () => ({
  isModuleEnabled: async () => modulo.ligado,
  setoresDoModulo: async () => modulo.setores,
}));

let foraDoFoco: string | null = null;
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: async () => foraDoFoco }));

vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: async (_t: string, companyId: string) =>
    companyId === "sem-conta"
      ? { ok: false, erro: "Esta empresa não tem conta do Omie cadastrada (Configurações › Integrações)." }
      : { ok: true, conta: { cred: { appKey: `conta-${companyId}`, appSecret: "s" }, empresa: { id: companyId, nome: "Empresa de teste" } } },
}));

const { gravarNoOmie, novoCodigoDeIntegracao } = await import("./gravacaoServidor");
const { esquecerFilasEPausas } = await import("./fila");
const { codigoValido } = await import("./gravacao");

// ─── O Omie de mentira ──────────────────────────────────────────────────────

type Registro = { codigo_lancamento_omie: number; codigo_lancamento_integracao: string; valor_documento: number; data_vencimento: string };

function omieFalso(opcoes: { recusar?: string; semResposta?: "inclusao" | "tudo"; releituraFalha?: boolean } = {}) {
  const registros = new Map<string, Registro>();
  const chamadas: { call: string; param: Record<string, unknown> }[] = [];
  let proximo = 7000;
  const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
  const f = (async (_url: string, init: RequestInit) => {
    const { call, param } = JSON.parse(String(init.body)) as { call: string; param: Record<string, unknown>[] };
    chamadas.push({ call, param: param[0] });
    const p = param[0];
    if (call === "IncluirContaPagar") {
      if (opcoes.semResposta) {
        // O pedido chega e o Omie grava, mas a resposta se perde.
        const codigo = String(p.codigo_lancamento_integracao);
        if (!registros.has(codigo)) registros.set(codigo, { codigo_lancamento_omie: proximo++, codigo_lancamento_integracao: codigo, valor_documento: Number(p.valor_documento), data_vencimento: String(p.data_vencimento) });
        return new Response("<html>gateway</html>", { status: 502 });
      }
      if (opcoes.recusar) return responder({ faultstring: opcoes.recusar, faultcode: "SOAP-ENV:Client-8" }, 500);
      const codigo = String(p.codigo_lancamento_integracao);
      if (registros.has(codigo)) {
        return responder({ faultstring: `ERROR: Conta a pagar já cadastrada para o código de integração [${codigo}] !`, faultcode: "SOAP-ENV:Client-102" }, 500);
      }
      const r = { codigo_lancamento_omie: proximo++, codigo_lancamento_integracao: codigo, valor_documento: Number(p.valor_documento), data_vencimento: String(p.data_vencimento) };
      registros.set(codigo, r);
      return responder({ codigo_lancamento_omie: r.codigo_lancamento_omie, codigo_lancamento_integracao: codigo, codigo_status: "0", descricao_status: "Lançamento cadastrado com sucesso!" });
    }
    if (call === "ConsultarContaPagar") {
      if (opcoes.releituraFalha || opcoes.semResposta === "tudo") return new Response("", { status: 503 });
      const r = [...registros.values()].find(
        (x) => x.codigo_lancamento_integracao === p.codigo_lancamento_integracao || x.codigo_lancamento_omie === p.codigo_lancamento_omie
      );
      return r ? responder(r) : responder({ faultstring: "ERROR: Lançamento não cadastrado!", faultcode: "SOAP-ENV:Client-5" }, 500);
    }
    return responder({ faultstring: `ERROR: método ${call} fora do teste` }, 500);
  }) as unknown as typeof fetch;
  return { f, registros, chamadas };
}

// ─── O pedido ───────────────────────────────────────────────────────────────

const ctx = (c: Partial<AuthContext> = {}): AuthContext => ({
  userId: "u-1",
  tenantId: "t-1",
  homeTenantId: "t-1",
  role: "SECTOR_USER",
  sectors: ["bpo"],
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
  ...c,
});

const espelho = vi.fn(async (corpo: unknown) => ({ omieTitleId: String((corpo as Registro).codigo_lancamento_omie) }));

function pedido(f: typeof fetch, codigo: string | null, extra: Partial<Parameters<typeof gravarNoOmie>[0]> = {}) {
  return gravarNoOmie({
    ctx: ctx(),
    companyId: "empresa-1",
    moduloDoConnect: "bpo_contas_pagar",
    nivel: "gravar",
    acao: "conta_pagar.incluir",
    mudancas: [{ campo: "valor", rotulo: "Valor", antes: null, depois: "R$ 150,00" }],
    codigoDeIntegracao: codigo,
    entidade: { tipo: "FinanceEntry", id: "conta-1" },
    gravacao: {
      modulo: "financas/contapagar",
      metodo: "IncluirContaPagar",
      param: { codigo_lancamento_integracao: codigo, valor_documento: 150, data_vencimento: "10/12/2026" },
    },
    releitura: (r) => ({
      modulo: "financas/contapagar",
      metodo: "ConsultarContaPagar",
      param: r?.codigos.codigo_lancamento_omie ? { codigo_lancamento_omie: Number(r.codigos.codigo_lancamento_omie) } : { codigo_lancamento_integracao: codigo },
    }),
    aoReler: espelho,
    opcoes: { fetch: f },
    ...extra,
  });
}

beforeEach(() => {
  esquecerFilasEPausas();
  logAudit.mockClear();
  espelho.mockClear();
  modulo.ligado = true;
  modulo.setores = ["bpo"];
  foraDoFoco = null;
});

describe("gravarNoOmie", () => {
  it("grava, relê o registro, atualiza o espelho e audita com a resposta do Omie", async () => {
    const omie = omieFalso();
    const codigo = novoCodigoDeIntegracao();
    const r = await pedido(omie.f, codigo);
    expect(r).toMatchObject({ ok: true, resultado: "gravado", mensagem: "Gravado no Omie: Lançamento cadastrado com sucesso!", registro: { omieTitleId: "7000" }, aviso: null });
    expect(omie.chamadas.map((c) => c.call)).toEqual(["IncluirContaPagar", "ConsultarContaPagar"]);
    // A releitura vai pelo código do Omie que a gravação devolveu.
    expect(omie.chamadas[1].param).toEqual({ codigo_lancamento_omie: 7000 });
    expect(espelho).toHaveBeenCalledTimes(1);
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit.mock.calls[0][0]).toMatchObject({
      tenantId: "t-1",
      userId: "u-1",
      action: "integration.omie.gravacao",
      entityType: "FinanceEntry",
      entityId: "conta-1",
      ok: true,
      metadata: {
        companyId: "empresa-1",
        acao: "conta_pagar.incluir",
        metodo: "IncluirContaPagar",
        codigoDeIntegracao: codigo,
        resultado: "gravado",
        releido: true,
        mudancas: [{ campo: "valor", depois: "R$ 150,00" }],
        respostaDoOmie: { codigoStatus: "0", descricaoStatus: "Lançamento cadastrado com sucesso!", codigos: { codigo_lancamento_omie: "7000" } },
      },
    });
  });

  it("não duplica: a mesma gravação de novo, com o mesmo código, vira 'já existia' e relê o mesmo registro", async () => {
    const omie = omieFalso();
    const codigo = novoCodigoDeIntegracao();
    const primeira = await pedido(omie.f, codigo);
    const segunda = await pedido(omie.f, codigo);
    expect(primeira).toMatchObject({ ok: true, resultado: "gravado" });
    expect(segunda).toMatchObject({ ok: true, resultado: "ja_existia", registro: { omieTitleId: "7000" } });
    expect(segunda.ok && segunda.mensagem).toMatch(/nada foi duplicado/);
    expect(omie.registros.size).toBe(1);
    // As duas inclusões levaram o mesmo código; a releitura da segunda foi por ele.
    const inclusoes = omie.chamadas.filter((c) => c.call === "IncluirContaPagar");
    expect(inclusoes.map((c) => c.param.codigo_lancamento_integracao)).toEqual([codigo, codigo]);
    expect(omie.chamadas.at(-1)).toEqual({ call: "ConsultarContaPagar", param: { codigo_lancamento_integracao: codigo } });
    expect(logAudit.mock.calls[1][0]).toMatchObject({ ok: true, metadata: { resultado: "ja_existia" } });
  });

  it("duas abas confirmando juntas: a fila de escrita põe uma atrás da outra, e o Omie fica com um registro", async () => {
    const omie = omieFalso();
    const codigo = novoCodigoDeIntegracao();
    const [a, b] = await Promise.all([pedido(omie.f, codigo), pedido(omie.f, codigo)]);
    expect([a, b].map((r) => r.ok && r.resultado).sort()).toEqual(["gravado", "ja_existia"]);
    expect(omie.registros.size).toBe(1);
  });

  it("sem resposta do Omie: relê pelo código e confirma que chegou, sem gravar de novo", async () => {
    const omie = omieFalso({ semResposta: "inclusao" });
    const codigo = novoCodigoDeIntegracao();
    const r = await pedido(omie.f, codigo);
    expect(r).toMatchObject({ ok: true, resultado: "gravado", registro: { omieTitleId: "7000" } });
    expect(omie.chamadas.filter((c) => c.call === "IncluirContaPagar")).toHaveLength(1);
    expect(logAudit.mock.calls[0][0]).toMatchObject({ ok: true, metadata: { resultado: "gravado_sem_resposta" } });
  });

  it("sem resposta e sem releitura: erro que manda conferir no Omie, e a tentativa fica na auditoria", async () => {
    const omie = omieFalso({ semResposta: "tudo" });
    const r = await pedido(omie.f, novoCodigoDeIntegracao());
    expect(r).toMatchObject({ ok: false, motivo: "sem_resposta" });
    expect(!r.ok && r.erro).toMatch(/Confira no Omie antes de tentar de novo/);
    expect(logAudit.mock.calls[0][0]).toMatchObject({ ok: false, metadata: { resultado: "sem_resposta" } });
  });

  it("erro do Omie vira mensagem para a tela, sem o 'ERROR:', e a recusa fica na auditoria com o que o Omie disse", async () => {
    const omie = omieFalso({ recusar: "ERROR: O campo [codigo_categoria] não foi informado!" });
    const r = await pedido(omie.f, novoCodigoDeIntegracao());
    expect(r).toEqual({ ok: false, motivo: "recusa", erro: "O Omie recusou a gravação: O campo [codigo_categoria] não foi informado!" });
    expect(espelho).not.toHaveBeenCalled();
    expect(logAudit).toHaveBeenCalledTimes(1);
    expect(logAudit.mock.calls[0][0]).toMatchObject({
      action: "integration.omie.gravacao",
      ok: false,
      metadata: { resultado: "recusado", tipoDaFalha: "recusa", respostaDoOmie: "O campo [codigo_categoria] não foi informado!" },
    });
  });

  it("gravou, mas a releitura falhou: sucesso com o aviso, e a auditoria diz que não releu", async () => {
    const omie = omieFalso({ releituraFalha: true });
    const r = await pedido(omie.f, novoCodigoDeIntegracao());
    expect(r).toMatchObject({ ok: true, resultado: "gravado", registro: null, aviso: expect.stringMatching(/próxima leitura/) });
    expect(logAudit.mock.calls[0][0]).toMatchObject({ ok: true, metadata: { releido: false } });
  });

  it("sem permissão recusa antes de chamar o Omie: outro setor, Diretoria, assinatura vencida, módulo desligado", async () => {
    const omie = omieFalso();
    const codigo = novoCodigoDeIntegracao();
    const outroSetor = await pedido(omie.f, codigo, { ctx: ctx({ sectors: ["fiscal"] }) });
    expect(outroSetor).toMatchObject({ ok: false, motivo: "permissao", erro: expect.stringMatching(/setor que opera este módulo/) });
    expect(await pedido(omie.f, codigo, { ctx: ctx({ role: "READONLY", sectors: [] }) })).toMatchObject({ ok: false, motivo: "permissao" });
    expect(await pedido(omie.f, codigo, { ctx: ctx({ subscriptionReadOnly: true }) })).toMatchObject({ ok: false, motivo: "permissao" });
    // Desfazer pede o administrador do setor: o usuário comum grava, mas não desfaz.
    expect(await pedido(omie.f, codigo, { nivel: "desfazer" })).toMatchObject({ ok: false, motivo: "permissao", erro: expect.stringMatching(/administrador/) });
    modulo.ligado = false;
    expect(await pedido(omie.f, codigo, { ctx: ctx({ role: "ADMIN" }) })).toMatchObject({ ok: false, motivo: "permissao", erro: expect.stringMatching(/não está ligado/) });
    expect(omie.chamadas).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it("o setor que opera o módulo decide: transferido para outro setor, quem é de lá grava", async () => {
    modulo.setores = ["financeiro"];
    const omie = omieFalso();
    expect(await pedido(omie.f, novoCodigoDeIntegracao())).toMatchObject({ ok: false, motivo: "permissao" });
    expect(await pedido(omie.f, novoCodigoDeIntegracao(), { ctx: ctx({ sectors: ["financeiro"] }) })).toMatchObject({ ok: true });
  });

  it("fora da empresa em foco, sem conta do Omie, código inválido ou conferência do módulo: recusa sem chamar o Omie", async () => {
    const omie = omieFalso();
    foraDoFoco = "Você está trabalhando em outra empresa.";
    expect(await pedido(omie.f, novoCodigoDeIntegracao())).toMatchObject({ ok: false, motivo: "foco" });
    foraDoFoco = null;
    expect(await pedido(omie.f, novoCodigoDeIntegracao(), { companyId: "sem-conta" })).toMatchObject({ ok: false, motivo: "conta" });
    expect(await pedido(omie.f, "qualquer-coisa")).toMatchObject({ ok: false, motivo: "codigo" });
    expect(await pedido(omie.f, novoCodigoDeIntegracao(), { conferirAntes: async () => "O título mudou no Omie desde a prévia." })).toEqual({
      ok: false,
      motivo: "conferencia",
      erro: "O título mudou no Omie desde a prévia.",
    });
    expect(omie.chamadas).toEqual([]);
  });
});

describe("o código de integração na gravação", () => {
  it("módulo que esquece o código no parâmetro não grava (erro de programação, antes de chamar o Omie)", async () => {
    const omie = omieFalso();
    const codigo = novoCodigoDeIntegracao();
    await expect(
      pedido(omie.f, codigo, { gravacao: { modulo: "financas/contapagar", metodo: "IncluirContaPagar", param: { valor_documento: 150 } } })
    ).rejects.toThrow(/não leva o código de integração/);
    expect(omie.chamadas).toEqual([]);
  });
});

describe("novoCodigoDeIntegracao", () => {
  it("C41 e 17 letras ou algarismos, diferente a cada prévia", () => {
    const a = novoCodigoDeIntegracao();
    const b = novoCodigoDeIntegracao();
    expect(codigoValido(a)).toBe(true);
    expect(a).toHaveLength(20);
    expect(a).not.toBe(b);
  });
});
