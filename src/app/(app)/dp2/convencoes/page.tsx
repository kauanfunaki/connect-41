import Link from "next/link";
import { Pencil, Plus, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoData } from "@/components/ui/CampoData";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { Secao, TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { canManageSector } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { brl } from "@/lib/dp2/tela";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { faixasGravadas, textoDaTabela } from "@/lib/dp2/grcsu";
import { excluirSindicatoPatronalAction, salvarConvencaoAction, salvarSindicatoPatronalAction } from "../actions";

const pct = (v: unknown) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const num = (v: unknown) => (v === null || v === undefined ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Convenções coletivas do DP 2 (11/11/2026): o que muda o cálculo e o piso para conferência. */
export default async function ConvencoesDoDp2({ searchParams }: { searchParams: Promise<{ convencao?: string; nova?: string; sindicato?: string; novoSindicato?: string }> }) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp2_convencoes");
  const podeGerir = canManageSector(ctx, setor);
  const convencoes = await getPrisma().dp2Convencao.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: [{ ativa: "desc" }, { nome: "asc" }],
    include: { _count: { select: { empresas: true } } },
  });
  const aberta = params.convencao ? convencoes.find((c) => c.id === params.convencao) : undefined;
  // Sindicatos patronais e a tabela da contribuição patronal (funcionalidade-774).
  const [sindicatos, usoDoSindicato] = await Promise.all([
    getPrisma().dp2SindicatoPatronal.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { nome: "asc" } }),
    getPrisma().dp2EmpresaConfig.groupBy({ by: ["sindicatoPatronalId"], where: { tenantId: ctx.tenantId, sindicatoPatronalId: { not: null } }, _count: { _all: true } }),
  ]);
  const empresasDoSindicato = new Map(usoDoSindicato.map((u) => [u.sindicatoPatronalId, u._count._all]));
  const sindicatoAberto = params.sindicato ? sindicatos.find((x) => x.id === params.sindicato) : undefined;
  const novoSindicato = params.novoSindicato === "1" && !sindicatoAberto;
  const nova = params.nova === "1" && !aberta;

  return (
    <PageContainer>
      <PageHeader
        title="Convenções coletivas"
        action={
          podeGerir ? (
            <Button href="/dp2/convencoes?nova=1" scroll={false}>
              <Plus size={14} aria-hidden="true" />
              Nova convenção
            </Button>
          ) : undefined
        }
      />
        {convencoes.length === 0 ? (
          <EmptyState icon={<ShieldCheck />} title="Nenhuma convenção cadastrada" description="Sem convenção, a empresa é calculada pela CLT." />
        ) : (
          <Secao titulo="Convenções" contagem={convencoes.length}>
            <TabelaPadrao>
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>Nome</th>
                    <th className={TH}>Data-base</th>
                    <th className={TH_NUM}>Piso</th>
                    <th className={TH_NUM}>HE</th>
                    <th className={TH_NUM}>Noturno</th>
                    <th className={TH_NUM}>Empresas</th>
                    {podeGerir && (
                      <th className={TH}>
                        <span className="sr-only">Ações</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {convencoes.map((c) => (
                    <tr key={c.id} className={`${TR} ${c.id === params.convencao ? "bg-surface-hover" : ""}`}>
                      <td className={TD}>
                        <Link href={`/dp2/convencoes?convencao=${c.id}`} scroll={false} className="text-brand hover:underline font-medium">
                          {c.nome}
                        </Link>
                        {c.sindicato && <div className="text-fs-2 text-fg-muted">{c.sindicato}</div>}
                        {!c.ativa && <Selo tom="neutro">inativa</Selo>}
                      </td>
                      <td className={TD}>{c.dataBase ? MESES[c.dataBase - 1] : "—"}</td>
                      <td className={TD_NUM}>{c.piso !== null ? brl(Number(c.piso)) : "—"}</td>
                      <td className={TD_NUM}>
                        {pct(c.he50)} / {pct(c.he100)}
                      </td>
                      <td className={TD_NUM}>{pct(c.noturno)}</td>
                      <td className={TD_NUM}>{c._count.empresas}</td>
                      {podeGerir && (
                        <td className={TD}>
                          <Button href={`/dp2/convencoes?convencao=${c.id}`} scroll={false} variant="secondary" size="sm" aria-label={`Editar a convenção ${c.nome}`}>
                            <Pencil size={14} aria-hidden="true" />
                            Editar
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          </Secao>
        )}

        <Secao
          titulo="Sindicatos patronais"
          className="mt-5"
          apoio="O sindicato da categoria econômica de cada empresa, com a tabela da contribuição patronal da confederação (CLT art. 580, III): faixas de capital social com alíquota e parcela a adicionar. A empresa que opta por recolher escolhe o sindicato na Configuração da empresa e emite a GRCSU de janeiro."
        >
          {sindicatos.length > 0 && (
            <TabelaPadrao className="mb-4">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className={TH}>Sindicato</th>
                    <th className={TH}>Tabela</th>
                    <th className={TH_NUM}>Mínima</th>
                    <th className={TH_NUM}>Empresas</th>
                    {podeGerir && (
                      <th className={TH}>
                        <span className="sr-only">Ações</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {sindicatos.map((x) => (
                    <tr key={x.id} className={TR}>
                      <td className={TD}>
                        <span className="font-medium">{x.nome}</span>
                        {(x.cnpj || x.codigoSindical) && (
                          <div className="text-fs-2 text-fg-muted">
                            {[x.cnpj && `CNPJ ${x.cnpj}`, x.codigoSindical && `código ${x.codigoSindical}`].filter(Boolean).join(" · ")}
                          </div>
                        )}
                      </td>
                      <td className={TD}>
                        {faixasGravadas(x.faixas).length} faixa(s){x.anoDaTabela ? ` · ${x.anoDaTabela}` : ""}
                      </td>
                      <td className={TD_NUM}>{x.minimo !== null ? brl(Number(x.minimo)) : "—"}</td>
                      <td className={TD_NUM}>{empresasDoSindicato.get(x.id) ?? 0}</td>
                      {podeGerir && (
                        <td className={TD}>
                          <div className="flex justify-end gap-2">
                            <Button href={`/dp2/convencoes?sindicato=${x.id}`} scroll={false} variant="secondary" size="sm" aria-label={`Editar o sindicato ${x.nome}`}>
                              <Pencil size={14} aria-hidden="true" />
                              Editar
                            </Button>
                            <FormularioDoDp2
                              acao={excluirSindicatoPatronalAction}
                              rotulo="Excluir"
                              rotuloEnviando="Excluindo…"
                              variante="secondary"
                              tamanho="sm"
                              confirmar={{ titulo: "Excluir o sindicato patronal?", texto: `"${x.nome}" sai da lista, e as empresas ligadas a ele deixam de recolher a contribuição patronal.`, rotulo: "Excluir" }}
                            >
                              <input type="hidden" name="id" value={x.id} />
                            </FormularioDoDp2>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {podeGerir && (
            <Button href="/dp2/convencoes?novoSindicato=1" scroll={false} variant="secondary">
              <Plus size={14} aria-hidden="true" />
              Novo sindicato patronal
            </Button>
          )}
        </Secao>

        {podeGerir && (sindicatoAberto || novoSindicato) && (
          <ModalDoDp2
            key={sindicatoAberto?.id ?? "novo-sindicato"}
            titulo={novoSindicato ? "Novo sindicato patronal" : sindicatoAberto!.nome}
            acao={salvarSindicatoPatronalAction}
            rotulo={novoSindicato ? "Cadastrar sindicato" : "Salvar sindicato"}
            fecharHref="/dp2/convencoes"
          >
            <>
              {sindicatoAberto && <input type="hidden" name="id" value={sindicatoAberto.id} />}
              <div className="grid gap-4 sm:grid-cols-2">
                <CampoForm label="Nome" htmlFor="sp-nome" required className="sm:col-span-2">
                  <Input id="sp-nome" name="nome" maxLength={160} defaultValue={sindicatoAberto?.nome ?? ""} placeholder="Sindicato do Comércio Varejista de Curitiba" required />
                </CampoForm>
                <CampoForm label="CNPJ" htmlFor="sp-cnpj">
                  <Input id="sp-cnpj" name="cnpj" inputMode="numeric" maxLength={18} defaultValue={sindicatoAberto?.cnpj ?? ""} />
                </CampoForm>
                <CampoForm label="Código sindical" htmlFor="sp-codigo" dica="O código da entidade para a GRCSU.">
                  <Input id="sp-codigo" name="codigoSindical" maxLength={30} defaultValue={sindicatoAberto?.codigoSindical ?? ""} />
                </CampoForm>
                <CampoForm label="Ano da tabela" htmlFor="sp-ano">
                  <Input id="sp-ano" name="anoDaTabela" inputMode="numeric" maxLength={4} defaultValue={sindicatoAberto?.anoDaTabela ? String(sindicatoAberto.anoDaTabela) : ""} />
                </CampoForm>
                <CampoForm label="Contribuição mínima" htmlFor="sp-minimo" dica="Quem fica abaixo paga a mínima.">
                  <Input id="sp-minimo" name="minimo" inputMode="decimal" prefix="R$" defaultValue={num(sindicatoAberto?.minimo)} />
                </CampoForm>
                <CampoForm
                  label="Tabela, uma faixa por linha"
                  htmlFor="sp-faixas"
                  className="sm:col-span-2"
                  dica="capital até; alíquota %; parcela a adicionar. A última faixa fica com “acima”. Uma faixa só com a parcela (alíquota 0) é um valor fixo, como a contribuição máxima."
                >
                  <Textarea
                    id="sp-faixas"
                    name="faixas"
                    rows={8}
                    defaultValue={sindicatoAberto ? textoDaTabela(faixasGravadas(sindicatoAberto.faixas)) : ""}
                    placeholder={"Exemplo (use a tabela da confederação do ano):\n10.000,00; 0; 150,00\n100.000,00; 0,8; 0\nacima; 0,2; 600,00"}
                    required
                  />
                </CampoForm>
              </div>
            </>
          </ModalDoDp2>
        )}

        {podeGerir && (aberta || nova) && (
          <ModalDoDp2
            key={aberta?.id ?? "nova"}
            titulo={nova ? "Nova convenção" : aberta!.nome}
            acao={salvarConvencaoAction}
            rotulo={nova ? "Criar convenção" : "Salvar convenção"}
            fecharHref="/dp2/convencoes"
          >
            <>
              {aberta && <input type="hidden" name="id" value={aberta.id} />}
              <div className="grid gap-4 sm:grid-cols-2">
                <CampoForm label="Nome" htmlFor="nome" required className="sm:col-span-2">
                  <Input id="nome" name="nome" maxLength={160} defaultValue={aberta?.nome ?? ""} placeholder="Comércio varejista de Curitiba 2026/2027" required />
                </CampoForm>
                <CampoForm label="Sindicato" htmlFor="sindicato">
                  <Input id="sindicato" name="sindicato" maxLength={160} defaultValue={aberta?.sindicato ?? ""} />
                </CampoForm>
                <CampoForm label="CNPJ do sindicato" htmlFor="cnpjSindicato" dica="Vai no vínculo do eSocial.">
                  <Input id="cnpjSindicato" name="cnpjSindicato" inputMode="numeric" maxLength={18} defaultValue={aberta?.cnpjSindicato ?? ""} />
                </CampoForm>
                <CampoForm label="Vigência de" htmlFor="vigenciaInicio">
                  <CampoData id="vigenciaInicio" name="vigenciaInicio" defaultValue={aberta?.vigenciaInicio ?? ""} />
                </CampoForm>
                <CampoForm label="até" htmlFor="vigenciaFim">
                  <CampoData id="vigenciaFim" name="vigenciaFim" defaultValue={aberta?.vigenciaFim ?? ""} />
                </CampoForm>
                <CampoForm label="Mês da data-base" htmlFor="dataBase">
                  <Input id="dataBase" name="dataBase" inputMode="numeric" placeholder="1 a 12" defaultValue={aberta?.dataBase ? String(aberta.dataBase) : ""} />
                </CampoForm>
                <CampoForm label="Piso salarial" htmlFor="piso">
                  <Input id="piso" name="piso" inputMode="decimal" prefix="R$" defaultValue={num(aberta?.piso)} />
                </CampoForm>
                <CampoForm label="Hora extra em dia útil (%)" htmlFor="he50">
                  <Input id="he50" name="he50" inputMode="decimal" defaultValue={aberta ? num(aberta.he50) : "50"} />
                </CampoForm>
                <CampoForm label="Hora extra em domingo e feriado (%)" htmlFor="he100">
                  <Input id="he100" name="he100" inputMode="decimal" defaultValue={aberta ? num(aberta.he100) : "100"} />
                </CampoForm>
                {/* O percentual por tipo de dia e o excedente (08/12/2026, MIG-1173): a hora extra
                    aprovada entra na folha com o percentual daqui. */}
                <CampoForm label="Hora extra no sábado (%)" htmlFor="heSabado" dica="Em branco, a do dia útil.">
                  <Input id="heSabado" name="heSabado" inputMode="decimal" defaultValue={num(aberta?.heSabado)} />
                </CampoForm>
                <CampoForm label="Hora extra no feriado (%)" htmlFor="heFeriado" dica="Em branco, a do domingo.">
                  <Input id="heFeriado" name="heFeriado" inputMode="decimal" defaultValue={num(aberta?.heFeriado)} />
                </CampoForm>
                <CampoForm label="Excedente: a partir de (horas no dia)" htmlFor="heExcedenteHoras" dica="No dia útil e no sábado. Em branco, o percentual não muda.">
                  <Input id="heExcedenteHoras" name="heExcedenteHoras" inputMode="decimal" defaultValue={num(aberta?.heExcedenteHoras)} />
                </CampoForm>
                <CampoForm label="Hora extra do excedente (%)" htmlFor="heExcedente" dica="Ex.: as 2 primeiras horas a 50%, as demais a 100%.">
                  <Input id="heExcedente" name="heExcedente" inputMode="decimal" defaultValue={num(aberta?.heExcedente)} />
                </CampoForm>
                <CampoForm label="Adicional noturno (%)" htmlFor="noturno">
                  <Input id="noturno" name="noturno" inputMode="decimal" defaultValue={aberta ? num(aberta.noturno) : "20"} />
                </CampoForm>
                <CampoForm label="Mês da contribuição sindical" htmlFor="contribuicaoMes" dica="1 a 12. Em branco, março. Só desconta de quem autorizou no contrato.">
                  <Input id="contribuicaoMes" name="contribuicaoMes" inputMode="numeric" maxLength={2} defaultValue={aberta?.contribuicaoMes != null ? String(aberta.contribuicaoMes) : ""} />
                </CampoForm>
                <CampoForm label="Contribuição sindical (% do salário)" htmlFor="contribuicaoPercentual" dica="Em branco, um dia de trabalho (salário ÷ 30).">
                  <Input id="contribuicaoPercentual" name="contribuicaoPercentual" inputMode="decimal" defaultValue={aberta?.contribuicaoPercentual != null ? num(aberta.contribuicaoPercentual) : ""} />
                </CampoForm>
                <CampoForm label="Licença-prêmio: a cada (anos de casa)" htmlFor="licencaPremioAnos" dica="Em branco, a convenção não tem licença-prêmio.">
                  <Input id="licencaPremioAnos" name="licencaPremioAnos" inputMode="numeric" maxLength={2} defaultValue={aberta?.licencaPremioAnos != null ? String(aberta.licencaPremioAnos) : ""} />
                </CampoForm>
                <CampoForm label="Licença-prêmio: dias de licença" htmlFor="licencaPremioDias" dica="Os dias que cada período dá, para gozar ou receber em dinheiro.">
                  <Input id="licencaPremioDias" name="licencaPremioDias" inputMode="numeric" maxLength={3} defaultValue={aberta?.licencaPremioDias != null ? String(aberta.licencaPremioDias) : ""} />
                </CampoForm>
              </div>
              <CampoForm label="Observações" htmlFor="observacoes" className="mt-4">
                <Textarea id="observacoes" name="observacoes" rows={3} defaultValue={aberta?.observacoes ?? ""} />
              </CampoForm>
              {aberta && (
                <div className="mt-3">
                  <input type="hidden" name="temAtiva" value="1" />
                  <Checkbox id="ativa" name="ativa" label="Ativa" defaultChecked={aberta.ativa} />
                </div>
              )}
            </>
          </ModalDoDp2>
        )}
    </PageContainer>
  );
}
