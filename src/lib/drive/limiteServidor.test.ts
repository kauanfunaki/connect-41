import { describe, expect, it } from "vitest";
import { tamanhoMaximoNoDrive } from "./limiteServidor";

const COM_BUCKET = {
  ARQUIVOS_S3_ENDPOINT: "https://conta.r2.cloudflarestorage.com",
  ARQUIVOS_S3_BUCKET: "arquivos-teste",
  ARQUIVOS_S3_ACCESS_KEY_ID: "id-de-teste",
  ARQUIVOS_S3_SECRET_ACCESS_KEY: "segredo-de-teste",
};

describe("tamanhoMaximoNoDrive", () => {
  it("100 MB com as quatro variáveis do bucket", () => {
    expect(tamanhoMaximoNoDrive(COM_BUCKET)).toBe(100 * 1024 * 1024);
  });

  it("10 MB sem as variáveis: os Arquivos ficam no disco", () => {
    expect(tamanhoMaximoNoDrive({})).toBe(10 * 1024 * 1024);
  });

  it("10 MB quando falta ou está em branco qualquer uma das quatro", () => {
    for (const falta of Object.keys(COM_BUCKET)) {
      expect(tamanhoMaximoNoDrive({ ...COM_BUCKET, [falta]: undefined })).toBe(10 * 1024 * 1024);
      expect(tamanhoMaximoNoDrive({ ...COM_BUCKET, [falta]: "  " })).toBe(10 * 1024 * 1024);
    }
  });
});
