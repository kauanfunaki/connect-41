import { getPrisma } from "@/lib/prisma";
import { cifradoComAChaveAtual, decryptSecret, encryptSecret, pareceCifrado } from "@/lib/crypto";

// Recifrar os segredos com a chave atual (MEL-1157, 07/12/2026): depois de
// trocar a SECRETS_ENCRYPTION_KEY (com a anterior em SECRETS_ENCRYPTION_KEY_PREVIOUS),
// e para passar o formato antigo (sem id da chave) para o novo. Também cifra o
// usuário e o endereço das senhas do Apoio que ainda estão em texto.
//
// Por coluna, cada valor cai num destes:
// - na chave atual: já está no formato novo, com o id da chave atual (pula);
// - a recifrar: abre com a atual ou a anterior, e é regravado com a atual;
// - a cifrar: texto em claro numa coluna que pode tê-lo (usuário e endereço);
// - ilegível: não abre com nenhuma das chaves (fica como está, e é contado).
// A gravação confere que o valor não mudou desde a leitura (updateMany com o
// valor antigo no where): o que mudou no meio-tempo fica para a próxima.
// Nunca imprime valor, só contagens.

type Linha = Record<string, string | null>;
type Delegado = {
  findMany(args: {
    where?: Record<string, { not: null }>;
    select: Record<string, true>;
    orderBy: Record<string, "asc">;
    take: number;
    skip?: number;
    cursor?: Record<string, string>;
  }): Promise<Linha[]>;
  updateMany(args: { where: Record<string, string>; data: Record<string, string> }): Promise<{ count: number }>;
};

export interface ColunaCifrada {
  /** O delegado do Prisma (`tenantIntegration`). */
  modelo: string;
  /** A chave primária. */
  chave: string;
  coluna: string;
  /** A coluna pode ter texto em claro antigo, que passa a cifrado (o usuário e o endereço do cofre). */
  textoAntigo?: boolean;
  /** Lê só as linhas com a coluna preenchida: tabela grande em que quase toda linha está vazia. */
  soPreenchidas?: boolean;
}

/** Toda coluna gravada com `encryptSecret`. Coluna nova cifrada entra aqui. */
export const COLUNAS_CIFRADAS: readonly ColunaCifrada[] = [
  { modelo: "tenantIntegration", chave: "id", coluna: "configEnc" },
  { modelo: "tenantSmtpConfig", chave: "id", coluna: "passwordEnc" },
  { modelo: "tenantAiConfig", chave: "id", coluna: "apiKeyEnc" },
  { modelo: "bpoCredential", chave: "id", coluna: "passwordEnc" },
  { modelo: "bpoCredential", chave: "id", coluna: "username", textoAntigo: true },
  { modelo: "bpoCredential", chave: "id", coluna: "url", textoAntigo: true },
  { modelo: "githubOAuthAttempt", chave: "stateHash", coluna: "verifierEnc" },
  // O segredo dos webhooks da API (08/12/2026, FUN-1218): o Connect precisa dele para assinar.
  { modelo: "webhookEndpoint", chave: "id", coluna: "secretEnc" },
  // A nota sigilosa dos Arquivos (11/12/2026, MIG-1120 passo C). São ~160 mil
  // arquivos e poucos com nota: só as linhas preenchidas são lidas.
  { modelo: "driveFile", chave: "id", coluna: "sigilosaCifrada", soPreenchidas: true },
];

export type DestinoDoValor = "vazio" | "na-chave-atual" | "a-recifrar" | "a-cifrar" | "ilegivel";

/** O que fazer com um valor da coluna, e o valor novo quando há o que gravar. Função pura sobre o crypto. */
export function destinoDoValor(valor: string | null, textoAntigo: boolean): { destino: DestinoDoValor; novo?: string } {
  if (!valor) return { destino: "vazio" };
  if (cifradoComAChaveAtual(valor)) return { destino: "na-chave-atual" };
  if (!pareceCifrado(valor)) return textoAntigo ? { destino: "a-cifrar", novo: encryptSecret(valor) } : { destino: "ilegivel" };
  try {
    return { destino: "a-recifrar", novo: encryptSecret(decryptSecret(valor)) };
  } catch {
    return { destino: "ilegivel" };
  }
}

export type ContagemDaColuna = Record<DestinoDoValor, number> & { coluna: string; gravados: number; mudaram: number };

const PAGINA = 200;

export async function recifrarSegredos(opcoes: { aplicar: boolean }): Promise<ContagemDaColuna[]> {
  const prisma = getPrisma() as unknown as Record<string, Delegado>;
  const saida: ContagemDaColuna[] = [];
  for (const c of COLUNAS_CIFRADAS) {
    const conta: ContagemDaColuna = { coluna: `${c.modelo}.${c.coluna}`, vazio: 0, "na-chave-atual": 0, "a-recifrar": 0, "a-cifrar": 0, ilegivel: 0, gravados: 0, mudaram: 0 };
    let cursor: string | undefined;
    for (;;) {
      const linhas = await prisma[c.modelo].findMany({
        ...(c.soPreenchidas ? { where: { [c.coluna]: { not: null } } } : {}),
        select: { [c.chave]: true, [c.coluna]: true },
        orderBy: { [c.chave]: "asc" },
        take: PAGINA,
        ...(cursor ? { skip: 1, cursor: { [c.chave]: cursor } } : {}),
      });
      for (const l of linhas) {
        const { destino, novo } = destinoDoValor(l[c.coluna], !!c.textoAntigo);
        conta[destino]++;
        if (!opcoes.aplicar || novo === undefined) continue;
        const r = await prisma[c.modelo].updateMany({ where: { [c.chave]: l[c.chave]!, [c.coluna]: l[c.coluna]! }, data: { [c.coluna]: novo } });
        if (r.count === 1) conta.gravados++;
        else conta.mudaram++;
      }
      if (linhas.length < PAGINA) break;
      cursor = linhas[linhas.length - 1][c.chave]!;
    }
    saida.push(conta);
  }
  return saida;
}
