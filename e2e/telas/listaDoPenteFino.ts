import { seed } from "./entrar";
import { TELAS, type Tela } from "./lista";

// O pente fino de responsividade (04/12/2026, MEL-1068): as telas de `lista.ts`
// mais uma tela de cada módulo, as fichas e as janelas de criar das principais,
// com o perfil administrador e, onde o DP entra, com o perfil só do DP. Roda à
// parte (workflow "Telas com login" com `pente_fino`), fotografa a página
// inteira e não compara com referência: o resultado é para ler, não para barrar.
// Ver docs/VERIFICACAO-VISUAL-TELAS.md.

export type TelaDoPenteFino = Tela & {
  /** Abre uma janela ou painel antes da foto: o nome (ou o começo) do botão. */
  abrir?: RegExp;
};

const alfa = () => seed().escritorios["e2e-alfa"];

const admin = (id: string, nome: string, caminho: string, abrir?: RegExp): TelaDoPenteFino => ({
  id,
  nome,
  perfil: "alfa-admin",
  caminho: () => caminho,
  abrir,
});
const dp = (id: string, nome: string, caminho: string, abrir?: RegExp): TelaDoPenteFino => ({
  id: `${id}-dp`,
  nome: `${nome} (perfil só do DP)`,
  perfil: "alfa-dp",
  caminho: () => caminho,
  abrir,
});
const portal = (id: string, nome: string, caminho: string): TelaDoPenteFino => ({
  id: `portal-${id}`,
  nome: `Portal: ${nome}`,
  perfil: "alfa-portal",
  caminho: () => caminho,
});

const MAIS: TelaDoPenteFino[] = [
  // Geral
  admin("chamados", "Chamados", "/chamados"),
  admin("controle-interno", "Controle interno", "/controle-interno"),
  admin("arquivos", "Arquivos", "/arquivos"),
  admin("senhas", "Senhas", "/apoio/senhas"),
  admin("fluxos", "Fluxos", "/apoio/fluxos"),
  admin("manuais", "Manuais", "/apoio/manuais"),
  admin("academia", "Academia", "/academia"),
  admin("conversas", "Conversas", "/conversas"),
  admin("notificacoes", "Notificações", "/notificacoes"),
  admin("pendencias", "Pendências", "/pendencias"),
  // Fichas e janelas de criar
  { id: "pessoa", nome: "Ficha da pessoa", perfil: "alfa-admin", caminho: () => `/pessoas/${alfa().pessoa?.id ?? ""}` },
  { id: "processo", nome: "Processo do Societário", perfil: "alfa-admin", caminho: () => `/processos/${alfa().processo?.id ?? ""}` },
  { id: "vaga", nome: "Ficha da vaga", perfil: "alfa-admin", caminho: () => `/vagas/${alfa().vaga?.id ?? ""}` },
  admin("empresas-nova", "Empresas: nova empresa", "/empresas", /^nova empresa/i),
  admin("transferencias-nova", "Transferências: nova", "/transferencias", /^nova transfer/i),
  admin("chamados-novo", "Chamados: novo chamado", "/chamados", /^novo chamado/i),
  admin("pagar-nova", "Contas a pagar: nova conta", "/pagar", /^nova conta/i),
  // DP
  admin("dp2", "DP 2", "/dp2"),
  admin("admissoes", "Admissões", "/admissoes"),
  admin("afastamentos", "Afastamentos", "/afastamentos"),
  admin("desligamentos", "Desligamentos", "/desligamentos"),
  admin("escalas", "Escalas", "/escalas"),
  admin("horas-extras", "Horas extras", "/horas-extras"),
  admin("cargos-salarios", "Cargos e salários", "/cargos-salarios"),
  // Societário
  admin("exigencias", "Exigências", "/exigencias"),
  admin("certidoes", "Certidões", "/certidoes"),
  admin("certificados", "Certificados", "/certificados"),
  // BPO e financeiro
  admin("receber", "Contas a receber", "/receber"),
  admin("lancamentos", "Lançamentos", "/lancamentos"),
  admin("conciliacao", "Conciliação bancária", "/conciliacao"),
  admin("fluxo-de-caixa", "Fluxo de caixa", "/fluxo-de-caixa"),
  admin("dre", "DRE", "/dre"),
  admin("tabela-dinamica", "Tabela dinâmica", "/tabela-dinamica"),
  admin("emitir-nfse", "Emitir NFS-e", "/emitir-nfse"),
  admin("fornecedores-e-sacados", "Fornecedores e sacados", "/fornecedores-e-sacados"),
  admin("carteira-bpo", "Painel da carteira", "/carteira-bpo"),
  admin("cobranca", "Cobrança", "/cobranca"),
  admin("honorarios", "Honorários", "/honorarios"),
  admin("contratos", "Contratos", "/contratos"),
  // Fiscal e contábil
  admin("documentos-fiscais", "Documentos fiscais", "/documentos-fiscais"),
  admin("sped-fiscal", "SPED Fiscal", "/sped-fiscal"),
  admin("sped-contabil", "SPED Contábil", "/sped-contabil"),
  admin("contabil-core", "Contábil Core", "/contabil-core"),
  admin("revisao-contabil", "Revisão contábil", "/revisao-contabil"),
  admin("calculadora-tributaria", "Calculadora da reforma", "/calculadora-tributaria"),
  // Comercial, gestão e Tech
  admin("leads", "Leads", "/leads"),
  admin("produtividade", "Produtividade", "/produtividade"),
  admin("valora", "Valora", "/valora"),
  admin("ops", "Orquestrador", "/ops"),
  // Configurações
  admin("admin-setores", "Setores e módulos", "/admin/setores"),
  admin("admin-ia", "Inteligência artificial", "/admin/ia"),
  admin("admin-auditoria", "Auditoria", "/admin/auditoria"),
  admin("admin-feriados", "Feriados", "/admin/feriados"),
  admin("admin-tenant", "Empresa (tenant)", "/admin/tenant"),
  admin("admin-integracoes", "Integrações", "/admin/integracoes"),
  // Perfil só do DP
  dp("tarefas", "Tarefas", "/tarefas"),
  dp("agenda", "Agenda", "/agenda"),
  dp("chamados", "Chamados", "/chamados"),
  dp("transferencias", "Transferências", "/transferencias"),
  dp("colaboradores", "Colaboradores", "/colaboradores"),
  dp("ferias", "Férias", "/ferias"),
  dp("dp2", "DP 2", "/dp2"),
  dp("admissoes", "Admissões", "/admissoes"),
  // Portal do cliente
  portal("documentos", "Documentos", "/portal/documentos"),
  portal("solicitacoes", "Solicitações", "/portal/solicitacoes"),
  portal("pagar", "Contas a pagar", "/portal/pagar"),
  portal("arquivos", "Arquivos", "/portal/arquivos"),
  portal("processos", "Processos", "/portal/processos"),
  portal("conta", "Minha conta", "/portal/conta"),
];

export const TELAS_DO_PENTE_FINO: TelaDoPenteFino[] = [...TELAS, ...MAIS];
