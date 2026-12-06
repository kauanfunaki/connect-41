// Tira a senha de qualquer texto que possa carregar a URL do banco antes de ir
// para log, tela ou resposta HTTP.
//
// Por quê: o driver `mariadb` monta a mensagem de "error parsing connection
// string" com a URL inteira, senha incluída (aconteceu em 28/09/2026 num script
// de teste de conexão), e scripts antigos imprimiam `process.env.DATABASE_URL`
// no console do EasyPanel. O `@prisma/adapter-mariadb` 7.10 já troca a mensagem
// do parser no caminho do app, mas script, rota de saúde e log de erro passam
// por aqui também.

/** `esquema://usuario:senha@` → `esquema://usuario:***@` (mysql, mariadb, mongodb, redis, postgres…). */
const CREDENCIAL_NA_URL = /([a-z][a-z0-9+.-]*:\/\/)([^:@/\s]*):([^@\s]*)@/gi;

/** `password=...`, `senha=...` em query string ou texto chave=valor. */
const SENHA_EM_PARAMETRO = /\b(password|senha|pwd)=([^&\s;'"]+)/gi;

export function mascararUrlDoBanco(texto: string): string {
  return texto
    .replace(CREDENCIAL_NA_URL, (_tudo, esquema: string, usuario: string) => `${esquema}${usuario}:***@`)
    .replace(SENHA_EM_PARAMETRO, (_tudo, chave: string) => `${chave}=***`);
}

/** Mensagem de um erro qualquer, já mascarada. Inclui a causa, que o driver usa para o erro real. */
export function mensagemDeErroDoBanco(erro: unknown): string {
  const partes: string[] = [];
  let atual: unknown = erro;
  for (let i = 0; i < 3 && atual; i++) {
    partes.push(atual instanceof Error ? atual.message : String(atual));
    atual = atual instanceof Error ? atual.cause : undefined;
  }
  return mascararUrlDoBanco(partes.join(" ← causa: "));
}
