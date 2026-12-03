export const CATALOGO_DE_CHAMADOS = {
  Desenvolvimento: ["Ajuste | Criação de Relatório", "Banco de Dados", "Bug | Correção", "Deploy | Publicação", "Integrações de Sistemas", "Manutenção", "Nova Automação", "Nova Funcionalidade", "Nova Plataforma | Sistema Interno", "Novo Dashboard | BI"],
  Infraestrutura: ["Acesso | Senhas", "Backup | Armazenamento", "Certificado Digital | Assinadores", "E-mail | Comunicação", "Hardware | Periféricos", "Instalação de Software", "Problema de Rede | Internet", "VPN | Conectividade"],
  Suporte: ["Acessórias | E-mails e Tarefas", "Dúvida | Orientação", "Estações de Trabalho", "Integração de Colaboradores", "Relatórios", "Sistema Domínio", "Sistemas Externos", "Sistema Travando | Erro", "Treinamento"],
} as const;
export const A_CLASSIFICAR = "A classificar";

/**
 * O que a IA precisa saber das categorias que nasceram do histórico do Hub
 * (17/11/2026, melhoria-766): os três assuntos que se espalhavam por várias.
 * Vai no texto da triagem, da revisão e da leitura do histórico.
 *
 * A dica do que é novo em Desenvolvimento (03/12/2026, BUG-1013): função nova
 * no Connect chegava como Nova Automação ou Nova Plataforma.
 */
export const DICA_DO_QUE_E_NOVO = "Pedido de algo novo em Desenvolvimento: tela, botão, campo, aviso, opção ou cadastro dentro de um sistema que já existe (o Connect, o portal do cliente ou outro sistema em uso) vai em \"Nova Funcionalidade\", mesmo quando a função trabalha sozinha; robô, RPA ou script novo, que faz um trabalho fora dos nossos sistemas (baixar de site, ler arquivo, mandar e-mail), vai em \"Nova Automação\"; \"Nova Plataforma | Sistema Interno\" é só um sistema novo, feito do zero e separado dos que existem. Pedido de tela ou cadastro sem dizer o sistema também é \"Nova Funcionalidade\".";
export const DICAS_DAS_CATEGORIAS = [
  DICA_DO_QUE_E_NOVO,
  "Domínio, no chamado, quase sempre é o sistema contábil Domínio, e não nome de domínio de internet: atualizar, travar, lentidão, acesso, cadastro ou exclusão de empresa e base nova no Domínio vão em \"Sistema Domínio\".",
  "Certificado digital (A1, A3, e-CPF, e-CNPJ), assinadores (Serpro, Junta Comercial) e site que pede certificado vão em \"Certificado Digital | Assinadores\".",
  "Acessórias é o sistema de tarefas e envio a clientes: incluir, trocar ou tirar e-mail de empresa e criar tarefas nele vão em \"Acessórias | E-mails e Tarefas\"; problema na caixa de e-mail de alguém continua em \"E-mail | Comunicação\".",
].join("\n");
export type CategoriaNaArvore = { id: string; name: string; parentId: string | null; active?: boolean };

export function caminhoDaCategoria(categorias: CategoriaNaArvore[], id: string): string {
  const partes: string[] = [], vistos = new Set<string>();
  let atual = categorias.find(c => c.id === id);
  while (atual && !vistos.has(atual.id)) {
    vistos.add(atual.id); partes.unshift(atual.name);
    atual = categorias.find(c => c.id === atual!.parentId);
  }
  return partes.join(" › ");
}
/**
 * As categorias que o "Editar dados" e o "Trocar categoria" oferecem: as
 * ativas (e a atual do chamado, mesmo inativa) que não têm filha ativa. Uma
 * raiz sem filhas, como "A classificar", entra ela mesma. É a conta da grade
 * de botões que existia até 26/11/2026 (melhoria-809).
 */
export function categoriasDaEdicao<T extends CategoriaNaArvore>(categorias: T[], atual: string): T[] {
  const ativas = categorias.filter(c => c.active || c.id === atual);
  return ativas.filter(c => !ativas.some(f => f.parentId === c.id));
}

export type GrupoDeCategorias = { id: string; nome: string; opcoes: { id: string; nome: string }[] };

/**
 * As escolhíveis agrupadas pela raiz da árvore, para o campo de categoria
 * (26/11/2026, melhoria-809): os grupos na ordem das raízes e, dentro de cada
 * um, as opções na ordem em que vieram. O nome da opção é o caminho sem a raiz
 * ("Bug | Correção", ou "Sub › Folha" numa árvore mais funda); a raiz que é
 * ela mesma escolhível leva o próprio nome.
 */
export function gruposDeCategorias(categorias: CategoriaNaArvore[], escolhiveis: CategoriaNaArvore[]): GrupoDeCategorias[] {
  const porId = new Map(categorias.map(c => [c.id, c]));
  const raizDe = (c: CategoriaNaArvore) => {
    let raiz = c; const vistos = new Set([c.id]);
    while (raiz.parentId && !vistos.has(raiz.parentId)) {
      const pai = porId.get(raiz.parentId); if (!pai) break;
      vistos.add(pai.id); raiz = pai;
    }
    return raiz;
  };
  const grupos = new Map<string, GrupoDeCategorias>();
  for (const c of escolhiveis) {
    const raiz = raizDe(c), caminho = caminhoDaCategoria(categorias, c.id).split(" › ");
    const grupo = grupos.get(raiz.id) ?? { id: raiz.id, nome: raiz.name, opcoes: [] };
    grupo.opcoes.push({ id: c.id, nome: caminho.length > 1 ? caminho.slice(1).join(" › ") : c.name });
    grupos.set(raiz.id, grupo);
  }
  const ordem = new Map(categorias.map((c, i) => [c.id, i]));
  return [...grupos.values()].sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0));
}

export function categoriasClassificaveis<T extends CategoriaNaArvore>(categorias: T[]): T[] {
  const porId = new Map(categorias.map(c => [c.id, c]));
  return categorias.filter(c => {
    if (!c.active || c.name === A_CLASSIFICAR || categorias.some(f => f.parentId === c.id)) return false;
    const vistos = new Set([c.id]); let pai = c.parentId;
    while (pai) {
      const p = porId.get(pai);
      if (!p?.active || vistos.has(pai)) return false;
      vistos.add(pai); pai = p.parentId;
    }
    return true;
  });
}
