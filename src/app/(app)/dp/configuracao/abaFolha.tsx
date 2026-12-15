import { getPrisma } from "@/lib/prisma";
import type { ConfigDaEmpresa } from "@/lib/dp2/servidor";
import { aliquotaPatronal } from "@/lib/dp2/mensal";
import { PASSOS_DE_ARREDONDAMENTO } from "@/lib/dp2/parametrosDaEmpresa";
import { classificacaoTributaria } from "@/lib/dp2/esocial/eventos";
import { nomeExibicao } from "@/lib/companyName";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { SecaoDeConfiguracao, BlocosDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { Button } from "@/components/ui/Button";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { aplicarPerfilDeEmpresaAction, excluirPerfilDeEmpresaAction, salvarPerfilDeEmpresaAction } from "../actions";
import { renomearPerfilDeEmpresaAction, salvarBlocoDaConfiguracaoAction } from "../acoes/configuracao";
import { CamposDaRotina, CamposDoEsocial, CamposDosEncargos } from "./campos";
import { FormularioDoBloco, JanelaDaConfiguracao, MenuDaLinha } from "./pecas";
import { enderecoDaConfiguracao, type ContextoDaAba } from "./endereco";
import { SecaoAmbienteDoEsocial } from "./secaoAmbienteDoEsocial";

const fmt = (v: number, casas = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: 4 }).format(v);

const NOME_DO_REGIME: Record<string, string> = { SIMPLES_NACIONAL: "Simples Nacional", MEI: "MEI", LUCRO_PRESUMIDO: "Lucro Presumido", LUCRO_REAL: "Lucro Real" };

/**
 * Aba Folha (CFG1): encargos, FPAS e eSocial, parâmetros da folha e a rotina,
 * cada bloco com o seu rodapé (CFG2). Os perfis do escritório ficam num
 * recolhível no pé da aba (PER1): o "Aplicar perfil…" e o "Guardar como
 * perfil" estão no "⋯" do cabeçalho.
 */
export async function AbaFolha({ ctx, cfg, janela, perfilId }: { ctx: ContextoDaAba; cfg: ConfigDaEmpresa; janela: string | undefined; perfilId: string | undefined }) {
  const prisma = getPrisma();
  const [convencoes, ficha, gravada, perfis, configsCentralizadas] = await Promise.all([
    prisma.dp2Convencao.findMany({ where: { tenantId: ctx.tenantId, ativa: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.company.findFirst({ where: { id: ctx.empresaId, tenantId: ctx.tenantId }, select: { cnpj: true, taxRegimeKind: true, cnaePrincipal: true } }),
    prisma.dp2EmpresaConfig.findFirst({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, select: { rotinaDia: true, rotinaCalcular: true, rotinaUltima: true, classTrib: true } }),
    prisma.dp2PerfilDeEmpresa.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.dp2EmpresaConfig.findMany({ where: { tenantId: ctx.tenantId, centralizadoraId: ctx.empresaId }, select: { companyId: true } }),
  ]);
  // A centralizadora: as empresas do mesmo CNPJ raiz; e as centralizadas nesta.
  const raiz = (ficha?.cnpj ?? "").replace(/\D/g, "").slice(0, 8);
  const doGrupo =
    raiz.length === 8 || configsCentralizadas.length > 0
      ? await prisma.company.findMany({ where: { tenantId: ctx.tenantId, id: { not: ctx.empresaId } }, select: { id: true, cnpj: true, name: true, tradeName: true, displayName: true, logoUrl: true, parentCompanyId: true } })
      : [];
  const mesmaRaiz = raiz.length === 8 ? doGrupo.filter((c) => (c.cnpj ?? "").replace(/\D/g, "").slice(0, 8) === raiz).map((c) => ({ id: c.id, nome: nomeExibicao(c), cnpj: c.cnpj, logoUrl: c.logoUrl, parentCompanyId: c.parentCompanyId })) : [];
  const centralizadas = doGrupo.filter((c) => configsCentralizadas.some((x) => x.companyId === c.id)).map((c) => nomeExibicao(c));
  const patronal = aliquotaPatronal(cfg.empresa, new Date().getUTCFullYear());
  const regime = ficha?.taxRegimeKind ?? null;
  const classTribDoRegime = classificacaoTributaria(regime, cfg.empresa.patronalNoDas, null);
  const escondidos = (bloco: string) => ({ companyId: ctx.empresaId, bloco });
  const aqui = (campos: Record<string, string | undefined> = {}) => enderecoDaConfiguracao(ctx.empresaDoEndereco, { aba: "folha", ...campos });
  const perfilAberto = perfis.find((p) => p.id === perfilId);

  return (
    <>
      <BlocosDeConfiguracao>
        <SecaoDeConfiguracao
          titulo="Encargos"
          descricao="A convenção coletiva (horas extras, noturno, piso) e os encargos patronais sobre a folha."
          acao={<span className="text-helper text-fg-muted">Patronal {fmt(patronal)}% sobre a folha{cfg.empresa.patronalNoDas ? " (no DAS)" : ""} + FGTS</span>}
        >
          <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("encargos")} rotulo="Salvar encargos" somenteLeitura={ctx.somenteLeitura}>
            <CamposDosEncargos
              convencoes={convencoes}
              convencaoId={cfg.convencaoId ?? ""}
              rat={fmt(cfg.empresa.ratAliquota)}
              fap={fmt(cfg.empresa.fap, 4)}
              patronalNoDas={cfg.empresa.patronalNoDas}
              cprb={cfg.empresa.cprbAliquota ? fmt(cfg.empresa.cprbAliquota) : ""}
              pisSobreFolha={cfg.pisSobreFolha}
              cnae={ficha?.cnaePrincipal ?? null}
            />
          </FormularioDoBloco>
        </SecaoDeConfiguracao>
        <SecaoDeConfiguracao titulo="FPAS e eSocial" descricao="O FPAS da atividade, que define os terceiros, e a classificação tributária do S-1000. Vão na lotação (S-1020) e no cálculo.">
          <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("esocial")} rotulo="Salvar FPAS e eSocial" somenteLeitura={ctx.somenteLeitura}>
            <CamposDoEsocial
              fpas={cfg.esocial?.fpas ?? ""}
              codTercs={cfg.esocial?.codTercs ?? ""}
              terceiros={fmt(cfg.empresa.terceirosAliquota)}
              classTrib={gravada?.classTrib ?? ""}
              classTribDoRegime={classTribDoRegime}
              regime={regime ? (NOME_DO_REGIME[regime] ?? null) : null}
            />
          </FormularioDoBloco>
        </SecaoDeConfiguracao>
        <SecaoAmbienteDoEsocial ctx={ctx} />
        <SecaoDeConfiguracao titulo="Parâmetros da folha" descricao="O arredondamento do líquido, o sábado no DSR e a empresa que centraliza a apuração.">
          <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("parametros")} rotulo="Salvar parâmetros" somenteLeitura={ctx.somenteLeitura}>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Arredondar o líquido" htmlFor="arredondamento" dica="Completa o líquido até o múltiplo e desconta a diferença no mês seguinte.">
                <Select id="arredondamento" name="arredondamento" defaultValue={cfg.empresa.arredondamento ? String(cfg.empresa.arredondamento) : ""}>
                  <option value="">Não arredonda</option>
                  {PASSOS_DE_ARREDONDAMENTO.map((p) => (
                    <option key={p} value={String(p)}>
                      Múltiplo de R$ {p}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Empresa centralizadora" htmlFor="centralizadoraId" dica="A matriz (ou filial) do mesmo CNPJ raiz que concentra a apuração e a DCTFWeb desta.">
                <CampoDeEmpresa
                  id="centralizadoraId"
                  name="centralizadoraId"
                  opcoes={opcoesDeEmpresa(mesmaRaiz)}
                  defaultValue={cfg.parametros.centralizadoraId ?? ""}
                  vazioLabel="Não é centralizada"
                  placeholder="Não é centralizada"
                  lembrarRecentes={false}
                />
              </CampoForm>
            </div>
            <Checkbox
              id="sabadoDescanso"
              name="sabadoDescanso"
              defaultChecked={cfg.parametros.sabadoDescanso}
              label="Sábado conta como descanso no DSR (empresa que não trabalha no sábado)"
              helper="O sábado sai dos dias úteis (DSR sobre as horas extras e vale-transporte) e entra nos dias de descanso."
            />
            {centralizadas.length > 0 && (
              <Aviso tom="info">Esta empresa centraliza a apuração de: {centralizadas.join(", ")}. A competência daqui mostra a apuração consolidada para a DCTFWeb.</Aviso>
            )}
          </FormularioDoBloco>
        </SecaoDeConfiguracao>
        <SecaoDeConfiguracao titulo="Rotina automática" descricao="A competência mensal abre sozinha no dia escolhido e, se marcado, já calcula.">
          <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={escondidos("rotina")} rotulo="Salvar rotina" somenteLeitura={ctx.somenteLeitura}>
            <CamposDaRotina
              dia={gravada?.rotinaDia != null ? String(gravada.rotinaDia) : ""}
              calcular={gravada?.rotinaCalcular ?? false}
              ultima={gravada?.rotinaUltima ? gravada.rotinaUltima.split("-").reverse().join("/") : null}
            />
          </FormularioDoBloco>
        </SecaoDeConfiguracao>
        {/* Os perfis são do escritório (PER1): ficam aqui, recolhidos, até existir a
            tela de configuração do DP nas Configurações. */}
        <BlocoRecolhivel titulo="Perfis de empresa do escritório" resumo={perfis.length === 0 ? "Nenhum perfil" : perfis.length === 1 ? "1 perfil" : `${perfis.length} perfis`}>
          {perfis.length === 0 ? (
            <VazioDeSecao>Nenhum perfil guardado. Use &quot;Guardar como perfil&quot; no ⋯ do alto da aba.</VazioDeSecao>
          ) : (
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Perfil</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {perfis.map((p) => (
                    <tr key={p.id} className="border-b border-border-soft">
                      <td className="font-medium">{p.nome}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {!ctx.somenteLeitura && (
                          <span className="inline-flex items-center gap-1.5">
                            <Button href={aqui({ janela: "renomear-perfil", perfil: p.id })} scroll={false} variant="secondary" size="xs">
                              Renomear
                            </Button>
                            <MenuDaLinha
                              acao={excluirPerfilDeEmpresaAction}
                              campos={{ perfilId: p.id }}
                              titulo="Excluir o perfil?"
                              texto={`O perfil "${p.nome}" sai da lista. As empresas que o usaram continuam com os parâmetros.`}
                            />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          )}
        </BlocoRecolhivel>
      </BlocosDeConfiguracao>

      {!ctx.somenteLeitura && janela === "aplicar-perfil" && (
        <JanelaDaConfiguracao titulo="Aplicar perfil" acao={perfis.length > 0 ? aplicarPerfilDeEmpresaAction : undefined} rotulo="Aplicar nesta empresa" fecharHref={aqui()} largura="max-w-md">
          <input type="hidden" name="companyId" value={ctx.empresaId} />
          {perfis.length > 0 ? (
            <>
              <p className="text-helper text-fg-muted">Os parâmetros da folha desta empresa passam a ser os do perfil: convenção, encargos, adiantamento, pagamento, arredondamento, DSR e desoneração. Não muda a conta pagadora, a SST nem a centralização.</p>
              <CampoForm label="Perfil" htmlFor="perfil-id">
                <Select id="perfil-id" name="perfilId" defaultValue={perfis[0].id}>
                  {perfis.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            </>
          ) : (
            <VazioDeSecao>Nenhum perfil guardado. Guarde os parâmetros de uma empresa como perfil para aplicar em outras.</VazioDeSecao>
          )}
        </JanelaDaConfiguracao>
      )}
      {!ctx.somenteLeitura && janela === "guardar-perfil" && (
        <JanelaDaConfiguracao titulo="Guardar como perfil" acao={salvarPerfilDeEmpresaAction} rotulo="Guardar perfil" fecharHref={aqui()} largura="max-w-md">
          <input type="hidden" name="companyId" value={ctx.empresaId} />
          <CampoForm label="Nome do perfil" htmlFor="perfil-nome" dica="Com o nome de um perfil que já existe, ele é atualizado com os parâmetros desta empresa.">
            <Input id="perfil-nome" name="nome" maxLength={80} placeholder="Comércio de Exemplópolis" required />
          </CampoForm>
        </JanelaDaConfiguracao>
      )}
      {!ctx.somenteLeitura && janela === "renomear-perfil" && perfilAberto && (
        <JanelaDaConfiguracao titulo="Renomear o perfil" acao={renomearPerfilDeEmpresaAction} rotulo="Salvar nome" fecharHref={aqui()} largura="max-w-md">
          <input type="hidden" name="perfilId" value={perfilAberto.id} />
          <CampoForm label="Nome do perfil" htmlFor="perfil-novo-nome">
            <Input id="perfil-novo-nome" name="nome" maxLength={80} defaultValue={perfilAberto.nome} required />
          </CampoForm>
        </JanelaDaConfiguracao>
      )}
    </>
  );
}
