import Link from "next/link";
import { Clock, FileText, Handshake, Landmark, Plus, Scale, Search, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { GradeEditavel, type ColunaDaGrade } from "@/components/ui/GradeEditavel";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CabecalhoDeAcoes, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { MaisAcoesDaLinha } from "@/components/dp2/MaisAcoesDaLinha";
import { TD, TD_NUM, TH, TH_NUM, TR } from "@/components/dp2/Secao";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { canManageSector } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { brl } from "@/lib/dp2/tela";
import { faixasGravadas, textoDaTabela } from "@/lib/dp2/grcsu";
import { SITUACAO_INATIVOS, SITUACAO_TODOS, situacaoDaPessoa } from "@/lib/personActiveFilter";
import { excluirSindicatoPatronalAction, salvarConvencaoAction, salvarSindicatoPatronalAction } from "../actions";
import { AbasDaJanela } from "./AbasDaJanela";

const pct = (v: unknown) => `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const num = (v: unknown) => (v === null || v === undefined ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

const COLUNAS_DA_CONTRIBUICAO: readonly ColunaDaGrade[] = [
  { rotulo: "Capital até", modo: "decimal", prefixo: "R$", exemplo: "10.000,00" },
  { rotulo: "Alíquota", modo: "decimal", sufixo: "%", exemplo: "0" },
  { rotulo: "Parcela a adicionar", modo: "decimal", prefixo: "R$", exemplo: "150,00" },
];

type Params = { aba?: string; search?: string; situacao?: string; uso?: string; convencao?: string; nova?: string; sindicato?: string; novoSindicato?: string };

/**
 * Convenções coletivas do DP (11/11/2026): o que muda o cálculo e o piso para
 * conferência; e os sindicatos patronais, com a tabela da contribuição
 * patronal (funcionalidade-774).
 *
 * Desde 09/12/2026 (MEL-1280, escolhas CON1, CON2, CON3, X9, X10, X12 e X15
 * da página de opções do DP): as duas listas viraram abas ("Convenções ·
 * Sindicatos patronais"), cada uma no casco (busca, Filtros com a situação,
 * "+ Nova" na barra, contagem); a linha abre a janela; o Excluir do sindicato
 * foi para o "⋯". A janela da convenção ganhou abas (Geral · Hora extra ·
 * Contribuição e licenças), os meses viraram seletor, a vigência o campo de
 * período, e as faixas da contribuição patronal a grade editável.
 */
export default async function ConvencoesDoDp2({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp2_convencoes");
  const podeGerir = canManageSector(ctx, setor);
  const aba = params.aba === "sindicatos" ? "sindicatos" : "convencoes";
  const prisma = getPrisma();
  const convencoes = await prisma.dp2Convencao.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: [{ ativa: "desc" }, { nome: "asc" }],
    include: { _count: { select: { empresas: true } } },
  });
  // Sindicatos patronais e a tabela da contribuição patronal (funcionalidade-774).
  const [sindicatos, usoDoSindicato] = await Promise.all([
    prisma.dp2SindicatoPatronal.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { nome: "asc" } }),
    prisma.dp2EmpresaConfig.groupBy({ by: ["sindicatoPatronalId"], where: { tenantId: ctx.tenantId, sindicatoPatronalId: { not: null } }, _count: { _all: true } }),
  ]);
  const empresasDoSindicato = new Map(usoDoSindicato.map((u) => [u.sindicatoPatronalId, u._count._all]));

  const aberta = params.convencao ? convencoes.find((c) => c.id === params.convencao) : undefined;
  const nova = params.nova === "1" && !aberta;
  const sindicatoAberto = params.sindicato ? sindicatos.find((x) => x.id === params.sindicato) : undefined;
  const novoSindicato = params.novoSindicato === "1" && !sindicatoAberto;

  const comFiltros = new URLSearchParams();
  if (aba === "sindicatos") comFiltros.set("aba", "sindicatos");
  if (params.search) comFiltros.set("search", params.search);
  if (aba === "convencoes" && params.situacao) comFiltros.set("situacao", params.situacao);
  if (aba === "sindicatos" && params.uso) comFiltros.set("uso", params.uso);
  const fecharHref = comFiltros.toString() ? `/dp2/convencoes?${comFiltros.toString()}` : "/dp2/convencoes";
  const abrir = (chave: string, valor: string) => `${fecharHref}${fecharHref.includes("?") ? "&" : "?"}${chave}=${valor}`;
  const termo = params.search?.trim() ? semAcento(params.search.trim()) : "";

  const abas = [
    { chave: "convencoes", rotulo: "Convenções", href: "/dp2/convencoes", icone: <Handshake />, contagem: convencoes.length },
    { chave: "sindicatos", rotulo: "Sindicatos patronais", href: "/dp2/convencoes?aba=sindicatos", icone: <Landmark />, contagem: sindicatos.length, dica: "O sindicato da categoria econômica de cada empresa, com a tabela da contribuição patronal." },
  ];

  let lista: React.ReactNode;
  if (aba === "convencoes") {
    const ativas = convencoes.filter((c) => c.ativa).length;
    const situacao = params.situacao === SITUACAO_INATIVOS || params.situacao === SITUACAO_TODOS ? params.situacao : "";
    const linhas = convencoes
      .filter((c) => (situacao === SITUACAO_TODOS ? true : situacao === SITUACAO_INATIVOS ? !c.ativa : c.ativa))
      .filter((c) => !termo || semAcento(`${c.nome} ${c.sindicato ?? ""}`).includes(termo));
    lista = (
      <CascoDaTabela
        contagem={contarItens(linhas.length, "convenção", "convenções")}
        busca={<DebouncedSearchInput placeholder="Buscar convenção ou sindicato…" className="w-72 max-w-full" />}
        filtros={<FiltrosDaTela naBarra campos={[]} situacao={situacaoDaPessoa({ ativos: ativas, inativos: convencoes.length - ativas }, { feminino: true })} />}
        acoes={
          podeGerir ? (
            <Button href={abrir("nova", "1")} scroll={false} size="sm">
              <Plus size={14} aria-hidden="true" />
              Nova convenção
            </Button>
          ) : undefined
        }
      >
        {linhas.length === 0 ? (
          convencoes.length === 0 ? (
            <EmptyState icon={<ShieldCheck />} title="Nenhuma convenção cadastrada" description="Sem convenção, a empresa é calculada pela CLT." />
          ) : (
            <EmptyState icon={<Search />} title="Nenhuma convenção encontrada" description="Tente outra busca ou troque a situação no Filtros." />
          )
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Nome</th>
                  <th className={TH}>Sindicato dos empregados</th>
                  <th className={TH}>Data-base</th>
                  <th className={TH_NUM}>Piso</th>
                  <th className={TH_NUM}>HE</th>
                  <th className={TH_NUM}>Noturno</th>
                  <th className={TH_NUM}>Empresas</th>
                  <th className={TH}>Situação</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((c) => (
                  <tr key={c.id} className={`${TR} relative`}>
                    <td className={TD}>
                      {podeGerir ? (
                        <Link href={abrir("convencao", c.id)} scroll={false} aria-label={`Abrir a convenção ${c.nome}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                          {c.nome}
                        </Link>
                      ) : (
                        <span className="font-medium">{c.nome}</span>
                      )}
                    </td>
                    <td className={TD}>{c.sindicato ?? <span className="text-fg-muted">—</span>}</td>
                    <td className={TD}>{c.dataBase ? maiuscula(MESES[c.dataBase - 1]) : "—"}</td>
                    <td className={TD_NUM}>{c.piso !== null ? brl(Number(c.piso)) : "—"}</td>
                    <td className={TD_NUM}>
                      {pct(c.he50)} / {pct(c.he100)}
                    </td>
                    <td className={TD_NUM}>{pct(c.noturno)}</td>
                    <td className={TD_NUM}>{c._count.empresas}</td>
                    <td className={TD}>{c.ativa ? <span className="text-fg-muted">Ativa</span> : <Selo tom="neutro">Inativa</Selo>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
    );
  } else {
    const emUso = sindicatos.filter((x) => (empresasDoSindicato.get(x.id) ?? 0) > 0).length;
    const uso = params.uso === "em-uso" || params.uso === "sem-empresa" ? params.uso : "";
    const linhas = sindicatos
      .filter((x) => (uso === "em-uso" ? (empresasDoSindicato.get(x.id) ?? 0) > 0 : uso === "sem-empresa" ? !empresasDoSindicato.get(x.id) : true))
      .filter((x) => !termo || semAcento(`${x.nome} ${x.cnpj ?? ""} ${x.codigoSindical ?? ""}`).includes(termo));
    lista = (
      <CascoDaTabela
        contagem={contarItens(linhas.length, "sindicato", "sindicatos")}
        busca={<DebouncedSearchInput placeholder="Buscar sindicato, CNPJ ou código…" className="w-72 max-w-full" />}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[]}
            situacao={{
              chave: "uso",
              rotulo: "Situação",
              abas: [
                { value: "", label: "Todos", n: sindicatos.length },
                { value: "em-uso", label: "Em uso", n: emUso },
                { value: "sem-empresa", label: "Sem empresa", n: sindicatos.length - emUso },
              ],
            }}
          />
        }
        acoes={
          podeGerir ? (
            <Button href={abrir("novoSindicato", "1")} scroll={false} size="sm">
              <Plus size={14} aria-hidden="true" />
              Novo sindicato patronal
            </Button>
          ) : undefined
        }
      >
        {linhas.length === 0 ? (
          sindicatos.length === 0 ? (
            <EmptyState
              icon={<Landmark />}
              title="Nenhum sindicato patronal cadastrado"
              description="A empresa que opta por recolher a contribuição patronal (CLT art. 580, III) escolhe o sindicato na Configuração da empresa e emite a GRCSU de janeiro."
            />
          ) : (
            <EmptyState icon={<Search />} title="Nenhum sindicato encontrado" description="Tente outra busca ou troque a situação no Filtros." />
          )
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>Sindicato</th>
                  <th className={TH}>Tabela</th>
                  <th className={TH_NUM}>Mínima</th>
                  <th className={TH_NUM}>Empresas</th>
                  {podeGerir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {linhas.map((x) => (
                  <tr key={x.id} className={`${TR} relative`}>
                    <td className={TD}>
                      {podeGerir ? (
                        <Link href={abrir("sindicato", x.id)} scroll={false} aria-label={`Abrir o sindicato ${x.nome}`} className="font-medium text-fg hover:underline after:absolute after:inset-0 after:content-['']">
                          {x.nome}
                        </Link>
                      ) : (
                        <span className="font-medium">{x.nome}</span>
                      )}
                      {(x.cnpj || x.codigoSindical) && (
                        <div className="text-helper text-fg-muted">{[x.cnpj && `CNPJ ${x.cnpj}`, x.codigoSindical && `código ${x.codigoSindical}`].filter(Boolean).join(" · ")}</div>
                      )}
                    </td>
                    <td className={TD}>
                      {faixasGravadas(x.faixas).length} faixa(s){x.anoDaTabela ? ` · ${x.anoDaTabela}` : ""}
                    </td>
                    <td className={TD_NUM}>{x.minimo !== null ? brl(Number(x.minimo)) : "—"}</td>
                    <td className={TD_NUM}>{empresasDoSindicato.get(x.id) ?? 0}</td>
                    {podeGerir && (
                      <td className={TD}>
                        <MaisAcoesDaLinha
                          rotulo={`Mais ações do sindicato ${x.nome}`}
                          itens={[
                            {
                              rotulo: "Excluir",
                              acao: excluirSindicatoPatronalAction,
                              campos: { id: x.id },
                              icone: "excluir",
                              perigo: true,
                              confirmar: { titulo: "Excluir o sindicato patronal?", texto: `"${x.nome}" sai da lista, e as empresas ligadas a ele deixam de recolher a contribuição patronal.`, rotulo: "Excluir" },
                            },
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="Convenções coletivas" />
      <AbasDeLink abas={abas} ativa={aba} aria-label="Cadastros sindicais" />
      {lista}

      {podeGerir && (sindicatoAberto || novoSindicato) && (
        <ModalDoDp2
          key={sindicatoAberto?.id ?? "novo-sindicato"}
          titulo={novoSindicato ? "Novo sindicato patronal" : sindicatoAberto!.nome}
          acao={salvarSindicatoPatronalAction}
          rotulo={novoSindicato ? "Cadastrar sindicato" : "Salvar sindicato"}
          fecharHref={fecharHref}
        >
          <>
            {sindicatoAberto && <input type="hidden" name="id" value={sindicatoAberto.id} />}
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Nome" htmlFor="sp-nome" required className="sm:col-span-2">
                <Input id="sp-nome" name="nome" maxLength={160} defaultValue={sindicatoAberto?.nome ?? ""} placeholder="Sindicato do Comércio Varejista" required />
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
            </div>
            <div className="mt-4">
              <p className="text-label font-medium text-fg mb-2">Tabela da contribuição patronal</p>
              <GradeEditavel
                name="faixas"
                rotulo="Faixas da contribuição patronal"
                colunas={COLUNAS_DA_CONTRIBUICAO}
                valor={sindicatoAberto ? textoDaTabela(faixasGravadas(sindicatoAberto.faixas)) : ""}
              />
              <p className="text-helper text-fg-muted mt-1">
                Use a tabela da confederação do ano. Na última faixa, deixe o capital vazio (ou escreva “acima”). Uma faixa só com a parcela (alíquota 0) é um valor fixo, como a contribuição máxima.
              </p>
            </div>
          </>
        </ModalDoDp2>
      )}

      {podeGerir && (aberta || nova) && (
        <ModalDoDp2 key={aberta?.id ?? "nova"} titulo={nova ? "Nova convenção" : aberta!.nome} acao={salvarConvencaoAction} rotulo={nova ? "Criar convenção" : "Salvar convenção"} fecharHref={fecharHref}>
          <>
            {aberta && <input type="hidden" name="id" value={aberta.id} />}
            <AbasDaJanela
              paineis={[
                {
                  chave: "geral",
                  rotulo: "Geral",
                  icone: <FileText />,
                  conteudo: (
                    <>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <CampoForm label="Nome" htmlFor="nome" required className="sm:col-span-2">
                          <Input id="nome" name="nome" maxLength={160} defaultValue={aberta?.nome ?? ""} placeholder="Comércio varejista 2026/2027" required />
                        </CampoForm>
                        <CampoForm label="Sindicato dos empregados" htmlFor="sindicato" dica="O sindicato da categoria profissional, que assina a convenção. O patronal fica na aba Sindicatos patronais.">
                          <Input id="sindicato" name="sindicato" maxLength={160} defaultValue={aberta?.sindicato ?? ""} />
                        </CampoForm>
                        <CampoForm label="CNPJ do sindicato" htmlFor="cnpjSindicato" dica="Vai no vínculo do eSocial.">
                          <Input id="cnpjSindicato" name="cnpjSindicato" inputMode="numeric" maxLength={18} defaultValue={aberta?.cnpjSindicato ?? ""} />
                        </CampoForm>
                        <CampoForm label="Vigência" htmlFor="vigencia">
                          <CampoPeriodo id="vigencia" nomeDe="vigenciaInicio" nomeAte="vigenciaFim" defaultDe={aberta?.vigenciaInicio ?? ""} defaultAte={aberta?.vigenciaFim ?? ""} aria-label="Vigência" />
                        </CampoForm>
                        <CampoForm label="Data-base" htmlFor="dataBase" dica="O mês do reajuste da categoria.">
                          <Select id="dataBase" name="dataBase" defaultValue={aberta?.dataBase ? String(aberta.dataBase) : ""}>
                            <option value="">Não informada</option>
                            {MESES.map((m, i) => (
                              <option key={m} value={String(i + 1)}>
                                {maiuscula(m)}
                              </option>
                            ))}
                          </Select>
                        </CampoForm>
                        <CampoForm label="Piso salarial" htmlFor="piso">
                          <Input id="piso" name="piso" inputMode="decimal" prefix="R$" defaultValue={num(aberta?.piso)} />
                        </CampoForm>
                        <CampoForm label="Adicional noturno (%)" htmlFor="noturno">
                          <Input id="noturno" name="noturno" inputMode="decimal" suffix="%" defaultValue={aberta ? num(aberta.noturno) : "20"} />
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
                  ),
                },
                {
                  chave: "hora-extra",
                  rotulo: "Hora extra",
                  icone: <Clock />,
                  conteudo: (
                    // O percentual por tipo de dia e o excedente (08/12/2026, MIG-1173): a hora extra aprovada entra na folha com o percentual daqui.
                    <div className="grid gap-4 sm:grid-cols-2">
                      <CampoForm label="Em dia útil (%)" htmlFor="he50">
                        <Input id="he50" name="he50" inputMode="decimal" suffix="%" defaultValue={aberta ? num(aberta.he50) : "50"} />
                      </CampoForm>
                      <CampoForm label="Em domingo e feriado (%)" htmlFor="he100">
                        <Input id="he100" name="he100" inputMode="decimal" suffix="%" defaultValue={aberta ? num(aberta.he100) : "100"} />
                      </CampoForm>
                      <CampoForm label="No sábado (%)" htmlFor="heSabado" dica="Em branco, a do dia útil.">
                        <Input id="heSabado" name="heSabado" inputMode="decimal" suffix="%" defaultValue={num(aberta?.heSabado)} />
                      </CampoForm>
                      <CampoForm label="No feriado (%)" htmlFor="heFeriado" dica="Em branco, a do domingo.">
                        <Input id="heFeriado" name="heFeriado" inputMode="decimal" suffix="%" defaultValue={num(aberta?.heFeriado)} />
                      </CampoForm>
                      <CampoForm label="Excedente: a partir de (horas no dia)" htmlFor="heExcedenteHoras" dica="No dia útil e no sábado. Em branco, o percentual não muda.">
                        <Input id="heExcedenteHoras" name="heExcedenteHoras" inputMode="decimal" defaultValue={num(aberta?.heExcedenteHoras)} />
                      </CampoForm>
                      <CampoForm label="Hora extra do excedente (%)" htmlFor="heExcedente" dica="Ex.: as 2 primeiras horas a 50%, as demais a 100%.">
                        <Input id="heExcedente" name="heExcedente" inputMode="decimal" suffix="%" defaultValue={num(aberta?.heExcedente)} />
                      </CampoForm>
                    </div>
                  ),
                },
                {
                  chave: "contribuicao",
                  rotulo: "Contribuição e licenças",
                  icone: <Scale />,
                  conteudo: (
                    <div className="grid gap-4 sm:grid-cols-2">
                      <CampoForm label="Mês da contribuição sindical" htmlFor="contribuicaoMes" dica="Só desconta de quem autorizou no contrato.">
                        <Select id="contribuicaoMes" name="contribuicaoMes" defaultValue={aberta?.contribuicaoMes != null ? String(aberta.contribuicaoMes) : ""}>
                          <option value="">Março (padrão)</option>
                          {MESES.map((m, i) => (
                            <option key={m} value={String(i + 1)}>
                              {maiuscula(m)}
                            </option>
                          ))}
                        </Select>
                      </CampoForm>
                      <CampoForm label="Contribuição sindical (% do salário)" htmlFor="contribuicaoPercentual" dica="Em branco, um dia de trabalho (salário ÷ 30).">
                        <Input id="contribuicaoPercentual" name="contribuicaoPercentual" inputMode="decimal" suffix="%" defaultValue={aberta?.contribuicaoPercentual != null ? num(aberta.contribuicaoPercentual) : ""} />
                      </CampoForm>
                      <CampoForm label="Licença-prêmio: a cada (anos de casa)" htmlFor="licencaPremioAnos" dica="Em branco, a convenção não tem licença-prêmio.">
                        <Input id="licencaPremioAnos" name="licencaPremioAnos" inputMode="numeric" maxLength={2} defaultValue={aberta?.licencaPremioAnos != null ? String(aberta.licencaPremioAnos) : ""} />
                      </CampoForm>
                      <CampoForm label="Licença-prêmio: dias de licença" htmlFor="licencaPremioDias" dica="Os dias que cada período dá, para gozar ou receber em dinheiro.">
                        <Input id="licencaPremioDias" name="licencaPremioDias" inputMode="numeric" maxLength={3} defaultValue={aberta?.licencaPremioDias != null ? String(aberta.licencaPremioDias) : ""} />
                      </CampoForm>
                    </div>
                  ),
                },
              ]}
            />
          </>
        </ModalDoDp2>
      )}
    </PageContainer>
  );
}
