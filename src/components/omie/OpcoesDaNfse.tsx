"use client";

import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import {
  IMPOSTOS_RETIDOS,
  MAXIMO_DOS_DADOS_ADICIONAIS,
  opcoesVazias,
  resumoDasRetencoes,
  resumoDoEmail,
  resumoDoPagamento,
  resumoDosDadosDaNota,
  type CamposDasOpcoes,
  type ContaCorrente,
  type FormaDePagamento,
  type ImpostoRetido,
} from "@/lib/integracoes/omie/opcoesDaNfse";

/** De onde vieram os grupos: a leitura da última OS do tomador. */
export type OrigemDasOpcoes =
  | { estado: "sem-tomador" }
  | { estado: "lendo" }
  | { estado: "da-os"; numeroOS: string }
  | { estado: "sem-os" }
  | { estado: "erro"; erro: string };

/**
 * Os campos da OS que o BPO usa no Omie além do mínimo (MEL-999, alternativa B
 * da página de opções de 04/12/2026): um recolhível por grupo — Retenções,
 * Pagamento, Dados da nota, E-mail —, todos fechados, cada um com o resumo do
 * que vai na linha. Vêm preenchidos pela última OS do tomador; em branco, vale
 * o padrão do Omie, como antes.
 *
 * Retenções tem o ponto âmbar: é o grupo que muda o valor da nota.
 */
export function OpcoesDaNfse({
  id,
  campos,
  onChange,
  formas,
  contas,
  origem,
}: {
  id: string;
  campos: CamposDasOpcoes;
  onChange: (campos: CamposDasOpcoes) => void;
  /** `null`: a leitura da lista no Omie falhou. */
  formas: FormaDePagamento[] | null;
  contas: ContaCorrente[] | null;
  origem: OrigemDasOpcoes;
}) {
  const mudar = (parte: Partial<CamposDasOpcoes>) => onChange({ ...campos, ...parte });
  const mudarRetencao = (imposto: ImpostoRetido, parte: Partial<CamposDasOpcoes["retencoes"][ImpostoRetido]>) =>
    mudar({ retencoes: { ...campos.retencoes, [imposto]: { ...campos.retencoes[imposto], ...parte } } });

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
            <CampoForm label="Nº do pedido do cliente" htmlFor={`${id}-pedido`}>
              <Input id={`${id}-pedido`} maxLength={30} value={campos.numeroPedido} onChange={(e) => mudar({ numeroPedido: e.target.value })} />
            </CampoForm>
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

      <LinhaDaOrigem origem={origem} onLimpar={() => onChange(opcoesVazias())} />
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
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-helper text-fg-muted">
      Preenchidas pela OS {origem.numeroOS}, a última deste tomador. Confira antes de emitir. ·
      <Button variant="linkMuted" onClick={onLimpar}>
        Limpar
      </Button>
    </p>
  );
}
