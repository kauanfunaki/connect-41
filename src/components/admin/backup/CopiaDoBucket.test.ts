import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CopiaDoBucket } from "./CopiaDoBucket";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

// A cópia do bucket dos Arquivos na tela de backup (12/12/2026, MIG-1120).
const html = (p: React.ComponentProps<typeof CopiaDoBucket>) => renderToStaticMarkup(React.createElement(CopiaDoBucket, p));

describe("CopiaDoBucket", () => {
  it("ligada: o selo verde e os números do espelho", () => {
    const h = html({ arquivos: { ok: true, arquivos: 12_345, bytes: 3 * 1024 ** 3, apagadosHoje: 4, bucket: "connect41-arquivos-copia" } });
    expect(h).toContain(">Ligada<");
    expect(h).toContain("text-success-fg");
    expect(h).toContain("12.345 arquivos, 3,0 GB · 4 para apagados hoje · para connect41-arquivos-copia");
  });

  it("falhou: o selo vermelho e o motivo da rodada", () => {
    const h = html({ arquivos: { ok: false, arquivos: null, bytes: null, apagadosHoje: null, bucket: "connect41-arquivos-copia" }, motivoDaRodada: "cópia dos Arquivos: o rclone sync parou" });
    expect(h).toContain(">Falhou<");
    expect(h).toContain("text-danger-fg");
    expect(h).toContain("cópia dos Arquivos: o rclone sync parou");
  });

  it("desligada e serviço antigo, em neutro", () => {
    expect(html({ arquivos: null })).toContain(">Desligada<");
    expect(html({ arquivos: undefined })).toContain(">Sem relatório<");
  });
});
