import type { ConfigDaEmpresa } from "@/lib/dp2/servidor";
import { FORMAS_DE_PAGAMENTO } from "@/lib/dp2/parametrosDaEmpresa";
import { SecaoDeConfiguracao, BlocosDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { salvarBlocoDaConfiguracaoAction } from "../acoes/configuracao";
import { CamposDaContaPagadora, CamposDaDataDaFolha, CamposDoAdiantamento } from "./campos";
import { FormularioDoBloco } from "./pecas";
import type { ContextoDaAba } from "./endereco";

const fmt = (v: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

/**
 * Aba Pagamento (CFG1): a conta pagadora com o convênio, o adiantamento (linha
 * de ajuste, CFGF2) e a data da folha, cada bloco com o seu rodapé (CFG2). A
 * data da folha é a fonte das telas que pedem a data do pagamento (X2, X4).
 */
export function AbaPagamento({ ctx, cfg }: { ctx: ContextoDaAba; cfg: ConfigDaEmpresa }) {
  const escondidos = (bloco: string) => ({ companyId: ctx.empresaId, bloco });
  const p = cfg.pagadora;
  return (
    <BlocosDeConfiguracao>
      <SecaoDeConfiguracao titulo="Conta pagadora" descricao="De onde sai o salário no arquivo do banco (CNAB 240), com o convênio de pagamentos que o banco dá à empresa.">
        <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("pagadora")} rotulo="Salvar conta pagadora" somenteLeitura={ctx.somenteLeitura}>
          <CamposDaContaPagadora
            banco={p?.bancoCodigo ?? ""}
            agencia={p?.agencia ?? ""}
            agenciaDigito={p?.agenciaDigito ?? ""}
            conta={p?.conta ?? ""}
            contaDigito={p?.contaDigito ?? ""}
            convenio={p?.convenio ?? ""}
          />
        </FormularioDoBloco>
      </SecaoDeConfiguracao>
      <SecaoDeConfiguracao titulo="Adiantamento" descricao="O vale do meio do mês: o percentual do salário e o dia. A competência lança o adiantamento de cada colaborador.">
        <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("adiantamento")} rotulo="Salvar adiantamento" somenteLeitura={ctx.somenteLeitura}>
          <CamposDoAdiantamento percentual={cfg.adiantamento ? fmt(cfg.adiantamento.percentual) : ""} dia={cfg.adiantamento ? String(cfg.adiantamento.dia) : ""} />
        </FormularioDoBloco>
      </SecaoDeConfiguracao>
      <SecaoDeConfiguracao titulo="Data da folha" descricao="Quando a empresa paga a folha. É a data padrão do pagamento no S-1210 e a que as férias, as rescisões e a competência partem.">
        <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("dataDaFolha")} rotulo="Salvar data da folha" somenteLeitura={ctx.somenteLeitura}>
          <CamposDaDataDaFolha
            formas={FORMAS_DE_PAGAMENTO}
            forma={cfg.parametros.pagamento?.forma ?? ""}
            dia={cfg.parametros.pagamento?.dia != null ? String(cfg.parametros.pagamento.dia) : ""}
          />
        </FormularioDoBloco>
      </SecaoDeConfiguracao>
    </BlocosDeConfiguracao>
  );
}
