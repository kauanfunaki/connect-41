"use client";

import { useMemo, useState } from "react";
import { AlinhadoAoCampo, CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Checkbox } from "@/components/ui/Checkbox";
import { Textarea } from "@/components/ui/Textarea";
import { Button } from "@/components/ui/Button";
import { CampoHora } from "@/components/ui/CampoHora";
import { LinhaDeAjuste } from "@/components/ui/LinhaDeAjuste";
import { ValorComTrocar } from "@/components/ui/ValorComTrocar";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { EscolhaMultipla } from "@/components/shared/EscolhaMultipla";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { mascarar, soDigitos, type TipoDeMascara } from "@/lib/dp2/mascaras";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { NOMES_DOS_DIAS } from "@/lib/dp2/horarios";
import { AGENTES_QUE_PEDEM_DESCRICAO, lerAgentesComDescricao } from "@/lib/dp2/esocial/sst";
import {
  BANCOS_COMUNS,
  FPAS_COMUNS,
  NOMES_DA_CLASSIFICACAO,
  NOMES_DA_JORNADA,
  OCUPACOES_COMUNS,
  TABELA_24,
  agenteDoCodigo,
  cboComTraco,
  fpasDoCodigo,
  jornadaDoHorario,
  juntarAgentes,
  separarAgentes,
} from "@/lib/dp2/tabelasDaConfiguracao";

// Os campos da Configuração da empresa do DP que mudam enquanto se preenche
// (09/12/2026, MEL-1280): o FPAS que preenche os terceiros (CFGF1), as linhas
// de ajuste (CFGF2), os dias do horário com a jornada deduzida (HOR1), o tipo
// do cadastro em cartões (CAR1), os agentes nocivos por nome (SST2) e o médico
// do PCMSO escolhido da lista (SST1). Os formulários e as ações ficam nas abas.

const fmt = (v: number, casas = 2) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: 4 }).format(v);

/** O interruptor da linha de ajuste vai no formulário como "on" (ligado) ou vazio. */
const Interruptor = ({ name, ligado }: { name: string; ligado: boolean }) => <input type="hidden" name={name} value={ligado ? "on" : ""} />;

const LISTA_DE_AJUSTES = "divide-y divide-border rounded-lg border border-border";

/**
 * Os campos curtos dentro de uma linha de ajuste (15/12/2026, MEL-1349): quatro
 * colunas iguais, cada campo numa coluna (dia, percentual), e o que não é
 * campo (a caixa de marcar) nas colunas que sobram, na altura da caixa do
 * campo. O mesmo desenho na Rotina automática e no Adiantamento.
 */
const GRADE_DA_LINHA = "grid items-start gap-4 sm:grid-cols-4";

/**
 * Um código escolhido por nome numa lista (FPAS, banco, CBO), com o "digitar o
 * código" para o que não está nela. Começa digitando quando o valor gravado não
 * está na lista.
 */
function CodigoComLista({
  id,
  name,
  rotulo,
  dica,
  opcoes,
  valor,
  aoMudar,
  placeholder,
  maxLength,
  vazioLabel,
  required,
  mascara = "digitos",
  className = "",
}: {
  id: string;
  name: string;
  rotulo: string;
  dica?: string;
  opcoes: Opcao[];
  valor: string;
  aoMudar: (v: string) => void;
  placeholder: string;
  maxLength: number;
  vazioLabel?: string;
  required?: boolean;
  /** A máscara do código digitado (MEL-1349): só dígitos, ou o desenho do CBO. O estado guarda só os dígitos, como os valores da lista. */
  mascara?: TipoDeMascara;
  className?: string;
}) {
  const [digitando, setDigitando] = useState(valor !== "" && !opcoes.some((o) => o.value === valor));
  return (
    <CampoForm
      label={rotulo}
      htmlFor={id}
      dica={dica}
      className={className}
      acao={
        <Button type="button" variant="link" className="text-helper" onClick={() => setDigitando((d) => !d)}>
          {digitando ? "Escolher da lista" : "Digitar o código"}
        </Button>
      }
    >
      {digitando ? (
        <CampoComMascara
          id={id}
          name={name}
          mascara={mascara}
          maxDigitos={mascara === "digitos" ? maxLength : undefined}
          value={mascarar(mascara, valor, { maxDigitos: mascara === "digitos" ? maxLength : undefined })}
          onChange={(v) => aoMudar(soDigitos(v))}
          required={required}
        />
      ) : (
        <EscolhaComBusca id={id} name={name} opcoes={opcoes} value={valor} onChange={(v) => aoMudar(v)} placeholder={placeholder} vazioLabel={vazioLabel} required={required} />
      )}
    </CampoForm>
  );
}

// ─── Aba Folha ──────────────────────────────────────────────────────────────

export function CamposDosEncargos({
  convencoes,
  convencaoId,
  rat,
  fap,
  patronalNoDas,
  cprb,
  pisSobreFolha,
  cnae,
}: {
  convencoes: { id: string; nome: string }[];
  convencaoId: string;
  rat: string;
  fap: string;
  patronalNoDas: boolean;
  /** A alíquota gravada ("" = sem desoneração). */
  cprb: string;
  pisSobreFolha: boolean;
  /** O CNAE principal da ficha da empresa, para a dica do RAT. */
  cnae: string | null;
}) {
  const [cprbLigado, setCprbLigado] = useState(cprb !== "");
  const [aliquota, setAliquota] = useState(cprb);
  const [pis, setPis] = useState(pisSobreFolha);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CampoForm label="Convenção coletiva" htmlFor="convencaoId" className="sm:col-span-2" dica="As convenções ficam em DP › Convenções coletivas.">
          <Select id="convencaoId" name="convencaoId" defaultValue={convencaoId}>
            <option value="">Sem convenção (CLT)</option>
            {convencoes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm
          label="RAT (%)"
          htmlFor="ratAliquota"
          dica={`GILRAT: 1, 2 ou 3, pelo grau de risco da atividade (Anexo V do Decreto 3.048/1999).${cnae ? ` CNAE da ficha: ${cnae}.` : " A ficha da empresa está sem o CNAE."}`}
        >
          <CampoComMascara id="ratAliquota" name="ratAliquota" mascara="percentual" defaultValue={rat} />
        </CampoForm>
        <CampoForm label="FAP" htmlFor="fap" dica="Fator Acidentário de Prevenção, entre 0,5 e 2: multiplica o RAT.">
          <CampoComMascara id="fap" name="fap" mascara="decimal" casas={4} maxDigitos={1} defaultValue={fap} />
        </CampoForm>
      </div>
      <Checkbox id="patronalNoDas" name="patronalNoDas" defaultChecked={patronalNoDas} label="Simples Nacional com a contribuição patronal no DAS (anexos I, II, III e V)" />
      <Interruptor name="cprbLigado" ligado={cprbLigado} />
      <Interruptor name="pisSobreFolha" ligado={pis} />
      <div className={LISTA_DE_AJUSTES}>
        <LinhaDeAjuste
          titulo="Desoneração da folha (CPRB)"
          dica="Contribuição sobre a receita bruta no lugar da patronal sobre a folha, pela alíquota da atividade (Lei 12.546/2011)."
          ligado={cprbLigado}
          aoMudar={setCprbLigado}
          desligado="Sem desoneração: a patronal é sobre a folha."
        >
          <CampoForm label="Alíquota da CPRB" htmlFor="cprbAliquota" className="max-w-xs">
            <CampoComMascara id="cprbAliquota" name="cprbAliquota" mascara="percentual" value={aliquota} onChange={setAliquota} />
          </CampoForm>
        </LinhaDeAjuste>
        <LinhaDeAjuste
          titulo="PIS sobre a folha (1%)"
          dica="Das entidades sem fins lucrativos: entra na apuração da competência, com as compensações de PIS do mês."
          ligado={pis}
          aoMudar={setPis}
          desligado="Sem PIS sobre a folha."
        />
      </div>
    </>
  );
}

export function CamposDoEsocial({
  fpas,
  codTercs,
  terceiros,
  classTrib,
  classTribDoRegime,
  regime,
}: {
  fpas: string;
  codTercs: string;
  /** O percentual gravado, já formatado ("5,80"). */
  terceiros: string;
  /** A classificação gravada ("" = pelo regime). */
  classTrib: string;
  /** A que sai do regime da ficha (nula quando o regime não diz). */
  classTribDoRegime: string | null;
  regime: string | null;
}) {
  const [codigo, setCodigo] = useState(fpas);
  const doFpas = fpasDoCodigo(codigo);
  const opcoes = useMemo<Opcao[]>(() => FPAS_COMUNS.map((f) => ({ value: f.codigo, label: `${f.codigo} · ${f.atividade}`, busca: f.codigo })), []);
  const nomeDaClassificacao = (c: string) => `${c} · ${NOMES_DA_CLASSIFICACAO[c] ?? "Tabela 8"}`;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <CodigoComLista
        id="fpas"
        name="fpas"
        rotulo="FPAS"
        dica="O FPAS da atividade: ele define o código e o percentual de terceiros (salário-educação, Sistema S…)."
        opcoes={opcoes}
        valor={codigo}
        aoMudar={setCodigo}
        placeholder="Busque pela atividade ou pelo código"
        maxLength={3}
        vazioLabel="Sem FPAS"
        className="sm:col-span-2"
      />
      {/* O key refaz o campo quando o FPAS muda: o valor deduzido é outro. */}
      <ValorComTrocar
        key={`tercs-${doFpas?.codigo ?? "outro"}`}
        rotulo="Código de terceiros"
        name="codTercs"
        valor={doFpas?.codTercs ?? ""}
        origem={doFpas ? `do FPAS ${doFpas.codigo}` : undefined}
        trocadoDeInicio={!!doFpas && codTercs !== "" && codTercs !== doFpas.codTercs && codigo === fpas}
      >
        <CampoForm label="Código de terceiros" htmlFor="codTercs" dica="4 dígitos: a soma dos códigos das entidades (0115 no comércio).">
          <CampoComMascara id="codTercs" name="codTercs" mascara="digitos" maxDigitos={4} placeholder="0115" defaultValue={codTercs} />
        </CampoForm>
      </ValorComTrocar>
      <ValorComTrocar
        key={`terceiros-${doFpas?.codigo ?? "outro"}`}
        rotulo="Terceiros"
        name="terceirosAliquota"
        valor={doFpas ? fmt(doFpas.terceiros) : ""}
        texto={doFpas ? `${fmt(doFpas.terceiros)}%` : undefined}
        origem={doFpas ? `do FPAS ${doFpas.codigo}` : undefined}
        trocadoDeInicio={!!doFpas && terceiros !== "" && terceiros !== fmt(doFpas.terceiros) && codigo === fpas}
      >
        <CampoForm label="Terceiros (%)" htmlFor="terceirosAliquota" dica="Salário-educação, INCRA e Sistema S, pelo FPAS. O Simples não recolhe.">
          <CampoComMascara id="terceirosAliquota" name="terceirosAliquota" mascara="percentual" defaultValue={terceiros} />
        </CampoForm>
      </ValorComTrocar>
      {/* Pelo regime, o campo vai vazio e a classificação acompanha o regime da ficha. */}
      <ValorComTrocar
        rotulo="Classificação tributária"
        name="classTrib"
        valor=""
        vazio={classTribDoRegime ? nomeDaClassificacao(classTribDoRegime) : undefined}
        origem={classTribDoRegime ? `pelo regime${regime ? ` (${regime})` : ""}` : undefined}
        dica="Tabela 8 do eSocial. Simples com o anexo IV junto de outros anexos é a 03, com as receitas do mês na apuração."
        trocadoDeInicio={classTrib !== ""}
        className="sm:col-span-2"
      >
        <CampoForm label="Classificação tributária" htmlFor="classTrib" dica="2 dígitos da Tabela 8. Vazio: pelo regime da ficha.">
          <CampoComMascara id="classTrib" name="classTrib" mascara="digitos" maxDigitos={2} defaultValue={classTrib} />
        </CampoForm>
      </ValorComTrocar>
    </div>
  );
}

export function CamposDaRotina({ dia, calcular, ultima }: { dia: string; calcular: boolean; ultima: string | null }) {
  const [ligada, setLigada] = useState(dia !== "");
  const [valor, setValor] = useState(dia);
  return (
    <>
      <Interruptor name="rotinaLigada" ligado={ligada} />
      <div className={LISTA_DE_AJUSTES}>
        <LinhaDeAjuste
          titulo="Abrir a competência sozinha"
          dica="No dia do mês, a competência mensal abre sozinha (e calcula, se marcado). A competência fechada não é recalculada."
          ligado={ligada}
          aoMudar={setLigada}
          desligado="Sem rotina: a competência abre à mão."
        >
          <div className={GRADE_DA_LINHA}>
            <CampoForm label="Dia do mês" htmlFor="rotinaDia" dica="1 a 28, para existir em todo mês.">
              <CampoComMascara id="rotinaDia" name="rotinaDia" mascara="inteiro" maxDigitos={2} value={valor} onChange={setValor} />
            </CampoForm>
            {/* A caixa na altura da caixa do campo, não do rótulo: as duas na mesma linha. */}
            <AlinhadoAoCampo className="sm:col-span-3">
              <Checkbox id="rotinaCalcular" name="rotinaCalcular" defaultChecked={calcular} label="Calcular a competência também (com as rubricas fixas dos contratos)" />
            </AlinhadoAoCampo>
          </div>
          {ultima && <p className="mt-2 text-helper text-fg-muted">Última rotina: {ultima}.</p>}
        </LinhaDeAjuste>
      </div>
    </>
  );
}

// ─── Aba Pagamento ──────────────────────────────────────────────────────────

export function CamposDaContaPagadora({
  banco,
  agencia,
  agenciaDigito,
  conta,
  contaDigito,
  convenio,
}: {
  banco: string;
  agencia: string;
  agenciaDigito: string;
  conta: string;
  contaDigito: string;
  convenio: string;
}) {
  const [codigo, setCodigo] = useState(banco);
  const opcoes = useMemo<Opcao[]>(() => BANCOS_COMUNS.map((b) => ({ value: b.codigo, label: `${b.codigo} · ${b.nome}`, busca: b.codigo })), []);
  return (
    <div className="grid gap-4 grid-cols-4 sm:grid-cols-8">
      <CodigoComLista
        id="bancoCodigo"
        name="bancoCodigo"
        rotulo="Banco"
        opcoes={opcoes}
        valor={codigo}
        aoMudar={setCodigo}
        placeholder="Busque pelo nome ou pelo código"
        maxLength={3}
        vazioLabel="Sem conta pagadora"
        className="col-span-4 sm:col-span-8 lg:col-span-4"
      />
      <CampoForm label="Agência" htmlFor="agencia" className="col-span-3 sm:col-span-2">
        <CampoComMascara id="agencia" name="agencia" mascara="digitos" maxDigitos={10} defaultValue={agencia} />
      </CampoForm>
      <CampoForm label="Dígito" htmlFor="agenciaDigito" className="col-span-1">
        <Input id="agenciaDigito" name="agenciaDigito" maxLength={2} defaultValue={agenciaDigito} />
      </CampoForm>
      <CampoForm label="Conta" htmlFor="conta" className="col-span-3 sm:col-span-3">
        <CampoComMascara id="conta" name="conta" mascara="digitos" maxDigitos={20} defaultValue={conta} />
      </CampoForm>
      <CampoForm label="Dígito" htmlFor="contaDigito" className="col-span-1">
        <Input id="contaDigito" name="contaDigito" maxLength={2} defaultValue={contaDigito} />
      </CampoForm>
      <CampoForm label="Convênio de pagamentos" htmlFor="convenio" className="col-span-4" dica="O código que o banco dá à empresa para o pagamento por arquivo (CNAB 240).">
        <Input id="convenio" name="convenio" maxLength={20} defaultValue={convenio} />
      </CampoForm>
    </div>
  );
}

export function CamposDoAdiantamento({ percentual, dia }: { percentual: string; dia: string }) {
  const [ligado, setLigado] = useState(percentual !== "");
  const [p, setP] = useState(percentual);
  const [d, setD] = useState(dia);
  return (
    <>
      <Interruptor name="adiantamentoLigado" ligado={ligado} />
      <div className={LISTA_DE_AJUSTES}>
        <LinhaDeAjuste titulo="Adiantamento salarial" dica="O vale do meio do mês (40% é o comum), lançado na competência." ligado={ligado} aoMudar={setLigado} desligado="Sem adiantamento.">
          <div className={GRADE_DA_LINHA}>
            <CampoForm label="Percentual do salário" htmlFor="adiantamentoPercentual">
              <CampoComMascara id="adiantamentoPercentual" name="adiantamentoPercentual" mascara="percentual" maxDigitos={2} value={p} onChange={setP} />
            </CampoForm>
            <CampoForm label="Dia do pagamento" htmlFor="adiantamentoDia" dica="1 a 28.">
              <CampoComMascara id="adiantamentoDia" name="adiantamentoDia" mascara="inteiro" maxDigitos={2} value={d} onChange={setD} />
            </CampoForm>
          </div>
        </LinhaDeAjuste>
      </div>
    </>
  );
}

export function CamposDaDataDaFolha({ formas, forma, dia }: { formas: Record<string, string>; forma: string; dia: string }) {
  const [escolhida, setEscolhida] = useState(forma);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <CampoForm label="Pagamento da folha" htmlFor="pagamentoForma" className="sm:col-span-2" dica="A data padrão do S-1210: decide o mês do IRRF. Férias, rescisões e a folha partem dela.">
        <Select id="pagamentoForma" name="pagamentoForma" value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
          <option value="">Não definido</option>
          {Object.entries(formas).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </Select>
      </CampoForm>
      {escolhida === "DIA_FIXO" && (
        <CampoForm label="Dia" htmlFor="pagamentoDia">
          <CampoComMascara id="pagamentoDia" name="pagamentoDia" mascara="inteiro" maxDigitos={2} defaultValue={dia} />
        </CampoForm>
      )}
    </div>
  );
}

// ─── Aba Sindical e feriados ────────────────────────────────────────────────

export function CamposSindicais({
  sindicatos,
  sindicatoId,
  capital,
  capitalDaFicha,
  recolhe,
}: {
  sindicatos: { id: string; nome: string }[];
  sindicatoId: string;
  capital: string;
  capitalDaFicha: string | null;
  recolhe: boolean;
}) {
  const [recolhePatronal, setRecolhePatronal] = useState(recolhe);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="Sindicato patronal" htmlFor="sindicatoPatronalId" dica="Os sindicatos ficam em DP › Convenções coletivas, com a tabela da contribuição patronal.">
          <Select id="sindicatoPatronalId" name="sindicatoPatronalId" defaultValue={sindicatoId}>
            <option value="">Sem sindicato patronal</option>
            {sindicatos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm
          label="Capital para a contribuição"
          htmlFor="capitalSindical"
          dica="Em branco, o capital social da ficha da empresa. Filial em outra base: o capital atribuído a ela (CLT art. 581)."
        >
          <CampoComMascara id="capitalSindical" name="capitalSindical" mascara="dinheiro" defaultValue={capital} placeholder={capitalDaFicha ? `${capitalDaFicha} (da ficha)` : undefined} />
        </CampoForm>
      </div>
      <Interruptor name="recolhePatronal" ligado={recolhePatronal} />
      <div className={LISTA_DE_AJUSTES}>
        <LinhaDeAjuste
          titulo="Recolhe a contribuição patronal"
          dica="Desde a Lei 13.467/2017 só recolhe a empresa que opta (CLT art. 587), em janeiro, pela tabela do sindicato patronal sobre o capital."
          ligado={recolhePatronal}
          aoMudar={setRecolhePatronal}
          desligado="Não recolhe: a guia patronal sai só se pedir."
        />
      </div>
    </>
  );
}

// ─── Aba Cadastros ──────────────────────────────────────────────────────────

const LETRAS_DOS_DIAS = ["S", "T", "Q", "Q", "S", "S", "D"];

export function CamposDoHorario({
  horario,
}: {
  horario?: { nome: string; dias: string; entrada: string; saida: string; intervaloMinutos: number; tipoJornada: string };
}) {
  const [dias, setDias] = useState<string>(horario?.dias ?? "1111100");
  const [escala, setEscala] = useState(horario?.tipoJornada === "2");
  const deduzida = jornadaDoHorario(dias, escala);
  const gravadaDifere = !!horario && horario.tipoJornada !== jornadaDoHorario(horario.dias, horario.tipoJornada === "2");
  const alternar = (i: number) => setDias((d) => d.split("").map((c, k) => (k === i ? (c === "1" ? "0" : "1") : c)).join(""));
  return (
    <>
      <CampoForm label="Nome" htmlFor="horario-nome">
        <Input id="horario-nome" name="nome" maxLength={80} placeholder="Comercial 44 h" defaultValue={horario?.nome ?? ""} required />
      </CampoForm>
      <fieldset>
        <legend className="mb-2 text-label font-medium text-fg">Dias da semana</legend>
        <div className="flex flex-wrap gap-2">
          {LETRAS_DOS_DIAS.map((letra, i) => {
            const marcado = dias[i] === "1";
            return (
              <Button key={i} type="button" size="sm" variant={marcado ? "primary" : "secondary"} aria-pressed={marcado} aria-label={NOMES_DOS_DIAS[i]} title={NOMES_DOS_DIAS[i]} onClick={() => alternar(i)}>
                {letra}
              </Button>
            );
          })}
        </div>
        {dias.split("").map((c, i) => (c === "1" ? <input key={i} type="hidden" name="dias" value={String(i)} /> : null))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoForm label="Entrada" htmlFor="horario-entrada">
          <CampoHora id="horario-entrada" name="entrada" defaultValue={horario?.entrada ?? "08:00"} required />
        </CampoForm>
        <CampoForm label="Saída" htmlFor="horario-saida" dica="Antes da entrada, vira o dia (turno da noite).">
          <CampoHora id="horario-saida" name="saida" defaultValue={horario?.saida ?? "17:48"} required />
        </CampoForm>
        <CampoForm label="Intervalo" htmlFor="horario-intervalo">
          <CampoComMascara id="horario-intervalo" name="intervalo" mascara="inteiro" maxDigitos={3} suffix="min" defaultValue={String(horario?.intervaloMinutos ?? 60)} />
        </CampoForm>
      </div>
      <Checkbox id="horario-12x36" checked={escala} onChange={(e) => setEscala(e.target.checked)} label="Escala 12 x 36 (12 horas de trabalho por 36 de descanso)" />
      <ValorComTrocar
        rotulo="Tipo de jornada (eSocial)"
        name="tipoJornada"
        valor={deduzida}
        texto={NOMES_DA_JORNADA[deduzida]}
        origem="dos dias e da escala"
        dica="O tipo de jornada do S-2200. Sai dos dias (sem domingo, folga fixa no domingo) e da escala 12 x 36; o caso que a dedução não cobre se troca aqui."
        trocadoDeInicio={gravadaDifere}
      >
        <CampoForm label="Tipo de jornada (eSocial)" htmlFor="horario-tipo" className="max-w-sm">
          <Select id="horario-tipo" name="tipoJornada" defaultValue={horario?.tipoJornada ?? deduzida}>
            {Object.entries(NOMES_DA_JORNADA).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </Select>
        </CampoForm>
      </ValorComTrocar>
    </>
  );
}

const opcoesDeCbo: Opcao[] = OCUPACOES_COMUNS.map((o) => ({
  value: o.codigo,
  label: o.tambem?.length ? `${o.titulo} (${o.tambem.join(", ")})` : o.titulo,
  descricao: `CBO ${cboComTraco(o.codigo)}`,
  busca: o.codigo,
}));

export function CamposDoCargoOuFuncao({
  tipo: tipoInicial,
  editando,
  nome,
  cbo,
  descricao,
}: {
  tipo: "CARGO" | "FUNCAO";
  editando: boolean;
  nome: string;
  cbo: string;
  descricao: string;
}) {
  const [tipo, setTipo] = useState<"CARGO" | "FUNCAO">(tipoInicial);
  const [codigo, setCodigo] = useState(cbo);
  return (
    <>
      <RadioGroup<"CARGO" | "FUNCAO">
        legenda="Tipo"
        name="tipo"
        valor={tipo}
        onChange={setTipo}
        colunas="sm:grid-cols-2"
        opcoes={[
          { valor: "CARGO", rotulo: "Cargo", descricao: "O catálogo de cargos da empresa, o mesmo do RH.", disabled: editando && tipoInicial !== "CARGO" },
          { valor: "FUNCAO", rotulo: "Função", descricao: "O que a pessoa faz no cargo, com as atividades.", disabled: editando && tipoInicial !== "FUNCAO" },
        ]}
      />
      <CampoForm label="Nome" htmlFor="cargo-nome">
        <Input id="cargo-nome" name="nome" maxLength={100} defaultValue={nome} required />
      </CampoForm>
      <CodigoComLista
        id="cargo-cbo"
        name="cbo"
        rotulo="Ocupação (CBO 2002)"
        dica={tipo === "CARGO" && editando ? "Vai no S-2200. Sem CBO, os contratos com este cargo e sem CBO próprio ficam sem CBO." : "Vai no S-2200 com o nome."}
        opcoes={opcoesDeCbo}
        valor={codigo}
        aoMudar={setCodigo}
        placeholder="Busque pelo nome da ocupação ou pelo código"
        maxLength={7}
        mascara="cbo"
        vazioLabel={tipo === "CARGO" && editando ? "Sem CBO" : undefined}
        required={!(tipo === "CARGO" && editando)}
      />
      {tipo === "FUNCAO" && (
        <CampoForm label="Atividades" htmlFor="cargo-descricao">
          <Textarea id="cargo-descricao" name="descricao" rows={4} maxLength={999} defaultValue={descricao} />
        </CampoForm>
      )}
    </>
  );
}

// ─── Aba SST ────────────────────────────────────────────────────────────────

const NOME_EPC_EPI: Record<string, string> = { "0": "Não se aplica", "1": "Não utiliza", "2": "Utiliza" };
const opcoesDaTabela24 = TABELA_24.map((a) => ({ value: a.codigo, label: `${a.nome} · ${a.codigo}` }));

export function CamposDoAmbiente({ ambiente }: { ambiente?: { nome: string; atividade: string | null; agentes: string; usaEpc: string; usaEpi: string } }) {
  const inicio = useMemo(() => separarAgentes(lerAgentesComDescricao(ambiente?.agentes ?? "").agentes), [ambiente?.agentes]);
  const [escolhidos, setEscolhidos] = useState<string[]>(inicio.escolhidos);
  const [descricoes, setDescricoes] = useState<Record<string, string>>(inicio.descricoes);
  const [outros, setOutros] = useState(inicio.outros);
  const pedemDescricao = escolhidos.filter((c) => AGENTES_QUE_PEDEM_DESCRICAO.has(c));
  return (
    <>
      <CampoForm label="Nome (setor)" htmlFor="amb-nome">
        <Input id="amb-nome" name="nome" maxLength={100} placeholder="Produção" defaultValue={ambiente?.nome ?? ""} required />
      </CampoForm>
      <input type="hidden" name="agentes" value={juntarAgentes(escolhidos, descricoes, outros)} />
      <CampoForm label="Agentes nocivos" htmlFor="amb-agentes" dica="Da Tabela 24 do eSocial, como estão no LTCAT. Sem agente nocivo, deixe vazio.">
        <EscolhaMultipla id="amb-agentes" opcoes={opcoesDaTabela24} valores={escolhidos} onChange={setEscolhidos} placeholder="Busque pelo nome: ruído, calor, sílica…" />
      </CampoForm>
      {pedemDescricao.map((c) => (
        <CampoForm key={c} label={`Descrição: ${agenteDoCodigo(c)?.nome ?? c}`} htmlFor={`amb-desc-${c}`} dica="O eSocial pede a descrição do agente neste código.">
          <Input id={`amb-desc-${c}`} maxLength={100} value={descricoes[c] ?? ""} onChange={(e) => setDescricoes((d) => ({ ...d, [c]: e.target.value }))} required />
        </CampoForm>
      ))}
      <CampoForm label="Outros códigos da Tabela 24" htmlFor="amb-outros" dica='Os que não estão na lista, separados por vírgula, com a descrição depois de ":" quando o eSocial pede.'>
        <Input id="amb-outros" value={outros} onChange={(e) => setOutros(e.target.value)} placeholder="01.19.014" />
      </CampoForm>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="EPC" htmlFor="amb-epc">
          <Select id="amb-epc" name="usaEpc" defaultValue={ambiente?.usaEpc ?? "0"}>
            {Object.entries(NOME_EPC_EPI).map(([k, r]) => (
              <option key={k} value={k}>
                {r}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="EPI" htmlFor="amb-epi">
          <Select id="amb-epi" name="usaEpi" defaultValue={ambiente?.usaEpi ?? "0"}>
            {Object.entries(NOME_EPC_EPI).map(([k, r]) => (
              <option key={k} value={k}>
                {r}
              </option>
            ))}
          </Select>
        </CampoForm>
      </div>
      <CampoForm label="Atividade" htmlFor="amb-atividade">
        <Textarea id="amb-atividade" name="atividade" rows={3} maxLength={999} placeholder="Descrição da atividade, como no LTCAT" defaultValue={ambiente?.atividade ?? ""} />
      </CampoForm>
    </>
  );
}

type Responsaveis = {
  medicoNome: string | null;
  medicoCpf: string | null;
  medicoCrm: string | null;
  medicoUf: string | null;
  ambientalNome: string | null;
  ambientalCpf: string | null;
  ambientalOrgao: string | null;
  ambientalOrgaoNome: string | null;
  ambientalNumero: string | null;
  ambientalUf: string | null;
};

const ATUAL = "atual";

export function CamposDosResponsaveis({ sst, medicos }: { sst: Responsaveis; medicos: { id: string; nome: string; crm: string; uf: string }[] }) {
  // O médico do PCMSO sai da lista de médicos (SST1); o gravado que não está
  // nela continua como opção, para não se perder.
  const daLista = medicos.find((m) => m.nome === sst.medicoNome && m.crm === sst.medicoCrm);
  const atualForaDaLista = !daLista && sst.medicoNome ? { id: ATUAL, nome: sst.medicoNome, crm: sst.medicoCrm ?? "", uf: sst.medicoUf ?? "" } : null;
  const todos = atualForaDaLista ? [atualForaDaLista, ...medicos] : medicos;
  const [medicoId, setMedicoId] = useState(daLista?.id ?? atualForaDaLista?.id ?? "");
  const [orgao, setOrgao] = useState(sst.ambientalOrgao ?? "4");
  const medico = todos.find((m) => m.id === medicoId) ?? null;
  const opcoes: Opcao[] = todos.map((m) => ({ value: m.id, label: m.nome, descricao: `CRM ${m.crm}/${m.uf}${m.id === ATUAL ? " · não está na lista de médicos" : ""}` }));
  return (
    <>
      <h3 className="c41-rotulo">Médico do PCMSO</h3>
      <input type="hidden" name="medicoNome" value={medico?.nome ?? ""} />
      <input type="hidden" name="medicoCrm" value={medico?.crm ?? ""} />
      <input type="hidden" name="medicoUf" value={medico?.uf ?? ""} />
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoForm label="Médico" htmlFor="medicoId" className="sm:col-span-2" dica={todos.length === 0 ? "Cadastre os médicos em Médicos, ambientes e EPI, logo abaixo (+ Cadastrar › Médico)." : "Da lista de médicos da empresa, logo abaixo."}>
          <EscolhaComBusca
            id="medicoId"
            opcoes={opcoes}
            value={medicoId}
            onChange={(v) => setMedicoId(v)}
            vazioLabel="Sem médico do PCMSO"
            placeholder={todos.length === 0 ? "Cadastre os médicos na lista abaixo" : "Busque pelo nome"}
          />
        </CampoForm>
        <CampoForm label="CPF do médico" htmlFor="medicoCpf">
          <CampoComMascara id="medicoCpf" name="medicoCpf" mascara="cpf" defaultValue={sst.medicoCpf ?? ""} disabled={!medico} />
        </CampoForm>
      </div>
      <h3 className="c41-rotulo">Responsável pelos registros ambientais</h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <CampoForm label="Nome" htmlFor="ambientalNome">
          <Input id="ambientalNome" name="ambientalNome" maxLength={70} defaultValue={sst.ambientalNome ?? ""} />
        </CampoForm>
        <CampoForm label="CPF" htmlFor="ambientalCpf">
          <CampoComMascara id="ambientalCpf" name="ambientalCpf" mascara="cpf" defaultValue={sst.ambientalCpf ?? ""} />
        </CampoForm>
        <CampoForm label="Órgão de classe" htmlFor="ambientalOrgao">
          <Select id="ambientalOrgao" name="ambientalOrgao" value={orgao} onChange={(e) => setOrgao(e.target.value)}>
            <option value="1">CRM</option>
            <option value="4">CREA</option>
            <option value="9">Outro</option>
          </Select>
        </CampoForm>
        {orgao === "9" && (
          <CampoForm label="Qual órgão" htmlFor="ambientalOrgaoNome">
            <Input id="ambientalOrgaoNome" name="ambientalOrgaoNome" maxLength={20} defaultValue={sst.ambientalOrgaoNome ?? ""} />
          </CampoForm>
        )}
        <CampoForm label="Número no órgão" htmlFor="ambientalNumero">
          <Input id="ambientalNumero" name="ambientalNumero" maxLength={14} defaultValue={sst.ambientalNumero ?? ""} />
        </CampoForm>
        <CampoForm label="UF" htmlFor="ambientalUf">
          <Input id="ambientalUf" name="ambientalUf" maxLength={2} defaultValue={sst.ambientalUf ?? ""} />
        </CampoForm>
      </div>
    </>
  );
}
