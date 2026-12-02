import { afterEach, describe, expect, it, vi } from "vitest";
import { apontarWebhookDaEvolution, urlDoAviso } from "./enderecoDosAvisos";

// O que se testa (21/10): o Connect troca só a URL do aviso, sem perder os
// eventos e o segredo. (Os casos do Chatwoot saíram com ele, 02/12/2026.)

function resposta(status: number, corpo: unknown) {
  return new Response(typeof corpo === "string" ? corpo : JSON.stringify(corpo), { status });
}

afterEach(() => vi.unstubAllGlobals());

describe("urlDoAviso", () => {
  it("junta o domínio e o caminho sem barra dobrada", () => {
    expect(urlDoAviso("https://app.useconnect.com.br/", "/api/x")).toBe("https://app.useconnect.com.br/api/x");
  });
});

describe("apontarWebhookDaEvolution", () => {
  const CONFIG = { baseUrl: "https://evo.41.com.br", instance: "recrutamento", apiKey: "k", webhookSecret: "s3gredo" };
  const URL_EVO = "https://app.useconnect.com.br/api/integrations/whatsapp/webhook/int1";

  it("grava de volta com a URL nova, os eventos de antes e o segredo", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        resposta(200, {
          enabled: true,
          url: "https://connect.41contabil.com.br/api/integrations/whatsapp/webhook/int1",
          headers: { "x-connect-secret": "s3gredo", outro: "1" },
          events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"],
          webhookByEvents: false,
          webhookBase64: true,
        })
      )
      .mockResolvedValueOnce(resposta(201, { ok: true }));
    vi.stubGlobal("fetch", fetch);
    const r = await apontarWebhookDaEvolution(CONFIG, URL_EVO);
    expect(r).toMatchObject({ ok: true, mudou: true });
    expect(fetch.mock.calls[1]![0]).toBe("https://evo.41.com.br/webhook/set/recrutamento");
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({
      webhook: {
        enabled: true,
        url: URL_EVO,
        headers: { "x-connect-secret": "s3gredo", outro: "1" },
        byEvents: false,
        base64: true,
        events: ["MESSAGES_UPSERT", "CONNECTION_UPDATE"],
      },
    });
  });

  it("sem eventos, vai o MESSAGES_UPSERT; sem segredo na conexão, recusa", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(resposta(200, {})).mockResolvedValueOnce(resposta(201, {}));
    vi.stubGlobal("fetch", fetch);
    await apontarWebhookDaEvolution(CONFIG, URL_EVO);
    expect(JSON.parse(fetch.mock.calls[1]![1].body).webhook.events).toEqual(["MESSAGES_UPSERT"]);
    expect(await apontarWebhookDaEvolution({ ...CONFIG, webhookSecret: "" }, URL_EVO)).toMatchObject({ ok: false });
  });

  it("já certo, não grava", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(resposta(200, { enabled: true, url: URL_EVO, headers: { "x-connect-secret": "s3gredo" } }));
    vi.stubGlobal("fetch", fetch);
    expect(await apontarWebhookDaEvolution(CONFIG, URL_EVO)).toEqual({ ok: true, mudou: false, antes: URL_EVO });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
