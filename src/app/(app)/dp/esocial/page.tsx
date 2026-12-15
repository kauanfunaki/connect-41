import Link from "next/link";
import { AlertTriangle, CheckCircle2, FilePlus2, Landmark, ListChecks, Send, XCircle, Hourglass } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoMes } from "@/components/ui/CampoMes";
import { CampoData } from "@/components/ui/CampoData";
import { Select } from "@/components/ui/Select";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type OpcaoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { CartoesNoCelular, TabelaNoDesktop, TabelaPadrao, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { DoencaEmAcidente } from "@/components/dp2/DoencaEmAcidente";
import { EnvioAoEsocial } from "@/components/dp2/EnvioAoEsocial";
import { getPrisma } from "@/lib/prisma";
import { formatInstantDateTime } from "@/lib/format";
import { abrirTelaDeEmpresaDoDp2, mesAtual, nomeDaCompetencia } from "@/lib/dp2/tela";
import { avisoDoDescarte, SITUACOES_QUE_SE_DESCARTAM } from "@/lib/dp2/esocial/descarte";
import { GRUPO_DO_EVENTO, type TipoDeEvento } from "@/lib/dp2/esocial/leiaute";
import type { Pendencia } from "@/lib/dp2/esocial/eventos";
import { linkParaCorrigir } from "./corrigir";
import { podeExcluirPeloS3000 } from "@/lib/dp2/esocial/eventos";
import { documentoDoEmpregador } from "@/lib/dp2/esocial/documentos";
import { lotesEsperandoRetorno, type RetornoGravado } from "@/lib/dp2/esocial/envio";
import { ambienteDaEmpresa } from "@/lib/dp2/esocial/ambienteServidor";
import { colaboradoresDaEmpresa } from "@/lib/dp2/servidor";
import { semVinculo } from "@/lib/dp2/categorias";
import { gerarAdmissaoAction, gerarPeriodicosEsocialAction, gerarTabelasEsocialAction } from "../actions";
import { AcoesDoEvento } from "./AcoesDoEvento";
import { MenuGerarEvento, type ItemDoGerar } from "./MenuGerarEvento";
import { JanelaDoEventoPedido } from "./janelas";
import { abaDoEsocial, enderecoDoEsocial, EVENTOS_DO_CATALOGO, nomeDoEvento, recorteDaFila, SITUACOES_DO_RECORTE, type RecorteDaFila } from "./catalogo";

const NOME_DA_SITUACAO: Record<string, string> = {
  PENDENCIA: "Com pendência",
  PRONTO: "Pronto",
  ENVIADO: "Enviado",
  ACEITO: "Aceito",
  REJEITADO: "Rejeitado",
  // Depois de outro evento aceito sobre este (funcionalidade-754).
  RETIFICADO: "Retificado",
  EXCLUIDO: "Excluído",
  REABERTO: "Reaberto",
  // Enviado no outro ambiente antes da troca (FUN-1353): fica de registro.
  TESTE: "Teste (outro ambiente)",
};
const TOM: Record<string, "atencao" | "marca" | "sucesso" | "perigo" | "neutro"> = {
  PENDENCIA: "atencao",
  PRONTO: "marca",
  ENVIADO: "neutro",
  ACEITO: "sucesso",
  REJEITADO: "perigo",
  RETIFICADO: "neutro",
  EXCLUIDO: "neutro",
  REABERTO: "neutro",
  TESTE: "neutro",
};
/** O motivo que o eSocial deu ao rejeitar o evento (ou o lote), para a fila (funcionalidade-668). */
function motivoDoRetorno(retorno: unknown): string | null {
  const r = retorno as RetornoGravado | null;
  if (!r || r.cdResposta === 201 || r.cdResposta === 202) return null;
  const ocorrencias = (r.ocorrencias ?? []).map((o) => [o.codigo, o.descricao].filter(Boolean).join(" ")).filter(Boolean);
  const prefixo = r.doLote ? "O eSocial recusou o lote" : "Rejeitado pelo eSocial";
  return `${prefixo} (${r.cdResposta} ${r.descResposta}).${ocorrencias.length ? ` ${ocorrencias.join(" · ")}` : ""}`;
}

/** O que o evento faz com o alvo, para a fila dizer "retifica", "exclui" ou "reabre". */
const VERBO_DO_ALVO: Record<string, string> = { "S-3000": "exclui", "S-1298": "reabre", "S-1200": "retifica", "S-1210": "retifica" };

/** Até quantos eventos a fila traz (os mais recentes). */
const TETO_DA_FILA = 300;

type Params = Record<string, string | undefined>;

/**
 * eSocial do DP (12/11/2026, fase 3a): os eventos da empresa em foco —
 * tabelas, periódicos e não periódicos — gerados do que o DP já tem, com as
 * pendências de cadastro e o XML para conferir. O envio pelo Assinador do
 * Connect entrou em 07/12/2026 (funcionalidade-668), só para a produção
 * restrita.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas E1, E2, E4 e E5 da página de opções do
 * DP) a tela começa pelo que pede ação. Abas por endereço (`?aba=`): a Fila de
 * eventos (o padrão), O que falta no cadastro e Gerar. "Enviar N prontos" é a
 * ação principal do cabeçalho, ao lado do "Gerar evento ▾", que abre cada não
 * periódico numa janela (`?gerar=S-2230`, com `&pessoa=` já escolhida — o
 * caminho da ficha da pessoa e do Painel do DP). A fila recorta pela situação
 * nos cartões da faixa (`?situacao=`) e pelo Tipo e o Colaborador no Filtros
 * (`?tipo=`, `?pessoa=`); o Ver/Baixar XML, o recibo manual, o
 * descarte do que não foi enviado (BUG-1365) e o S-3000 moram no "⋯" da linha. Antes eram ~15 formulários abertos, com a fila no fim.
 */
export default async function EsocialDoDp2({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const tela = await abrirTelaDeEmpresaDoDp2("dp2_esocial", params.empresa);
  if (!tela.empresa) {
    return (
      <PageContainer>
        <PageHeader title="eSocial" />
        <FiltroDaEmpresa foco={tela.foco} />
        {tela.temEmpresas ? <EscolhaAEmpresa escolha={tela.escolha} /> : <EmptyState icon={<Landmark />} title="Nenhuma empresa ativa" />}
      </PageContainer>
    );
  }

  const empresaId = tela.empresa.id;
  const prisma = getPrisma();
  const [eventos, fechadas, pessoas, empresaDoEnvio, lotesNoAguardo, ambienteDoEsocial, medicosDoAso, ambientesDeSst] = await Promise.all([
    prisma.dp2EventoEsocial.findMany({
      where: { tenantId: tela.tenantId, companyId: empresaId },
      orderBy: [{ createdAt: "desc" }],
      select: { id: true, tipo: true, referencia: true, situacao: true, pendencias: true, createdAt: true, personId: true, recibo: true, alvoId: true, retorno: true, enviadoEm: true, person: { select: { name: true } } },
      take: TETO_DA_FILA,
    }),
    prisma.dp2Competencia.findMany({
      where: { tenantId: tela.tenantId, companyId: empresaId, tipo: { in: ["MENSAL", "DECIMO_2"] }, situacao: "FECHADA" },
      orderBy: [{ ano: "desc" }, { mes: "desc" }],
      select: { id: true, ano: true, mes: true, tipo: true },
      take: 12,
    }),
    colaboradoresDaEmpresa(tela.tenantId, empresaId),
    // O envio pelo Assinador (07/12/2026, funcionalidade-668): o CNPJ e os lotes esperando retorno.
    prisma.company.findFirst({ where: { id: empresaId, tenantId: tela.tenantId }, select: { kind: true, cnpj: true, cpf: true } }),
    lotesEsperandoRetorno(tela.tenantId, empresaId),
    // O ambiente do eSocial da empresa (FUN-1353).
    ambienteDaEmpresa(tela.tenantId, empresaId),
    // Os médicos e os ambientes de trabalho cadastrados (funcionalidade-761), para o S-2220 e o S-2240.
    prisma.dp2Medico.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, crm: true, uf: true } }),
    prisma.dp2Ambiente.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, agentes: true } }),
  ]);
  const comContrato = pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate);
  // Reintegração (S-2298, funcionalidade-756): empregados desligados.
  const desligados = pessoas.filter((p) => p.dp2Vinculo && p.dismissalDate && !semVinculo(p.dp2Vinculo.categoria));
  // Sócio, autônomo e estagiário: início no S-2300 e término no S-2399 (o desligado também aparece no término).
  const semVinculoComContrato = pessoas.filter((p) => p.dp2Vinculo && semVinculo(p.dp2Vinculo.categoria));
  const admissaoDe = new Map<string, string>();
  for (const e of eventos) if ((e.tipo === "S-2200" || e.tipo === "S-2300") && e.personId && !admissaoDe.has(e.personId)) admissaoDe.set(e.personId, e.situacao);
  const prontosNoGrupo = (g: "1" | "2" | "3") => eventos.filter((e) => e.situacao === "PRONTO" && GRUPO_DO_EVENTO[e.tipo as TipoDeEvento] === g).length;

  // As pendências que bloqueiam, sem repetir (a mesma rubrica sem natureza aparece uma vez).
  const pendencias = new Map<string, Pendencia>();
  for (const e of eventos) {
    if (e.situacao !== "PENDENCIA") continue;
    for (const p of (e.pendencias as unknown as Pendencia[]) ?? []) if (p.bloqueia && !pendencias.has(p.texto)) pendencias.set(p.texto, p);
  }
  const avisos = new Map<string, Pendencia>();
  for (const e of eventos) for (const p of (e.pendencias as unknown as Pendencia[]) ?? []) if (!p.bloqueia && !avisos.has(p.texto)) avisos.set(p.texto, p);

  const aba = abaDoEsocial(params.aba);
  const href = (troca: Record<string, string | null>) => enderecoDoEsocial(params, troca);
  const abas = [
    { chave: "fila", rotulo: "Fila de eventos", href: href({ aba: null, gerar: null }), icone: <ListChecks />, contagem: eventos.length },
    { chave: "pendencias", rotulo: "O que falta no cadastro", href: href({ aba: "pendencias", situacao: null, tipo: null, pessoa: null, gerar: null }), icone: <AlertTriangle />, contagem: pendencias.size + avisos.size },
    { chave: "gerar", rotulo: "Gerar", href: href({ aba: "gerar", situacao: null, tipo: null, pessoa: null, gerar: null }), icone: <FilePlus2 /> },
  ];

  // O menu "Gerar evento ▾" (E2): o que depende de cadastro aparece apagado, com o motivo (X5).
  const motivoSemPessoa = (lista: unknown[], texto: string) => (lista.length === 0 ? texto : undefined);
  const itensDoGerar: ItemDoGerar[] = EVENTOS_DO_CATALOGO.map((e) => ({
    chave: e.chave,
    titulo: `${e.nome} · ${e.codigo}`,
    descricao: e.descricao,
    href: href({ gerar: e.chave }),
    desabilitado:
      e.chave === "S-2298"
        ? motivoSemPessoa(desligados, "Ninguém desligado com contrato no DP")
        : e.chave === "S-2399"
          ? motivoSemPessoa(semVinculoComContrato, "Nenhum sócio, autônomo ou estagiário com contrato no DP")
          : e.daPessoa
            ? motivoSemPessoa(comContrato, "Ninguém com contrato no DP: crie em DP › Colaboradores")
            : undefined,
  }));
  const totalProntos = prontosNoGrupo("1") + prontosNoGrupo("2") + prontosNoGrupo("3");
  const acoesDoCabecalho = (
    <div className="flex flex-wrap items-center gap-2">
      {(tela.podeAgir || tela.semFolha) && <MenuGerarEvento itens={itensDoGerar} bloqueado={tela.podeAgir ? null : tela.semFolha} />}
      {tela.podeAgir && (
        <EnvioAoEsocial
          companyId={empresaId}
          cnpj={empresaDoEnvio ? documentoDoEmpregador(empresaDoEnvio) : null}
          prontos={{ "1": prontosNoGrupo("1"), "2": prontosNoGrupo("2"), "3": prontosNoGrupo("3") }}
          s1000Aceito={eventos.some((e) => e.tipo === "S-1000" && (e.situacao === "ACEITO" || e.situacao === "RETIFICADO"))}
          lotes={lotesNoAguardo}
          ambiente={ambienteDoEsocial}
          pedida={params.enviar === "1"}
          fecharHref={href({})}
        />
      )}
    </div>
  );
  const pedido = tela.podeAgir && params.gerar ? params.gerar : null;

  return (
    <PageContainer>
      <PageHeader title="eSocial" subtitle={totalProntos > 0 ? `${totalProntos} ${totalProntos === 1 ? "evento pronto" : "eventos prontos"} para enviar` : undefined} action={acoesDoCabecalho} />
      <FiltroDaEmpresa foco={tela.foco} />
      <AbasDeLink abas={abas} ativa={aba} aria-label="Partes do eSocial" />

      {aba === "fila" && <Fila params={params} eventos={eventos} pessoas={pessoas} lotes={lotesNoAguardo.length} podeAgir={tela.podeAgir} />}

      {aba === "pendencias" && (
        <Secao titulo="O que falta no cadastro" contagem={pendencias.size + avisos.size} apoio="O que os eventos gerados apontaram: o que falta bloqueia o envio; o que é para conferir não bloqueia." semRespiro>
          {pendencias.size + avisos.size === 0 ? (
            <EmptyState icon={<CheckCircle2 />} title="Nada faltando no cadastro" description="Os eventos gerados não apontaram cadastro a completar." />
          ) : (
            <ul className="divide-y divide-border">
              {[...pendencias.values()].map((p) => (
                <li key={p.texto} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-ui">
                  <Selo tom="atencao">Falta</Selo>
                  <span className="min-w-0 flex-1">{p.texto}</span>
                  {p.link && (
                    <Button href={linkParaCorrigir(p) ?? p.link} variant="secondary" size="xs">
                      Corrigir
                    </Button>
                  )}
                </li>
              ))}
              {[...avisos.values()].map((p) => (
                <li key={p.texto} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-ui">
                  <span className="text-helper text-fg-muted">Conferir</span>
                  <span className="min-w-0 flex-1">{p.texto}</span>
                  {p.link && (
                    <Button href={p.link} variant="secondary" size="xs">
                      Abrir
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Secao>
      )}

      {aba === "gerar" && (
        <div className="flex flex-col gap-5">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* As linhas de apoio que listavam os eventos de cada bloco foram para o
                artigo do DP (17/11/2026, melhoria-707). */}
            <Secao titulo="Tabelas" apoio="S-1000, S-1005, S-1010 e S-1020: o empregador, os estabelecimentos, as rubricas e as lotações. Uma vez, e de novo quando o cadastro muda.">
              {tela.podeAgir ? (
                <FormularioDoDp2 acao={gerarTabelasEsocialAction} rotulo="Gerar tabelas" rotuloEnviando="Gerando…" variante="secondary">
                  <input type="hidden" name="companyId" value={empresaId} />
                  <CampoForm label="Valem desde" htmlFor="iniValid" dica="O primeiro mês em que a empresa entra no eSocial pelo Connect.">
                    <CampoMes id="iniValid" name="iniValid" defaultValue={mesAtual()} required />
                  </CampoForm>
                </FormularioDoDp2>
              ) : (
                <VazioDeSecao>{tela.semFolha ?? "Quem gera os eventos é quem age no DP."}</VazioDeSecao>
              )}
              {prontosNoGrupo("1") > 0 && (
                <Button href={`/api/dp2/esocial/lote?empresa=${empresaId}&grupo=1`} variant="ghost" size="sm" download className="mt-3">
                  Baixar lote de tabelas para conferência
                </Button>
              )}
            </Secao>

            <Secao titulo="Periódicos" apoio="S-1200, S-1210, S-1280 e S-1299, da folha mensal ou da 2ª parcela do 13º fechada.">
              {fechadas.length === 0 ? (
                <VazioDeSecao>
                  Nenhuma folha mensal ou 2ª parcela do 13º fechada.{" "}
                  <Link href="/dp/competencia" className="text-brand hover:underline">
                    Feche a competência
                  </Link>{" "}
                  para gerar os periódicos.
                </VazioDeSecao>
              ) : tela.podeAgir ? (
                <FormularioDoDp2 acao={gerarPeriodicosEsocialAction} rotulo="Gerar periódicos" rotuloEnviando="Gerando…" variante="secondary">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <CampoForm label="Competência" htmlFor="competenciaId">
                      <Select id="competenciaId" name="competenciaId" defaultValue={fechadas[0].id}>
                        {fechadas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.tipo === "DECIMO_2" ? `13º de ${c.ano} (anual)` : nomeDaCompetencia(c.ano, c.mes)}
                          </option>
                        ))}
                      </Select>
                    </CampoForm>
                    <CampoForm label="Data do pagamento" htmlFor="dtPgto" dica="Vai no S-1210. Em branco, vale a data acertada na competência ou, na folha mensal, a da Configuração da empresa.">
                      <CampoData id="dtPgto" name="dtPgto" />
                    </CampoForm>
                  </div>
                </FormularioDoDp2>
              ) : (
                <VazioDeSecao>{tela.semFolha ?? "Quem gera os eventos é quem age no DP."}</VazioDeSecao>
              )}
              {prontosNoGrupo("2") > 0 && (
                <Button href={`/api/dp2/esocial/lote?empresa=${empresaId}&grupo=2`} variant="ghost" size="sm" download className="mt-3">
                  Baixar lote de não periódicos para conferência
                </Button>
              )}
              {prontosNoGrupo("3") > 0 && (
                <Button href={`/api/dp2/esocial/lote?empresa=${empresaId}&grupo=3`} variant="ghost" size="sm" download className="mt-3">
                  Baixar lote de periódicos para conferência
                </Button>
              )}
            </Secao>
          </div>

          <Secao titulo="Admissão no eSocial" contagem={comContrato.length} apoio="O S-2200 (S-2300 para sócio, autônomo e estagiário) de quem tem contrato no DP. Gerado de novo, substitui o que ainda não foi enviado." semRespiro={comContrato.length > 0}>
            {comContrato.length === 0 ? (
              <VazioDeSecao>
                Ninguém com contrato no DP.{" "}
                <Link href="/dp/colaboradores" className="text-brand hover:underline">
                  Criar contratos
                </Link>
              </VazioDeSecao>
            ) : (
              <TabelaPadrao className="border-0 rounded-none rounded-b-lg">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr>
                      <th className={TH}>Colaborador</th>
                      <th className={TH}>Matrícula</th>
                      <th className={TH}>Início no eSocial</th>
                      {tela.podeAgir && <CabecalhoDeAcoes />}
                    </tr>
                  </thead>
                  <tbody>
                    {comContrato.map((p) => {
                      const s = admissaoDe.get(p.id);
                      const inicio = semVinculo(p.dp2Vinculo?.categoria) ? "S-2300" : "S-2200";
                      return (
                        <tr key={p.id} className={TR}>
                          <td className={TD}>
                            <Link href={`/dp/colaboradores?pessoa=${p.id}`} className="text-brand hover:underline">
                              {p.name}
                            </Link>
                          </td>
                          <td className={`${TD} tabular-nums`}>{p.dp2Vinculo?.matricula ?? <span className="text-warning-fg">sem matrícula</span>}</td>
                          <td className={TD}>
                            {s ? (
                              <Link href={href({ aba: null, tipo: inicio, pessoa: p.id, situacao: null })} className="hover:underline">
                                <Selo tom={TOM[s] ?? "neutro"}>{NOME_DA_SITUACAO[s] ?? s}</Selo>
                              </Link>
                            ) : (
                              <span className="text-fg-muted">não gerada</span>
                            )}
                          </td>
                          {tela.podeAgir && (
                            <td className={`${TD} ${COLUNA_PELO_CONTEUDO}`}>
                              {/* Sem a margem de cima da fileira do botão: o FormularioDoDp2 a põe quando tem
                                  filhos, e aqui o filho é só o campo escondido; o botão descia da linha (MEL-1349). */}
                              <FormularioDoDp2 className="[&>div]:mt-0" acao={gerarAdmissaoAction} rotulo={s ? "Gerar de novo" : `Gerar ${nomeDoEvento(inicio).split(" · ")[0].toLowerCase()} · ${inicio}`} rotuloEnviando="Gerando…" variante="secondary" tamanho="xs">
                                <input type="hidden" name="personId" value={p.id} />
                              </FormularioDoDp2>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </Secao>

          <Secao titulo="Não periódicos" contagem={itensDoGerar.length} apoio="Cada um abre uma janela; o evento gerado vai para a fila, com as pendências do leiaute." semRespiro>
            <ul className="divide-y divide-border">
              {itensDoGerar.map((i) => (
                <li key={i.chave} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-ui font-medium text-fg">{i.titulo}</p>
                    <p className="text-helper text-fg-muted">{i.desabilitado ?? i.descricao}</p>
                  </div>
                  {tela.podeAgir &&
                    (i.desabilitado ? (
                      <Button variant="secondary" size="xs" disabled title={i.desabilitado}>
                        Gerar
                      </Button>
                    ) : (
                      <Button href={i.href} variant="secondary" size="xs" scroll={false}>
                        Gerar
                      </Button>
                    ))}
                </li>
              ))}
            </ul>
          </Secao>

          <DoencaEmAcidente
            tenantId={tela.tenantId}
            companyId={empresaId}
            podeAgir={tela.podeAgir}
            converter={params.converter ?? null}
            hrefConverter={(eventoId) => href({ aba: "gerar", converter: eventoId })}
            fecharHref={href({ aba: "gerar" })}
          />
        </div>
      )}

      {pedido && (
        <JanelaDoEventoPedido
          chave={pedido}
          pessoa={params.pessoa ?? null}
          fecharHref={href({ gerar: null })}
          dados={{
            companyId: empresaId,
            comContrato: comContrato.map((p) => ({ id: p.id, name: p.name })),
            desligados: desligados.map((p) => ({ id: p.id, name: p.name })),
            semVinculo: semVinculoComContrato.map((p) => ({ id: p.id, name: p.name })),
            medicos: medicosDoAso,
            ambientes: ambientesDeSst,
          }}
        />
      )}
    </PageContainer>
  );
}

type EventoDaFila = {
  id: string;
  tipo: string;
  referencia: string;
  situacao: string;
  pendencias: unknown;
  createdAt: Date;
  personId: string | null;
  recibo: string | null;
  alvoId: string | null;
  retorno: unknown;
  enviadoEm: Date | null;
  person: { name: string } | null;
};

/**
 * A fila de eventos (E1): os cartões da faixa recortam pela situação (a regra
 * "Recorte pela faixa de totais quando a tela já tem abas"), o Filtros escolhe
 * o Tipo e o Colaborador. Sem recorte, todos — o link da ficha da pessoa
 * (`?tipo=S-2230&pessoa=…`) mostra todas as situações dela.
 */
function Fila({ params, eventos, pessoas, lotes, podeAgir }: { params: Params; eventos: EventoDaFila[]; pessoas: { id: string; name: string }[]; lotes: number; podeAgir: boolean }) {
  const href = (troca: Record<string, string | null>) => enderecoDoEsocial(params, troca);
  const recorte = recorteDaFila(params.situacao);
  const tipo = params.tipo || null;
  const pessoa = params.pessoa || null;
  const doFiltro = eventos.filter((e) => (!tipo || e.tipo === tipo) && (!pessoa || e.personId === pessoa));
  const visiveis = recorte ? doFiltro.filter((e) => SITUACOES_DO_RECORTE[recorte].includes(e.situacao)) : doFiltro;
  const conta = (r: RecorteDaFila) => doFiltro.filter((e) => SITUACOES_DO_RECORTE[r].includes(e.situacao)).length;
  const aceitos = doFiltro.filter((e) => e.situacao === "ACEITO").length;
  const cartao = (r: RecorteDaFila, rotulo: string, icone: React.ReactNode, tom: string | undefined, detalhe: string) => ({
    rotulo,
    valor: String(conta(r)),
    icone,
    tom: conta(r) ? tom : undefined,
    href: href({ situacao: recorte === r ? null : r }),
    ativo: recorte === r,
    detalhe: recorte === r ? "Mostrando só estes · clique para ver todos" : detalhe,
  });

  // As opções do Filtros, com quantos eventos cada uma tem.
  const porTipo = new Map<string, number>();
  const porPessoa = new Map<string, { nome: string; n: number }>();
  for (const e of eventos) {
    porTipo.set(e.tipo, (porTipo.get(e.tipo) ?? 0) + 1);
    if (e.personId) porPessoa.set(e.personId, { nome: e.person?.name ?? "", n: (porPessoa.get(e.personId)?.n ?? 0) + 1 });
  }
  // A pessoa pedida pela ficha, mesmo sem evento: a etiqueta diz quem é.
  if (pessoa && !porPessoa.has(pessoa)) {
    const p = pessoas.find((x) => x.id === pessoa);
    if (p) porPessoa.set(p.id, { nome: p.name, n: 0 });
  }
  if (tipo && !porTipo.has(tipo)) porTipo.set(tipo, 0);
  const opcoesDeTipo: OpcaoDeFiltro[] = [...porTipo.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([t, n]) => ({ value: t, label: nomeDoEvento(t), n }));
  const opcoesDePessoa: OpcaoDeFiltro[] = [...porPessoa.entries()].sort(([, a], [, b]) => a.nome.localeCompare(b.nome, "pt-BR")).map(([id, p]) => ({ value: id, label: p.nome, n: p.n }));
  const alvoDe = new Map(eventos.map((e) => [e.id, `${nomeDoEvento(e.tipo)} · ${e.person?.name ?? e.referencia}`]));
  const referencia = (e: EventoDaFila) => (e.person?.name ? `${e.person.name} · ${e.referencia.split(" · ")[0]}` : e.referencia);
  const situacao = (e: EventoDaFila) => {
    const bloqueiam = ((e.pendencias as Pendencia[] | null) ?? []).filter((p) => p.bloqueia);
    const motivo = (e.situacao === "REJEITADO" || e.situacao === "PRONTO") && motivoDoRetorno(e.retorno);
    return (
      <>
        <Selo tom={TOM[e.situacao] ?? "neutro"}>{NOME_DA_SITUACAO[e.situacao] ?? e.situacao}</Selo>
        {bloqueiam.length > 0 && <span className="block text-helper text-warning-fg mt-1">{bloqueiam.map((p) => p.texto).join(" ")}</span>}
        {e.recibo && <span className="block text-helper text-fg-muted mt-1 tabular-nums">Recibo {e.recibo}</span>}
        {motivo && <span className="block text-helper text-danger-fg mt-1">{motivo}</span>}
        {e.alvoId && (
          <span className="block text-helper text-fg-muted mt-1">
            {VERBO_DO_ALVO[e.tipo] ?? "aponta para"} {alvoDe.get(e.alvoId) ?? "um evento anterior"}
          </span>
        )}
      </>
    );
  };
  const acoes = (e: EventoDaFila) => (
    <AcoesDoEvento
      eventoId={e.id}
      tipo={e.tipo}
      registrarRecibo={podeAgir && (e.situacao === "PRONTO" || e.situacao === "ENVIADO")}
      descartar={podeAgir && (SITUACOES_QUE_SE_DESCARTAM as readonly string[]).includes(e.situacao) ? avisoDoDescarte(e.tipo, e.enviadoEm !== null) : null}
      excluir={podeAgir && e.situacao === "ACEITO" && podeExcluirPeloS3000(e.tipo)}
    />
  );
  const filtrado = Boolean(recorte || tipo || pessoa);

  return (
    <>
      <div className="mb-4">
        <FaixaDeTotais
          itens={[
            cartao("prontos", "Prontos", <Send />, "text-brand", "Esperando a assinatura e o envio"),
            cartao("pendencia", "Com pendência", <AlertTriangle />, "text-warning-fg", "Falta cadastro"),
            cartao("enviados", "Enviados", <Hourglass />, undefined, `${aceitos} ${aceitos === 1 ? "aceito" : "aceitos"}`),
            cartao("rejeitados", "Rejeitados", <XCircle />, "text-danger", "Veja o motivo na linha"),
          ]}
        />
      </div>
      {podeAgir && lotes > 0 && (
        <Aviso tom="atencao" className="mb-4">
          {lotes === 1 ? "1 lote esperando o retorno do eSocial." : `${lotes} lotes esperando o retorno do eSocial.`}{" "}
          <Link href={href({ enviar: "1" })} scroll={false} className="font-medium text-brand hover:underline">
            Consultar o retorno
          </Link>
        </Aviso>
      )}
      <CascoDaTabela
        contagem={contarItens(visiveis.length, "evento", "eventos", eventos.length >= TETO_DA_FILA && !filtrado)}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              { chave: "tipo", rotulo: "Tipo", vazioLabel: "Todos os tipos", opcoes: opcoesDeTipo },
              { chave: "pessoa", rotulo: "Colaborador", vazioLabel: "Todos", opcoes: opcoesDePessoa },
            ]}
          />
        }
        fora={
          recorte ? (
            <Link href={href({ situacao: null })} className="text-helper font-medium text-brand hover:underline">
              Ver todos
            </Link>
          ) : undefined
        }
      >
        {visiveis.length === 0 ? (
          eventos.length === 0 ? (
            <EmptyState
              icon={<ListChecks />}
              title="Nenhum evento gerado ainda"
              description="Comece pelas tabelas: o empregador, os estabelecimentos, as rubricas e as lotações."
              action={
                <Button href={href({ aba: "gerar", situacao: null, tipo: null, pessoa: null })} variant="secondary">
                  Ir para Gerar
                </Button>
              }
            />
          ) : (
            <EmptyState icon={<ListChecks />} title="Nenhum evento neste recorte" description="Tire um filtro ou escolha outro cartão acima." />
          )
        ) : (
          <>
            <CartoesNoCelular>
              {visiveis.map((e) => (
                <Cartao key={e.id}>
                  <TopoDoCartao nome={nomeDoEvento(e.tipo)} />
                  <InfoDoCartao>{referencia(e)}</InfoDoCartao>
                  <InfoDoCartao className="tabular-nums">gerado em {formatInstantDateTime(e.createdAt)}</InfoDoCartao>
                  <div className="mt-1">{situacao(e)}</div>
                  <PeDoCartao>{acoes(e)}</PeDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-[760px]">
                <thead>
                  <tr>
                    <th className={TH}>Evento</th>
                    <th className={TH}>Referência</th>
                    <th className={TH}>Situação</th>
                    <th className={TH}>Gerado em</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((e) => (
                    <tr key={e.id} className={`${TR} align-top`}>
                      <td className={`${TD} font-medium whitespace-nowrap`}>{nomeDoEvento(e.tipo)}</td>
                      <td className={TD}>{referencia(e)}</td>
                      <td className={TD}>{situacao(e)}</td>
                      <td className={`${TD} whitespace-nowrap text-fg-muted tabular-nums`}>{formatInstantDateTime(e.createdAt)}</td>
                      <td className={`${TD} ${COLUNA_PELO_CONTEUDO}`}>{acoes(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>
    </>
  );
}
