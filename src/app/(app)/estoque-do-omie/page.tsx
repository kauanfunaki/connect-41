import { after } from "next/server";
import { headers } from "next/headers";
import { AlertTriangle, ArrowLeftRight, Boxes, Package, Warehouse } from "lucide-react";
import { saoPauloParts } from "@/lib/agenda";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { datasDoPeriodo, juntarPorProduto, lerPeriodo, lerRecorte, MODULO_ESTOQUE_OMIE, resumoDoEstoque } from "@/lib/integracoes/omie/estoque";
import { fraseDeQuemEspera, type LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { espelhoDaEmpresa, pedirLeituraDoEstoque, type EspelhoDaEmpresa, type SituacaoDaLeitura } from "@/lib/integracoes/omie/estoqueServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { BarraAndando } from "@/components/ui/BarraDeProgresso";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { AtualizarEstoqueDoOmie } from "@/components/omie/AtualizarEstoqueDoOmie";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { AbaDaPosicao } from "@/components/omie/estoque/AbaDaPosicao";
import { AbaDosMovimentos } from "@/components/omie/estoque/AbaDosMovimentos";
import { AbaDosLocais } from "@/components/omie/estoque/AbaDosLocais";
import { ResumoDoEstoque } from "@/components/omie/estoque/ResumoDoEstoque";
import { GavetaDoProduto } from "@/components/omie/estoque/GavetaDoProduto";
import { ConteudoDaGaveta } from "@/components/omie/estoque/ConteudoDaGaveta";
import { dataBr, hora, hrefDoEstoque, qtd, type AbaDoEstoque, type ParametrosDoEstoque } from "@/components/omie/estoque/formato";

export const dynamic = "force-dynamic";

const TITULO = "Estoque do cliente";

/** A leitura como o "Atualizado há X" recebe: instantes em milissegundos, que passam ao cliente. */
function leituraNaTela(l: SituacaoDaLeitura): LeituraNaTela {
  const ms = (d: Date | null) => (d ? d.getTime() : null);
  return { lendo: l.lendo, comecouEm: ms(l.comecouEm), lidaEm: ms(l.lidaEm), terminouEm: ms(l.terminouEm), falhou: !l.lendo && l.erro !== null, gatilho: l.gatilho };
}

/**
 * Estoque do cliente (03/12/2026, FUN-1001; "Estoque do Omie" até 04/12/2026,
 * "Estoque" até 06/12/2026): o estoque de uma empresa que opera no Omie, só
 * para consulta. O Omie é a fonte (K1/K5), e o Connect não grava nada lá. O
 * nome novo separa este do Estoque do Financeiro (`/estoque`, o patrimônio do
 * próprio escritório).
 *
 * Desde 06/12/2026 (MEL-1145, alternativa A do ponto 14) a tela lê o espelho
 * no banco (`estoqueServidor.ts`) — a última leitura do Omie, por produto e
 * local —, lida de madrugada e pelo botão, em segundo plano. E ficou no jeito
 * do Omie, em três abas:
 *
 * - **Posição**, como o relatório Posição de estoque: o local e os recortes
 *   no Filtros, a coluna Situação, e a linha que abre a gaveta do produto
 *   (números, saldo por local e os últimos movimentos).
 * - **Movimentos**, como "Consultar e Movimentar Estoque", só para consultar:
 *   o extrato do produto no período, lido na hora no Omie.
 * - **Locais**, como os Locais de estoque das configurações do Omie.
 *
 * Desde 08/12/2026 (BUG-1200, escolhas E1 e E2 = A do Kauan) o resumo — valor,
 * com saldo, abaixo do mínimo e negativo — fica acima das abas e vale para as
 * três, com os alertas que filtram a Posição; e o "Ler de novo" virou
 * "Atualizar do Omie", com "Atualizado há X" ao lado e a barrinha sob o
 * título enquanto atualiza.
 */
export default async function EstoqueDoClientePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_ESTOQUE_OMIE);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const params: ParametrosDoEstoque = {
    empresa: sp.empresa,
    aba: sp.aba,
    q: sp.q,
    pagina: sp.pagina,
    local: sp.local,
    recorte: sp.recorte,
    situacao: sp.situacao,
    saldo: sp.saldo,
    produto: sp.produto,
    periodo: sp.periodo,
  };
  const aba: AbaDoEstoque = sp.aba === "movimentos" || sp.aba === "locais" ? sp.aba : "posicao";

  // A lista do seletor corre junto com as consultas do foco e da última aberta.
  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, listaDaTela, { comFoco: true });

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        <PageHeader title={TITULO} />
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <EmptyState
            icon={<Package />}
            title="Nenhuma empresa com conta do Omie ligada"
            description="O estoque é lido no Omie de cada empresa. A conta (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório."
            action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
          />
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="O estoque é lido no Omie de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const companyId = empresa.id;
  let espelho = await espelhoDaEmpresa(tenantId, companyId);
  let semConta: string | null = null;

  // Nunca lida: a primeira abertura pede a leitura, em segundo plano. Não no
  // prefetch do link, para passar o mouse no menu não chamar o Omie.
  if (!espelho.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDoEstoque(tenantId, companyId, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      espelho = await espelhoDaEmpresa(tenantId, companyId);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = espelho.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraNaTela(leitura) : null;
  const agora = new Date().getTime();
  const espera = naTela ? fraseDeQuemEspera(naTela, agora) : null;

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title={TITULO} action={semConta ? undefined : <AtualizarEstoqueDoOmie companyId={companyId} leitura={naTela} agoraDoServidor={agora} />} />
        {lendo && (
          // A barrinha sob o título enquanto atualiza: a posição de antes continua na tela.
          <div role="status" className="-mt-2 mb-4">
            <BarraAndando rotulo="Atualizando o estoque do Omie" />
            {espera && <p className="mt-1.5 text-helper text-fg-muted">{espera}</p>}
          </div>
        )}
        <FiltroDaEmpresa foco={foco} />
        <AcompanharLeituraDoEstoque lendo={lendo} />
        {semConta ? (
          <EmptyState
            icon={<Package />}
            title="Esta empresa não tem conta do Omie ligada"
            description={`${semConta} A conta de cada empresa (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório.`}
            action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
          />
        ) : !leitura ? (
          <EsqueletoDoEstoque semFrase />
        ) : !leitura.lidaEm ? (
          // Ainda não houve leitura que deu certo: a primeira está andando, ou falhou.
          leitura.lendo ? (
            <EsqueletoDoEstoque />
          ) : (
            <Aviso tom="atencao">{leitura.erro ?? "O estoque desta empresa ainda não foi lido no Omie."} Use “Tentar de novo” para pedir outra vez.</Aviso>
          )
        ) : (
          <EstoqueNasAbas tenantId={tenantId} companyId={companyId} espelho={espelho} leitura={leitura} params={params} aba={aba} />
        )}
      </PageContainer>
    </EmpresaDaTela>
  );
}

/**
 * A última leitura falhou: o motivo, acima do resumo. Que ela falhou e quando
 * foi a anterior já estão em amarelo ao lado do botão; aqui, o porquê.
 */
function AvisoDaLeitura({ leitura }: { leitura: SituacaoDaLeitura }) {
  if (leitura.lendo || !leitura.erro) return null;
  return (
    <Aviso tom="atencao" icone={<AlertTriangle aria-hidden />} className="mb-4">
      {leitura.erro}
    </Aviso>
  );
}

function EstoqueNasAbas({
  tenantId,
  companyId,
  espelho,
  leitura,
  params,
  aba,
}: {
  tenantId: string;
  companyId: string;
  espelho: EspelhoDaEmpresa;
  leitura: SituacaoDaLeitura;
  params: ParametrosDoEstoque;
  aba: AbaDoEstoque;
}) {
  const busca = (params.q ?? "").trim();
  const pedida = Math.max(1, Math.min(1000, Number.parseInt(params.pagina ?? "1", 10) || 1));
  const local = params.local && espelho.locais.some((l) => l.id === params.local) ? params.local : null;
  const produtoId = params.produto && /^\d{1,30}$/.test(params.produto) ? params.produto : null;
  const hoje = saoPauloParts(new Date()).dateKey;
  const locaisAtivos = espelho.locais.filter((l) => !l.inativo).length;
  const recorte = lerRecorte(params);
  // Todos os locais: o resumo acima das abas e a gaveta são da empresa inteira.
  const produtos = juntarPorProduto(espelho.linhas);
  const resumo = resumoDoEstoque(produtos);

  // A troca de aba leva só a empresa: cada aba tem os seus filtros.
  const hrefDaAba = (a: AbaDoEstoque) => hrefDoEstoque({ empresa: params.empresa }, { aba: a });
  const abas = [
    { chave: "posicao", rotulo: "Posição", href: hrefDaAba("posicao"), icone: <Boxes aria-hidden />, contagem: resumo.produtos },
    { chave: "movimentos", rotulo: "Movimentos", href: hrefDaAba("movimentos"), icone: <ArrowLeftRight aria-hidden /> },
    { chave: "locais", rotulo: "Locais", href: hrefDaAba("locais"), icone: <Warehouse aria-hidden />, contagem: locaisAtivos },
  ];

  // A gaveta só na Posição: na aba Movimentos, o `produto` é o do extrato.
  const produtoDaGaveta = aba === "posicao" && produtoId ? (produtos.find((p) => p.id === produtoId) ?? null) : null;
  const ultimos30 = datasDoPeriodo("30", hoje);

  return (
    <>
      <AvisoDaLeitura leitura={leitura} />
      {leitura.cortada && (
        <Aviso tom="atencao" className="mb-4">
          A empresa tem mais produtos do que uma leitura guarda: a posição mostra só os primeiros {qtd(resumo.produtos)} que o Omie mandou.
        </Aviso>
      )}
      <ResumoDoEstoque resumo={resumo} params={params} situacaoNaTela={aba === "posicao" ? recorte.situacao : null} />
      <AbasDeLink abas={abas} ativa={aba} aria-label="Partes do estoque" />

      {aba === "posicao" && <AbaDaPosicao espelho={espelho} params={params} busca={busca} pedida={pedida} local={local} recorte={recorte} />}
      {aba === "movimentos" && (
        <AbaDosMovimentos
          espelho={espelho}
          params={params}
          busca={busca}
          pedida={pedida}
          consulta={produtoId ? { tenantId, companyId, produtoId, local, ...datasDoPeriodo(lerPeriodo(params.periodo), hoje) } : null}
        />
      )}
      {aba === "locais" && <AbaDosLocais espelho={espelho} params={params} />}

      <NotaDeFonte>
        {aba === "movimentos"
          ? "O extrato é lido na hora no Omie, um produto por vez; a posição, os locais e o resumo vêm da última atualização guardada."
          : `Posição de ${dataBr(leitura.dataDaPosicao)}, lida no Omie às ${hora(leitura.lidaEm)}. O Connect guarda a última atualização e atualiza sozinho toda madrugada; não grava nada no Omie. CMC é o custo médio contábil do Omie, e o valor em estoque é o saldo vezes o CMC. "Pedido maior que o saldo" compara o saldo com o que o Omie diz estar em pedido de venda.`}
      </NotaDeFonte>

      {produtoDaGaveta && (
        <GavetaDoProduto titulo={produtoDaGaveta.descricao || produtoDaGaveta.codigo} fecharHref={hrefDoEstoque(params, { produto: null })}>
          <ConteudoDaGaveta
            produto={produtoDaGaveta}
            locais={espelho.locais}
            consulta={{ tenantId, companyId, produtoId: produtoDaGaveta.id, local: null, ...ultimos30 }}
            hrefDoExtrato={hrefDoEstoque({ empresa: params.empresa }, { aba: "movimentos", produto: produtoDaGaveta.id })}
          />
        </GavetaDoProduto>
      )}
    </>
  );
}
