import { getPrisma } from "@/lib/prisma";
import { contribuicaoPatronal, faixasGravadas, vencimentoPatronal } from "@/lib/dp2/grcsu";
import { REGRAS_MOVEIS, dataNoAno, ehRegraMovel, feriadosDaEmpresa } from "@/lib/dp2/feriados";
import { FERIADOS_DO_BRASIL } from "@/lib/dp2/feriadosDoBrasil";
import { brl } from "@/lib/dp2/tela";
import { SecaoDeConfiguracao, BlocosDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { Select } from "@/components/ui/Select";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { FormularioDeDownload } from "@/components/dp2/FormularioDeDownload";
import { Secao } from "@/components/dp2/Secao";
import { salvarBlocoDaConfiguracaoAction } from "../acoes/configuracao";
import { CamposSindicais } from "./campos";
import { FormularioDoBloco, JanelaDaConfiguracao, MenuDeLinks } from "./pecas";
import { enderecoDaConfiguracao, type ContextoDaAba } from "./endereco";

const fmt = (v: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
const br = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Aba Sindical e feriados (CFG1).
 *
 * - A contribuição sindical num bloco só (SIN1): o sindicato patronal, o
 *   capital, o "Recolhe a patronal" (linha de ajuste) e o valor calculado
 *   juntos; a GRCSU patronal e a avulsa no "⋯" do bloco, a avulsa pelo
 *   formulário de download, que mostra a recusa na própria janela.
 * - Os feriados estaduais e municipais moram em Configurações › Feriados, aba
 *   Locais (FER-L1, X2): aqui só os que valem para a empresa, em leitura.
 */
export async function AbaSindical({ ctx, janela, ano: anoPedido }: { ctx: ContextoDaAba; janela: string | undefined; ano: string | undefined }) {
  const prisma = getPrisma();
  const [sindicatos, cfg, ficha] = await Promise.all([
    prisma.dp2SindicatoPatronal.findMany({ where: { tenantId: ctx.tenantId }, orderBy: { nome: "asc" } }),
    prisma.dp2EmpresaConfig.findFirst({ where: { tenantId: ctx.tenantId, companyId: ctx.empresaId }, select: { sindicatoPatronalId: true, recolhePatronal: true, capitalSindical: true } }),
    prisma.company.findFirst({ where: { id: ctx.empresaId, tenantId: ctx.tenantId }, select: { capitalSocial: true, stateCode: true, city: true, codMunicipioIbge: true } }),
  ]);
  const sindicato = sindicatos.find((x) => x.id === cfg?.sindicatoPatronalId) ?? null;
  const capitalDaFicha = ficha?.capitalSocial != null ? Number(ficha.capitalSocial) : null;
  const capital = cfg?.capitalSindical != null ? Number(cfg.capitalSindical) : capitalDaFicha;
  const patronal = sindicato && capital ? contribuicaoPatronal(capital, faixasGravadas(sindicato.faixas), sindicato.minimo !== null ? Number(sindicato.minimo) : null) : null;
  const hoje = new Date().toISOString().slice(0, 10);
  const anoAtual = Number(hoje.slice(0, 4));
  const aqui = (campos: Record<string, string | undefined> = {}) => enderecoDaConfiguracao(ctx.empresaDoEndereco, { aba: "sindical", ano: anoPedido, ...campos });

  // Os feriados da empresa no ano: os da base do Connect e os cadastrados para a UF e o município dela.
  const n = Number(anoPedido);
  const ano = Number.isInteger(n) && Math.abs(n - anoAtual) <= 5 ? n : anoAtual;
  const local = { uf: ficha?.stateCode?.toUpperCase() ?? null, cidade: ficha?.city ?? null, ibge: ficha?.codMunicipioIbge ?? null };
  const localDaEmpresa = local.uf ? `${local.cidade ? `${local.cidade}/` : ""}${local.uf}${local.ibge ? "" : " (sem o código IBGE do município)"}` : "sem UF no cadastro";
  const cadastrados = local.uf ? await prisma.dp2Feriado.findMany({ where: { tenantId: ctx.tenantId, uf: local.uf } }) : [];
  const feriados = feriadosDaEmpresa(
    [
      ...cadastrados.map((f) => ({
        id: f.id as string | undefined,
        nome: f.nome,
        uf: f.uf,
        codMunicipioIbge: f.codMunicipioIbge,
        municipio: f.municipio,
        data: f.data ? f.data.toISOString().slice(0, 10) : null,
        fixo: f.fixo,
        regra: ehRegraMovel(f.regra) ? f.regra : null,
        lei: "",
      })),
      ...FERIADOS_DO_BRASIL.map((f) => ({ ...f, id: undefined as string | undefined, municipio: f.municipio ?? null })),
    ],
    { uf: local.uf, codMunicipioIbge: local.ibge, cidade: local.cidade }
  )
    .map((f) => ({ ...f, dataNoAno: dataNoAno(f, ano) }))
    .filter((f): f is typeof f & { dataNoAno: string } => f.dataNoAno !== null)
    .sort((a, b) => a.dataNoAno.localeCompare(b.dataNoAno));
  const linkDosLocais = `/admin/feriados?aba=locais${local.uf ? `&uf=${local.uf}` : ""}`;

  const itensDoMenu = [
    ...(patronal ? [anoAtual, anoAtual + 1].map((a) => ({ rotulo: `GRCSU patronal ${a} (PDF)`, href: `/api/dp2/grcsu?empresa=${ctx.empresaId}&tipo=PATRONAL&ano=${a}`, download: true })) : []),
    { rotulo: "GRCSU avulsa…", href: aqui({ janela: "grcsu-avulsa" }), descricao: "Patronal ou dos empregados, com o valor informado" },
  ];

  return (
    <BlocosDeConfiguracao>
      <SecaoDeConfiguracao
        titulo="Contribuição sindical"
        descricao="A patronal de janeiro, pela tabela do sindicato patronal sobre o capital, e a guia GRCSU. A dos empregados sai na competência do mês do desconto. O boleto com código de barras é emitido no site da Caixa com os dados do PDF."
        acao={<MenuDeLinks rotulo="Guias da contribuição sindical" itens={itensDoMenu} />}
      >
        <FormularioDoBloco acao={salvarBlocoDaConfiguracaoAction} escondidos={{ companyId: ctx.empresaId, bloco: "sindical" }} rotulo="Salvar contribuição" somenteLeitura={ctx.somenteLeitura}>
          <CamposSindicais
            sindicatos={sindicatos.map((x) => ({ id: x.id, nome: x.nome }))}
            sindicatoId={cfg?.sindicatoPatronalId ?? ""}
            capital={cfg?.capitalSindical != null ? fmt(Number(cfg.capitalSindical)) : ""}
            capitalDaFicha={capitalDaFicha != null ? fmt(capitalDaFicha) : null}
            recolhe={cfg?.recolhePatronal ?? false}
          />
          {/* O valor calculado junto da causa (SIN1): pelo que está salvo. */}
          <div className="flex flex-col gap-1 rounded-lg bg-surface-2 px-4 py-3">
            <span className="text-label font-medium text-fg">Valor calculado</span>
            {!sindicato ? (
              <span className="text-helper text-fg-muted">Escolha e salve o sindicato patronal para calcular a contribuição.</span>
            ) : !capital ? (
              <span className="text-helper text-fg-muted">Sem capital social: informe o capital na ficha da empresa (Sócios) ou o capital para a contribuição.</span>
            ) : patronal ? (
              <>
                <span className="text-body text-fg">
                  <span className="font-semibold">{brl(patronal.valor)}</span> sobre o capital de {brl(capital)}, com vencimento em {br(vencimentoPatronal(anoAtual + 1))} para o exercício de {anoAtual + 1}.
                </span>
                <span className="text-helper text-fg-muted">{patronal.memoria}</span>
              </>
            ) : (
              <span className="text-helper text-fg-muted">A tabela do sindicato patronal está vazia: cadastre as faixas em DP › Convenções coletivas.</span>
            )}
          </div>
        </FormularioDoBloco>
      </SecaoDeConfiguracao>

      <Secao
        titulo="Feriados que valem aqui"
        contagem={feriados.length}
        apoio="Os estaduais e municipais somam aos nacionais nos dias úteis e de descanso do mês: o DSR sobre as horas extras, o vale-transporte e a contagem de dias. Cadastrar, importar e excluir é em Configurações › Feriados, aba Locais, por UF e município."
        detalhe={localDaEmpresa}
        acao={
          <div className="flex items-center gap-2">
            <FiltrosDaTela
              campos={[
                {
                  chave: "ano",
                  rotulo: "Ano",
                  vazioLabel: String(anoAtual),
                  sempreVisivel: true,
                  opcoes: [anoAtual - 1, anoAtual + 1].map((a) => ({ value: String(a), label: String(a) })),
                },
              ]}
            />
            <Button href={linkDosLocais} variant="secondary" size="sm">
              Feriados locais
            </Button>
          </div>
        }
        semRespiro={feriados.length > 0}
      >
        {!local.uf && <Aviso tom="atencao">Sem a UF no cadastro da empresa, os feriados locais não entram: atualize o endereço pelo CNPJ.</Aviso>}
        {feriados.length > 0 ? (
          <TabelaPadrao>
            <table className="w-full min-w-160">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Data em {ano}</th>
                  <th>Feriado</th>
                  <th>Abrangência</th>
                  <th>Origem</th>
                </tr>
              </thead>
              <tbody>
                {feriados.map((f) => (
                  <tr key={`${f.id ?? f.nome}-${f.dataNoAno}`} className="border-b border-border-soft">
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{br(f.dataNoAno)}</td>
                    <td>
                      {f.nome}
                      {f.regra && <span className="block text-helper text-fg-muted">Móvel ({REGRAS_MOVEIS[f.regra].nome.toLowerCase()})</span>}
                    </td>
                    <td>{f.codMunicipioIbge ? `Municipal${f.municipio ? ` · ${f.municipio}` : ""}` : `Estadual · ${f.uf}`}</td>
                    <td>{f.id ? "Cadastrado" : <span title={f.lei}>Base do Connect{f.lei ? ` · ${f.lei}` : ""}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        ) : (
          local.uf && <VazioDeSecao>Nenhum feriado estadual ou municipal para esta empresa em {ano}.</VazioDeSecao>
        )}
      </Secao>

      {janela === "grcsu-avulsa" && (
        <JanelaDaConfiguracao titulo="GRCSU avulsa" fecharHref={aqui()} largura="max-w-lg">
          <FormularioDeDownload action="/api/dp2/grcsu" className="flex flex-col gap-4">
            <input type="hidden" name="empresa" value={ctx.empresaId} />
            <input type="hidden" name="avulsa" value="1" />
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Guia" htmlFor="av-tipo">
                <Select id="av-tipo" name="tipo" defaultValue="PATRONAL">
                  <option value="PATRONAL">Patronal</option>
                  <option value="EMPREGADOS">Empregados</option>
                </Select>
              </CampoForm>
              <CampoForm label="Referência" htmlFor="av-ref">
                <Input id="av-ref" name="referencia" maxLength={60} placeholder={`Exercício de ${anoAtual}`} required />
              </CampoForm>
              <CampoForm label="Valor" htmlFor="av-valor">
                <CampoComMascara id="av-valor" name="valor" mascara="dinheiro" required />
              </CampoForm>
              <CampoForm label="Vencimento" htmlFor="av-venc">
                <CampoData id="av-venc" name="vencimento" required />
              </CampoForm>
            </div>
            <div className="flex justify-end">
              <Button type="submit">Gerar a GRCSU (PDF)</Button>
            </div>
          </FormularioDeDownload>
        </JanelaDaConfiguracao>
      )}
    </BlocosDeConfiguracao>
  );
}
