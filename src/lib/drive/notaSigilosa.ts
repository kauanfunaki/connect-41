// A nota sigilosa de um arquivo dos Arquivos (11/12/2026, MIG-1120 passo C).
//
// Na carga das pastas de rede, parte dos arquivos traz uma senha no próprio
// nome ("extrato senha 0000.pdf"). Decisão do Kauan (06/12/2026, decisão 13):
// o arquivo entra com o nome sem a senha, e o nome original vai como nota
// cifrada, que só a Controladoria vê e edita. A nota nunca aparece em log,
// nome, busca, zip, PR ou nota do Obsidian; a Auditoria registra quem abriu,
// sem o conteúdo.
//
// Aqui só as regras puras (quem vê, quem edita, o texto que vale, e como
// separar a senha do nome). O que toca o banco e a cifra está em
// ./notaSigilosaServidor.ts — este arquivo é importado pela tela.

import type { AuthContext } from "@/lib/auth/context";
import { canActOnSector } from "@/lib/auth/papeis";

/** O setor dono das notas sigilosas. */
export const SETOR_DA_NOTA_SIGILOSA = "controladoria";

/** O tamanho máximo da nota, em caracteres. */
export const TAMANHO_MAXIMO_DA_NOTA = 500;

type Quem = Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">;

/**
 * Quem vê a nota: só quem é do setor Controladoria — pela lista de setores da
 * pessoa, não pelo papel.
 *
 * De propósito, NÃO é `canViewSector`: aquela régua abre tudo para o
 * Administrador, o Super Admin e a Diretoria (`isFullAccess`). O pedido é "só a
 * Controladoria", e a nota guarda senha de cliente; um administrador que não é
 * da Controladoria não vê nem o indicador. Para ver, ele precisa estar no setor
 * (o cadastro do usuário diz), e isso fica à vista de quem administra.
 */
export function podeVerNotaSigilosa(ctx: Pick<Quem, "sectors">): boolean {
  return ctx.sectors.includes(SETOR_DA_NOTA_SIGILOSA);
}

/**
 * Quem edita (grava, troca ou apaga) a nota: quem vê e também pode agir no
 * setor — `canActOnSector` barra a Diretoria e a assinatura em somente leitura.
 * Apagar a nota é editar (o arquivo continua), então não passa pelo
 * `podeExcluir`, que é só do administrador.
 */
export function podeEditarNotaSigilosa(ctx: Quem): boolean {
  return podeVerNotaSigilosa(ctx) && ctx.role !== "READONLY" && canActOnSector(ctx, SETOR_DA_NOTA_SIGILOSA);
}

/** O texto que vale para gravar: sem espaço nas pontas; vazio quer dizer apagar a nota. */
export function lerNotaSigilosa(texto: string | null | undefined): { ok: true; texto: string | null } | { ok: false; erro: string } {
  const t = (texto ?? "").trim();
  if (!t) return { ok: true, texto: null };
  if (t.length > TAMANHO_MAXIMO_DA_NOTA) return { ok: false, erro: `A nota passa de ${TAMANHO_MAXIMO_DA_NOTA} caracteres.` };
  return { ok: true, texto: t };
}

// ─── Separar a senha do nome (para a carga da pasta de rede) ─────────────────

/**
 * As palavras que anunciam uma senha no nome, sem caixa: "senha", "senha:",
 * "sen.", "pwd", "pass". Cada uma precisa vir como palavra inteira ("passaporte"
 * e "senhas" não contam) e seguida de um valor.
 */
const PALAVRA_DA_SENHA = String.raw`(?:senha|sen\.|pwd|pass)`;

/**
 * A palavra, o separador e o valor. O separador é ":", "=", "-", "_" ou espaço
 * (nada depois de "sen."); o valor vai até o próximo espaço ou "_", que nos
 * nomes da pasta de rede separam palavras.
 */
const SENHA_NO_NOME = new RegExp(
  String.raw`(^|[\s_\-(\[])` + PALAVRA_DA_SENHA + String.raw`(?:\s*[:=]\s*|[\s_\-]+|(?<=\.)\s*)([^\s_()\[\]]+)`,
  "gi"
);

/** A extensão: um ponto e até 8 letras ou números, com ao menos uma letra (".1234" não é extensão). */
const EXTENSAO = /\.(?=[A-Za-z0-9]{0,7}[A-Za-z])[A-Za-z0-9]{1,8}$/;

/** O nome que sobra quando o nome inteiro era a senha. */
export const NOME_SEM_NADA = "arquivo";

/**
 * Separa a senha do nome de um arquivo: `nomeLimpo` é o nome sem a palavra e o
 * valor, com a extensão de antes; `temSenha` diz se achou. Quando acha, o nome
 * original inteiro é o que vai para a nota sigilosa (quem chama grava).
 *
 * "extrato senha 0000.pdf" → { nomeLimpo: "extrato.pdf", temSenha: true }.
 */
export function separarSenhaDoNome(nomeOriginal: string): { nomeLimpo: string; temSenha: boolean } {
  const ext = EXTENSAO.exec(nomeOriginal)?.[0] ?? "";
  const base = ext ? nomeOriginal.slice(0, -ext.length) : nomeOriginal;
  let achou = false;
  const semSenha = base.replace(SENHA_NO_NOME, (_todo, antes: string, valor: string) => {
    achou = true;
    // O que vinha antes fica: o separador ("_", "-", espaço) ou o "(" do par
    // que fica vazio e sai logo abaixo. No nome separado por hífen
    // ("extrato-senha-0000-marco"), o valor vai até o próximo hífen.
    const corte = antes === "-" ? valor.indexOf("-") : -1;
    return corte > 0 ? antes + valor.slice(corte + 1) : antes;
  });
  if (!achou) return { nomeLimpo: nomeOriginal, temSenha: false };
  const limpo = semSenha
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s*-[\s-]*-\s*/g, (m) => (/\s/.test(m) ? " - " : "-"))
    .replace(/_{2,}/g, "_")
    .replace(/_\s+|\s+_/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s_\-.]+|[\s_\-.]+$/g, "");
  return { nomeLimpo: `${limpo || NOME_SEM_NADA}${ext}`, temSenha: true };
}
