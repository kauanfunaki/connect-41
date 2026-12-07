// Como a bateria de isolamento (TES-1028) monta a chamada de cada entrada do
// inventário com o id do outro escritório. Só funções puras: o teste delas
// (chamadas.test.ts) roda no CI comum.
//
// O nome diz a tabela: `companyId` → Company, `pessoaId` → Person, `ids` numa
// tela de empresas → Company. Sem palpite, a entrada roda uma vez para cada
// tabela principal (empresa, pessoa, cartão, chamado, documento…).

import type { EntradaDoInventario, Parametro } from "./inventario";

/** Modelos principais: o que se tenta quando o nome não diz a tabela. */
export const MODELOS_PRINCIPAIS = [
  "Company", "Person", "PipelineItem", "Pipeline", "Process", "Vaga", "Candidatura", "Document", "DriveFile", "DriveFolder",
  "HelpdeskTicket", "TechInternalItem", "FinanceEntry", "ClientRequest", "ClientDocument", "Handoff", "ServiceRequest",
  "User", "BpoCredential", "Meeting", "License", "Vacation", "Absence", "Termination",
] as const;

/** Palavra (singular, sem acento, minúscula) → modelo do Prisma. */
const SINONIMOS: Record<string, string> = {
  empresa: "Company", company: "Company", cliente: "Company", client: "Company", filial: "Company", matriz: "Company",
  pessoa: "Person", person: "Person", colaborador: "Person", funcionario: "Person", employee: "Person", candidato: "Person", socio: "Person",
  chamado: "HelpdeskTicket", ticket: "HelpdeskTicket", helpdesk: "HelpdeskTicket",
  tarefa: "PipelineItem", cartao: "PipelineItem", card: "PipelineItem", kanban: "PipelineItem", pipelineitem: "PipelineItem",
  quadro: "Pipeline", board: "Pipeline", pipeline: "Pipeline", etapa: "PipelineStage", stage: "PipelineStage", coluna: "PipelineStage",
  processo: "Process", process: "Process", vaga: "Vaga", job: "Vaga", candidatura: "Candidatura", application: "Candidatura",
  documento: "Document", document: "Document", doc: "Document", arquivo: "DriveFile", file: "DriveFile", pasta: "DriveFolder", folder: "DriveFolder",
  usuario: "User", user: "User", responsavel: "User", responsible: "User", assignee: "User", owner: "User", author: "User", membro: "User", member: "User",
  transferencia: "Handoff", handoff: "Handoff", lancamento: "FinanceEntry", entry: "FinanceEntry", conta: "FinanceEntry", titulo: "FinanceEntry",
  pendencia: "ClientRequest", request: "ClientRequest", solicitacao: "ServiceRequest", pedido: "ServiceRequest",
  comunicado: "ClientDocument", envio: "ClientDocument", senha: "BpoCredential", credencial: "BpoCredential", credential: "BpoCredential",
  reuniao: "Meeting", meeting: "Meeting", evento: "Meeting", licenca: "License", license: "License", ferias: "Vacation", vacation: "Vacation",
  afastamento: "Absence", absence: "Absence", desligamento: "Termination", termination: "Termination", rescisao: "Termination",
  certificado: "DigitalCertificate", lead: "Lead", proposta: "ValoraProposta", cargo: "Cargo", departamento: "Department", department: "Department",
  beneficio: "BenefitCatalog", benefit: "BenefitCatalog", escala: "WorkShift", shift: "WorkShift", turno: "WorkShift",
  categoria: "FinanceCategory", category: "FinanceCategory", fornecedor: "FinanceCounterparty", counterparty: "FinanceCounterparty",
  banco: "BankAccount", bankaccount: "BankAccount", setor: "Sector", sector: "Sector", item: "TechInternalItem", comentario: "TechInternalComment",
  portaluser: "PortalUser", contato: "PortalUser", horaextra: "OvertimeEntry", overtime: "OvertimeEntry", turma: "TrainingClass", treinamento: "Training",
};

/** Pasta da tela → modelo, para o `id` genérico. */
const PASTAS: Record<string, string> = {
  "controle-interno": "TechInternalItem", pagar: "FinanceEntry", receber: "FinanceEntry", lancamentos: "FinanceEntry", senhas: "BpoCredential",
  certificados: "DigitalCertificate", "horas-extras": "OvertimeEntry", agenda: "Meeting", valora: "ValoraProposta", kanban: "PipelineItem",
  quadro: "Pipeline", tarefas: "PipelineItem", candidatos: "Candidatura", "colaboradores-clientes": "Person", admissoes: "Person",
  pendencias: "ClientRequest", comunicacao: "ClientDocument", "tech-interno": "TechInternalItem",
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const PARECE_ID = /^(id|ids|[a-z][A-Za-z0-9]*(Id|Ids))$/;
export const ehNomeDeId = (nome: string) => PARECE_ID.test(nome);

function singular(palavra: string): string[] {
  const p = semAcento(palavra.toLowerCase());
  const saida = [p];
  if (p.endsWith("oes")) saida.push(p.slice(0, -3) + "ao");
  if (p.endsWith("ns")) saida.push(p.slice(0, -2) + "m");
  if (p.endsWith("es")) saida.push(p.slice(0, -2));
  if (p.endsWith("s")) saida.push(p.slice(0, -1));
  return saida;
}

/** O modelo pelo nome do campo (`companyId`, `pessoa_id`, `responsibleUserId`), ou null. */
export function modeloPeloNome(nome: string, modelos: ReadonlySet<string>): string | null {
  const base = nome.replace(/(Ids?|_ids?)$/, "");
  if (!base || base === "id" || base === "ids") return null;
  const exato = [...modelos].find((m) => m.toLowerCase() === base.toLowerCase());
  if (exato) return exato;
  const palavras = base.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_-]+/);
  for (const tentativa of [palavras.join(""), palavras[palavras.length - 1], palavras[0]]) {
    for (const s of singular(tentativa)) if (SINONIMOS[s] && modelos.has(SINONIMOS[s])) return SINONIMOS[s];
  }
  return null;
}

/** O modelo do `id` genérico pelo caminho do arquivo (a pasta antes do `[id]`, ou a última). */
export function modeloPeloCaminho(arquivo: string, modelos: ReadonlySet<string>): string | null {
  const partes = arquivo.replace(/^src\/app\//, "").split("/").slice(0, -1).filter((p) => !p.startsWith("(") && !p.startsWith("@"));
  for (let i = partes.length - 1; i >= 0; i--) {
    const p = partes[i];
    if (p.startsWith("[")) continue;
    if (PASTAS[p] && modelos.has(PASTAS[p])) return PASTAS[p];
    for (const s of singular(p.replace(/-/g, ""))) if (SINONIMOS[s] && modelos.has(SINONIMOS[s])) return SINONIMOS[s];
  }
  return null;
}

/** Valor plausível para campo que não é id (para a validação não barrar antes de chegar ao banco). */
export function valorDeCampo(nome: string): string {
  const n = semAcento(nome.toLowerCase());
  if (/e-?mail/.test(n)) return "isolamento@exemplo.invalido";
  if (/competencia|mesref|referencia/.test(n)) return "2026-12";
  if (/(date|data|dia|vencimento|inicio|fim|prazo|venc|at)$|^(de|ate|desde|from|to)$/.test(n)) return "2026-12-01";
  if (/(valor|amount|quantidade|qtd|numero|number|count|ordem|order|version|versao|posicao|position|ano|mes|year|month|horas|minutos|dias|limite|page|pagina)/.test(n)) return "1";
  if (/(ativo|active|enabled|ligad|marcad|checked)/.test(n)) return "true";
  if (/(cnpj|cpf|documento)/.test(n)) return "11222333000181";
  return "Teste de isolamento";
}

export interface Alvo {
  /** O modelo que fica no `id` genérico nesta rodada. */
  modelo: string;
}

/** Os ids de um escritório: modelo → id, e o id do usuário e da empresa padrão. */
export type IdsPorModelo = ReadonlyMap<string, string>;

/** Os alvos de uma entrada: o palpite pelo caminho, ou todos os principais com id no escritório. */
export function alvosDaEntrada(e: EntradaDoInventario, modelos: ReadonlySet<string>, ids: IdsPorModelo): Alvo[] {
  const palpite = modeloPeloCaminho(e.arquivo, modelos);
  if (palpite && ids.has(palpite)) return [{ modelo: palpite }];
  return MODELOS_PRINCIPAIS.filter((m) => ids.has(m)).map((modelo) => ({ modelo }));
}

/** O id para um nome, nesta rodada: pelo nome; sem palpite, o do alvo. */
export function idPara(nome: string, alvo: Alvo, modelos: ReadonlySet<string>, ids: IdsPorModelo): string {
  const m = modeloPeloNome(nome, modelos);
  return (m && ids.get(m)) || ids.get(alvo.modelo)!;
}

/**
 * Palavras que, sozinhas, nomeiam um registro (`corpo.empresa`, `fd.get("pessoa")`):
 * recebem o id (TES-1117). Lista curta de propósito — "categoria", "conta" ou
 * "setor" costumam ser opção fixa ou código, e um id lá barraria a validação.
 */
const REFERENCIA = /^(empresa|pessoa|colaborador|funcionario|usuario|responsavel|processo|vaga|chamado|tarefa|cartao|transferencia|candidatura|quadro)$/;

function valorPara(nome: string, alvo: Alvo, modelos: ReadonlySet<string>, ids: IdsPorModelo): string | string[] {
  if (!ehNomeDeId(nome)) {
    const m = REFERENCIA.test(semAcento(nome)) ? modeloPeloNome(`${nome}Id`, modelos) : null; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
    return (m && ids.get(m)) || valorDeCampo(nome);
  }
  const id = idPara(nome, alvo, modelos, ids);
  return /Ids$|^ids$|_ids$/.test(nome) ? [id] : id; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
}

/**
 * Objeto com todo campo e todo id que a entrada menciona. Com `proprio` (a rodada
 * "mista"), o campo `id` — o registro que se edita — é do próprio escritório e os
 * outros ids (empresa, cargo, responsável…) são os do outro: o caso da chave
 * estrangeira vinda do formulário sem conferência.
 */
export function objetoDaEntrada(e: EntradaDoInventario, alvo: Alvo, modelos: ReadonlySet<string>, ids: IdsPorModelo, extras: string[] = [], proprio?: IdsPorModelo): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const nome of [...e.ids, ...e.campos, ...extras]) {
    if (!/^[A-Za-z_]\w*$/.test(nome)) continue;
    o[nome] = proprio && nome === "id" ? proprio.get(alvo.modelo) ?? ids.get(alvo.modelo) : valorPara(nome, alvo, modelos, ids);
  }
  if (!("id" in o)) o.id = (proprio ?? ids).get(alvo.modelo) ?? ids.get(alvo.modelo);
  return o;
}

export function formDataDaEntrada(e: EntradaDoInventario, alvo: Alvo, modelos: ReadonlySet<string>, ids: IdsPorModelo, proprio?: IdsPorModelo): FormData {
  const f = new FormData();
  for (const [nome, v] of Object.entries(objetoDaEntrada(e, alvo, modelos, ids, [], proprio))) {
    if (Array.isArray(v)) {
      for (const x of v) f.append(nome, String(x));
    } else f.append(nome, String(v));
  }
  return f;
}

const ESTADO_ANTERIOR = /^_?(prev|prevState|previousState|state|estado|anterior|estadoAnterior|_)$/;

/**
 * Os argumentos de uma Server Action, um por parâmetro. Com `proprio` (rodada
 * mista), os ids posicionais — em geral o registro "dono" (a pessoa, o quadro, a
 * competência) — são do próprio escritório, e os do formulário são do outro.
 */
export function argumentosDaAction(e: EntradaDoInventario, alvo: Alvo, modelos: ReadonlySet<string>, ids: IdsPorModelo, proprio?: IdsPorModelo): unknown[] {
  const posicionais = proprio ?? ids;
  return e.parametros.map((p: Parametro) => {
    const tipo = p.tipo;
    if (/FormData/.test(tipo)) return formDataDaEntrada(e, alvo, modelos, ids, proprio);
    if (e.parametros.length > 1 && (ESTADO_ANTERIOR.test(p.nome) || /State\b|Estado\b|Resultado\b/.test(tipo))) return undefined;
    if (p.nome.startsWith("{")) {
      const chaves = p.nome.slice(1, -1).split(",").filter(Boolean);
      const base = objetoDaEntrada(e, alvo, modelos, ids, chaves, proprio);
      return Object.fromEntries(chaves.map((k) => [k, base[k]]));
    }
    // Parâmetro com nome de id tipado como `unknown`/`any` (a action valida com zod,
    // ex.: `salvarContaAction(empresaId: unknown, contaId: unknown, form: unknown)`):
    // recebe o id, e a lista quando o nome é de lista. Antes ia um objeto, a
    // validação recusava e a entrada passava sem ter sido testada (TES-1117).
    const idSemTipo = /^(unknown|any)$/.test(tipo) && ehNomeDeId(p.nome);
    const lista = /^string\[\]$|^readonly string\[\]$|Array<string>/.test(tipo) || (idSemTipo && /Ids$|^ids$/.test(p.nome));
    if (lista) return [posicionais.get(modeloPeloNome(p.nome, modelos) ?? alvo.modelo) ?? ids.get(alvo.modelo)];
    if (/^(string|string \| null|string \| undefined|)$/.test(tipo) || idSemTipo) {
      if (!ehNomeDeId(p.nome) && tipo !== "") return valorPara(p.nome, alvo, modelos, posicionais) as string;
      const nome = ehNomeDeId(p.nome) ? p.nome : "id";
      const m = modeloPeloNome(nome, modelos);
      return (m && posicionais.get(m)) || posicionais.get(alvo.modelo) || valorPara(nome, alvo, modelos, ids);
    }
    if (/^number/.test(tipo)) return 1;
    if (/^boolean/.test(tipo)) return true;
    if (/^Date/.test(tipo)) return new Date("2026-12-01T12:00:00Z");
    return objetoDaEntrada(e, alvo, modelos, ids, [], proprio);
  });
}

/** Os parâmetros do caminho (`[id]`, `[...slug]`) de uma rota ou página. */
export function parametrosDoCaminho(e: EntradaDoInventario, alvo: Alvo, modelos: ReadonlySet<string>, ids: IdsPorModelo): Record<string, string | string[]> {
  const o: Record<string, string | string[]> = {};
  for (const s of e.segmentos) {
    const catchAll = e.arquivo.includes(`[...${s}]`) || e.arquivo.includes(`[[...${s}]]`);
    const v = ehNomeDeId(s) ? idPara(s, alvo, modelos, ids) : modeloPeloNome(`${s}Id`, modelos) ? idPara(`${s}Id`, alvo, modelos, ids) : ids.get(alvo.modelo)!;
    o[s] = catchAll ? [v] : v;
  }
  return o;
}
