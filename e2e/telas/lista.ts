import { seed } from "./entrar";

// As telas principais que o Playwright fotografa nas quatro larguras
// (04/12/2026, MEL-1044). `id` vira o nome da imagem de referência: trocar o
// id de uma tela pede regerar a imagem dela. Tela nova entra aqui.

export type Tela = {
  id: string;
  nome: string;
  perfil: string;
  caminho: () => string;
};

const alfa = () => seed().escritorios["e2e-alfa"];

export const TELAS: Tela[] = [
  { id: "inicio", nome: "Início", perfil: "alfa-admin", caminho: () => "/home" },
  { id: "inicio-dp", nome: "Início (perfil só do DP)", perfil: "alfa-dp", caminho: () => "/home" },
  { id: "empresas", nome: "Empresas", perfil: "alfa-admin", caminho: () => "/empresas" },
  { id: "empresa", nome: "Ficha da empresa", perfil: "alfa-admin", caminho: () => `/empresas/${alfa().empresas[0].id}` },
  { id: "pessoas", nome: "Pessoas", perfil: "alfa-admin", caminho: () => "/pessoas" },
  // As telas do DP atual saíram (07/12/2026, MIG-1173, etapa 5 do DP único): as
  // referências de Colaboradores e Férias são as das telas do DP (vêm do artefato verificacao-telas).
  { id: "colaboradores", nome: "Colaboradores", perfil: "alfa-admin", caminho: () => "/dp/colaboradores" },
  { id: "ferias", nome: "Férias", perfil: "alfa-admin", caminho: () => "/dp/ferias" },
  { id: "tarefas", nome: "Tarefas", perfil: "alfa-admin", caminho: () => "/tarefas" },
  { id: "kanban", nome: "Quadros", perfil: "alfa-admin", caminho: () => "/kanban" },
  { id: "quadro", nome: "Um quadro", perfil: "alfa-admin", caminho: () => `/kanban/${alfa().quadro?.id ?? ""}` },
  { id: "agenda", nome: "Agenda", perfil: "alfa-admin", caminho: () => "/agenda" },
  { id: "transferencias", nome: "Transferências", perfil: "alfa-admin", caminho: () => "/transferencias" },
  { id: "solicitacoes", nome: "Solicitações", perfil: "alfa-admin", caminho: () => "/solicitacoes" },
  { id: "processos", nome: "Processos do Societário", perfil: "alfa-admin", caminho: () => "/processos" },
  { id: "licencas", nome: "Licenças", perfil: "alfa-admin", caminho: () => "/licencas" },
  { id: "inscricao-estadual", nome: "Inscrição estadual", perfil: "alfa-admin", caminho: () => "/licencas/inscricao-estadual" },
  { id: "vagas", nome: "Vagas", perfil: "alfa-admin", caminho: () => "/vagas" },
  { id: "candidatos", nome: "Candidatos", perfil: "alfa-admin", caminho: () => "/candidatos" },
  { id: "gestao", nome: "Gestão", perfil: "alfa-admin", caminho: () => "/gestao" },
  { id: "pagar", nome: "Contas a pagar", perfil: "alfa-admin", caminho: () => "/pagar" },
  { id: "usuarios", nome: "Usuários", perfil: "alfa-admin", caminho: () => "/admin/usuarios" },
  { id: "configuracoes", nome: "Configurações", perfil: "alfa-admin", caminho: () => "/configuracoes" },
  { id: "portal-inicio", nome: "Início do portal do cliente", perfil: "alfa-portal", caminho: () => "/portal" },
];
