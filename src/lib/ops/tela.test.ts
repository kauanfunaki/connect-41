import { describe, expect, it } from "vitest";
import { chaveDaTelaDoOps, hrefDoOps, recorteDosRobos, sinalCurto, visaoDoOps } from "./tela";

const ler = (q: string) => new URLSearchParams(q);

describe("a tela do Orquestrador (MEL-1144)", () => {
  it("abre a visão pedida; sem ela, os filtros do histórico abrem o Histórico", () => {
    expect(visaoDoOps(ler(""))).toBe("automations");
    expect(visaoDoOps(ler("view=sites"))).toBe("sites");
    expect(visaoDoOps(ler("view=inventada"))).toBe("automations");
    expect(visaoDoOps(ler("watcher=bot&status=ERROR"))).toBe("history");
    expect(visaoDoOps(ler("page=2"))).toBe("history");
    expect(visaoDoOps(ler("page=1&view=automations"))).toBe("automations");
  });

  it("o recorte da faixa é Online ou Offline; o resto é todos", () => {
    expect(recorteDosRobos(ler("situacao=online"))).toBe("online");
    expect(recorteDosRobos(ler("situacao=offline"))).toBe("offline");
    expect(recorteDosRobos(ler("situacao=instavel"))).toBeNull();
    expect(recorteDosRobos(ler(""))).toBeNull();
  });

  it("a chave da tela não muda com o recorte nem com o Minhas, para a lista não remontar", () => {
    const base = chaveDaTelaDoOps({});
    expect(chaveDaTelaDoOps({ situacao: "offline", mine: "1" })).toBe(base);
    expect(chaveDaTelaDoOps({ view: "automations", page: "1" })).toBe(base);
    expect(chaveDaTelaDoOps({ view: "sites" })).not.toBe(base);
    expect(chaveDaTelaDoOps({ watcher: "bot", status: "ERROR" })).not.toBe(base);
    expect(chaveDaTelaDoOps({ view: ["apps", "sites"] })).toBe(chaveDaTelaDoOps({ view: "apps" }));
  });

  it("os links levam o recorte só aos Robôs e o Minhas aos Robôs e ao Histórico", () => {
    expect(hrefDoOps({})).toBe("/ops");
    expect(hrefDoOps({ situacao: "offline" })).toBe("/ops?situacao=offline");
    expect(hrefDoOps({ situacao: "online", minhas: true })).toBe("/ops?situacao=online&mine=1");
    expect(hrefDoOps({ visao: "history", minhas: true, situacao: "online" })).toBe("/ops?view=history&mine=1");
    expect(hrefDoOps({ visao: "sites", minhas: true, situacao: "online" })).toBe("/ops?view=sites");
  });

  it("o último sinal mostra a hora quando foi hoje e o dia quando não", () => {
    const agora = new Date("2026-12-06T17:30:00Z").getTime();
    expect(sinalCurto("2026-12-06T17:02:00Z", agora)).toBe("14:02");
    expect(sinalCurto("2026-12-05T12:15:00Z", agora)).toBe("05/12");
    expect(sinalCurto(null, agora)).toBe("sem sinal");
  });
});
