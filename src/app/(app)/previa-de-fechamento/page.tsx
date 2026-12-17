import { Suspense } from "react";
import { Calculator, CheckCheck, Receipt } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { CarregandoLeitura, ErroDaLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { AbaConferenciaDoOmie, AbaPagamentosSemNota, AbaPrevia, FaixaDoSaldo } from "@/components/fiscal/motor/ConferenciaMotor";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { competenciaDoInstante, competenciaValida, somarMeses } from "@/lib/financeiro/periodo";
import { abrirMotor, estabelecimentosDaRaiz } from "@/lib/fiscal/motor/servidor";
import { doMotor, type TelaDoMotor } from "@/lib/fiscal/motor/tela";
import { carregarPrevia, competenciasDaConferencia } from "@/lib/fiscal/motor/telas/conferencia";
import { ABAS_DA_PREVIA, abaDaPrevia, CAMINHO_DA_PREVIA, hrefDaPrevia, MODULO_DA_PREVIA, raizDaEmpresa, type AbaDaPrevia } from "@/lib/financeiro/previaDeFechamento";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const TITULO = "Prévia de fechamento";
const ICONE: Record<AbaDaPrevia, React.ReactNode> = { previa: <Calculator />, omie: <CheckCheck />, pagamentos: <Receipt /> };

/**
 * Prévia de fechamento (05/12/2026, MIG-1084, fase 5 do SPED no Connect): a
 * tela "Financeiro" do SPED Generator, no BPO. Era a Conferência fiscal, no
 * Fiscal e fora do menu (o endereço antigo leva para cá). O motor é por raiz
 * de CNPJ: a empresa escolhida no BPO dá a raiz (matriz e filiais juntas), e a
 * competência é a do filtro — sem ela, a mais recente que o motor tem.
 *
 * O saldo fica na faixa do alto, sempre à vista (desenho B); embaixo, as abas
 * Prévia, Conferência do Omie e Pagamentos sem nota. Quem decide e quem
 * levanta é a pessoa logada: o motor grava o ator da sessão.
 */
export default async function PreviaDeFechamentoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_PREVIA);
  const params: Record<string, string | undefined> = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const aba = abaDaPrevia(params.aba);
  const motor = await abrirMotor(ctx.tenantId);
  if (!motor) {
    return <PageContainer>
      <PageHeader title={TITULO} />
      <Card>
        <EmptyState title="Configure a integração do SPED" description="A prévia é lida do motor do SPED. Cadastre a URL e os tokens na integração do escritório." action={<Button href="/admin/integracoes" variant="secondary">Abrir integrações</Button>} />
      </Card>
    </PageContainer>;
  }

  const empresas = await empresasDoSeletor(ctx.tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  if (!empresa) {
    return <PageContainer>
      <PageHeader title={TITULO} />
      <FiltroDaEmpresa foco={foco} />
      {empresas.length === 0 ? <EmptyState title="Nenhuma empresa ativa" /> : <EscolhaAEmpresa escolha={escolha} porQue="A prévia é de uma empresa por vez: a matriz e as filiais da raiz do CNPJ." />}
    </PageContainer>;
  }

  const comEmpresa = (tela: React.ReactNode) => <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>{tela}</EmpresaDaTela>;
  const raiz = raizDaEmpresa(empresa.cnpj);
  const semPrevia = (aviso: React.ReactNode) => comEmpresa(<PageContainer><PageHeader title={TITULO} /><FiltroDaEmpresa foco={foco} />{aviso}</PageContainer>);
  if (!raiz) return semPrevia(<Aviso tom="atencao">Cadastre um CNPJ válido para esta empresa: a prévia é lida pela raiz do CNPJ.</Aviso>);
  if (!motor.raizes.includes(raiz)) return semPrevia(<Aviso tom="atencao">A raiz do CNPJ desta empresa não está no alcance configurado para o motor do SPED.</Aviso>);

  const mapa = await doMotor(() => estabelecimentosDaRaiz(ctx.tenantId, raiz));
  if (mapa.erro !== null) return semPrevia(<ErroDaLeitura falha={mapa} hrefDeNovo={hrefDaPrevia(params)} />);
  const base: TelaDoMotor = { ctx, motor, contexto: { raiz, competencia: somarMeses(competenciaDoInstante(new Date()), -1), estabelecimentoId: null }, mapa: mapa.dados, estabelecimento: null, modulos: [MODULO_DA_PREVIA], erro: null };
  const competencias = await competenciasDaConferencia(base);
  const pedida = competenciaValida(params.mes);
  const doMotorMaisRecente = competencias.dados?.find((c) => competenciaValida(c));
  const mes = pedida ?? doMotorMaisRecente ?? base.contexto!.competencia;
  const tela: TelaDoMotor = { ...base, contexto: { ...base.contexto!, competencia: mes } };
  const previa = await carregarPrevia(tela);
  const recorte = { empresa: empresa.id, mes };
  const conteudoParams = { ...params, ...recorte };

  return comEmpresa(<PageContainer>
    <PageHeader title={TITULO} />
    <FiltroDaEmpresa foco={foco}>
      <FiltroDePeriodo acao={CAMINHO_DA_PREVIA} mes={mes} extras={{ empresa: empresa.id, aba: aba === "previa" ? undefined : aba }} naFileira />
    </FiltroDaEmpresa>
    <div className="mb-5 flex flex-col gap-3">
      {competencias.erro !== null && <ErroDaLeitura falha={competencias} />}
      {competencias.dados && !competencias.dados.includes(mes) && <Aviso tom="neutro">O motor não tem documentos de {mes} nesta raiz{competencias.dados.length ? `; há de ${competencias.dados.slice(0, 6).join(", ")}${competencias.dados.length > 6 ? "…" : ""}` : ""}.</Aviso>}
      {!motor.escrita && <Aviso tom="info">Escrita do SPED não habilitada: a tela só consulta o motor. Levantar, decidir e enviar ficam desabilitados até o token de escrita ser configurado na integração.</Aviso>}
    </div>
    {previa && (previa.erro !== null ? <div className="mb-5"><ErroDaLeitura falha={previa} hrefDeNovo={hrefDaPrevia(conteudoParams)} /></div> : <FaixaDoSaldo previa={previa.dados} />)}
    <AbasDeLink className="mb-5" aria-label={`Seções de ${TITULO}`} ativa={aba} abas={ABAS_DA_PREVIA.map((a) => ({ chave: a.chave, rotulo: a.rotulo, icone: ICONE[a.chave], href: hrefDaPrevia({ ...recorte, aba: a.chave === "previa" ? undefined : a.chave }) }))} />
    <Suspense key={JSON.stringify(conteudoParams)} fallback={<CarregandoLeitura oQue={aba === "previa" ? "a prévia" : aba === "omie" ? "a conferência do Omie" : "os pagamentos"} />}>
      {aba === "omie" ? <AbaConferenciaDoOmie tela={tela} params={conteudoParams} />
        : aba === "pagamentos" ? <AbaPagamentosSemNota tela={tela} params={conteudoParams} />
        : previa?.dados ? <AbaPrevia tela={tela} previa={previa.dados} params={conteudoParams} /> : null}
    </Suspense>
  </PageContainer>);
}
