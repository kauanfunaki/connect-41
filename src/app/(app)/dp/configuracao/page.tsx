import { Building2, ClipboardList, HardHat, Receipt, Scale, Wallet } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { configDaEmpresa } from "@/lib/dp2/servidor";
import { abrirTelaDeEmpresaDoDp2 } from "@/lib/dp2/tela";
import { AbaFolha } from "./abaFolha";
import { AbaPagamento } from "./abaPagamento";
import { AbaCadastros } from "./abaCadastros";
import { AbaSst } from "./abaSst";
import { AbaSindical } from "./abaSindical";
import { MenuDeLinks } from "./pecas";
import { enderecoDaConfiguracao, lerAba, type ContextoDaAba } from "./endereco";

type Parametros = {
  empresa?: string;
  aba?: string;
  janela?: string;
  perfil?: string;
  novo?: string;
  cargo?: string;
  funcao?: string;
  horario?: string;
  nivel?: string;
  tipo?: string;
  buscaCargos?: string;
  buscaHorarios?: string;
  buscaNiveis?: string;
  tipoSst?: string;
  medico?: string;
  ambiente?: string;
  epi?: string;
  buscaSst?: string;
  ano?: string;
};

/**
 * Como o DP calcula a empresa em foco (11/11/2026), em cinco abas por endereço
 * desde 09/12/2026 (MEL-1280, escolha CFG1): Folha · Pagamento · Cadastros ·
 * SST · Sindical e feriados. Só a aba aberta é montada (como Setores e
 * módulos, MEL-1210), cada bloco salva só o seu assunto com o rodapé padrão
 * (CFG2) e os cadastros da empresa abrem numa janela para editar (CFG3).
 * Era uma página de 11 seções e um formulário de ~30 campos com um só
 * "Salvar configuração".
 */
export default async function ConfiguracaoDaEmpresaNoDp2({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_configuracao", params.empresa);
  if (!tela.empresa) {
    return (
      <PageContainer>
        <PageHeader title="Configuração da empresa" />
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} /> : <EmptyState icon={<Building2 />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }
  const aba = lerAba(params.aba);
  const cfg = await configDaEmpresa(tela.tenantId, tela.empresa.id);
  const ctx: ContextoDaAba = {
    tenantId: tela.tenantId,
    empresaId: tela.empresa.id,
    empresaNome: tela.empresa.nome,
    empresaDoEndereco: params.empresa,
    somenteLeitura: tela.semFolha ?? (tela.podeAgir ? null : "Você pode ver, mas não alterar a configuração."),
  };
  const daAba = (a: string, campos: Record<string, string> = {}) => enderecoDaConfiguracao(params.empresa, { aba: a === "folha" ? undefined : a, ...campos });
  // O "⋯" do cabeçalho da aba Folha (PER1): o perfil é atalho de preenchimento, não seção.
  const maisAcoes =
    aba === "folha" && !ctx.somenteLeitura ? (
      <MenuDeLinks
        rotulo="Mais ações da configuração"
        itens={[
          { rotulo: "Aplicar perfil…", href: daAba("folha", { aba: "folha", janela: "aplicar-perfil" }), descricao: "Copia os parâmetros da folha de um perfil do escritório" },
          { rotulo: "Guardar como perfil…", href: daAba("folha", { aba: "folha", janela: "guardar-perfil" }), descricao: "Guarda os parâmetros desta empresa para aplicar em outras" },
        ]}
      />
    ) : undefined;

  return (
    <PageContainer>
      <PageHeader title="Configuração da empresa" action={maisAcoes} />
      <FiltroDaEmpresa foco={tela.foco} />
      {!cfg.configurada && (
        <Aviso tom="info" className="mb-5">
          Esta empresa ainda não foi configurada: o cálculo usa a CLT (hora extra 50% e 100%, noturno 20%), RAT 2%, FAP 1 e terceiros 5,8%.
        </Aviso>
      )}
      <AbasDeLink
        aria-label="Assuntos da configuração da empresa"
        ativa={aba}
        abas={[
          { chave: "folha", rotulo: "Folha", href: daAba("folha"), icone: <Receipt />, dica: "Encargos, FPAS e eSocial, parâmetros e rotina" },
          { chave: "pagamento", rotulo: "Pagamento", href: daAba("pagamento"), icone: <Wallet />, dica: "Conta pagadora, adiantamento e data da folha" },
          { chave: "cadastros", rotulo: "Cadastros", href: daAba("cadastros"), icone: <ClipboardList />, dica: "Cargos e funções, horários e níveis salariais" },
          { chave: "sst", rotulo: "SST", href: daAba("sst"), icone: <HardHat />, dica: "Responsáveis, médicos, ambientes e EPI" },
          { chave: "sindical", rotulo: "Sindical e feriados", href: daAba("sindical"), icone: <Scale />, dica: "Contribuição sindical e os feriados que valem aqui" },
        ]}
      />
      {aba === "folha" && <AbaFolha ctx={ctx} cfg={cfg} janela={params.janela} perfilId={params.perfil} />}
      {aba === "pagamento" && <AbaPagamento ctx={ctx} cfg={cfg} />}
      {aba === "cadastros" && (
        <AbaCadastros
          ctx={ctx}
          p={{
            novo: params.novo,
            cargo: params.cargo,
            funcao: params.funcao,
            horario: params.horario,
            nivel: params.nivel,
            tipo: params.tipo,
            buscaCargos: params.buscaCargos,
            buscaHorarios: params.buscaHorarios,
            buscaNiveis: params.buscaNiveis,
          }}
        />
      )}
      {aba === "sst" && <AbaSst ctx={ctx} p={{ tipoSst: params.tipoSst, novo: params.novo, medico: params.medico, ambiente: params.ambiente, epi: params.epi, buscaSst: params.buscaSst }} />}
      {aba === "sindical" && <AbaSindical ctx={ctx} janela={params.janela} ano={params.ano} />}
    </PageContainer>
  );
}
