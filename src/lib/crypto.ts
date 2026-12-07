import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync } from "crypto";

// Criptografia simétrica para segredos guardados no banco: a configuração das
// integrações (TenantIntegration.configEnc), a senha SMTP, a chave de IA, o
// cofre de senhas do Apoio. Diferente dos segredos de app (JWT_ACCESS_SECRET
// etc.), que ficam só em env — aqui o segredo pertence ao tenant e precisa ser
// lido de volta em runtime para autenticar no sistema dele.
//
// A chave e a troca dela (MEL-1157, 07/12/2026):
// - SECRETS_ENCRYPTION_KEY é a chave atual: cifra tudo o que se grava. Precisa
//   de 32 caracteres ou mais e não pode ser o valor de exemplo do .env.example;
//   sem isso o servidor de produção não sobe (src/instrumentation.ts).
// - O cifrado novo leva o id da chave: "k2:<id>:<iv>:<tag>:<dados>". O id são 8
//   caracteres de um hash da chave derivada (não revela a chave) e diz qual
//   chave abre o valor.
// - SECRETS_ENCRYPTION_KEY_PREVIOUS (opcional) é a chave de antes, só para ler.
//   Para trocar: a atual vai para a _PREVIOUS, a nova entra na atual, e
//   `scripts/seguranca/recifrar-segredos.ts --aplicar` regrava tudo com a nova.
//   Depois disso a _PREVIOUS sai. Passo a passo em docs/SEGREDOS-CIFRADOS.md.
// - O cifrado antigo, sem prefixo ("<iv>:<tag>:<dados>"), continua lido: tenta a
//   chave atual e depois a anterior. O script de recifrar o passa para o novo.
// - Chave que não abre o valor lança ChaveDosSegredosErrada, para quem lê poder
//   falhar à vista em vez de tratar como "sem configuração".
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // recomendado para GCM
// Tag inteira (16 bytes) na ida e na volta: sem fixar o tamanho, o decipher aceita
// uma tag truncada, o que facilita forjar um payload (MEL-1032, 04/12/2026).
const AUTH_TAG_LENGTH = 16;
// Sal do scrypt da SECRETS_ENCRYPTION_KEY (não é segredo: só separa este cofre do dos tokens OAuth).
const SAL_DOS_TENANTS = "connect41-tenant-secrets";

export const VARIAVEL_DA_CHAVE = "SECRETS_ENCRYPTION_KEY";
export const VARIAVEL_DA_CHAVE_ANTERIOR = "SECRETS_ENCRYPTION_KEY_PREVIOUS";
/** O mínimo de caracteres da chave (MEL-1157). */
export const TAMANHO_MINIMO_DA_CHAVE = 32;
/** O valor de exemplo do .env.example: quem copiou o arquivo sem trocar. */
const VALOR_DE_EXEMPLO = "defina-um-segredo-forte";
const PREFIXO_V2 = "k2";

/** A chave configurada não abre o valor: a chave mudou sem a anterior configurada, ou o valor foi cifrado com outra. */
export class ChaveDosSegredosErrada extends Error {
  constructor(motivo: string) {
    super(`Não foi possível abrir um segredo guardado: ${motivo}. Confira a ${VARIAVEL_DA_CHAVE} (e a ${VARIAVEL_DA_CHAVE_ANTERIOR}, durante uma troca).`);
    this.name = "ChaveDosSegredosErrada";
  }
}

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

/**
 * O que há de errado com a chave dos segredos, ou null quando ela serve. O
 * servidor de produção não sobe com problema (src/instrumentation.ts).
 */
export function problemaDaChaveDosSegredos(valor: string | undefined = process.env[VARIAVEL_DA_CHAVE]): string | null {
  if (!valor) return `${VARIAVEL_DA_CHAVE} não configurada.`;
  if (valor.trim() === VALOR_DE_EXEMPLO) return `${VARIAVEL_DA_CHAVE} ainda é o valor de exemplo do .env.example.`;
  if (valor.length < TAMANHO_MINIMO_DA_CHAVE) return `${VARIAVEL_DA_CHAVE} com ${valor.length} caracteres: precisa de ${TAMANHO_MINIMO_DA_CHAVE} ou mais.`;
  // Uma letra repetida 32 vezes passa no tamanho e não é segredo nenhum.
  if (new Set(valor).size < 8) return `${VARIAVEL_DA_CHAVE} com pouca variedade de caracteres: gere uma aleatória (openssl rand -base64 48).`;
  return null;
}

type Chave = { id: string; valor: Buffer };

/** O id de uma chave derivada: 8 caracteres de um hash dela, que dizem qual chave abre o valor sem revelá-la. */
function idDaChave(chave: Buffer): string {
  return createHash("sha256").update("connect41-id-da-chave\u0000").update(chave).digest("hex").slice(0, 8);
}

function chaveDe(segredo: string): Chave {
  const valor = derivar(segredo, SAL_DOS_TENANTS);
  return { id: idDaChave(valor), valor };
}

function chaveAtual(): Chave {
  const configurada = process.env[VARIAVEL_DA_CHAVE];
  if (!configurada) {
    throw new Error(`${VARIAVEL_DA_CHAVE} não configurada — necessária para criptografar/decriptar segredos de tenant.`);
  }
  return chaveDe(configurada);
}

/** A atual e, se houver, a anterior: as que abrem um valor. */
function chavesDeLeitura(): Chave[] {
  const lista = [chaveAtual()];
  const anterior = process.env[VARIAVEL_DA_CHAVE_ANTERIOR];
  if (anterior && anterior !== process.env[VARIAVEL_DA_CHAVE]) lista.push(chaveDe(anterior));
  return lista;
}

/** O id da chave atual (o que vai no cifrado novo). */
export function idDaChaveAtual(): string {
  return chaveAtual().id;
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

const FORMATO_V2 = /^k2:([0-9a-f]{8}):([0-9a-f]+:[0-9a-f]+:[0-9a-f]*)$/;
const FORMATO_ANTIGO = /^[0-9a-f]{24}:[0-9a-f]+:[0-9a-f]*$/;

/** O valor tem a cara de um cifrado deste cofre (o novo, com id da chave, ou o antigo)? */
export function pareceCifrado(valor: string): boolean {
  return FORMATO_V2.test(valor) || FORMATO_ANTIGO.test(valor);
}

/** O valor já está no formato novo e com a chave atual: o script de recifrar o pula. */
export function cifradoComAChaveAtual(payload: string): boolean {
  const m = FORMATO_V2.exec(payload);
  return !!m && m[1] === idDaChaveAtual();
}

// Formato: k2:<id da chave>:<iv>:<authTag>:<ciphertext>, tudo em hex.
export function encryptSecret(plainText: string): string {
  const chave = chaveAtual();
  return `${PREFIXO_V2}:${chave.id}:${cifrar(plainText, chave.valor)}`;
}

export function decryptSecret(payload: string): string {
  const v2 = FORMATO_V2.exec(payload);
  if (v2) {
    const chave = chavesDeLeitura().find((c) => c.id === v2[1]);
    if (!chave) throw new ChaveDosSegredosErrada("o valor foi cifrado com uma chave que não está configurada");
    try {
      return decifrar(v2[2], chave.valor);
    } catch {
      throw new ChaveDosSegredosErrada("o valor não confere com a chave do id dele (adulterado?)");
    }
  }
  if (payload.startsWith(`${PREFIXO_V2}:`)) throw new Error("Payload criptografado em formato inválido.");
  // O formato antigo, sem id: a atual, depois a anterior. Formato quebrado não é
  // problema de chave: o erro de formato sai como está.
  const [ivHex, authTagHex, dataHex] = payload.split(":");
  if (!ivHex || !authTagHex || !dataHex) throw new Error("Payload criptografado em formato inválido.");
  for (const chave of chavesDeLeitura()) {
    try {
      return decifrar(payload, chave.valor);
    } catch {
      // a próxima
    }
  }
  throw new ChaveDosSegredosErrada("nenhuma das chaves configuradas abre o valor");
}

/**
 * Um código derivado da chave atual (HMAC-SHA256), para o que precisa ser refeito
 * no servidor sem ficar guardado: o token do link público de documento
 * (MEL-1157). `contexto` separa um uso do outro.
 */
export function codigoDerivado(contexto: string, valor: string): string {
  return createHmac("sha256", chaveAtual().valor).update(`${contexto}\u0000${valor}`).digest("hex");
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
