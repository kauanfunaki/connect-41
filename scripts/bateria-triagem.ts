// A bateria da triagem dos chamados (02/12/2026, TES-982): cinco pedidos por
// categoria passam pela classificação real da triagem — o mesmo `classificar`,
// com os exemplos do histórico, a chave e o agente do escritório — e o
// relatório mostra a categoria esperada × a da IA, a taxa de acerto por
// categoria e os casos em que ela errou, com a descrição usada.
//
// No PowerShell, com a DATABASE_URL do .env.localdev trocando o banco por
// connect41_verificacao (a variável do ambiente vence a do arquivo; o arquivo
// dá a SECRETS_ENCRYPTION_KEY, que abre a chave de IA gravada):
//
//   npx prisma generate
//   $env:DATABASE_URL = 'mysql://…/connect41_verificacao'
//   npx tsx --env-file=.env.localdev scripts/bateria-triagem.ts                       # lista os escritórios
//   npx tsx --env-file=.env.localdev scripts/bateria-triagem.ts --tenant <id> --saida .local/bateria-triagem.md
//   Remove-Item Env:DATABASE_URL
//
// **Não abre chamado.** Chama só a classificação, sem criar rascunho, chamado,
// evento ou aviso: nada entra na fila nem notifica alguém. O que fica no banco é
// o que toda chamada de IA deixa — uma linha de execução do agente
// `triagem_chamados` (AgentRun), que conta no teto e no limite do dia.
//
// **Só roda no banco de verificação.** O nome do banco da DATABASE_URL precisa
// terminar em `_verificacao`; outro banco só com `--banco <nome>` igual ao da
// URL — decisão explícita de quem roda, nunca padrão.
//
// Pré-requisitos no escritório escolhido: a chave de IA (Configurações ›
// Inteligência Artificial) e o agente "Triagem dos chamados" ligado. Sem eles,
// cada caso sai como "falha" no relatório, com o motivo.
//
// Os casos estão em scripts/bateria-triagem/casos.ts, pelo nome da categoria
// folha; a categoria que não existe no banco é pulada e listada no fim.

import { writeFileSync } from "node:fs";
import { getPrisma } from "../src/lib/prisma";
import { prepararCatalogo } from "../src/lib/chamados/catalogo-servidor";
import { A_CLASSIFICAR, caminhoDaCategoria, categoriasClassificaveis } from "../src/lib/chamados/catalogo";
import { classificar } from "../src/lib/chamados/classificacao";
import { exemplosParaATriagem } from "../src/lib/chamados/historico-servidor";
import { categoriaSchema, dadosSchema, tituloDaDescricao } from "../src/lib/chamados/regras";
import { CASOS_DA_TRIAGEM } from "./bateria-triagem/casos";
import { montarRelatorio, type Resultado } from "../src/lib/chamados/bateriaDaTriagem";

function argumento(nome: string): string | null {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? (process.argv[i + 1] ?? null) : null;
}

/** O nome do banco na DATABASE_URL (o caminho depois da porta, sem os parâmetros). */
function bancoDaUrl(url: string | undefined): string {
  try { return decodeURIComponent(new URL(url ?? "").pathname.replace(/^\//, "")); } catch { return ""; }
}


async function main() {
  const tenantId = argumento("tenant");
  const banco = bancoDaUrl(process.env.DATABASE_URL);
  const autorizado = argumento("banco");
  if (!banco.endsWith("_verificacao") && autorizado !== banco) {
    throw new Error(`A DATABASE_URL aponta para o banco "${banco || "?"}". A bateria roda no banco de verificação (nome terminado em _verificacao); outro banco, só com --banco ${banco || "<nome>"}.`);
  }
  const db = getPrisma();
  if (!tenantId) {
    const escritorios = await db.tenant.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
    console.log(`Informe o escritório com --tenant <id>:\n${escritorios.map(t => `  ${t.id}  ${t.name}`).join("\n")}`);
    return;
  }
  const tenant = await db.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!tenant) throw new Error(`Escritório ${tenantId} não encontrado neste banco.`);

  await prepararCatalogo(tenantId);
  const linhas = await db.helpdeskCategory.findMany({ where: { tenantId } });
  const cats = linhas.flatMap(cat => { const lida = categoriaSchema.safeParse(cat); return lida.success ? [{ ...lida.data, id: cat.id }] : []; });
  const folhas = categoriasClassificaveis(cats);
  const porNome = new Map(folhas.map(c => [c.name, c]));
  const puladas = Object.keys(CASOS_DA_TRIAGEM).filter(nome => !porNome.has(nome));
  // O chamado vai à IA como na triagem real: na categoria A classificar, nunca na esperada.
  const pendente = cats.find(c => c.name === A_CLASSIFICAR);
  if (!pendente) throw new Error("Categoria A classificar não encontrada.");
  // A execução do agente fica no nome de quem roda (--usuario) ou do primeiro administrador ativo.
  const usuario = argumento("usuario") ?? (await db.user.findFirst({ where: { tenantId, active: true, role: "SUPER_ADMIN" }, select: { id: true } }) ?? await db.user.findFirst({ where: { tenantId, active: true }, select: { id: true }, orderBy: { createdAt: "asc" } }))?.id;
  if (!usuario) throw new Error("O escritório não tem usuário ativo: informe --usuario <id>.");
  const setor = (await db.sector.findFirst({ where: { tenantId, active: true }, select: { code: true }, orderBy: { code: "asc" } }))?.code ?? "geral";

  const resultados: Resultado[] = [];
  let n = 0;
  for (const [nome, descricoes] of Object.entries(CASOS_DA_TRIAGEM)) {
    const esperada = porNome.get(nome);
    if (!esperada) continue;
    for (const descricao of descricoes) {
      n++;
      const dados = dadosSchema.parse({ title: tituloDaDescricao(descricao), description: descricao, categoryId: esperada.id, requesterSectorCode: setor });
      // A triagem real manda os casos parecidos do histórico como exemplo (melhoria-766).
      const exemplos = await exemplosParaATriagem(tenantId, `${dados.title}\n${descricao}`);
      const r = await classificar({ tenantId, userId: usuario, ticketId: `bateria-${n}` }, { ...dados, categoryId: pendente.id }, cats, exemplos);
      resultados.push({ esperada: nome, descricao, obtida: r.categoryId ? caminhoDaCategoria(cats, r.categoryId) : null, motivo: r.reason, falha: r.falha });
      const certo = r.categoryId === esperada.id;
      console.log(`${String(n).padStart(3)} ${certo ? "ok " : r.falha ? "FALHA" : "erro"}  ${nome}${certo ? "" : ` → ${r.categoryId ? caminhoDaCategoria(cats, r.categoryId) : r.falha ?? "sem categoria"}`}`);
    }
  }

  const relatorio = montarRelatorio(resultados, cats, puladas);
  const saida = argumento("saida");
  if (saida) { writeFileSync(saida, relatorio); console.log(`\nRelatório em ${saida}`); }
  else console.log(`\n${relatorio}`);
}

if (process.argv[1]?.endsWith("bateria-triagem.ts")) {
  main().then(() => process.exit(0), err => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
}
