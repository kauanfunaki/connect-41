// Casos escritos à mão da bateria de isolamento (TES-1028): além do genérico,
// para a entrada que recebe o id de um jeito que os nomes não dizem, ou que
// teve vazamento corrigido e precisa do pedido exato que o reproduzia.
//
// Cada caso dá uma ou mais variantes: o pedido (para não contar eco do id como
// vazamento) e a chamada, com o módulo já carregado e a sessão do escritório A.

import type { IdsPorModelo } from "./chamadas";

export interface Variante {
  nome: string;
  pedido: unknown[];
  chamar: (mod: Record<string, unknown>) => unknown;
}

export interface CasoExplicito {
  variantes: (idsDoB: IdsPorModelo, idsDoA: IdsPorModelo) => Variante[];
}

const form = (campos: Record<string, string | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v !== undefined) f.set(k, v);
  return f;
};
const fn = (mod: Record<string, unknown>, nome: string) => mod[nome] as (...a: unknown[]) => unknown;


const pdf = () => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a])], "teste.pdf", { type: "application/pdf" });
const g = (ids: IdsPorModelo, modelo: string) => ids.get(modelo) ?? `sem-${modelo}`;

/** A rota de imagem pedida com o arquivo do registro do outro escritório (o dono é o nome do arquivo). */
function imagemDoOutro(modelo: string): CasoExplicito {
  return {
    variantes: (b) => {
      const filename = `${g(b, modelo)}.png`;
      return [{
        nome: `imagem de ${modelo} do outro`,
        pedido: [g(b, modelo)],
        chamar: async (mod) => {
          const { NextRequest } = await import("next/server");
          return fn(mod, "GET")(new NextRequest(`http://localhost:3000/api/x/${filename}`), { params: Promise.resolve({ filename }) });
        },
      }];
    },
  };
}

/** Uma Server Action com os argumentos dados. */
function action(nome: string, rotulo: string, args: (b: IdsPorModelo, a: IdsPorModelo) => unknown[]): CasoExplicito["variantes"] {
  return (b, a) => {
    const pedido = args(b, a);
    return [{ nome: rotulo, pedido, chamar: (mod) => fn(mod, nome)(...pedido) }];
  };
}

/** Os dados de uma vaga, com a empresa, o cargo e o responsável do outro escritório. */
const vagaDoOutro = (b: IdsPorModelo, id?: string) =>
  form({ id, title: "Vaga de teste", sectorCode: "recrutamento", quantity: "1", contractType: "CLT", workMode: "PRESENCIAL", companyId: g(b, "Company"), cargoId: g(b, "Cargo"), responsibleUserId: g(b, "User") });

const pessoaDoOutro = (b: IdsPorModelo, id?: string) =>
  form({ id, name: "Pessoa de teste", currentCompanyId: g(b, "Company"), cargoId: g(b, "Cargo"), departmentId: g(b, "Department") });

export const CASOS_EXPLICITOS: Record<string, CasoExplicito> = {
  // Anexo de documento: a entidade (empresa, cartão) vem do formulário.
  "src/app/api/documents/route.ts#POST": {
    variantes: (b) =>
      (["COMPANY", "PERSON", "PIPELINE_ITEM"] as const).map((tipo) => {
        const modelo = tipo === "COMPANY" ? "Company" : tipo === "PERSON" ? "Person" : "PipelineItem";
        const corpo = new FormData();
        corpo.set("file", pdf());
        corpo.set("entityType", tipo);
        corpo.set("entityId", g(b, modelo));
        corpo.set("category", "OUTRO");
        return {
          nome: `documento em ${tipo} do outro`,
          pedido: [g(b, modelo)],
          chamar: async (mod) => {
            const { NextRequest } = await import("next/server");
            const { headers } = await import("next/headers");
            const req = new NextRequest("http://localhost:3000/api/documents", { method: "POST", headers: new Headers(await headers()), body: corpo });
            return fn(mod, "POST")(req);
          },
        };
      }),
  },
  "src/app/(app)/pessoas/actions.ts#criarPessoa": { variantes: action("criarPessoa", "empresa, cargo e departamento do outro", (b) => [undefined, pessoaDoOutro(b)]) },
  "src/app/(app)/pessoas/actions.ts#atualizarPessoa": { variantes: action("atualizarPessoa", "empresa, cargo e departamento do outro", (b, a) => [undefined, pessoaDoOutro(b, g(a, "Person"))]) },
  "src/app/(app)/pessoas/[id]/beneficios/actions.ts#vincularBeneficio": {
    variantes: action("vincularBeneficio", "benefício do outro", (b, a) => [g(a, "Person"), undefined, form({ benefitId: g(b, "BenefitCatalog"), startDate: "2026-12-01" })]),
  },
  "src/app/(app)/pessoas/[id]/escala/actions.ts#criarEscala": {
    variantes: action("criarEscala", "turno do outro", (b, a) => [g(a, "Person"), undefined, form({ date: "2026-12-01", shiftId: g(b, "WorkShift"), status: "TRABALHO" })]),
  },
  "src/app/(app)/pessoas/[id]/salario/actions.ts#registrarReajuste": {
    variantes: action("registrarReajuste", "cargo do outro", (b, a) => [g(a, "Person"), undefined, form({ newSalary: "3000", effectiveDate: "2026-12-01", reason: "PROMOCAO", cargoId: g(b, "Cargo") })]),
  },
  "src/app/(app)/vagas/actions.ts#criarVaga": { variantes: action("criarVaga", "empresa, cargo e responsável do outro", (b) => [undefined, vagaDoOutro(b)]) },
  "src/app/(app)/vagas/actions.ts#atualizarVaga": { variantes: action("atualizarVaga", "empresa, cargo e responsável do outro", (b, a) => [undefined, vagaDoOutro(b, g(a, "Vaga"))]) },
  "src/app/(app)/treinamentos/[id]/turmas/[classId]/actions.ts#adicionarParticipante": {
    variantes: action("adicionarParticipante", "pessoa do outro na turma", (b, a) => [g(a, "Training"), g(a, "TrainingClass"), undefined, form({ personId: g(b, "Person") })]),
  },
  "src/app/(app)/empresas/[id]/folha/[competencyId]/actions.ts#lancarEvento": {
    variantes: action("lancarEvento", "pessoa do outro na folha", (b, a) => [g(a, "Company"), g(a, "PayrollCompetency"), undefined, form({ personId: g(b, "Person"), grossSalary: "1000" })]),
  },
  "src/app/(app)/admin/usuarios/actions.ts#alternarAtivoEmMassa": { variantes: action("alternarAtivoEmMassa", "desativar usuário do outro", (b) => [[g(b, "User")], false]) },
  "src/app/(app)/apoio/senhas/actions.ts#criarCredencial": {
    variantes: action("criarCredencial", "senha na empresa do outro", (b) => ["bpo", undefined, form({ title: "Acesso de teste", password: "valor-de-teste", companyId: g(b, "Company") })]),
  },
  "src/app/(app)/apoio/senhas/actions.ts#atualizarCredencial": {
    variantes: action("atualizarCredencial", "senha na empresa do outro", (b, a) => [g(a, "BpoCredential"), undefined, form({ title: "Acesso de teste", password: "valor-de-teste", companyId: g(b, "Company") })]),
  },
  "src/app/(app)/kanban/actions.ts#criarItem": {
    variantes: action("criarItem", "etiqueta, responsável e empresa do outro", (b, a) => {
      const f = form({ pipelineId: g(a, "Pipeline"), title: "Tarefa de teste", entityType: "COMPANY", entityId: g(b, "Company") });
      f.append("tags", g(b, "Tag"));
      f.append("assignees", g(b, "User"));
      return [undefined, f];
    }),
  },
  "src/app/(app)/kanban/actions.ts#moverItem": { variantes: action("moverItem", "cartão do A para etapa do outro", (b, a) => [g(a, "PipelineItem"), g(b, "PipelineStage")]) },
  "src/app/(app)/kanban/actions.ts#adicionarNota": {
    variantes: action("adicionarNota", "nota no cartão do outro", (b, a) => [g(a, "Pipeline"), g(b, "PipelineItem"), undefined, form({ content: "Nota de teste" })]),
  },
  // Foto e logo servidas pelo nome do arquivo (<id>.png): o do outro escritório dá 404 (BUG-1101).
  "src/app/api/avatars/[filename]/route.ts#GET": imagemDoOutro("User"),
  "src/app/api/company-logos/[filename]/route.ts#GET": imagemDoOutro("Company"),
  "src/app/(app)/transferencias/actions.ts#registrarVisualizacao": { variantes: action("registrarVisualizacao", "visualização na transferência do outro", (b) => [g(b, "Handoff")]) },
  // Portal (TES-1117): o aceite com nome e consentimento válidos, para a validação
  // não parar antes de procurar o documento; o do outro escritório não é achado.
  "src/app/(portal)/portal/(area)/envios/actions.ts#aceitarEnvio": {
    variantes: action("aceitarEnvio", "aceite no documento enviado do outro", (b) => [g(b, "ClientDocument"), form({ signerName: "Cliente de teste", consent: "true" })]),
  },
};
