import { after } from "next/server";
import { headers } from "next/headers";
import { AlertTriangle, ArrowLeftRight, Boxes, Loader2, Package, Warehouse } from "lucide-react";
import { saoPauloParts } from "@/lib/agenda";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { datasDoPeriodo, juntarPorProduto, lerPeriodo, lerRecorte, linhasDoLocal, MODULO_ESTOQUE_OMIE } from "@/lib/integracoes/omie/estoque";
import { espelhoDaEmpresa, pedirLeituraDoEstoque, type EspelhoDaEmpresa, type SituacaoDaLeitura } from "@/lib/integracoes/omie/estoqueServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { LerEstoqueDeNovo } from "@/components/omie/LerEstoqueDeNovo";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { AbaDaPosicao } from "@/components/omie/estoque/AbaDaPosicao";
import { AbaDosMovimentos } from "@/components/omie/estoque/AbaDosMovimentos";
import { AbaDosLocais } from "@/components/omie/estoque/AbaDosLocais";
import { GavetaDoProduto } from "@/components/omie/estoque/GavetaDoProduto";
import { ConteudoDaGaveta } from "@/components/omie/estoque/ConteudoDaGaveta";
import { dataBr, hora, hrefDoEstoque, type AbaDoEstoque, type ParametrosDoEstoque } from "@/components/omie/estoque/formato";

export const dynamic = "force-dynamic";

const TITULO = "Estoque do cliente";

/**
 * Estoque do cliente (03/12/2026, FUN-1001; "Estoque do Omie" até 04/12/2026,
 * "Estoque" até 06/12/2026): o estoque de uma empresa que opera no Omie, só
 * para consulta. O Omie é a fonte (K1/K5), e o Connect não grava nada lá. O
 * nome novo separa este do Estoque do Financeiro (`/estoque`, o patrimônio do
 * próprio escritório).
 *
 * Desde 06/12/2026 (MEL-1145, alternativa A do ponto 14) a tela lê o espelho
 * no banco (`estoqueServidor.ts`) — a última leitura do Omie, por produto e
 * local —, lida de madrugada e pelo "Ler de novo", em segundo plano. E ficou
 * no jeito do Omie, em três abas:
 *
 * - **Posição**, como o relatório Posição de estoque: os totais valorizados,
 *   o local e o recorte (com saldo, abaixo do mínimo), e a linha que abre a
 *   gaveta do produto (números, saldo por local e os últimos movimentos).
 * - **Movimentos**, como "Consultar e Movimentar Estoque", só para consultar:
 *   o extrato do produto no período, lido na hora no Omie.
 * - **Locais**, como os Locais de estoque das configurações do Omie.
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
  const meta = leitura?.lidaEm ? (
    <span className="text-helper text-fg-muted">
      Posição de {dataBr(leitura.dataDaPosicao)}, lida no Omie às {hora(leitura.lidaEm)}
    </span>
  ) : undefined;

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title={TITULO} meta={meta} action={<LerEstoqueDeNovo companyId={companyId} lendo={lendo} />} />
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
            <Aviso tom="atencao">{leitura.erro ?? "O estoque desta empresa ainda não foi lido no Omie."} Use “Ler de novo” para tentar outra vez.</Aviso>
          )
        ) : (
          <EstoqueNasAbas tenantId={tenantId} companyId={companyId} espelho={espelho} leitura={leitura} params={params} aba={aba} />
        )}
      </PageContainer>
    </EmpresaDaTela>
  );
}

/** A situação da leitura acima das abas: lendo, ou a última falhou. */
function AvisoDaLeitura({ leitura }: { leitura: SituacaoDaLeitura }) {
  const anterior = leitura.lidaEm && leitura.dataDaPosicao ? ` A posição na tela é a de ${dataBr(leitura.dataDaPosicao)}, lida às ${hora(leitura.lidaEm)}.` : "";
  if (leitura.lendo) {
    return (
      <div role="status" aria-live="polite" className="mb-4">
        <Aviso tom="neutro" icone={<Loader2 className="animate-spin" aria-hidden />}>
          Lendo o estoque no Omie{leitura.comecouEm ? ` desde as ${hora(leitura.comecouEm)}` : ""}.{anterior} A tela se atualiza quando terminar.
        </Aviso>
      </div>
    );
  }
  if (leitura.erro) {
    return (
      <Aviso tom="atencao" icone={<AlertTriangle aria-hidden />} className="mb-4">
        {leitura.erro}
        {anterior}
      </Aviso>
    );
  }
  return null;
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

  // A troca de aba leva só a empresa: cada aba tem os seus filtros.
  const hrefDaAba = (a: AbaDoEstoque) => hrefDoEstoque({ empresa: params.empresa }, { aba: a });
  const abas = [
    { chave: "posicao", rotulo: "Posição", href: hrefDaAba("posicao"), icone: <Boxes aria-hidden /> },
    { chave: "movimentos", rotulo: "Movimentos", href: hrefDaAba("movimentos"), icone: <ArrowLeftRight aria-hidden /> },
    { chave: "locais", rotulo: "Locais", href: hrefDaAba("locais"), icone: <Warehouse aria-hidden />, contagem: locaisAtivos },
  ];

  // A gaveta só na Posição: na aba Movimentos, o `produto` é o do extrato.
  const produtoDaGaveta = aba === "posicao" && produtoId ? (juntarPorProduto(linhasDoLocal(espelho.linhas, null)).find((p) => p.id === produtoId) ?? null) : null;
  const ultimos30 = datasDoPeriodo("30", hoje);

  return (
    <>
      <AvisoDaLeitura leitura={leitura} />
      {leitura.cortada && (
        <Aviso tom="atencao" className="mb-4">
          A empresa tem mais produtos do que uma leitura guarda: a posição mostra só os primeiros que o Omie mandou.
        </Aviso>
      )}
      <AbasDeLink abas={abas} ativa={aba} aria-label="Partes do estoque" />

      {aba === "posicao" && <AbaDaPosicao espelho={espelho} params={params} busca={busca} pedida={pedida} local={local} recorte={lerRecorte(params.recorte)} />}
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
          ? "O extrato é lido na hora no Omie, um produto por vez; a posição e os locais vêm da última leitura guardada."
          : `Posição de ${dataBr(leitura.dataDaPosicao)}, lida no Omie às ${hora(leitura.lidaEm)}. O Connect guarda a última leitura e relê toda madrugada; não grava nada no Omie. CMC é o custo médio contábil do Omie, e o valor em estoque é o saldo vezes o CMC.`}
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
