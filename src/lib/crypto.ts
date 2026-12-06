import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";

// Criptografia simétrica para segredos guardados no banco (hoje só a senha SMTP
// por tenant em TenantSmtpConfig.passwordEnc). Diferente dos segredos de app
// (JWT_ACCESS_SECRET etc.), que ficam só em env — aqui o segredo pertence ao
// tenant e precisa ser lido de volta em runtime para autenticar no SMTP dele.
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // recomendado para GCM
// Tag inteira (16 bytes) na ida e na volta: sem fixar o tamanho, o decipher aceita
// uma tag truncada, o que facilita forjar um payload (MEL-1032, 04/12/2026).
const AUTH_TAG_LENGTH = 16;
// Sal do scrypt da SECRETS_ENCRYPTION_KEY (não é segredo: só separa este cofre do dos tokens OAuth).
const SAL_DOS_TENANTS = "connect41-tenant-secrets";

// A chave derivada fica guardada por segredo e sal: o scrypt é lento de
// propósito, e os tokens do Google e da Microsoft (MEL-1107) são lidos a cada
// reunião criada.
const chaves = new Map<string, Buffer>();
function derivar(segredo: string, sal: string): Buffer {
  const id = `${sal}\u0000${segredo}`;
  let chave = chaves.get(id);
  if (!chave) {
    // scrypt deriva uma chave de 32 bytes de qualquer string configurada, sem
    // exigir que o operador gere um hex de tamanho exato.
    chave = scryptSync(segredo, sal, 32);
    chaves.set(id, chave);
  }
  return chave;
}

function getKey(): Buffer {
  const chaveConfigurada = process.env.SECRETS_ENCRYPTION_KEY;
  if (!chaveConfigurada) {
    throw new Error("SECRETS_ENCRYPTION_KEY não configurada — necessária para criptografar/decriptar segredos de tenant.");
  }
  return derivar(chaveConfigurada, SAL_DOS_TENANTS);
}

function cifrar(plainText: string, key: Buffer): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decifrar(payload: string, key: Buffer): string {
  const [ivHex, authTagHex, dataHex] = payload.split(":");
  if (!ivHex || !authTagHex || !dataHex) {
    throw new Error("Payload criptografado em formato inválido.");
  }
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, "hex"), { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]);
  return decrypted.toString("utf8");
}

// Formato: <iv>:<authTag>:<ciphertext>, tudo em hex.
export function encryptSecret(plainText: string): string {
  return cifrar(plainText, getKey());
}

export function decryptSecret(payload: string): string {
  return decifrar(payload, getKey());
}

/**
 * O mesmo AES-256-GCM, com um segredo e um sal próprios (MEL-1107): para um
 * cofre que não usa a SECRETS_ENCRYPTION_KEY, como o dos tokens OAuth.
 */
export function encryptWithSecret(plainText: string, segredo: string, sal: string): string {
  return cifrar(plainText, derivar(segredo, sal));
}

export function decryptWithSecret(payload: string, segredo: string, sal: string): string {
  return decifrar(payload, derivar(segredo, sal));
}
