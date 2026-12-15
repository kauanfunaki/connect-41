// A aba "Dependentes e benefícios" de DP › Colaboradores (09/12/2026,
// MEL-1280, escolhas D1 e D2 da página de opções do DP): os dependentes (o DP é
// o lugar deles, com os vencimentos como coluna de prazo), as adesões ao plano
// de saúde, o consignado e o vale-transporte e as rubricas fixas em leitura. O
// cadastro do plano (da empresa) vai para a Configuração da empresa; enquanto
// ela não o recebe, fica num recolhível fechado no fim desta aba.

import Link from "next/link";
import { Plus } from "lucide-react";
import { Secao } from "@/components/dp2/Secao";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { DependentesDoDp2 } from "@/components/dp2/DependentesDoDp2";
import { Consignados } from "@/components/dp2/Consignados";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { getPrisma } from "@/lib/prisma";
import { formatCalendarDate } from "@/lib/format";
import { brl, mesAtual } from "@/lib/dp2/tela";
import { hojeIso } from "@/lib/datas/calendario";
import { FAIXAS_ETARIAS, faixasGravadas, TIPOS_DE_PLANO, valorDoBeneficiario } from "@/lib/dp2/planoDeSaude";
import { aderirAoPlanoAction, criarPlanoDeSaudeAction, encerrarAdesaoAction, excluirAdesaoAction, excluirPlanoDeSaudeAction } from "@/app/(app)/dp/actions";
import { Grade } from "./campos";
import { ativoComContrato, hrefDaTela, opcoesDeColaborador, type ParametrosDaTela, type PessoaDoDp, type TelaDaEmpresa } from "./comum";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

const nasc = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function AbaDependentes({ tela, pessoas, params, escondeSalario }: { tela: TelaDaEmpresa; pessoas: PessoaDoDp[]; params: ParametrosDaTela; escondeSalario: boolean }) {
  const prisma = getPrisma();
  const empresaId = tela.empresa.id;
  const hoje = hojeIso();
  const mes = mesAtual();
  const comContrato = pessoas.filter((p) => p.dp2Vinculo && !p.dismissalDate);
  const [dependentes, planos, adesoes, fixas] = await Promise.all([
    prisma.dependente.findMany({
      where: { tenantId: tela.tenantId, personId: { in: pessoas.map((p) => p.id) } },
      select: { id: true, name: true, cpf: true, personId: true, birthDate: true, relationship: true, isIRDependent: true, isSalarioFamilia: true, vencimentoSalarioFamilia: true, vencimentoIrrf: true },
      orderBy: { name: "asc" },
    }),
    prisma.dp2PlanoDeSaude.findMany({ where: { tenantId: tela.tenantId, companyId: empresaId }, orderBy: { nome: "asc" } }),
    prisma.dp2AdesaoAoPlano.findMany({
      where: { tenantId: tela.tenantId, companyId: empresaId },
      include: { person: { select: { name: true, birthDate: true } }, plano: { select: { nome: true, valorTitular: true, valorDependente: true, faixas: true } } },
      orderBy: [{ inicio: "desc" }],
      take: 100,
    }),
    prisma.dp2RubricaFixa.findMany({
      where: { tenantId: tela.tenantId, personId: { in: comContrato.map((p) => p.id) }, inicio: { lte: mes }, OR: [{ fim: null }, { fim: { gte: mes } }] },
      include: { rubrica: { select: { nome: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const nomeDaPessoa = new Map(pessoas.map((p) => [p.id, p.name]));
  const dependenteDe = new Map(dependentes.map((d) => [d.id, d]));
  const dosAtivos = dependentes.filter((d) => comContrato.some((p) => p.id === d.personId));
  const [ano, mesNum] = hoje.split("-").map(Number);
  const empresaOculta = { companyId: empresaId };

  // VT e rubricas fixas: leitura do contrato (D2), quem tem um ou outro.
  const fixasDe = new Map<string, string[]>();
  for (const f of fixas) fixasDe.set(f.personId, [...(fixasDe.get(f.personId) ?? []), f.rubrica.nome]);
  const comBeneficio = comContrato.filter((p) => p.dp2Vinculo!.valeTransporte || fixasDe.has(p.id));

  return (
    <div className="flex flex-col gap-6">
      <DependentesDoDp2
        empresaId={empresaId}
        podeAgir={tela.podeAgir}
        colaboradores={opcoesDeColaborador(pessoas, (p) => !!p.dp2Vinculo && !p.dismissalDate)}
        dependentes={dependentes}
        nomeDaPessoa={nomeDaPessoa}
        hoje={hoje}
        colaborador={params.colaborador}
      />

      <Secao
        titulo="Plano de saúde"
        contagem={adesoes.length}
        apoio="Quem está em cada plano, com os dependentes. A parte do empregado desconta na folha do mês, sem efeito no INSS, FGTS e IRRF; a coparticipação é lançada na competência (rubrica 069). O S-1210 informa o que o titular e cada dependente pagaram."
        acao={
          tela.podeAgir && planos.length > 0 && comContrato.length > 0 ? (
            <JanelaDeAcaoDoDp2
              acao={aderirAoPlanoAction}
              titulo="Incluir no plano de saúde"
              rotulo="Incluir no plano"
              botao={{ rotulo: "Incluir no plano", variante: "secondary", tamanho: "sm", icone: <Plus size={14} aria-hidden="true" /> }}
              ocultos={empresaOculta}
            >
              <div className="flex flex-col gap-4">
                <CampoForm label="Colaborador" htmlFor="ad-personId" required>
                  <EscolhaComBusca id="ad-personId" name="personId" required defaultValue={params.colaborador ?? ""} placeholder="Digite o nome…" opcoes={comContrato.map((p) => ({ value: p.id, label: p.name }))} />
                </CampoForm>
                <CampoForm label="Plano" htmlFor="ad-planoId">
                  <Select id="ad-planoId" name="planoId" defaultValue={planos[0].id}>
                    {planos.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.nome}
                      </option>
                    ))}
                  </Select>
                </CampoForm>
                <Grade>
                  <CampoForm label="Desde" htmlFor="ad-inicio" required>
                    <CampoData id="ad-inicio" name="inicio" required />
                  </CampoForm>
                  <CampoForm label="Até" htmlFor="ad-fim" dica="Só se já tiver data.">
                    <CampoData id="ad-fim" name="fim" />
                  </CampoForm>
                </Grade>
                {dosAtivos.length === 0 ? (
                  <p className="text-helper text-fg-muted">Para incluir dependentes no plano, cadastre-os antes na lista de dependentes, acima.</p>
                ) : (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1 text-label font-medium text-fg">Dependentes no plano (só os do colaborador escolhido)</legend>
                    {dosAtivos.map((d) => (
                      <Checkbox key={d.id} id={`ad-dep-${d.id}`} name="dependentes" value={d.id} label={`${d.name} (de ${nomeDaPessoa.get(d.personId) ?? "—"})${d.cpf ? "" : " · sem CPF"}`} />
                    ))}
                  </fieldset>
                )}
              </div>
            </JanelaDeAcaoDoDp2>
          ) : undefined
        }
      >
        {planos.length === 0 ? (
          <VazioDeSecao>A empresa não tem plano de saúde cadastrado. Cadastre no recolhível &quot;Planos da empresa&quot;, no fim desta aba.</VazioDeSecao>
        ) : adesoes.length === 0 ? (
          <VazioDeSecao>Ninguém no plano ainda.</VazioDeSecao>
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-3xl">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th>Plano</th>
                  <th>Dependentes</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Período</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Desconto/mês</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {adesoes.map((ad) => {
                  const ids = Array.isArray(ad.dependentes) ? (ad.dependentes as string[]) : [];
                  // O desconto deste mês, com as idades de hoje (no plano por faixa etária).
                  const valores = { valorTitular: Number(ad.plano.valorTitular), valorDependente: Number(ad.plano.valorDependente), faixas: faixasGravadas(ad.plano.faixas) };
                  const desconto =
                    valorDoBeneficiario(valores, true, nasc(ad.person.birthDate), ano, mesNum).valor +
                    ids.reduce((s, id) => s + valorDoBeneficiario(valores, false, nasc(dependenteDe.get(id)?.birthDate), ano, mesNum).valor, 0);
                  const itens: ItemDaLinha[] = !tela.podeAgir
                    ? []
                    : [
                        ...(!ad.fim
                          ? [
                              {
                                tipo: "janela" as const,
                                rotulo: "Encerrar a adesão",
                                titulo: `Encerrar a adesão de ${ad.person.name}`,
                                acao: encerrarAdesaoAction,
                                rotuloDoBotao: "Encerrar",
                                ocultos: { adesaoId: ad.id },
                                campos: (
                                  <CampoForm label="Último dia no plano" htmlFor={`ad-fim-${ad.id}`} required>
                                    <CampoData id={`ad-fim-${ad.id}`} name="fim" required />
                                  </CampoForm>
                                ),
                              },
                            ]
                          : []),
                        {
                          tipo: "acao" as const,
                          rotulo: "Excluir",
                          perigo: true,
                          acao: excluirAdesaoAction,
                          campos: { adesaoId: ad.id },
                          confirmar: { titulo: "Excluir a adesão?", texto: "O desconto sai das próximas folhas calculadas. Para quem saiu do plano, prefira encerrar.", rotulo: "Excluir" },
                        },
                      ];
                  return (
                    <tr key={ad.id}>
                      <td>{ad.person.name}</td>
                      <td>{ad.plano.nome}</td>
                      <td>{ids.length ? ids.map((id) => dependenteDe.get(id)?.name ?? "—").join(", ") : <span className="text-fg-muted">—</span>}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                        {formatCalendarDate(ad.inicio)}
                        {ad.fim ? ` a ${formatCalendarDate(ad.fim)}` : " em diante"}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{escondeSalario ? <span className="text-fg-muted">Restrito</span> : brl(desconto)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                        <MenuDeAcoesDaLinha itens={itens} rotulo={`Mais ações da adesão de ${ad.person.name}`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </Secao>

      <Consignados
        tenantId={tela.tenantId}
        companyId={empresaId}
        podeAgir={tela.podeAgir}
        pessoas={pessoas.filter(ativoComContrato).map((p) => ({ id: p.id, name: p.name }))}
        hoje={hoje}
        colaborador={params.colaborador}
      />

      <Secao
        titulo="Vale-transporte e rubricas fixas"
        contagem={comBeneficio.length}
        apoio="O que o contrato de cada colaborador desconta ou paga todo mês: o vale-transporte (6% do salário, até o custo diário) e as rubricas fixas que valem neste mês. Muda no contrato: a linha abre."
      >
        {comBeneficio.length === 0 ? (
          <VazioDeSecao>Ninguém com vale-transporte ou rubrica fixa neste mês.</VazioDeSecao>
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-3xl">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Vale-transporte</th>
                  <th>Rubricas fixas</th>
                </tr>
              </thead>
              <tbody>
                {comBeneficio.map((p) => {
                  const v = p.dp2Vinculo!;
                  return (
                    <tr key={p.id} className="relative">
                      <td>
                        <Link href={hrefDaTela(params, { pessoa: p.id })} scroll={false} aria-label={`Abrir o contrato de ${p.name}`} className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                          {p.name}
                        </Link>
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {v.valeTransporte ? (escondeSalario || v.vtCustoDiario == null ? "Sim" : `Sim · ${brl(Number(v.vtCustoDiario))}/dia`) : <span className="text-fg-muted">—</span>}
                      </td>
                      <td>{fixasDe.get(p.id)?.join(" · ") ?? <span className="text-fg-muted">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </Secao>

      <BlocoRecolhivel
        titulo="Planos da empresa (cadastro)"
        className="bg-surface"
        resumo={planos.length === 0 ? "Nenhum plano cadastrado" : `${planos.length} plano(s): ${planos.map((p) => p.nome).join(" · ")}`}
      >
        <div className="flex flex-col gap-3 pt-1">
          <p className="text-helper text-fg-muted">O cadastro do plano é da empresa: vai para a Configuração da empresa. Enquanto isso, fica aqui.</p>
          {planos.length > 0 && (
            <TabelaPadrao>
              <table className="w-full min-w-3xl">
                <thead>
                  <tr>
                    <th>Plano</th>
                    <th>Operadora</th>
                    <th>Parte do empregado</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {planos.map((pl) => {
                    const faixas = faixasGravadas(pl.faixas);
                    return (
                      <tr key={pl.id}>
                        <td>
                          {pl.nome} <Selo tom="neutro">{TIPOS_DE_PLANO[pl.tipo] ?? pl.tipo}</Selo>
                        </td>
                        <td className="tabular-nums">
                          CNPJ {pl.cnpjOperadora.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}
                          {pl.registroAns ? ` · ANS ${pl.registroAns}` : ""}
                        </td>
                        <td>
                          {faixas
                            ? `Por faixa etária: ${faixas.map((v, i) => `${FAIXAS_ETARIAS[i]} ${brl(v)}`).join(" · ")}`
                            : `Titular ${brl(Number(pl.valorTitular))} · por dependente ${brl(Number(pl.valorDependente))}`}
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                          {tela.podeAgir && (
                            <MenuDeAcoesDaLinha
                              rotulo={`Mais ações do plano ${pl.nome}`}
                              itens={[
                                { tipo: "acao", rotulo: "Excluir", perigo: true, acao: excluirPlanoDeSaudeAction, campos: { planoId: pl.id }, confirmar: { titulo: "Excluir o plano?", texto: "Só sai se ninguém estiver nele.", rotulo: "Excluir" } },
                              ]}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
          {tela.podeAgir && (
            <div>
              <JanelaDeAcaoDoDp2
                acao={criarPlanoDeSaudeAction}
                titulo="Cadastrar plano de saúde"
                rotulo="Cadastrar o plano"
                botao={{ rotulo: "Cadastrar plano", variante: "secondary", tamanho: "sm", icone: <Plus size={14} aria-hidden="true" /> }}
                ocultos={empresaOculta}
                // MEL-1349 (15/12/2026): a janela larga, para as 10 faixas da
                // ANS caberem em duas fileiras de 5 com o valor à vista.
                maxWidth="max-w-4xl"
              >
                <div className="flex flex-col gap-4">
                  <Grade>
                    <CampoForm label="Plano" htmlFor="pl-nome" required>
                      <Input id="pl-nome" name="nome" maxLength={120} placeholder="Operadora e produto" required />
                    </CampoForm>
                    <CampoForm label="Tipo" htmlFor="pl-tipo">
                      <Select id="pl-tipo" name="tipo" defaultValue="SAUDE">
                        {Object.entries(TIPOS_DE_PLANO).map(([k, t]) => (
                          <option key={k} value={k}>
                            {t}
                          </option>
                        ))}
                      </Select>
                    </CampoForm>
                    <CampoForm label="CNPJ da operadora" htmlFor="pl-cnpj" required>
                      <CampoComMascara id="pl-cnpj" name="cnpjOperadora" mascara="cnpj" required />
                    </CampoForm>
                    <CampoForm label="Registro na ANS" htmlFor="pl-ans" dica="6 algarismos, na carteirinha ou no contrato.">
                      <CampoComMascara id="pl-ans" name="registroAns" mascara="digitos" maxDigitos={6} />
                    </CampoForm>
                    <CampoForm label="Parte do empregado: titular" htmlFor="pl-tit">
                      <CampoComMascara id="pl-tit" name="valorTitular" mascara="dinheiro" />
                    </CampoForm>
                    <CampoForm label="Parte do empregado: por dependente" htmlFor="pl-dep">
                      <CampoComMascara id="pl-dep" name="valorDependente" mascara="dinheiro" />
                    </CampoForm>
                  </Grade>
                  <BlocoRecolhivel titulo="Ou o valor por faixa etária da ANS" resumo="As 10 faixas, para o titular e cada dependente, pela idade no mês">
                    <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 sm:grid-cols-3 lg:grid-cols-5">
                      {FAIXAS_ETARIAS.map((f, i) => (
                        <CampoForm key={f} label={`${f} anos`} htmlFor={`pl-faixa${i}`}>
                          <CampoComMascara id={`pl-faixa${i}`} name={`faixa${i}`} mascara="dinheiro" />
                        </CampoForm>
                      ))}
                    </div>
                  </BlocoRecolhivel>
                </div>
              </JanelaDeAcaoDoDp2>
            </div>
          )}
        </div>
      </BlocoRecolhivel>
    </div>
  );
}
