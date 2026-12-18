"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileSearch, Info } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { useConfirm } from "@/components/ui/useConfirm";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { formatInstantDateTime } from "@/lib/format";
import { apurar, pct, reais, type EntradaDaApuracao } from "@/lib/apuracao-irpj-csll/calculo";
import {
  ALIQUOTAS_DA_CSLL,
  ALIQUOTA_DA_CSLL_PADRAO,
  ATIVIDADE,
  ATIVIDADES,
  ROTA_DA_APURACAO,
  ROTULO_DO_ENQUADRAMENTO,
  ROTULO_DO_REGIME,
  TRIMESTRES,
  acrescimoVigente,
  inicioDoTrimestre,
  rotuloDoPeriodo,
  type Atividade,
  type EnquadramentoDoReal,
  type Regime,
  type Trimestre,
} from "@/lib/apuracao-irpj-csll/parametros";
import type { DadosDoTrimestre } from "@/lib/apuracao-irpj-csll/servidor";
import { carregarTrimestre, salvarApuracaoIrpjCsll } from "@/app/(app)/apuracao-irpj-csll/actions";
import { MemoriaDaApuracao } from "./MemoriaDaApuracao";

type Campos = {
  regime: Regime;
  meses: string;
  aliquotaCsll: string;
  quotas: string;
  receitas: Record<Atividade, string>;
  financeiras: string;
  ganhosDeCapital: string;
  demais: string;
  irrf: string;
  csllRetida: string;
  lc224Aplicar: boolean;
  receitaAnterior: string;
  excedenteJa: string;
  enquadramento: EnquadramentoDoReal;
  lucroAntes: string;
  irpjAdicoes: string;
  irpjExclusoes: string;
  prejuizoAnterior: string;
  csllAdicoes: string;
  csllExclusoes: string;
  baseNegativaAnterior: string;
};

const vazio = (): Record<Atividade, string> => Object.fromEntries(ATIVIDADES.map((a) => [a, ""])) as Record<Atividade, string>;

const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Centavos como a pessoa digitaria: "1.234,56"; zero fica vazio. */
function texto(c: number | null | undefined): string {
  if (!c) return "";
  return DUAS_CASAS.format(c / 100);
}

const c = (t: string) => centavosDeTexto(t) ?? 0;
/** O lucro aceita sinal: "-1.000,00" é prejuízo. */
const comSinal = (t: string) => (t.trim().startsWith("-") ? -c(t.trim().slice(1)) : c(t));

function camposIniciais(dados: DadosDoTrimestre | null): Campos {
  const base: Campos = {
    regime: dados?.empresa.regimeSugerido ?? "PRESUMIDO",
    meses: "3",
    aliquotaCsll: String(ALIQUOTA_DA_CSLL_PADRAO),
    quotas: "1",
    receitas: vazio(),
    financeiras: "",
    ganhosDeCapital: "",
    demais: "",
    irrf: "",
    csllRetida: "",
    lc224Aplicar: true,
    receitaAnterior: texto(dados?.anteriores.receita),
    excedenteJa: texto(dados?.anteriores.excedente),
    enquadramento: "OBRIGADA",
    lucroAntes: "",
    irpjAdicoes: "",
    irpjExclusoes: "",
    prejuizoAnterior: texto(dados?.saldosDoReal?.prejuizo),
    csllAdicoes: "",
    csllExclusoes: "",
    baseNegativaAnterior: texto(dados?.saldosDoReal?.baseNegativa),
  };
  const e = dados?.salva?.entrada;
  if (e) {
    const comum = { ...base, regime: e.regime, meses: String(e.meses), aliquotaCsll: String(e.aliquotaCsll), quotas: String(e.quotas), irrf: texto(e.retencoes.irrf), csllRetida: texto(e.retencoes.csll) };
    if (e.regime === "PRESUMIDO") {
      const receitas = vazio();
      for (const r of e.receitas) receitas[r.atividade] = texto(r.centavos);
      return {
        ...comum,
        receitas,
        financeiras: texto(e.outras.financeiras),
        ganhosDeCapital: texto(e.outras.ganhosDeCapital),
        demais: texto(e.outras.demais),
        lc224Aplicar: e.lc224.aplicar,
        receitaAnterior: texto(e.lc224.receitaAnteriorNoAno),
        excedenteJa: texto(e.lc224.excedenteJaConsiderado),
      };
    }
    return {
      ...comum,
      enquadramento: e.enquadramento,
      lucroAntes: e.lucroAntes < 0 ? `-${texto(-e.lucroAntes)}` : texto(e.lucroAntes),
      irpjAdicoes: texto(e.irpj.adicoes),
      irpjExclusoes: texto(e.irpj.exclusoes),
      prejuizoAnterior: texto(e.irpj.prejuizoAnterior),
      csllAdicoes: texto(e.csll.adicoes),
      csllExclusoes: texto(e.csll.exclusoes),
      baseNegativaAnterior: texto(e.csll.baseNegativaAnterior),
    };
  }
  if (dados?.sugestao) {
    const receitas = vazio();
    for (const r of dados.sugestao.receitas) receitas[r.atividade] = texto(r.centavos);
    return { ...base, receitas, irrf: texto(dados.sugestao.retencoes.irrf), csllRetida: texto(dados.sugestao.retencoes.csll) };
  }
  return base;
}

function entradaDosCampos(f: Campos, ano: number, trimestre: Trimestre): EntradaDaApuracao {
  const comum = {
    ano,
    trimestre,
    meses: Number(f.meses),
    aliquotaCsll: Number(f.aliquotaCsll),
    quotas: Number(f.quotas),
    retencoes: { irrf: c(f.irrf), csll: c(f.csllRetida) },
  };
  if (f.regime === "PRESUMIDO") {
    return {
      ...comum,
      regime: "PRESUMIDO",
      receitas: ATIVIDADES.map((a) => ({ atividade: a, centavos: c(f.receitas[a]) })).filter((r) => r.centavos > 0),
      outras: { financeiras: c(f.financeiras), ganhosDeCapital: c(f.ganhosDeCapital), demais: c(f.demais) },
      lc224: { aplicar: f.lc224Aplicar, receitaAnteriorNoAno: c(f.receitaAnterior), excedenteJaConsiderado: c(f.excedenteJa) },
    };
  }
  return {
    ...comum,
    regime: "REAL",
    enquadramento: f.enquadramento,
    lucroAntes: comSinal(f.lucroAntes),
    irpj: { adicoes: c(f.irpjAdicoes), exclusoes: c(f.irpjExclusoes), prejuizoAnterior: c(f.prejuizoAnterior) },
    csll: { adicoes: c(f.csllAdicoes), exclusoes: c(f.csllExclusoes), baseNegativaAnterior: c(f.baseNegativaAnterior) },
  };
}

function CampoEmReais({ id, rotulo, valor, mudar, helper, sinal = false }: { id: string; rotulo: string; valor: string; mudar: (v: string) => void; helper?: string; sinal?: boolean }) {
  return (
    <CampoForm label={rotulo} htmlFor={id} helper={helper}>
      <Input id={id} prefix="R$" inputMode={sinal ? "text" : "decimal"} placeholder="0,00" value={valor} onChange={(e) => mudar(e.target.value)} />
    </CampoForm>
  );
}

/**
 * A apuração de IRPJ e CSLL de uma empresa num trimestre (18/12/2026,
 * FUN-900). Escolhidos a empresa e o período, a tela busca a receita sugerida
 * pelo acervo e a apuração já salva; o resultado é recalculado a cada campo e
 * o servidor refaz a conta ao gravar.
 */
export function FormularioDaApuracao({
  empresas,
  podeGravar,
  inicial,
}: {
  empresas: Opcao[];
  podeGravar: boolean;
  inicial: { companyId: string; ano: number; trimestre: Trimestre; dados: DadosDoTrimestre | null };
}) {
  const router = useRouter();
  const { dialog, requestConfirm } = useConfirm();
  const [companyId, setCompanyId] = useState(inicial.companyId);
  const [ano, setAno] = useState(inicial.ano);
  const [trimestre, setTrimestre] = useState<Trimestre>(inicial.trimestre);
  const [dados, setDados] = useState<DadosDoTrimestre | null>(inicial.dados);
  const [f, setF] = useState<Campos>(() => camposIniciais(inicial.dados));
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, iniciarCarga] = useTransition();
  const [gravando, iniciarGravacao] = useTransition();

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, i) => anoAtual - 4 + i).reverse();

  // Troca de empresa ou de período: busca de novo a sugestão e a apuração salva.
  const [chaveCarregada, setChaveCarregada] = useState(inicial.dados ? `${inicial.companyId}|${inicial.ano}|${inicial.trimestre}` : "");
  useEffect(() => {
    const chave = `${companyId}|${ano}|${trimestre}`;
    if (!companyId || chave === chaveCarregada) return;
    iniciarCarga(async () => {
      const r = await carregarTrimestre(companyId, ano, trimestre);
      setChaveCarregada(chave);
      if ("error" in r) {
        setErro(r.error);
        setDados(null);
        return;
      }
      setErro(null);
      setDados(r.dados);
      setF(camposIniciais(r.dados));
    });
  }, [companyId, ano, trimestre, chaveCarregada]);

  const mudar = <K extends keyof Campos>(k: K, v: Campos[K]) => setF((x) => ({ ...x, [k]: v }));
  const entrada = useMemo(() => entradaDosCampos(f, ano, trimestre), [f, ano, trimestre]);
  const resultado = useMemo(() => apurar(entrada), [entrada]);
  const inicio = inicioDoTrimestre(ano, trimestre);
  const lc224Vigente = !!(acrescimoVigente("IRPJ", inicio) || acrescimoVigente("CSLL", inicio));
  const pronto = !!dados && !carregando;

  async function enviar(): Promise<{ error: string } | void> {
    const r = await salvarApuracaoIrpjCsll(companyId, entrada);
    if ("error" in r) return { error: r.error };
    router.push(`${ROTA_DA_APURACAO}/${r.id}`);
  }

  function gravar() {
    if (!dados) return;
    setErro(null);
    if (dados.salva) {
      requestConfirm(
        {
          title: "Substituir a apuração salva?",
          description: `O ${rotuloDoPeriodo(ano, trimestre)} já foi apurado${dados.salva.apuradoPorNome ? ` por ${dados.salva.apuradoPorNome}` : ""} em ${formatInstantDateTime(dados.salva.updatedAt)}. A nova apuração fica no lugar, e a anterior continua registrada na auditoria.`,
          confirmLabel: "Substituir",
        },
        enviar,
      );
      return;
    }
    iniciarGravacao(async () => {
      const r = await enviar();
      if (r) setErro(r.error);
    });
  }

  const sugestao = dados?.sugestao;

  return (
    <div className="flex flex-col gap-4">
      <SecaoDaTela titulo="Empresa e período">
        <FieldGrid columns="sm:grid-cols-2 xl:grid-cols-4">
          <CampoForm label="Empresa" htmlFor="apuracao-empresa" required>
            <CampoDeEmpresa id="apuracao-empresa" opcoes={empresas} value={companyId} onChange={(v) => setCompanyId(v)} required />
          </CampoForm>
          <CampoForm label="Ano" htmlFor="apuracao-ano">
            <Select id="apuracao-ano" value={String(ano)} onChange={(e) => setAno(Number(e.target.value))}>
              {anos.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Trimestre" htmlFor="apuracao-trimestre">
            <Select id="apuracao-trimestre" value={String(trimestre)} onChange={(e) => setTrimestre(Number(e.target.value) as Trimestre)}>
              {TRIMESTRES.map((t) => (
                <option key={t} value={t}>
                  {t}º trimestre
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm
            label="Regime"
            htmlFor="apuracao-regime"
            helper={dados?.empresa.regimeSugerido ? "Veio do cadastro da empresa." : dados ? "O cadastro da empresa não diz: confira." : undefined}
          >
            <Select id="apuracao-regime" value={f.regime} onChange={(e) => mudar("regime", e.target.value as Regime)} disabled={!pronto}>
              {(["PRESUMIDO", "REAL"] as const).map((r) => (
                <option key={r} value={r}>
                  {ROTULO_DO_REGIME[r]}
                </option>
              ))}
            </Select>
          </CampoForm>
        </FieldGrid>
        {!companyId && <Aviso tom="neutro" icone={<Info size={16} aria-hidden />}>Escolha a empresa para trazer a receita do acervo fiscal e a apuração já salva.</Aviso>}
        {carregando && <Aviso tom="neutro">Buscando a receita do trimestre…</Aviso>}
        {dados?.salva && !carregando && (
          <Aviso tom="info" icone={<Info size={16} aria-hidden />}>
            Este trimestre já foi apurado{dados.salva.apuradoPorNome ? ` por ${dados.salva.apuradoPorNome}` : ""} em {formatInstantDateTime(dados.salva.updatedAt)}. Os campos vieram da apuração salva; gravar de novo a substitui.
          </Aviso>
        )}
      </SecaoDaTela>

      {pronto && f.regime === "PRESUMIDO" && (
        <>
          <SecaoDaTela
            titulo="Receita bruta do trimestre por atividade"
            descricao="A atividade escolhe o percentual de presunção. Informe a receita já sem as vendas canceladas e as devoluções."
          >
            {sugestao && !dados.salva && (
              <Aviso tom="info" icone={<FileSearch size={16} aria-hidden />}>
                {sugestao.consideradas > 0
                  ? `Preenchido com as ${sugestao.consideradas} notas emitidas no trimestre que estão no acervo fiscal (NFS-e em serviços, NF-e e NFC-e em comércio). Confira a atividade de cada receita.`
                  : "Nenhuma nota emitida no trimestre no acervo fiscal. Informe a receita à mão."}
                {sugestao.foraDaReceita > 0 && ` ${sugestao.foraDaReceita} ficaram de fora (canceladas, remessas, devoluções e ajustes).`}
                {sugestao.semValor > 0 && ` ${sugestao.semValor} vieram sem valor e não entraram.`}
                {sugestao.semCfop > 0 && ` ${sugestao.semCfop} NF-e sem CFOP lido entraram como venda.`}
                {dados.sugestaoLimitada && " O trimestre tem mais notas que o limite da leitura: a soma está incompleta."}
              </Aviso>
            )}
            {!sugestao && !dados.salva && (
              <Aviso tom="neutro" icone={<Info size={16} aria-hidden />}>
                A empresa está sem CNPJ no cadastro, então o acervo fiscal não foi lido. Informe a receita à mão.
              </Aviso>
            )}
            <FieldGrid columns="sm:grid-cols-2 xl:grid-cols-3">
              {ATIVIDADES.map((a) => (
                <CampoEmReais
                  key={a}
                  id={`receita-${a}`}
                  rotulo={ATIVIDADE[a].rotulo}
                  helper={`IRPJ ${pct(ATIVIDADE[a].irpj)} · CSLL ${pct(ATIVIDADE[a].csll)}`}
                  valor={f.receitas[a]}
                  mudar={(v) => mudar("receitas", { ...f.receitas, [a]: v })}
                />
              ))}
            </FieldGrid>
          </SecaoDaTela>

          <SecaoDaTela titulo="Outras receitas" descricao="Somadas por inteiro à base do IRPJ e da CSLL, sem presunção.">
            <FieldGrid columns="sm:grid-cols-3">
              <CampoEmReais id="outras-financeiras" rotulo="Receitas financeiras" valor={f.financeiras} mudar={(v) => mudar("financeiras", v)} />
              <CampoEmReais id="outras-ganhos" rotulo="Ganhos de capital" valor={f.ganhosDeCapital} mudar={(v) => mudar("ganhosDeCapital", v)} />
              <CampoEmReais id="outras-demais" rotulo="Demais receitas" valor={f.demais} mudar={(v) => mudar("demais", v)} />
            </FieldGrid>
          </SecaoDaTela>

          {lc224Vigente && (
            <SecaoDaTela
              titulo="Acréscimo da LC 224/2025"
              descricao="A parcela da receita bruta que passa de R$ 5 milhões no ano tem o percentual de presunção aumentado. O limite é proporcional: R$ 1,25 milhão por trimestre corrido."
            >
              <Switch
                id="lc224-aplicar"
                checked={f.lc224Aplicar}
                onCheckedChange={(v) => mudar("lc224Aplicar", v)}
                rotulo="Aplicar o acréscimo (desligue só nas exceções do art. 4º, § 8º)"
              />
              <FieldGrid columns="sm:grid-cols-2">
                <CampoEmReais
                  id="lc224-anterior"
                  rotulo="Receita bruta dos trimestres anteriores do ano"
                  helper={dados.anteriores.trimestres.length > 0 ? `Somada das apurações salvas: ${dados.anteriores.trimestres.map((t) => `${t}º`).join(", ")} trimestre.` : "Sem apuração salva antes deste trimestre: informe se houver."}
                  valor={f.receitaAnterior}
                  mudar={(v) => mudar("receitaAnterior", v)}
                />
                <CampoEmReais
                  id="lc224-excedente"
                  rotulo="Excedente que já levou o acréscimo"
                  helper="O que os trimestres anteriores já tributaram acima do limite."
                  valor={f.excedenteJa}
                  mudar={(v) => mudar("excedenteJa", v)}
                />
              </FieldGrid>
            </SecaoDaTela>
          )}
        </>
      )}

      {pronto && f.regime === "REAL" && (
        <SecaoDaTela
          titulo="Lucro e ajustes do trimestre"
          descricao="O lucro vem do balancete do trimestre, antes do IRPJ e da CSLL. Para prejuízo, digite o valor com o sinal de menos."
        >
          <FieldGrid columns="sm:grid-cols-2">
            <CampoEmReais id="real-lucro" rotulo="Lucro ou prejuízo antes do IRPJ e da CSLL" valor={f.lucroAntes} mudar={(v) => mudar("lucroAntes", v)} sinal />
            <CampoForm label="Enquadramento" htmlFor="real-enquadramento" helper="Escolhe o código do DARF.">
              <Select id="real-enquadramento" value={f.enquadramento} onChange={(e) => mudar("enquadramento", e.target.value as EnquadramentoDoReal)}>
                {(Object.keys(ROTULO_DO_ENQUADRAMENTO) as EnquadramentoDoReal[]).map((k) => (
                  <option key={k} value={k}>
                    {ROTULO_DO_ENQUADRAMENTO[k]}
                  </option>
                ))}
              </Select>
            </CampoForm>
          </FieldGrid>
          <FieldGrid columns="sm:grid-cols-3">
            <CampoEmReais id="real-irpj-adicoes" rotulo="Adições (IRPJ)" valor={f.irpjAdicoes} mudar={(v) => mudar("irpjAdicoes", v)} />
            <CampoEmReais id="real-irpj-exclusoes" rotulo="Exclusões (IRPJ)" valor={f.irpjExclusoes} mudar={(v) => mudar("irpjExclusoes", v)} />
            <CampoEmReais
              id="real-prejuizo"
              rotulo="Prejuízo fiscal a compensar"
              helper={dados.saldosDoReal ? `Veio do ${dados.saldosDoReal.trimestre}º trimestre salvo.` : "Saldo do Lalur, parte B."}
              valor={f.prejuizoAnterior}
              mudar={(v) => mudar("prejuizoAnterior", v)}
            />
            <CampoEmReais id="real-csll-adicoes" rotulo="Adições (CSLL)" valor={f.csllAdicoes} mudar={(v) => mudar("csllAdicoes", v)} />
            <CampoEmReais id="real-csll-exclusoes" rotulo="Exclusões (CSLL)" valor={f.csllExclusoes} mudar={(v) => mudar("csllExclusoes", v)} />
            <CampoEmReais
              id="real-base-negativa"
              rotulo="Base negativa da CSLL a compensar"
              helper={dados.saldosDoReal ? `Veio do ${dados.saldosDoReal.trimestre}º trimestre salvo.` : "Saldo do Lacs, parte B."}
              valor={f.baseNegativaAnterior}
              mudar={(v) => mudar("baseNegativaAnterior", v)}
            />
          </FieldGrid>
        </SecaoDaTela>
      )}

      {pronto && (
        <SecaoDaTela titulo="Retenções e pagamento">
          <FieldGrid columns="sm:grid-cols-2 xl:grid-cols-5">
            <CampoEmReais id="ret-irrf" rotulo="IRRF retido" helper={sugestao && f.regime === "PRESUMIDO" ? "Das NFS-e que declaram." : undefined} valor={f.irrf} mudar={(v) => mudar("irrf", v)} />
            <CampoEmReais id="ret-csll" rotulo="CSLL retida" valor={f.csllRetida} mudar={(v) => mudar("csllRetida", v)} />
            <CampoForm label="Alíquota da CSLL" htmlFor="aliquota-csll">
              <Select id="aliquota-csll" value={f.aliquotaCsll} onChange={(e) => mudar("aliquotaCsll", e.target.value)}>
                {ALIQUOTAS_DA_CSLL.map((a) => (
                  <option key={a.pontos} value={a.pontos}>
                    {a.rotulo}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Meses do período" htmlFor="meses" helper="Menos de 3 só no início ou no fim da empresa.">
              <Select id="meses" value={f.meses} onChange={(e) => mudar("meses", e.target.value)}>
                <option value="3">3 meses</option>
                <option value="2">2 meses</option>
                <option value="1">1 mês</option>
              </Select>
            </CampoForm>
            <CampoForm label="Pagamento" htmlFor="quotas">
              <Select id="quotas" value={f.quotas} onChange={(e) => mudar("quotas", e.target.value)}>
                <option value="1">Quota única</option>
                <option value="2">Em 2 quotas</option>
                <option value="3">Em 3 quotas</option>
              </Select>
            </CampoForm>
          </FieldGrid>
        </SecaoDaTela>
      )}

      {pronto && (
        <>
          <h2 className="text-section font-semibold text-fg">Resultado de {rotuloDoPeriodo(ano, trimestre)}</h2>
          <MemoriaDaApuracao resultado={resultado} />
        </>
      )}

      <FormFooter
        pending={gravando}
        submitLabel={dados?.salva ? "Gravar e substituir" : "Gravar apuração"}
        pendingLabel="Gravando…"
        cancelHref={ROTA_DA_APURACAO}
        onSubmit={gravar}
        submitDisabled={!pronto || !podeGravar}
        erro={erro}
        nota={!podeGravar ? "Você só pode ver: gravar pede o acesso de agir no módulo." : `Total a pagar: ${reais(resultado.irpj.devido + resultado.csll.devido)}`}
        fixo
      />
      {dialog}
    </div>
  );
}
