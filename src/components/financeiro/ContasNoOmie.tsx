"use client";

// Incluir e editar conta no Omie pelo Connect (08/12/2026, MEL-1150 fase 2,
// módulo 4), para empresa ainda lida do Omie. Os dois painéis terminam na
// mesma prévia (`PreviaNoOmie`): o que muda no Omie, campo a campo, antes de
// gravar. Só entram os cadastros que o Omie da empresa conhece (com o código
// do Omie): categoria, departamento, projeto e conta corrente.
//
// - "Incluir no Omie" (o botão do cabeçalho de Contas a pagar e a receber):
//   fornecedor ou cliente, vencimento, valor, categoria, departamentos (um ou
//   o rateio), projeto, conta corrente, documento, observação e parcelas.
// - "Editar no Omie" (o "⋯" da linha e a gaveta do título): vencimento, valor,
//   categoria, departamentos e projeto. O "Editar" de sempre continua para o
//   que é só do Connect.

import { useEffect, useId, useState, useTransition } from "react";
import { CloudUpload, Plus, X } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToast } from "@/components/ui/Toast";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { formatarReaisDeCentavos } from "@/lib/format";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { opcaoDaContraparte } from "@/lib/financeiro/opcaoDaContraparte";
import {
  confirmarAlteracaoNoOmie,
  confirmarInclusaoNoOmie,
  dadosDoEditarNoOmie,
  opcoesDaInclusaoNoOmie,
  previaDaAlteracaoNoOmie,
  previaDaInclusaoNoOmie,
  type DadosDoEditarNoOmie,
  type OpcoesDoOmie,
} from "@/lib/financeiro/acoesNoOmie";
import type { LinhaDeDepartamento, PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

type PreviaPronta = Extract<PreviaParaATela, { ok: true }>;
type Opcoes = Extract<OpcoesDoOmie, { ok: true }>;

/** "1.234,56" — como o campo de valor recebe. */
const noCampo = (centavos: number) => Number(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── Os departamentos (um ou o rateio) ──────────────────────────────────────

function CamposDosDepartamentos({
  id,
  centros,
  linhas,
  onChange,
  valorCentavos,
}: {
  id: string;
  centros: Opcoes["centros"];
  linhas: LinhaDeDepartamento[];
  onChange: (l: LinhaDeDepartamento[]) => void;
  valorCentavos: number | null;
}) {
  const rateio = linhas.length > 1;
  const soma = linhas.reduce((s, l) => s + (centavosDeTexto(l.valor) ?? 0), 0);
  const mudar = (i: number, parte: Partial<LinhaDeDepartamento>) => onChange(linhas.map((l, j) => (j === i ? { ...l, ...parte } : l)));
  if (centros.length === 0) {
    return <p className="text-helper text-fg-muted">Nenhum departamento do Omie nesta empresa (o &quot;Ler agora&quot; traz os de lá).</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      {linhas.map((l, i) => (
        <div key={i} className="flex items-end gap-2">
          <CampoForm label={i === 0 ? "Departamento" : ""} htmlFor={`${id}-dep-${i}`} className="min-w-0 flex-1">
            <Select id={`${id}-dep-${i}`} value={l.centroId} onChange={(e) => mudar(i, { centroId: e.target.value })}>
              <option value="">{rateio ? "Escolha o departamento" : "Sem departamento"}</option>
              {centros.map((c) => (
                <option key={c.id} value={c.id} disabled={linhas.some((x, j) => j !== i && x.centroId === c.id)}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </CampoForm>
          {rateio && (
            <>
              <CampoForm label={i === 0 ? "Valor" : ""} htmlFor={`${id}-dep-valor-${i}`} className="w-36">
                <Input id={`${id}-dep-valor-${i}`} prefix="R$" inputMode="decimal" value={l.valor} onChange={(e) => mudar(i, { valor: e.target.value })} />
              </CampoForm>
              <IconButton aria-label="Tirar este departamento" variant="ghost" onClick={() => onChange(linhas.filter((_, j) => j !== i))}>
                <X size={14} />
              </IconButton>
            </>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="adicionar"
          size="sm"
          disabled={!linhas[0]?.centroId || linhas.length >= centros.length}
          onClick={() => {
            // Ao abrir o rateio, a primeira linha leva o valor inteiro; a pessoa divide.
            const primeira = linhas.length === 1 && valorCentavos ? [{ ...linhas[0]!, valor: linhas[0]!.valor || noCampo(valorCentavos) }] : linhas;
            onChange([...primeira, { centroId: "", valor: "" }]);
          }}
        >
          <Plus size={12} /> Dividir entre departamentos
        </Button>
        {rateio && valorCentavos !== null && (
          <span className={`text-helper tabular-nums ${soma === valorCentavos ? "text-fg-muted" : "text-warning-fg"}`}>
            Somam {formatarReaisDeCentavos(soma)} de {formatarReaisDeCentavos(valorCentavos)}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Editar no Omie ─────────────────────────────────────────────────────────

/** Como o `useJanelaDaBaixa`: `abrir(entryId)` e o painel a pôr na tela. */
export function useEditarNoOmie(aoTerminar?: (aviso: string | null) => void) {
  const [entryId, setEntryId] = useState<string | null>(null);
  const janela = entryId ? (
    <EditarNoOmie
      key={entryId}
      entryId={entryId}
      onFechar={() => setEntryId(null)}
      onFeito={(aviso) => {
        setEntryId(null);
        aoTerminar?.(aviso);
      }}
    />
  ) : null;
  return { abrir: setEntryId, janela };
}

function EditarNoOmie({ entryId, onFechar, onFeito }: { entryId: string; onFechar: () => void; onFeito: (aviso: string | null) => void }) {
  const [dados, setDados] = useState<DadosDoEditarNoOmie | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let vivo = true;
    void dadosDoEditarNoOmie(entryId).then((d) => vivo && setDados(d));
    return () => {
      vivo = false;
    };
  }, [entryId]);
  return (
    <SlideOver open onClose={() => !ocupado && onFechar()} title="Editar no Omie" width="max-w-lg">
      {dados === null ? (
        <p className="py-6 text-center text-fs-2 text-fg-muted">Carregando…</p>
      ) : !dados.ok ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao">{dados.erro}</Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <FormularioDoEditar entryId={entryId} dados={dados} aoMudarOcupado={setOcupado} onFechar={onFechar} onFeito={onFeito} />
      )}
    </SlideOver>
  );
}

function FormularioDoEditar({
  entryId,
  dados,
  aoMudarOcupado,
  onFechar,
  onFeito,
}: {
  entryId: string;
  dados: Extract<DadosDoEditarNoOmie, { ok: true }>;
  aoMudarOcupado: (o: boolean) => void;
  onFechar: () => void;
  onFeito: (aviso: string | null) => void;
}) {
  const id = useId();
  const [vencimento, setVencimento] = useState(dados.vencimentoKey);
  const [valor, setValor] = useState(noCampo(dados.valorCentavos));
  const [categoriaId, setCategoriaId] = useState(dados.categoriaId ?? "");
  const [projetoId, setProjetoId] = useState(dados.projetoId ?? "");
  const [linhas, setLinhas] = useState<LinhaDeDepartamento[]>(
    dados.departamentos.length > 1
      ? dados.departamentos.map((d) => ({ centroId: d.centroId, valor: noCampo(d.centavos) }))
      : [{ centroId: dados.departamentos[0]?.centroId ?? "", valor: "" }]
  );
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaPronta | null>(null);
  const [pendente, startTransition] = useTransition();
  const o = dados.opcoes;
  const categoriaForaDoOmie = !!dados.categoriaId && !o.categorias.some((c) => c.id === dados.categoriaId);
  const pedido = () => ({
    entryId,
    vencimento,
    valor,
    categoriaId: categoriaId || null,
    projetoId: projetoId || null,
    departamentos: linhas.filter((l) => l.centroId),
  });

  function executar<T>(fn: () => Promise<T>, depois: (r: T) => void) {
    aoMudarOcupado(true);
    startTransition(async () => {
      const r = await fn();
      aoMudarOcupado(false);
      depois(r);
    });
  }

  if (previa) {
    return (
      <PreviaNoOmie
        empresa={previa.empresa}
        previas={previa.previas}
        pendente={pendente}
        erro={erro}
        rodape="lateral"
        onVoltar={() => {
          setPrevia(null);
          setErro(null);
        }}
        onConfirmar={() => {
          setErro(null);
          executar(
            () => confirmarAlteracaoNoOmie(pedido(), previa.versao),
            (r) => (r.ok ? onFeito(r.aviso) : setErro(r.erro))
          );
        }}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        executar(
          () => previaDaAlteracaoNoOmie(pedido()),
          (r) => (r.ok ? setPrevia(r) : setErro(r.erro))
        );
      }}
    >
      <Aviso tom="marca" icone={<CloudUpload />}>
        {dados.contraparte}: o que mudar aqui vai para o Omie da empresa {o.empresaNome}. Antes de gravar, o Connect mostra o que muda lá.
      </Aviso>
      <FieldGrid>
        <CampoForm label="Vencimento" htmlFor={`${id}-venc`} required>
          <CampoData id={`${id}-venc`} value={vencimento} onChange={setVencimento} required />
        </CampoForm>
        <CampoForm
          label="Valor"
          htmlFor={`${id}-valor`}
          required
          helper={dados.baixadoCentavos > 0 ? `Já baixados ${formatarReaisDeCentavos(dados.baixadoCentavos)}: o valor não fica abaixo disso.` : undefined}
        >
          <Input id={`${id}-valor`} prefix="R$" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required />
        </CampoForm>
      </FieldGrid>
      <CampoForm
        label="Categoria"
        htmlFor={`${id}-cat`}
        helper={categoriaForaDoOmie ? "A categoria de hoje não tem o código do Omie: ela fica como está se não for trocada." : undefined}
      >
        <Select id={`${id}-cat`} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}>
          {categoriaForaDoOmie && <option value={dados.categoriaId!}>(a de hoje, sem código do Omie)</option>}
          {!dados.categoriaId && <option value="">Sem categoria</option>}
          {o.categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CamposDosDepartamentos id={id} centros={o.centros} linhas={linhas} onChange={setLinhas} valorCentavos={centavosDeTexto(valor)} />
      <CampoForm label="Projeto" htmlFor={`${id}-proj`} helper={dados.projetoId ? "Para tirar o projeto do título, altere no Omie." : undefined}>
        <Select id={`${id}-proj`} value={projetoId} onChange={(e) => setProjetoId(e.target.value)}>
          {!dados.projetoId && <option value="">Sem projeto</option>}
          {o.projetos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </Select>
      </CampoForm>
      <FormFooter pending={pendente} submitLabel="Ver o que muda no Omie" pendingLabel="Preparando a prévia…" onCancel={onFechar} erro={erro} fixo="lateral" />
    </form>
  );
}

// ─── Incluir no Omie ────────────────────────────────────────────────────────

/** O botão do cabeçalho de Contas a pagar e a receber, com o painel. */
export function IncluirNoOmie({
  companyId,
  empresa,
  aPagar,
  hojeISO,
}: {
  companyId: string;
  /** O nome da empresa, quando a lista é da base inteira: o painel diz em qual a conta nasce. */
  empresa?: string;
  aPagar: boolean;
  hojeISO: string;
}) {
  const [aberto, setAberto] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button variant="secondary" onClick={() => setAberto(true)}>
        <CloudUpload size={14} /> Incluir no Omie
      </Button>
      {aberto && (
        <PainelDaInclusao
          companyId={companyId}
          empresa={empresa}
          aPagar={aPagar}
          hojeISO={hojeISO}
          onFechar={() => setAberto(false)}
          onFeito={(mensagem, aviso) => {
            setAberto(false);
            if (aviso) toast.show(`${mensagem} ${aviso}`);
            else toast.success(mensagem);
          }}
        />
      )}
    </>
  );
}

function PainelDaInclusao({
  companyId,
  empresa,
  aPagar,
  hojeISO,
  onFechar,
  onFeito,
}: {
  companyId: string;
  empresa?: string;
  aPagar: boolean;
  hojeISO: string;
  onFechar: () => void;
  onFeito: (mensagem: string, aviso: string | null) => void;
}) {
  const [opcoes, setOpcoes] = useState<OpcoesDoOmie | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let vivo = true;
    void opcoesDaInclusaoNoOmie(companyId, aPagar ? "PAGAR" : "RECEBER").then((o) => vivo && setOpcoes(o));
    return () => {
      vivo = false;
    };
  }, [companyId, aPagar]);
  return (
    <SlideOver open onClose={() => !ocupado && onFechar()} title={aPagar ? "Nova conta a pagar no Omie" : "Nova conta a receber no Omie"} width="max-w-lg">
      {empresa && (
        <p className="mb-4 text-helper text-fg-muted">
          A conta nasce em <b className="font-semibold text-fg-secondary">{empresa}</b>, a empresa escolhida na faixa do topo.
        </p>
      )}
      {opcoes === null ? (
        <p className="py-6 text-center text-fs-2 text-fg-muted">Carregando…</p>
      ) : !opcoes.ok ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao">{opcoes.erro}</Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <FormularioDaInclusao companyId={companyId} aPagar={aPagar} hojeISO={hojeISO} opcoes={opcoes} aoMudarOcupado={setOcupado} onFechar={onFechar} onFeito={onFeito} />
      )}
    </SlideOver>
  );
}

function FormularioDaInclusao({
  companyId,
  aPagar,
  hojeISO,
  opcoes: o,
  aoMudarOcupado,
  onFechar,
  onFeito,
}: {
  companyId: string;
  aPagar: boolean;
  hojeISO: string;
  opcoes: Opcoes;
  aoMudarOcupado: (b: boolean) => void;
  onFechar: () => void;
  onFeito: (mensagem: string, aviso: string | null) => void;
}) {
  const id = useId();
  const [contraparteId, setContraparteId] = useState("");
  const [vencimento, setVencimento] = useState(hojeISO);
  const [emissao, setEmissao] = useState(hojeISO);
  const [valor, setValor] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [projetoId, setProjetoId] = useState("");
  const [linhas, setLinhas] = useState<LinhaDeDepartamento[]>([{ centroId: "", valor: "" }]);
  const [contaBancariaId, setContaBancariaId] = useState(o.contas.length === 1 ? o.contas[0]!.id : "");
  const [numeroDocumento, setNumeroDocumento] = useState("");
  const [observacao, setObservacao] = useState("");
  const [parcelas, setParcelas] = useState("1");
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaPronta | null>(null);
  const [pendente, startTransition] = useTransition();
  const contraparte = aPagar ? "Fornecedor" : "Cliente";
  const pedido = () => ({
    companyId,
    kind: aPagar ? ("PAGAR" as const) : ("RECEBER" as const),
    contraparteId,
    vencimento,
    valor,
    categoriaId,
    projetoId: projetoId || null,
    departamentos: linhas.filter((l) => l.centroId),
    emissao,
    contaBancariaId: contaBancariaId || null,
    numeroDocumento,
    observacao,
    parcelas: Number(parcelas) || 1,
  });

  function executar<T>(fn: () => Promise<T>, depois: (r: T) => void) {
    aoMudarOcupado(true);
    startTransition(async () => {
      const r = await fn();
      aoMudarOcupado(false);
      depois(r);
    });
  }

  if (previa) {
    return (
      <PreviaNoOmie
        empresa={previa.empresa}
        previas={previa.previas}
        pendente={pendente}
        erro={erro}
        rodape="lateral"
        rotuloDoConfirmar={previa.previas.length > 1 ? `Incluir as ${previa.previas.length} parcelas no Omie` : "Incluir no Omie"}
        onVoltar={() => {
          setPrevia(null);
          setErro(null);
        }}
        onConfirmar={() => {
          setErro(null);
          executar(
            () => confirmarInclusaoNoOmie(pedido(), previa.codigos),
            (r) => (r.ok ? onFeito(r.mensagem, r.aviso) : setErro(r.erro))
          );
        }}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        executar(
          () => previaDaInclusaoNoOmie(pedido()),
          (r) => (r.ok ? setPrevia(r) : setErro(r.erro))
        );
      }}
    >
      <Aviso tom="marca" icone={<CloudUpload />}>
        A conta nasce no Omie da empresa {o.empresaNome} e aparece aqui logo depois. Só entram os cadastros que o Omie desta empresa conhece.
      </Aviso>
      <CampoForm
        label={contraparte}
        htmlFor={`${id}-contraparte`}
        required
        dica={`Os do cadastro do Omie desta empresa e os com CNPJ ou CPF (é por ele que o Connect acha o ${contraparte.toLowerCase()} no Omie). Busque pelo nome ou pelo CNPJ.`}
      >
        <EscolhaComBusca
          id={`${id}-contraparte`}
          opcoes={o.contrapartes.map(opcaoDaContraparte)}
          value={contraparteId}
          onChange={setContraparteId}
          required
          mensagemObrigatoria={`Escolha o ${contraparte.toLowerCase()}.`}
        />
      </CampoForm>
      <FieldGrid>
        <CampoForm label="Valor" htmlFor={`${id}-valor`} required>
          <Input id={`${id}-valor`} prefix="R$" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" required />
        </CampoForm>
        <CampoForm label={Number(parcelas) > 1 ? "Primeiro vencimento" : "Vencimento"} htmlFor={`${id}-venc`} required>
          <CampoData id={`${id}-venc`} value={vencimento} onChange={setVencimento} required />
        </CampoForm>
        <CampoForm label="Emissão" htmlFor={`${id}-emissao`}>
          <CampoData id={`${id}-emissao`} value={emissao} onChange={setEmissao} />
        </CampoForm>
        <CampoForm label="Parcelas" htmlFor={`${id}-parcelas`} dica="Mês a mês a partir do vencimento, em partes iguais.">
          <Input id={`${id}-parcelas`} type="number" min={1} max={60} value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
        </CampoForm>
      </FieldGrid>
      <CampoForm label="Categoria" htmlFor={`${id}-cat`} required>
        <Select id={`${id}-cat`} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} required>
          <option value="">Escolha a categoria</option>
          {o.categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
      </CampoForm>
      <CamposDosDepartamentos id={id} centros={o.centros} linhas={linhas} onChange={setLinhas} valorCentavos={centavosDeTexto(valor)} />
      <FieldGrid>
        <CampoForm label="Projeto" htmlFor={`${id}-proj`}>
          <Select id={`${id}-proj`} value={projetoId} onChange={(e) => setProjetoId(e.target.value)}>
            <option value="">Sem projeto</option>
            {o.projetos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Conta corrente" htmlFor={`${id}-conta`} dica="A prevista no título. Só as ligadas a uma conta corrente do Omie.">
          <Select id={`${id}-conta`} value={contaBancariaId} onChange={(e) => setContaBancariaId(e.target.value)}>
            <option value="">Não informada</option>
            {o.contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
      </FieldGrid>
      <FieldGrid>
        <CampoForm label="Nº do documento" htmlFor={`${id}-doc`}>
          <Input id={`${id}-doc`} maxLength={20} value={numeroDocumento} onChange={(e) => setNumeroDocumento(e.target.value)} />
        </CampoForm>
        <CampoForm label="Observação" htmlFor={`${id}-obs`}>
          <Input id={`${id}-obs`} maxLength={255} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </CampoForm>
      </FieldGrid>
      <FormFooter pending={pendente} submitLabel="Ver o que muda no Omie" pendingLabel="Preparando a prévia…" onCancel={onFechar} erro={erro} fixo="lateral" />
    </form>
  );
}
