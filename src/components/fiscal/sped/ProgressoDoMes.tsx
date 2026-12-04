import type { ReactNode } from "react";
import { Calculator, FileCheck2, FileText, ListChecks, Send } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Selo } from "@/components/ui/Selo";
import { PageContainer } from "@/components/shared/PageContainer";
import { BlocoFiscal } from "@/components/fiscal/previa/Compartilhados";
import { ErroDaLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { formatarNumero } from "@/lib/format";
import { doMotor } from "@/lib/fiscal/motor/leitura";
import { hrefDoMotor } from "@/lib/fiscal/motor/url";
import { mesInteiro } from "@/lib/fiscal/previa/execucao";
import { hrefDoSped } from "@/lib/fiscal/sped/etapas";
import { escolherEmpresaDoMes, motorDaEmpresa } from "@/lib/fiscal/sped/mesDoFiscal";
import { carregarBase, ErroFiscal, prepararTelaLocal, type BaseLocal } from "@/lib/fiscal/sped/local/servidor";
import { geracoesDaTela } from "@/lib/fiscal/sped/local/geracao";
import { etapasDoMes, hrefDoExecutar, totalDoMes, type ChaveDaEtapa, type EntradaDoProgresso } from "@/lib/fiscal/sped/progresso";
import { PeriodoLocalSped } from "./PeriodoLocalSped";
import { SeloDoAgente } from "./SeloDoAgente";

const ICONE: Record<ChaveDaEtapa, ReactNode> = {
  documentos: <FileText aria-hidden className="size-4 text-fg-muted" />,
  classificacao: <ListChecks aria-hidden className="size-4 text-fg-muted" />,
  apuracao: <Calculator aria-hidden className="size-4 text-fg-muted" />,
  sped: <FileCheck2 aria-hidden className="size-4 text-fg-muted" />,
  entrega: <Send aria-hidden className="size-4 text-fg-muted" />,
};

/** A escrituração do Connect da empresa no mês, para Classificação e Apuração; `null` sem o módulo ou sem acesso. */
async function escrituracaoDoMes(empresaId: string, competencia: string, modulos: string[]): Promise<BaseLocal | null> {
  const aba = modulos.includes("fiscal_classificacao") ? "classificacao" : modulos.includes("fiscal_icms_ipi") ? "apuracao" : null;
  if (!aba) return null;
  try {
    const tela = await prepararTelaLocal({ empresa: empresaId, competencia, obrigacao: "icms_ipi" }, aba);
    if (tela.empresa?.id !== empresaId || !tela.contexto) return null;
    return await carregarBase(tela);
  } catch (err) {
    if (err instanceof ErroFiscal) return null;
    throw err;
  }
}

/**
 * O Progresso do mês (04/12/2026, MIG-1056, desenho B): no alto, a cobertura
 * dos documentos do mês e os erros de extração, pelo motor; embaixo, as etapas
 * do mês da empresa, cada uma levando à sua tela. Uma empresa por vez, como no
 * SPED Generator. As instâncias da extração e os agentes do motor são da TI e
 * não aparecem; do agente fica só o selo.
 */
export async function ProgressoDoMes({ params }: { params: Record<string, string | string[] | undefined> }) {
  const { ctx, modulos, empresa, escolha, foco, competencia } = await escolherEmpresaDoMes(params);
  const filtro = <FiltroDaEmpresa foco={foco}><PeriodoLocalSped competencia={competencia} mensal /></FiltroDaEmpresa>;
  if (!empresa) return <PageContainer><PageHeader title="Progresso" />{filtro}<EscolhaAEmpresa escolha={escolha} /></PageContainer>;

  const tem = (m: string) => modulos.includes(m);
  const recorte = { empresa: empresa.id, competencia };
  const [dataIni, dataFim] = mesInteiro(competencia);
  const [doMotor_, base, geracoes] = await Promise.all([
    motorDaEmpresa(ctx.tenantId, empresa, competencia),
    escrituracaoDoMes(empresa.id, competencia, modulos),
    tem("fiscal_operacao") ? geracoesDaTela(ctx.tenantId, empresa, competencia) : Promise.resolve(null),
  ]);
  const { motor, contexto, estabelecimento } = doMotor_;
  const [cobertura, erros, arquivos] = await Promise.all([
    motor && estabelecimento ? doMotor(() => motor.cliente.obterCobertura(contexto.raiz, estabelecimento.id, competencia)) : Promise.resolve(null),
    motor ? doMotor(() => motor.cliente.errosDeExtracao(contexto.raiz, { data_ini: dataIni, data_fim: dataFim })) : Promise.resolve(null),
    motor && estabelecimento ? doMotor(() => motor.cliente.listarArquivos(contexto.raiz, { competencia, cnpj: empresa.cnpj, obrigacao: "icms_ipi", apenas_considerados: true, limite: 5 })) : Promise.resolve(null),
  ]);

  const coberturaDoMes = cobertura?.dados ? { registro: cobertura.dados.registro, semaforo: cobertura.dados.avaliacao?.semaforo ?? null } : null;
  const total = coberturaDoMes ? totalDoMes(competencia, coberturaDoMes, erros?.dados?.total ?? null) : null;
  const arquivo = arquivos?.dados?.itens[0] ?? null;
  const geracaoIcms = geracoes?.geracoes.find((g) => g.obrigacao === "icms_ipi") ?? null;
  const hrefErros = tem("fiscal_operacao") ? hrefDoExecutar(recorte, "erros") : null;

  const entrada: EntradaDoProgresso = {
    documentos: {
      cobertura: coberturaDoMes,
      escriturados: base ? base.documentos.filter((d) => !d.cancelado).length : null,
      acervoSemItens: base ? base.acervo.filter((d) => d.situation !== "CANCELADA").length : null,
      href: tem("fiscal_acervo") && contexto ? hrefDoMotor("/sped-fiscal/motor/documentos", contexto, { aba: "cobertura" }) : tem("fiscal_documentos") ? "/documentos-fiscais" : null,
    },
    ...(base && tem("fiscal_classificacao") ? { classificacao: { aDecidir: base.produtos.filter((p) => !p.decidido).length, decididos: base.produtos.filter((p) => p.decidido).length, href: hrefDoSped("classificacao", recorte) } } : {}),
    ...(base && tem("fiscal_icms_ipi") ? { apuracao: { documentos: base.documentos.filter((d) => !d.cancelado).length, pendencias: base.icms.pendencias.length, recolher: base.icms.tributos.find((t) => t.tributo === "icms")?.recolher ?? null, href: hrefDoSped("apuracao", recorte) } } : {}),
    ...(tem("fiscal_operacao") || tem("fiscal_entregas") ? { sped: {
      geracao: geracaoIcms,
      revisaoAtual: base?.revisao ?? null,
      arquivo,
      href: geracaoIcms || !arquivo ? (tem("fiscal_operacao") ? hrefDoExecutar(recorte) : null) : tem("fiscal_entregas") && contexto ? hrefDoMotor("/sped-fiscal/motor/entregas", contexto) : null,
    } } : {}),
    ...(tem("fiscal_entregas") && motor && estabelecimento ? { entrega: { arquivo, href: hrefDoMotor("/sped-fiscal/motor/entregas", contexto, { aba: "entregas" }) } } : {}),
  };
  const etapas = etapasDoMes(entrada);

  const conteudo = <PageContainer>
    <PageHeader title="Progresso" action={geracoes ? <SeloDoAgente agente={geracoes.agente} /> : undefined} />
    {filtro}
    <div className="space-y-5">
      {!motor ? <Aviso tom="neutro">{doMotor_.motivo} O total do mês e os erros de extração vêm do motor.</Aviso>
        : cobertura?.erro ? <ErroDaLeitura falha={cobertura} />
          : !estabelecimento ? <Aviso tom="neutro">{doMotor_.motivo}</Aviso>
            : total && <BlocoFiscal titulo={total.titulo} descricao={total.apuradaEm ? `Cobertura apurada em ${total.apuradaEm}` : undefined} acao={<Selo tom={total.situacao.tom}>{total.situacao.texto}</Selo>}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-body font-semibold text-fg tabular-nums">{total.documentos ?? "A cobertura deste mês ainda não foi apurada."}</p>
                {total.erros !== null && (total.erros > 0
                  ? <span className="flex flex-wrap items-center gap-2"><Selo tom="perigo">{formatarNumero(total.erros, 0)} {total.erros === 1 ? "erro de extração" : "erros de extração"}</Selo>{hrefErros && <Button variant="link" size="sm" href={hrefErros}>Ver erros</Button>}</span>
                  : <Selo tom="sucesso">Sem erros de extração</Selo>)}
              </div>
            </BlocoFiscal>}
      {erros?.erro && <ErroDaLeitura falha={erros} />}
      {etapas.length > 0 && <section aria-label={`Etapas do mês de ${empresa.nome}`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {etapas.map((e) => {
          const corpo = <div className="flex h-full flex-col items-start gap-2 p-4">
            <span className="flex items-center gap-2 text-ui font-semibold text-fg">{ICONE[e.chave]}{e.rotulo}</span>
            <Selo tom={e.situacao.tom}>{e.situacao.texto}</Selo>
            <span className="text-helper text-fg-secondary">{e.detalhe}</span>
          </div>;
          return e.href ? <Card key={e.chave} href={e.href} aria-label={`${e.rotulo}: ${e.situacao.texto}. ${e.detalhe}`}>{corpo}</Card> : <Card key={e.chave}>{corpo}</Card>;
        })}
      </section>}
    </div>
  </PageContainer>;
  return <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>{conteudo}</EmpresaDaTela>;
}
