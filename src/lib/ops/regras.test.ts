import { describe, expect, it } from "vitest";
import { atividade, caminhoDoEvento, diaEmSaoPaulo, ehIngestaoOps, eventoSchema, filtrosSchema, identificadorDoNome, periodoDoDia, lerRepositorio, slugSchema, watcherSchema } from "./regras";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { getModuleDef, getModuleRoute } from "@/lib/module-catalog";
import { linkDaNotificacao } from "@/lib/notificacaoLink";

describe("Ops Center", () => {
  it("é um módulo do Tech com rota própria e ativação explícita", () => {
    expect(getModuleDef("tech_ops_center")).toMatchObject({ sectorCode: "tech", defaultEnabled: false, group: "Operação" });
    expect(getModuleRoute("tech_ops_center")).toBe("/ops");
  });
  it("exige identidade estável do evento e valida resultado e data", () => {
    const base = { watcherSlug: "meu_bot", eventId: "lote-1-arquivo-1-tentativa-1", filename: "nota.xml", status: "ERROR" };
    expect(eventoSchema.safeParse(base).success).toBe(true);
    expect(eventoSchema.safeParse({ ...base, eventId: "" }).success).toBe(false);
    expect(eventoSchema.safeParse({ ...base, status: "OK" }).success).toBe(false);
    expect(eventoSchema.safeParse({ ...base, processedAt: "amanhã" }).success).toBe(false);
  });
  it("separa desativação, ausência de sinal e perda de comunicação", () => {
    const agora = Date.parse("2026-10-20T12:00:00Z");
    expect(atividade(null, false, agora)).toBe("Desativado");
    expect(atividade(null, true, agora)).toBe("Sem sinal de atividade");
    expect(atividade("2026-10-20T11:58:00Z", true, agora)).toBe("Em execução");
    expect(atividade("2026-10-20T11:57:00Z", true, agora)).toBe("Sem comunicação");
  });
  it("conta o dia em São Paulo, inclusive na virada UTC", () => {
    expect(diaEmSaoPaulo(new Date("2026-10-20T02:59:59Z"))).toBe("2026-10-19");
    expect(periodoDoDia("2026-10-20")).toEqual({ gte: new Date("2026-10-20T03:00:00Z"), lt: new Date("2026-10-21T03:00:00Z") });
  });
  it("copia o destino renomeado usando a pasta de saída", () => {
    const pastas = { folderInput: "N:\\bot\\ENTRADA", folderOutput: "N:\\bot\\SAIDA" };
    expect(caminhoDoEvento({ filename: "original.xml", filenameRenamed: "novo.xml" }, pastas)).toBe("N:\\bot\\SAIDA\\novo.xml");
    expect(caminhoDoEvento({ filename: "original.xml", filenameRenamed: null }, pastas)).toBe("N:\\bot\\ENTRADA\\original.xml");
    expect(caminhoDoEvento({ filename: "original.xml", filenameRenamed: "\\\\servidor\\pasta\\novo.xml" }, pastas)).toBe("\\\\servidor\\pasta\\novo.xml");
  });
  it("só dispensa sessão nos POSTs exatos de ingestão", () => {
    expect(ehIngestaoOps("POST", "/api/ops/events")).toBe(true);
    expect(ehIngestaoOps("POST", "/api/ops/watchers/meu_bot/heartbeat")).toBe(true);
    expect(ehIngestaoOps("POST", "/api/ops/watchers/pasta-de-rede/arquivos")).toBe(true);
    expect(ehIngestaoOps("POST", "/api/ops/watchers/robo-societario/tarefas")).toBe(true);
    expect(ehIngestaoOps("POST", "/api/ops/watchers/robo-societario/tarefas/0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f")).toBe(true);
    expect(ehIngestaoOps("POST", "/api/ops/watchers/robo-societario/tarefas/qualquer-coisa")).toBe(false);
    expect(ehIngestaoOps("GET", "/api/ops/watchers/robo-societario/tarefas")).toBe(false);
    for (const rota of ["/api/ops", "/api/ops/watchers", "/api/ops/events-extra", "/api/ops/watchers/meu_bot/token", "/api/ops/watchers/meu_bot/instability", "/api/ops/watchers/meu_bot/arquivos/x"]) expect(ehIngestaoOps("POST", rota)).toBe(false);
    expect(ehIngestaoOps("GET", "/api/ops/events")).toBe(false);
  });
  // 16/12/2026: sem isto, o proxy respondia "Token inválido ou expirado" à chave certa.
  it("abre a pergunta das empresas (POST) e o limite (GET) para o robô da pasta de rede", () => {
    const arquivos = "/api/ops/watchers/pasta-de-rede/arquivos";
    expect(ehIngestaoOps("POST", `${arquivos}/empresas`)).toBe(true);
    expect(ehIngestaoOps("GET", arquivos)).toBe(true);
    expect(ehIngestaoOps("GET", `${arquivos}/empresas`)).toBe(false);
    expect(ehIngestaoOps("POST", `${arquivos}/empresas/x`)).toBe(false);
    expect(ehIngestaoOps("DELETE", arquivos)).toBe(false);
  });
  it("toda rota que confere a chave do robô passa pelo proxy, e só ela", () => {
    const raiz = path.join(process.cwd(), "src/app/api/ops/watchers");
    const rotas = readdirSync(raiz, { recursive: true }).map(String).filter((f) => path.basename(f) === "route.ts");
    const conferidas: string[] = [];
    for (const rota of rotas) {
      const codigo = readFileSync(path.join(raiz, rota), "utf8");
      const daChave = /\bautenticarWatcher\(|\bregistrarHeartbeat\(|\bheartbeat\w*\(/i.test(codigo);
      const caminho = path.posix.dirname(rota.split(path.sep).join("/")).replace("[slug]", "meu_bot").replace("[id]", "0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f").replace("[n]", "1");
      const endereco = caminho === "." ? "/api/ops/watchers" : `/api/ops/watchers/${caminho}`;
      for (const [, metodo] of codigo.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)) {
        expect(ehIngestaoOps(metodo, endereco), `${metodo} ${endereco}`).toBe(daChave);
        if (daChave) conferidas.push(`${metodo} ${endereco}`);
      }
    }
    expect(conferidas.length).toBeGreaterThanOrEqual(10);
  });
  // 06/11/2026: o agente do motor do SPED baixa o pacote e devolve o TXT em partes.
  it("abre só o pacote (GET) e as partes (PUT) da tarefa para a chave da máquina", () => {
    const tarefa = "/api/ops/watchers/agente-sped/tarefas/0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f";
    expect(ehIngestaoOps("GET", `${tarefa}/pacote`)).toBe(true);
    expect(ehIngestaoOps("PUT", `${tarefa}/partes/1`)).toBe(true);
    expect(ehIngestaoOps("PUT", `${tarefa}/partes/12345`)).toBe(true);
    expect(ehIngestaoOps("POST", `${tarefa}/pacote`)).toBe(false);
    expect(ehIngestaoOps("GET", `${tarefa}/partes/1`)).toBe(false);
    expect(ehIngestaoOps("PUT", `${tarefa}/partes/abc`)).toBe(false);
    expect(ehIngestaoOps("PUT", `${tarefa}/partes/123456`)).toBe(false);
    expect(ehIngestaoOps("GET", `${tarefa}/pacote/extra`)).toBe(false);
    expect(ehIngestaoOps("GET", "/api/ops/watchers/agente-sped/tarefas/qualquer/pacote")).toBe(false);
    expect(ehIngestaoOps("DELETE", `${tarefa}/partes/1`)).toBe(false);
    expect(ehIngestaoOps("GET", "/api/ops/watchers")).toBe(false);
  });
  // 06/11/2026: o robô parado no captcha pede ajuda, manda a tela e avisa o fim.
  it("abre a sessão assistida só nos três caminhos e métodos dela", () => {
    const tarefa = "/api/ops/watchers/robo-societario/tarefas/0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f";
    expect(ehIngestaoOps("POST", `${tarefa}/assistencia`)).toBe(true);
    expect(ehIngestaoOps("POST", `${tarefa}/assistencia/fim`)).toBe(true);
    expect(ehIngestaoOps("PUT", `${tarefa}/tela`)).toBe(true);
    expect(ehIngestaoOps("GET", `${tarefa}/tela`)).toBe(false);
    expect(ehIngestaoOps("POST", `${tarefa}/tela`)).toBe(false);
    expect(ehIngestaoOps("PUT", `${tarefa}/assistencia`)).toBe(false);
    expect(ehIngestaoOps("GET", `${tarefa}/assistencia`)).toBe(false);
    expect(ehIngestaoOps("POST", `${tarefa}/assistencia/outra`)).toBe(false);
    expect(ehIngestaoOps("PUT", `${tarefa}/tela/1`)).toBe(false);
    expect(ehIngestaoOps("PUT", "/api/ops/watchers/robo-societario/tarefas/qualquer/tela")).toBe(false);
  });
  it("aceita o filtro de minhas e trata vazios do cadastro", () => {
    expect(filtrosSchema.parse({ mine: "1" }).mine).toBe("1");
    expect(filtrosSchema.safeParse({ page: "-1" }).success).toBe(false);
    expect(filtrosSchema.safeParse({ date: "2026-02-30" }).success).toBe(false);
    expect(watcherSchema.parse({ slug: "teste", name: "Teste", ownerId: "" }).ownerId).toBeNull();
  });
  it("o sino abre os erros da automação", () => {
    expect(linkDaNotificacao({ type: "OPS_AUTOMACAO_ERRO", entityId: "meu_bot" })).toBe("/ops?watcher=meu_bot&status=ERROR");
  });
});

describe("repositório do sistema (03/12/2026, funcionalidade-1015)", () => {
  it("lê dono/nome e o endereço colado do GitHub", () => {
    expect(lerRepositorio("victorgomesdesa/loggers-nfse")).toBe("victorgomesdesa/loggers-nfse");
    expect(lerRepositorio(" https://github.com/victorgomesdesa/41-ia.git ")).toBe("victorgomesdesa/41-ia");
    expect(lerRepositorio("http://www.github.com/kauanfunaki/connect-41/")).toBe("kauanfunaki/connect-41");
    expect(lerRepositorio("connect-41")).toBeNull();
    expect(lerRepositorio("https://github.com/kauanfunaki/connect-41/pull/1")).toBeNull();
    expect(lerRepositorio("dono/nome com espaço")).toBeNull();
    expect(lerRepositorio("")).toBeNull();
  });

  it("o robô guarda o repositório normalizado; vazio limpa; o resto é recusado com a frase", () => {
    const base = { slug: "loggers_nfse", name: "Loggers NFS-e" };
    expect(watcherSchema.parse({ ...base, repository: "https://github.com/victorgomesdesa/loggers-nfse" }).repository).toBe("victorgomesdesa/loggers-nfse");
    expect(watcherSchema.parse({ ...base, repository: "" }).repository).toBeNull();
    expect(watcherSchema.parse(base).repository).toBeNull();
    const r = watcherSchema.safeParse({ ...base, repository: "loggers" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toMatch(/dono\/nome/);
  });
});

describe("identificador gerado do nome (08/12/2026, MEL-1209)", () => {
  it("tira acento e palavras de ligação e liga por _", () => {
    expect(identificadorDoNome("Importar planilhas do Domínio")).toBe("importar_planilhas_dominio");
    expect(identificadorDoNome("  XLS → TXT (Fiscal)  ")).toBe("xls_txt_fiscal");
    expect(identificadorDoNome("Conciliação de 2026")).toBe("conciliacao_2026");
  });
  it("nome só de ligação fica com as palavras; sem letra nem número fica vazio", () => {
    expect(identificadorDoNome("De Para")).toBe("de_para");
    expect(identificadorDoNome("!!!")).toBe("");
  });
  it("sempre passa no formato do identificador e não passa de 60 letras", () => {
    for (const nome of ["Robô", "a".repeat(80), "palavra ".repeat(20), "Ação-1_teste__2"]) {
      const id = identificadorDoNome(nome);
      expect(id.length).toBeLessThanOrEqual(60);
      expect(slugSchema.safeParse(id).success).toBe(true);
    }
  });
});
