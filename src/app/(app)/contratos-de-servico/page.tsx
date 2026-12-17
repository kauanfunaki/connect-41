import { after } from "next/server";
import { headers } from "next/headers";
import { AlertTriangle, Repeat } from "lucide-react";
import { saoPauloParts } from "@/lib/agenda";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { fraseDeQuemEspera, type LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { FATURAR_CONTRATOS_NO_OMIE, lerFiltroDosContratos, MODULO_CONTRATOS_OMIE, PAUSA_DO_FATURAMENTO, resumoDosContratos } from "@/lib/integracoes/omie/contratos";
import { espelhoDosContratos, omieSimuladoLigado, pedirLeituraDosContratos, type EspelhoDosContratos, type SituacaoDaLeituraDosContratos } from "@/lib/integracoes/omie/contratosServidor";
import { acessoDoModulo } from "@/lib/integracoes/omie/gravacaoServidor";
import { recusaDaGravacao } from "@/lib/integracoes/omie/permissaoDeGravacao";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { BarraAndando } from "@/components/ui/BarraDeProgresso";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { GavetaDoProduto } from "@/components/omie/estoque/GavetaDoProduto";
import { AtualizarContratosDoOmie } from "@/components/omie/contratos/AtualizarContratosDoOmie";
import { NovoContratoNoOmie } from "@/components/omie/contratos/FormularioDoContrato";
import { AcoesDoContrato, MaisAcoesDosContratos } from "@/components/omie/contratos/AcoesDoContrato";
import { ResumoDosContratos } from "@/components/omie/contratos/ResumoDosContratos";
import { ListaDosContratos } from "@/components/omie/contratos/ListaDosContratos";
import { DetalheDoContrato } from "@/components/omie/contratos/DetalheDoContrato";
import { hora, hrefDosContratos, type ParametrosDosContratos } from "@/components/omie/contratos/formato";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const TITULO = "Contratos de serviço";

const PRIMEIRA_LEITURA = "Primeira leitura dos contratos de serviço desta empresa no Omie. Leva de segundos a um minuto; a tela se atualiza sozinha.";

function leituraNaTela(l: SituacaoDaLeituraDosContratos): LeituraNaTela {
  const ms = (d: Date | null) => (d ? d.getTime() : null);
  return { lendo: l.lendo, comecouEm: ms(l.comecouEm), lidaEm: ms(l.lidaEm), terminouEm: ms(l.terminouEm), falhou: !l.lendo && l.erro !== null, gatilho: l.gatilho };
}

/**
 * Contratos de serviço do cliente (08/12/2026, FUN-1262; módulo 8 do plano do
 * BPO no jeito do Omie, MEL-1150, fase 5). Para a empresa que opera no Omie,
 * os contratos de faturamento recorrente: a mensalidade cadastrada uma vez,
 * que o Omie fatura sozinho (NFS-e, conta a receber e boleto). O Connect
 * cadastra e acompanha.
 *
 * No jeito do Estoque e da Produção: lê o espelho no banco
 * (`contratosServidor.ts`), lido junto com as contas do Omie, na primeira
 * abertura e pelo "Atualizar do Omie". O resumo acima da lista, a lista por
 * situação com o próximo faturamento e o valor, e o contrato na gaveta
 * (`contrato=`), com as ações que gravam no Omie com a prévia.
 */
export default async function ContratosDeServicoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_CONTRATOS_OMIE);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const params: ParametrosDosContratos = { empresa: sp.empresa, situacao: sp.situacao, prazo: sp.prazo, q: sp.q, pagina: sp.pagina, contrato: sp.contrato };

  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, listaDaTela, { comFoco: true });

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        <PageHeader title={TITULO} />
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <Card>
            <EmptyState
              icon={<Repeat />}
              title="Nenhuma empresa com conta do Omie ligada"
              description="Os contratos de serviço são lidos no Omie de cada empresa. A conta (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório."
              action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
            />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="Os contratos são lidos no Omie de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const companyId = empresa.id;
  let espelho = await espelhoDosContratos(tenantId, companyId);
  let semConta: string | null = null;

  // Nunca lida: a primeira abertura pede a leitura, em segundo plano. Não no
  // prefetch do link, para passar o mouse no menu não chamar o Omie.
  if (!espelho.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDosContratos(tenantId, companyId, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      espelho = await espelhoDosContratos(tenantId, companyId);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = espelho.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraNaTela(leitura) : null;
  const agora = new Date().getTime();
  const espera = naTela ? fraseDeQuemEspera(naTela, agora) : null;
  const [porta, veOReceber] = await Promise.all([acessoDoModulo(ctx, MODULO_CONTRATOS_OMIE), podeNoModulo(ctx, "bpo_contas_receber", "ver")]);
  const semPermissao = porta.acesso.gravar ? null : recusaDaGravacao("gravar", porta.ligado, porta.nome);
  const faturarLigado = FATURAR_CONTRATOS_NO_OMIE || omieSimuladoLigado();
  const hojeKey = saoPauloParts(new Date()).dateKey;

  const acoes = semConta ? undefined : (
    <>
      <AtualizarContratosDoOmie companyId={companyId} leitura={naTela} agoraDoServidor={agora} />
      {porta.acesso.gravar && <MaisAcoesDosContratos companyId={companyId} semPermissao={semPermissao} faturarLigado={faturarLigado} />}
      {porta.acesso.gravar && <NovoContratoNoOmie companyId={companyId} hojeISO={hojeKey} />}
    </>
  );

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title={TITULO} action={acoes} />
        {lendo && (
          <div role="status" className="-mt-2 mb-4">
            <BarraAndando rotulo="Atualizando os contratos do Omie" />
            {espera && <p className="mt-1.5 text-helper text-fg-muted">{espera}</p>}
          </div>
        )}
        <FiltroDaEmpresa foco={foco} />
        <AcompanharLeituraDoEstoque lendo={lendo} />
        {semConta ? (
          <Card>
            <EmptyState
              icon={<Repeat />}
              title="Esta empresa não tem conta do Omie ligada"
              description={`${semConta} A conta de cada empresa (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório.`}
              action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
            />
          </Card>
        ) : !leitura ? (
          <EsqueletoDoEstoque semFrase />
        ) : !leitura.lidaEm ? (
          leitura.lendo ? (
            <EsqueletoDoEstoque frase={PRIMEIRA_LEITURA} />
          ) : (
            <Aviso tom="atencao">{leitura.erro ?? "Os contratos desta empresa ainda não foram lidos no Omie."} Use “Tentar de novo” para pedir outra vez.</Aviso>
          )
        ) : (
          <ContratosNaTela
            espelho={espelho}
            leitura={leitura}
            params={params}
            hojeKey={hojeKey}
            companyId={companyId}
            semPermissao={semPermissao}
            faturarLigado={faturarLigado}
            veOReceber={veOReceber}
          />
        )}
      </PageContainer>
    </EmpresaDaTela>
  );
}

function ContratosNaTela({
  espelho,
  leitura,
  params,
  hojeKey,
  companyId,
  semPermissao,
  faturarLigado,
  veOReceber,
}: {
  espelho: EspelhoDosContratos;
  leitura: SituacaoDaLeituraDosContratos;
  params: ParametrosDosContratos;
  hojeKey: string;
  companyId: string;
  semPermissao: string | null;
  faturarLigado: boolean;
  veOReceber: boolean;
}) {
  const filtro = lerFiltroDosContratos(params);
  const pedida = Math.max(1, Math.min(1000, Number.parseInt(params.pagina ?? "1", 10) || 1));
  const resumo = resumoDosContratos(espelho.contratos, hojeKey);
  const aberto = params.contrato ? (espelho.contratos.find((c) => c.id === params.contrato) ?? null) : null;
  const n = espelho.nomes;
  const nomeDe = (mapa: Map<string, string>, codigo: string | null) => (codigo ? (mapa.get(codigo) ?? `código ${codigo} do Omie`) : null);

  return (
    <>
      {!leitura.lendo && leitura.erro && (
        <Aviso tom="atencao" icone={<AlertTriangle aria-hidden />} className="mb-4">
          {leitura.erro}
        </Aviso>
      )}
      {leitura.cortada && (
        <Aviso tom="atencao" className="mb-4">
          A empresa tem mais contratos do que uma leitura guarda: a tela mostra só os primeiros que o Omie mandou.
        </Aviso>
      )}
      {!faturarLigado && resumo.porSituacao.ativo > 0 && (
        <Aviso tom="info" className="mb-4">
          {PAUSA_DO_FATURAMENTO}
        </Aviso>
      )}
      <ResumoDosContratos resumo={resumo} params={params} filtro={filtro} />
      <ListaDosContratos contratos={espelho.contratos} params={params} filtro={filtro} pedida={pedida} hojeKey={hojeKey} />
      <NotaDeFonte>
        {`Contratos lidos no Omie às ${hora(leitura.lidaEm)}, junto com as contas a cada 6 horas. O próximo faturamento é estimado pelo dia, pela frequência e pela vigência do contrato; quem fatura é o Omie. Os títulos de cada contrato vêm da leitura das contas a receber.`}
      </NotaDeFonte>

      {aberto && (
        <GavetaDoProduto titulo={aberto.cliente} fecharHref={hrefDosContratos(params, { contrato: null })}>
          <DetalheDoContrato
            contrato={aberto}
            titulos={espelho.titulos.get(aberto.id) ?? []}
            nomes={{
              categoria: nomeDe(n.categorias, aberto.categoria),
              projeto: nomeDe(n.projetos, aberto.projetoCodigo),
              departamentos: aberto.departamentos.length ? aberto.departamentos.map((d) => n.centros.get(d.codigo) ?? d.descricao ?? `código ${d.codigo}`).join(", ") : null,
              contaCorrente: nomeDe(n.contas, aberto.contaCorrente),
            }}
            hrefDoTitulo={veOReceber ? (id) => `/receber?titulo=${encodeURIComponent(id)}` : null}
            acoes={<AcoesDoContrato companyId={companyId} hojeISO={hojeKey} contrato={aberto} semPermissao={semPermissao} faturarLigado={faturarLigado} />}
          />
        </GavetaDoProduto>
      )}
    </>
  );
}
