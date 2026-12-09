"use client";

import { Plus, Trash2 } from "lucide-react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { formatarReaisDeCentavos, formatInstantDateTime } from "@/lib/format";
import {
  aliquotaParaCampo,
  IMPOSTOS_RETIDOS,
  MAXIMO_DE_DEPARTAMENTOS,
  MAXIMO_DOS_DADOS_ADICIONAIS,
  opcoesVazias,
  reformaVazia,
  resumoDaReforma,
  resumoDasRetencoes,
  resumoDoEmail,
  resumoDoPagamento,
  resumoDoProjeto,
  resumoDosDadosDaNota,
  resumoDosTributos,
  somaDosDepartamentos,
  tributosAproximados,
  tributosVazios,
  type CadastroEspelhado,
  type CamposDaReforma,
  type CamposDasOpcoes,
  type CamposDosTributos,
  type ContaCorrente,
  type FormaDePagamento,
  type ImpostoRetido,
  type LinhaDeDepartamento,
} from "@/lib/integracoes/omie/opcoesDaNfse";

/** De onde vieram os grupos: a leitura da última OS do tomador, ou o rascunho retomado (MEL-1292). */
export type OrigemDasOpcoes =
  | { estado: "sem-tomador" }
  | { estado: "lendo" }
  | { estado: "da-os"; numeroOS: string }
  | { estado: "sem-os" }
  | { estado: "erro"; erro: string }
  | { estado: "rascunho"; em: Date; por: string };

/** O caminho dos cadastros espelhados, para o campo que aparece desabilitado sem eles. */
const CAMINHO_DO_ESPELHO = "chegam com a leitura das contas do Omie desta empresa (todo dia, ou em Integrações › Omie)";

/**
 * Os campos da OS que o BPO usa no Omie além do mínimo (MEL-999, alternativa B
 * da página de opções de 04/12/2026): um recolhível por grupo, todos fechados,
 * cada um com o resumo do que vai na linha. Vêm preenchidos pela última OS do
 * tomador; em branco, vale o padrão do Omie, como antes.
 *
 * MEL-1292 (09/12/2026) juntou três grupos: Reforma tributária (NBS, CST,
 * cClassTrib, IBS e CBS), Tributos aproximados (Lei 12.741/2012, pelas
 * alíquotas do IBPT) e Projeto e departamentos (dos cadastros do Omie já
 * espelhados no Connect). O nº do pedido saiu de "Dados da nota" e ficou à
 * vista no formulário.
 *
 * Retenções e Reforma tributária têm o ponto âmbar: mudam o imposto da nota.
 */
export function OpcoesDaNfse({
  id,
  campos,
  onChange,
  formas,
  contas,
  projetos,
  departamentos,
  baseCentavos,
  origem,
}: {
  id: string;
  campos: CamposDasOpcoes;
  onChange: (campos: CamposDasOpcoes) => void;
  /** `null`: a leitura da lista no Omie falhou. */
  formas: FormaDePagamento[] | null;
  contas: ContaCorrente[] | null;
  /** Os projetos e departamentos do Omie espelhados no Connect (MEL-1292). */
  projetos: CadastroEspelhado[];
  departamentos: CadastroEspelhado[];
  /** O valor menos o desconto: a base dos tributos aproximados. */
  baseCentavos: number | null;
  origem: OrigemDasOpcoes;
}) {
  const mudar = (parte: Partial<CamposDasOpcoes>) => onChange({ ...campos, ...parte });
  const mudarRetencao = (imposto: ImpostoRetido, parte: Partial<CamposDasOpcoes["retencoes"][ImpostoRetido]>) =>
    mudar({ retencoes: { ...campos.retencoes, [imposto]: { ...campos.retencoes[imposto], ...parte } } });
  const mudarReforma = (parte: Partial<CamposDaReforma>) => mudar({ reforma: { ...campos.reforma, ...parte } });
  const mudarTributos = (parte: Partial<CamposDosTributos>) => mudar({ tributos: { ...campos.tributos, ...parte } });

  return (
    <div className="flex flex-col gap-2">
      <BlocoRecolhivel titulo="Retenções" cor="var(--color-warning)" resumo={resumoDasRetencoes(campos)}>
        {campos.retencoesInformadas ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-4">
                <span className="c41-rotulo flex-1">Imposto</span>
                <span className="c41-rotulo w-10 text-center">Retém</span>
                <span className="c41-rotulo w-28">Alíquota</span>
              </div>
              {IMPOSTOS_RETIDOS.map((imposto) => (
                <LinhaDoImposto
                  key={imposto}
                  id={`${id}-ret-${imposto}`}
                  imposto={imposto}
                  retem={campos.retencoes[imposto].retem}
                  aliquota={campos.retencoes[imposto].aliquota}
                  onRetem={(retem) => mudarRetencao(imposto, { retem })}
                  onAliquota={(aliquota) => mudarRetencao(imposto, { aliquota })}
                />
              ))}
            </div>
            <Button
              variant="linkMuted"
              className="self-start"
              onClick={() => mudar({ retencoesInformadas: false, retencoes: opcoesVazias().retencoes })}
            >
              Usar o cadastro do serviço
            </Button>
          </div>
        ) : (
          <SemInformar
            texto="Vale o que o cadastro do serviço tem no Omie."
            onInformar={() => mudar({ retencoesInformadas: true })}
          />
        )}
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Reforma tributária (IBS e CBS)" cor="var(--color-warning)" resumo={resumoDaReforma(campos)}>
        {campos.reformaInformada ? (
          <div className="flex flex-col gap-3">
            <FieldGrid columns="sm:grid-cols-2">
              <CampoForm label="NBS" htmlFor={`${id}-nbs`} dica="Nomenclatura Brasileira de Serviços: 9 dígitos, com ou sem os pontos.">
                <Input id={`${id}-nbs`} maxLength={12} inputMode="numeric" placeholder="1.0101.11.00" value={campos.reforma.nbs} onChange={(e) => mudarReforma({ nbs: e.target.value })} />
              </CampoForm>
              <CampoForm label="CST do IBS/CBS" htmlFor={`${id}-cst`}>
                <Input id={`${id}-cst`} maxLength={3} inputMode="numeric" placeholder="000" value={campos.reforma.cst} onChange={(e) => mudarReforma({ cst: e.target.value })} />
              </CampoForm>
              <CampoForm label="Classificação tributária (cClassTrib)" htmlFor={`${id}-classtrib`}>
                <Input id={`${id}-classtrib`} maxLength={6} inputMode="numeric" placeholder="000001" value={campos.reforma.classTrib} onChange={(e) => mudarReforma({ classTrib: e.target.value })} />
              </CampoForm>
              <CampoForm label="Indicador de operação" htmlFor={`${id}-indop`} dica="O cIndOPer do Omie: 6 dígitos.">
                <Input id={`${id}-indop`} maxLength={6} inputMode="numeric" value={campos.reforma.indOperacao} onChange={(e) => mudarReforma({ indOperacao: e.target.value })} />
              </CampoForm>
            </FieldGrid>
            <FieldGrid columns="sm:grid-cols-3">
              <CampoPercentual id={`${id}-ibsuf`} rotulo="Alíquota IBS estadual" valor={campos.reforma.aliqIbsUf} onChange={(v) => mudarReforma({ aliqIbsUf: v })} />
              <CampoPercentual id={`${id}-ibsmun`} rotulo="Alíquota IBS municipal" valor={campos.reforma.aliqIbsMun} onChange={(v) => mudarReforma({ aliqIbsMun: v })} />
              <CampoPercentual id={`${id}-cbs`} rotulo="Alíquota CBS" valor={campos.reforma.aliqCbs} onChange={(v) => mudarReforma({ aliqCbs: v })} />
              <CampoPercentual id={`${id}-redibsuf`} rotulo="Redução IBS estadual" valor={campos.reforma.reducaoIbsUf} onChange={(v) => mudarReforma({ reducaoIbsUf: v })} />
              <CampoPercentual id={`${id}-redibsmun`} rotulo="Redução IBS municipal" valor={campos.reforma.reducaoIbsMun} onChange={(v) => mudarReforma({ reducaoIbsMun: v })} />
              <CampoPercentual id={`${id}-redcbs`} rotulo="Redução CBS" valor={campos.reforma.reducaoCbs} onChange={(v) => mudarReforma({ reducaoCbs: v })} />
            </FieldGrid>
            <p className="text-helper text-fg-muted">Campo em branco vale o cadastro do serviço ou a configuração da reforma no Omie. Os valores do IBS e da CBS o Omie calcula.</p>
            <Button variant="linkMuted" className="self-start" onClick={() => mudar({ reformaInformada: false, reforma: reformaVazia() })}>
              Usar o cadastro do serviço
            </Button>
          </div>
        ) : (
          <SemInformar texto="Vale o cadastro do serviço ou a configuração da reforma no Omie." onInformar={() => mudar({ reformaInformada: true })} />
        )}
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Tributos aproximados" cor="var(--color-brand)" resumo={resumoDosTributos(campos)}>
        {campos.tributosInformados ? (
          <div className="flex flex-col gap-3">
            <FieldGrid columns="sm:grid-cols-3">
              <CampoPercentual id={`${id}-ibpt-fed`} rotulo="Federal" valor={campos.tributos.federal} onChange={(v) => mudarTributos({ federal: v })} />
              <CampoPercentual id={`${id}-ibpt-est`} rotulo="Estadual" valor={campos.tributos.estadual} onChange={(v) => mudarTributos({ estadual: v })} />
              <CampoPercentual id={`${id}-ibpt-mun`} rotulo="Municipal" valor={campos.tributos.municipal} onChange={(v) => mudarTributos({ municipal: v })} />
            </FieldGrid>
            <ValorAproximado campos={campos} baseCentavos={baseCentavos} />
            <Button variant="linkMuted" className="self-start" onClick={() => mudar({ tributosInformados: false, tributos: tributosVazios() })}>
              Usar o padrão do Omie
            </Button>
          </div>
        ) : (
          <SemInformar
            texto="Lei 12.741/2012: a carga aproximada pelas alíquotas da tabela do IBPT. Em branco, vale o que o Omie já faz."
            onInformar={() => mudar({ tributosInformados: true })}
          />
        )}
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Pagamento" cor="var(--color-brand)" resumo={resumoDoPagamento(campos, formas, contas)}>
        <FieldGrid columns="sm:grid-cols-2">
          <CampoForm label="Condição de pagamento" htmlFor={`${id}-condicao`} helper={ajudaDaLista(formas, "condição de pagamento")}>
            <Select
              id={`${id}-condicao`}
              value={campos.condicaoPagamento}
              disabled={!formas?.length && !campos.condicaoPagamento}
              onChange={(e) => mudar({ condicaoPagamento: e.target.value })}
            >
              <option value="">Padrão do Omie</option>
              {opcoesComAEscolhida(
                (formas ?? []).map((f) => ({ codigo: f.codigo, descricao: f.descricao })),
                campos.condicaoPagamento,
                "Condição"
              ).map((o) => (
                <option key={o.codigo} value={o.codigo}>
                  {o.descricao}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Conta corrente" htmlFor={`${id}-conta`} helper={ajudaDaLista(contas, "conta corrente")}>
            <Select
              id={`${id}-conta`}
              value={campos.contaCorrente}
              disabled={!contas?.length && !campos.contaCorrente}
              onChange={(e) => mudar({ contaCorrente: e.target.value })}
            >
              <option value="">Padrão do Omie</option>
              {opcoesComAEscolhida(contas ?? [], campos.contaCorrente, "Conta").map((o) => (
                <option key={o.codigo} value={o.codigo}>
                  {o.descricao}
                </option>
              ))}
            </Select>
          </CampoForm>
        </FieldGrid>
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Projeto e departamentos" cor="var(--color-brand)" resumo={resumoDoProjeto(campos, projetos, departamentos)}>
        <ProjetoEDepartamentos id={id} campos={campos} mudar={mudar} projetos={projetos} departamentos={departamentos} />
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Dados da nota" cor="var(--color-brand)" resumo={resumoDosDadosDaNota(campos)}>
        <div className="flex flex-col gap-3">
          <CampoForm label="Dados adicionais da nota" htmlFor={`${id}-adicionais`}>
            <Textarea
              id={`${id}-adicionais`}
              rows={2}
              maxLength={MAXIMO_DOS_DADOS_ADICIONAIS}
              value={campos.dadosAdicionais}
              onChange={(e) => mudar({ dadosAdicionais: e.target.value })}
            />
          </CampoForm>
          <FieldGrid columns="sm:grid-cols-2">
            <CampoForm label="Nº do contrato" htmlFor={`${id}-contrato`}>
              <Input id={`${id}-contrato`} maxLength={20} value={campos.numeroContrato} onChange={(e) => mudar({ numeroContrato: e.target.value })} />
            </CampoForm>
          </FieldGrid>
          <FieldGrid columns="sm:grid-cols-2">
            <CampoForm label="Cidade da prestação" htmlFor={`${id}-prestacao`} dica='Como no Omie: "NOME DA CIDADE (UF)".'>
              <Input
                id={`${id}-prestacao`}
                maxLength={40}
                placeholder="CIDADE (UF)"
                value={campos.cidadePrestacao}
                onChange={(e) => mudar({ cidadePrestacao: e.target.value })}
              />
            </CampoForm>
            <CampoForm label="Cidade de incidência do ISS" htmlFor={`${id}-incidencia`} dica='"NOME DA CIDADE (UF)" ou o código IBGE de 7 dígitos.'>
              <Input
                id={`${id}-incidencia`}
                maxLength={40}
                placeholder="CIDADE (UF)"
                value={campos.cidadeIncidencia}
                onChange={(e) => mudar({ cidadeIncidencia: e.target.value })}
              />
            </CampoForm>
          </FieldGrid>
        </div>
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="E-mail" cor="var(--color-brand)" resumo={resumoDoEmail(campos)}>
        {campos.emailInformado ? (
          <div className="flex flex-col gap-3">
            <CampoForm label="Enviar para" htmlFor={`${id}-email`}>
              <Input
                id={`${id}-email`}
                type="text"
                inputMode="email"
                maxLength={500}
                placeholder="Em branco, o e-mail do cadastro do cliente"
                value={campos.emailPara}
                onChange={(e) => mudar({ emailPara: e.target.value })}
              />
            </CampoForm>
            <Checkbox
              id={`${id}-email-link`}
              checked={campos.emailLink}
              onChange={(e) => mudar({ emailLink: e.target.checked })}
              label="Link da nota no site da prefeitura"
            />
            <SegmentedControl
              label="Cobrança no e-mail"
              tone="brand"
              larguraCheia
              tocavel
              active={campos.emailCobranca || "nenhuma"}
              items={[
                { key: "nenhuma", label: "Sem cobrança" },
                { key: "boleto", label: "Boleto" },
                { key: "pix", label: "Pix" },
              ]}
              onChange={(k) => mudar({ emailCobranca: k === "nenhuma" ? "" : k })}
            />
            <Button variant="linkMuted" className="self-start" onClick={() => mudar({ emailInformado: false, emailPara: "", emailLink: false, emailCobranca: "" })}>
              Usar o padrão da conta do Omie
            </Button>
          </div>
        ) : (
          <SemInformar texto="Vale o que a conta do Omie faz ao faturar." onInformar={() => mudar({ emailInformado: true })} />
        )}
      </BlocoRecolhivel>

      <LinhaDaOrigem origem={origem} onLimpar={() => onChange({ ...opcoesVazias(), numeroPedido: campos.numeroPedido, dadosAdicionais: campos.dadosAdicionais })} />
    </div>
  );
}

function LinhaDoImposto({
  id,
  imposto,
  retem,
  aliquota,
  onRetem,
  onAliquota,
}: {
  id: string;
  imposto: ImpostoRetido;
  retem: boolean;
  aliquota: string;
  onRetem: (retem: boolean) => void;
  onAliquota: (aliquota: string) => void;
}) {
  return (
    <div className="flex items-center gap-4">
      <label htmlFor={`${id}-aliquota`} className="flex-1 text-label text-fg">
        {imposto}
      </label>
      {/* Centrada sob o rótulo "Retém". */}
      <span className="flex w-10 justify-center">
        <Checkbox id={`${id}-retem`} aria-label={`Retém ${imposto}`} checked={retem} onChange={(e) => onRetem(e.target.checked)} />
      </span>
      <div className="w-28">
        <Input id={`${id}-aliquota`} inputMode="decimal" suffix="%" placeholder="0,00" value={aliquota} onChange={(e) => onAliquota(e.target.value)} />
      </div>
    </div>
  );
}

function CampoPercentual({ id, rotulo, valor, onChange }: { id: string; rotulo: string; valor: string; onChange: (v: string) => void }) {
  return (
    <CampoForm label={rotulo} htmlFor={id}>
      <Input id={id} inputMode="decimal" suffix="%" placeholder="0,00" maxLength={8} value={valor} onChange={(e) => onChange(e.target.value)} />
    </CampoForm>
  );
}

/** "Valor aproximado dos tributos: R$ 201,75 (13,45% sobre R$ 1.500,00)". */
function ValorAproximado({ campos, baseCentavos }: { campos: CamposDasOpcoes; baseCentavos: number | null }) {
  const t = tributosAproximados(campos, baseCentavos);
  if (!t) return <p className="text-helper text-fg-muted">Informe o valor da nota e ao menos uma alíquota para ver o valor aproximado.</p>;
  return (
    <p className="text-helper text-fg-secondary" role="status">
      Valor aproximado dos tributos: <span className="font-medium tabular-nums text-fg">{formatarReaisDeCentavos(t.centavos)}</span> ({aliquotaParaCampo(t.percentual)}% sobre{" "}
      {formatarReaisDeCentavos(baseCentavos)}). Fonte: tabela do IBPT; o Omie calcula o da nota ao faturar.
    </p>
  );
}

/** O projeto (`nCodProj`) e o rateio por departamento (`Departamentos`), dos cadastros espelhados. */
function ProjetoEDepartamentos({
  id,
  campos,
  mudar,
  projetos,
  departamentos,
}: {
  id: string;
  campos: CamposDasOpcoes;
  mudar: (parte: Partial<CamposDasOpcoes>) => void;
  projetos: CadastroEspelhado[];
  departamentos: CadastroEspelhado[];
}) {
  const opcoesDeProjeto = comOQueVeioDeFora(
    projetos.map((p) => ({ value: p.codigo, label: p.nome })),
    [campos.projeto],
    "Projeto"
  );
  const linhas = campos.departamentos;
  const opcoesDeDepartamento = comOQueVeioDeFora(
    departamentos.map((d) => ({ value: d.codigo, label: d.nome })),
    linhas.map((l) => l.codigo),
    "Departamento"
  );
  const soma = somaDosDepartamentos(linhas);
  const mudarLinha = (i: number, parte: Partial<LinhaDeDepartamento>) => mudar({ departamentos: linhas.map((l, j) => (j === i ? { ...l, ...parte } : l)) });
  const adicionar = () => {
    const resto = Math.max(0, Math.round((100 - soma) * 100) / 100);
    mudar({ departamentos: [...linhas, { codigo: "", percentual: linhas.length === 0 ? "100,00" : resto > 0 ? aliquotaParaCampo(resto) : "" }] });
  };

  return (
    <div className="flex flex-col gap-3">
      <CampoForm
        label="Projeto"
        htmlFor={`${id}-projeto`}
        helper={projetos.length === 0 && !campos.projeto ? `Nenhum projeto do Omie no Connect: os projetos ${CAMINHO_DO_ESPELHO}.` : undefined}
      >
        {projetos.length === 0 && !campos.projeto ? (
          <Select id={`${id}-projeto`} value="" disabled onChange={() => undefined}>
            <option value="">Sem projeto</option>
          </Select>
        ) : (
          <EscolhaComBusca
            id={`${id}-projeto`}
            opcoes={opcoesDeProjeto}
            value={campos.projeto}
            vazioLabel="Sem projeto"
            placeholder="Digite o nome do projeto…"
            onChange={(v) => mudar({ projeto: v })}
          />
        )}
      </CampoForm>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="c41-rotulo">Rateio por departamento</span>
          {linhas.length > 0 && (
            <span className={`text-helper tabular-nums ${Math.abs(soma - 100) > 0.001 ? "font-medium text-warning-fg" : "text-fg-muted"}`} role="status">
              Soma {aliquotaParaCampo(soma)}%{Math.abs(soma - 100) > 0.001 ? " · precisa fechar 100%" : ""}
            </span>
          )}
        </div>
        {linhas.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <EscolhaComBusca
                id={`${id}-dep-${i}`}
                aria-label={`Departamento da linha ${i + 1}`}
                opcoes={opcoesDeDepartamento}
                value={l.codigo}
                indisponiveis={new Set(linhas.filter((_, j) => j !== i).map((x) => x.codigo).filter(Boolean))}
                placeholder="Digite o departamento…"
                onChange={(v) => mudarLinha(i, { codigo: v })}
              />
            </div>
            <div className="w-28 flex-shrink-0">
              <Input
                id={`${id}-dep-${i}-perc`}
                aria-label={`Percentual da linha ${i + 1}`}
                inputMode="decimal"
                suffix="%"
                placeholder="0,00"
                maxLength={8}
                value={l.percentual}
                onChange={(e) => mudarLinha(i, { percentual: e.target.value })}
              />
            </div>
            <IconButton title={`Tirar a linha ${i + 1} do rateio`} onClick={() => mudar({ departamentos: linhas.filter((_, j) => j !== i) })}>
              <Trash2 size={14} aria-hidden />
            </IconButton>
          </div>
        ))}
        {departamentos.length === 0 && linhas.length === 0 ? (
          <p className="text-helper text-fg-muted">Nenhum departamento do Omie no Connect: os departamentos {CAMINHO_DO_ESPELHO}.</p>
        ) : (
          linhas.length < MAXIMO_DE_DEPARTAMENTOS && (
            <Button variant="adicionar" size="xs" className="self-start" onClick={adicionar}>
              <Plus size={13} aria-hidden />
              Departamento
            </Button>
          )
        )}
        {linhas.length === 0 && departamentos.length > 0 && <p className="text-helper text-fg-muted">Sem departamento, a OS sai sem rateio.</p>}
      </div>
    </div>
  );
}

function SemInformar({ texto, onInformar }: { texto: string; onInformar: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-helper text-fg-muted">
      {texto}
      <Button variant="link" onClick={onInformar}>
        Informar nesta nota
      </Button>
    </p>
  );
}

function ajudaDaLista(lista: unknown[] | null, nome: string): string | undefined {
  if (lista === null) return `Não deu para ler a lista de ${nome} no Omie. Atualize as listas.`;
  if (lista.length === 0) return `Nenhuma ${nome} no Omie desta empresa.`;
  return undefined;
}

/** A lista do Omie com a escolhida, mesmo quando ela não está mais lá (veio da última OS). */
function opcoesComAEscolhida(lista: { codigo: string; descricao: string }[], escolhida: string, rotulo: string): { codigo: string; descricao: string }[] {
  if (!escolhida || lista.some((o) => o.codigo === escolhida)) return lista;
  return [{ codigo: escolhida, descricao: `${rotulo} ${escolhida} (da última OS)` }, ...lista];
}

/** As opções espelhadas com os códigos escolhidos que não estão nelas (da última OS ou do rascunho). */
function comOQueVeioDeFora(lista: Opcao[], escolhidos: string[], rotulo: string): Opcao[] {
  const fora = [...new Set(escolhidos.filter((c) => c && !lista.some((o) => o.value === c)))];
  return [...fora.map((c) => ({ value: c, label: `${rotulo} ${c}`, descricao: "Não está entre os lidos do Omie" })), ...lista];
}

function LinhaDaOrigem({ origem, onLimpar }: { origem: OrigemDasOpcoes; onLimpar: () => void }) {
  if (origem.estado === "sem-tomador") return null;
  if (origem.estado === "lendo") {
    return (
      <p className="text-helper text-fg-muted" role="status">
        Lendo a última OS deste tomador no Omie…
      </p>
    );
  }
  if (origem.estado === "erro") return <p className="text-helper text-fg-muted">{origem.erro} Em branco, vale o padrão do Omie.</p>;
  if (origem.estado === "sem-os") return <p className="text-helper text-fg-muted">Este tomador não tem OS no Omie: em branco, vale o padrão do Omie.</p>;
  if (origem.estado === "rascunho") {
    return (
      <p className="text-helper text-fg-muted">
        Do rascunho salvo em {formatInstantDateTime(origem.em, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} por {origem.por}. Confira antes de emitir.
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-helper text-fg-muted">
      Preenchidas pela OS {origem.numeroOS}, a última deste tomador. Confira antes de emitir. ·
      <Button variant="linkMuted" onClick={onLimpar}>
        Limpar
      </Button>
    </p>
  );
}
