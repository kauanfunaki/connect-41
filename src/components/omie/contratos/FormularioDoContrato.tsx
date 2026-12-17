"use client";

// Incluir e alterar contrato de serviço no Omie pelo Connect (08/12/2026,
// FUN-1262). O formulário termina na prévia (`PreviaNoOmie`): o que muda no
// Omie, campo a campo, antes de gravar. Só entram os cadastros que o Omie da
// empresa conhece (com o código do Omie) e os serviços do cadastro do Omie.
//
// - "Novo contrato no Omie" (o cabeçalho da tela): cliente, número, serviços,
//   frequência, dia do faturamento, vigência, vencimento, categoria,
//   departamento, projeto, conta corrente e o que vai por e-mail. Nasce em
//   preparação; "Ativar no Omie" é depois, com a prévia.
// - "Editar no Omie" (a gaveta do contrato): os mesmos campos menos o cliente;
//   serviço que já está no contrato se altera, não se tira (o Omie tira pelo
//   ExcluirItem, que o Connect não chama).

import { useEffect, useId, useState, useTransition } from "react";
import { CloudUpload, Pencil, Plus, X } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToast } from "@/components/ui/Toast";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { FREQUENCIAS_PADRAO, type ContratoNaTela, type FormularioDoContrato } from "@/lib/integracoes/omie/contratos";
import type { PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import type { OpcoesDoContrato } from "@/lib/integracoes/omie/contratosServidor";
import {
  confirmarAlteracaoDoContrato,
  confirmarInclusaoDoContrato,
  opcoesDoContratoNoOmie,
  previaDaAlteracaoDoContrato,
  previaDaInclusaoDoContrato,
} from "@/app/(app)/contratos-de-servico/actions";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

type PreviaPronta = Extract<PreviaParaATela, { ok: true }>;
type Opcoes = Extract<OpcoesDoContrato, { ok: true }>;
type LinhaDoServico = { chave: string; codigo: string | null; servico: string; descricao: string; quantidade: string; valorUnitario: string };

/** "1.234,56" — como o campo de valor recebe. */
const noCampo = (centavos: number) => Number(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantidadeNoCampo = (n: number) => String(n).replace(".", ",");
let sequencia = 0;
const novaChave = () => `linha-${++sequencia}`;

/** O botão "Novo contrato no Omie" do cabeçalho, com o painel. */
export function NovoContratoNoOmie({ companyId, hojeISO }: { companyId: string; hojeISO: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button onClick={() => setAberto(true)}>
        <CloudUpload size={14} /> Novo contrato no Omie
      </Button>
      {aberto && <PainelDoContrato companyId={companyId} hojeISO={hojeISO} contrato={null} onFechar={() => setAberto(false)} />}
    </>
  );
}

/** "Editar no Omie" da gaveta do contrato. */
export function EditarContratoNoOmie({ companyId, hojeISO, contrato, desabilitado }: { companyId: string; hojeISO: string; contrato: ContratoNaTela; desabilitado: string | null }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAberto(true)} disabled={!!desabilitado} data-dica={desabilitado ?? undefined}>
        <Pencil size={14} /> Editar no Omie
      </Button>
      {aberto && <PainelDoContrato companyId={companyId} hojeISO={hojeISO} contrato={contrato} onFechar={() => setAberto(false)} />}
    </>
  );
}

function PainelDoContrato({ companyId, hojeISO, contrato, onFechar }: { companyId: string; hojeISO: string; contrato: ContratoNaTela | null; onFechar: () => void }) {
  const [opcoes, setOpcoes] = useState<OpcoesDoContrato | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const toast = useToast();
  useEffect(() => {
    let vivo = true;
    void opcoesDoContratoNoOmie(companyId).then((o) => vivo && setOpcoes(o));
    return () => {
      vivo = false;
    };
  }, [companyId]);
  return (
    <SlideOver open onClose={() => !ocupado && onFechar()} title={contrato ? `Editar o contrato de ${contrato.cliente}` : "Novo contrato de serviço no Omie"} width="max-w-2xl">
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
        <Formulario
          companyId={companyId}
          hojeISO={hojeISO}
          contrato={contrato}
          opcoes={opcoes}
          aoMudarOcupado={setOcupado}
          onFechar={onFechar}
          onFeito={(mensagem, aviso) => {
            onFechar();
            if (aviso) toast.show(`${mensagem} ${aviso}`);
            else toast.success(mensagem);
          }}
        />
      )}
    </SlideOver>
  );
}

function idPeloCodigo(lista: { id: string; omieCode: string }[], codigo: string | null | undefined): string {
  return codigo ? (lista.find((o) => o.omieCode === codigo)?.id ?? "") : "";
}

function Formulario({
  companyId,
  hojeISO,
  contrato: c,
  opcoes: o,
  aoMudarOcupado,
  onFechar,
  onFeito,
}: {
  companyId: string;
  hojeISO: string;
  contrato: ContratoNaTela | null;
  opcoes: Opcoes;
  aoMudarOcupado: (b: boolean) => void;
  onFechar: () => void;
  onFeito: (mensagem: string, aviso: string | null) => void;
}) {
  const id = useId();
  const [clienteId, setClienteId] = useState("");
  const [numero, setNumero] = useState(c?.numero ?? "");
  const [linhas, setLinhas] = useState<LinhaDoServico[]>(
    c && c.itens.length > 0
      ? c.itens.map((i) => ({
          chave: novaChave(),
          codigo: i.codigo,
          servico: i.servico ?? "",
          descricao: i.descricao,
          quantidade: quantidadeNoCampo(i.quantidade),
          valorUnitario: noCampo(i.valorUnitarioCentavos),
        }))
      : [{ chave: novaChave(), codigo: null, servico: "", descricao: "", quantidade: "1", valorUnitario: "" }]
  );
  const [frequencia, setFrequencia] = useState(c?.frequencia ?? "01");
  const [dia, setDia] = useState(c?.diaDoFaturamento ? String(c.diaDoFaturamento) : "");
  const [inicio, setInicio] = useState(c?.vigenciaInicio ?? hojeISO);
  const [fim, setFim] = useState(c?.vigenciaFim ?? "");
  const [vencimentoTipo, setVencimentoTipo] = useState<"dias" | "fixo">(c?.vencimento.tipo === "fixo" ? "fixo" : "dias");
  const [vencimento, setVencimento] = useState(
    c ? String((c.vencimento.tipo === "fixo" ? c.vencimento.diaFixo : c.vencimento.dias) ?? "") : "10"
  );
  const [categoriaId, setCategoriaId] = useState(idPeloCodigo(o.categorias, c?.categoria));
  const [centroId, setCentroId] = useState(idPeloCodigo(o.centros, c?.departamentos[0]?.codigo));
  const [projetoId, setProjetoId] = useState(idPeloCodigo(o.projetos, c?.projetoCodigo));
  const [contaId, setContaId] = useState(idPeloCodigo(o.contas, c?.contaCorrente) || (o.contas.length === 1 && !c ? o.contas[0]!.id : ""));
  const [email, setEmail] = useState({
    linkNfse: c?.email.linkNfse ?? true,
    boleto: c?.email.boleto ?? false,
    pix: c?.email.pix ?? false,
    recibo: c?.email.recibo ?? false,
  });
  const [enderecos, setEnderecos] = useState(c?.email.enderecos ?? "");
  const [observacao, setObservacao] = useState(c?.observacao ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<PreviaPronta | null>(null);
  const [pendente, startTransition] = useTransition();

  // Frequência que a empresa usa e o padrão não tem: entra na lista.
  const frequencias = { ...FREQUENCIAS_PADRAO, ...(c?.frequencia && !FREQUENCIAS_PADRAO[c.frequencia] ? { [c.frequencia]: c.frequenciaRotulo } : {}) };
  const mudarLinha = (chave: string, parte: Partial<LinhaDoServico>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...parte } : l)));

  const pedido = (): FormularioDoContrato => ({
    companyId,
    contratoId: c?.id ?? null,
    contraparteId: c ? null : clienteId,
    numero,
    diaDoFaturamento: dia,
    frequencia,
    vigenciaInicio: inicio,
    vigenciaFim: fim,
    vencimentoTipo,
    vencimentoDias: vencimento,
    categoriaId,
    projetoId: projetoId || null,
    centroId: centroId || null,
    contaBancariaId: contaId || null,
    itens: linhas.map(({ codigo, servico, descricao, quantidade, valorUnitario }) => ({ codigo, servico, descricao, quantidade, valorUnitario })),
    email: { ...email, enderecos },
    observacao,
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
        rotuloDoConfirmar={c ? "Alterar no Omie" : "Incluir no Omie"}
        onVoltar={() => {
          setPrevia(null);
          setErro(null);
        }}
        onConfirmar={() => {
          setErro(null);
          executar(
            () => (c ? confirmarAlteracaoDoContrato(pedido(), previa.versao) : confirmarInclusaoDoContrato(pedido(), previa.codigos[0] ?? "")),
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
          () => (c ? previaDaAlteracaoDoContrato(pedido()) : previaDaInclusaoDoContrato(pedido())),
          (r) => (r.ok ? setPrevia(r) : setErro(r.erro))
        );
      }}
    >
      <Aviso tom="marca" icone={<CloudUpload />}>
        {c
          ? `A alteração vai para o Omie da empresa ${o.empresaNome}; o próximo faturamento já sai com ela.`
          : `O contrato nasce no Omie da empresa ${o.empresaNome}, em preparação: o Omie só fatura depois de ativado.`}
      </Aviso>

      {c ? (
        <CampoForm label="Cliente" htmlFor={`${id}-cliente`} dica="O cliente não se troca num contrato: inclua um novo.">
          <Input id={`${id}-cliente`} value={c.cliente} disabled readOnly />
        </CampoForm>
      ) : (
        <CampoForm label="Cliente" htmlFor={`${id}-cliente`} required dica="Só os com CNPJ ou CPF: é por ele que o Connect acha o cliente no Omie.">
          <EscolhaComBusca
            id={`${id}-cliente`}
            opcoes={o.clientes.map((x) => ({ value: x.id, label: x.nome, busca: x.documento }))}
            value={clienteId}
            onChange={setClienteId}
            required
            mensagemObrigatoria="Escolha o cliente."
          />
        </CampoForm>
      )}
      <CampoForm label="Número do contrato" htmlFor={`${id}-numero`} dica="O número que a empresa dá ao contrato. Sai na descrição da nota, se o Omie estiver configurado assim.">
        <Input id={`${id}-numero`} maxLength={60} value={numero} onChange={(e) => setNumero(e.target.value)} />
      </CampoForm>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-label font-medium text-fg">Serviços</legend>
        {o.erroDosServicos && <Aviso tom="atencao">{o.erroDosServicos}</Aviso>}
        {linhas.map((l, i) => (
          <div key={l.chave} className="flex flex-col gap-2 rounded-md border border-border-soft p-3">
            <div className="flex items-end gap-2">
              <CampoForm label="Serviço do cadastro do Omie" htmlFor={`${id}-srv-${i}`} required className="min-w-0 flex-1">
                <Select
                  id={`${id}-srv-${i}`}
                  value={l.servico}
                  required
                  onChange={(e) => {
                    const s = o.servicos.find((x) => x.codigo === e.target.value);
                    mudarLinha(l.chave, {
                      servico: e.target.value,
                      descricao: l.descricao || s?.descricao || "",
                      valorUnitario: l.valorUnitario || (s?.precoUnitarioCentavos ? noCampo(s.precoUnitarioCentavos) : ""),
                    });
                  }}
                >
                  <option value="">Escolha o serviço</option>
                  {l.servico && !o.servicos.some((s) => s.codigo === l.servico) && <option value={l.servico}>Serviço {l.servico} do Omie</option>}
                  {o.servicos.map((s) => (
                    <option key={s.codigo} value={s.codigo}>
                      {s.descricao}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              {!l.codigo && linhas.length > 1 && (
                <IconButton aria-label="Tirar este serviço" variant="ghost" onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                  <X size={14} />
                </IconButton>
              )}
            </div>
            <CampoForm label="Descrição na nota" htmlFor={`${id}-desc-${i}`} required>
              <Input id={`${id}-desc-${i}`} maxLength={300} value={l.descricao} onChange={(e) => mudarLinha(l.chave, { descricao: e.target.value })} required />
            </CampoForm>
            <FieldGrid>
              <CampoForm label="Quantidade" htmlFor={`${id}-qtd-${i}`} required>
                <Input id={`${id}-qtd-${i}`} inputMode="decimal" value={l.quantidade} onChange={(e) => mudarLinha(l.chave, { quantidade: e.target.value })} required />
              </CampoForm>
              <CampoForm label="Valor unitário" htmlFor={`${id}-valor-${i}`} required>
                <Input id={`${id}-valor-${i}`} prefix="R$" inputMode="decimal" placeholder="0,00" value={l.valorUnitario} onChange={(e) => mudarLinha(l.chave, { valorUnitario: e.target.value })} required />
              </CampoForm>
            </FieldGrid>
          </div>
        ))}
        <div>
          <Button
            variant="adicionar"
            size="sm"
            disabled={linhas.length >= 30}
            onClick={() => setLinhas((ls) => [...ls, { chave: novaChave(), codigo: null, servico: "", descricao: "", quantidade: "1", valorUnitario: "" }])}
          >
            <Plus size={12} /> Adicionar serviço
          </Button>
        </div>
      </fieldset>

      <FieldGrid>
        <CampoForm label="Frequência" htmlFor={`${id}-freq`} required>
          <Select id={`${id}-freq`} value={frequencia} onChange={(e) => setFrequencia(e.target.value)} required>
            {Object.entries(frequencias).map(([codigo, nome]) => (
              <option key={codigo} value={codigo}>
                {nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Dia do faturamento" htmlFor={`${id}-dia`} required>
          <Input id={`${id}-dia`} type="number" min={1} max={31} value={dia} onChange={(e) => setDia(e.target.value)} required />
        </CampoForm>
        <CampoForm label="Início da vigência" htmlFor={`${id}-inicio`} required>
          <CampoData id={`${id}-inicio`} value={inicio} onChange={setInicio} required />
        </CampoForm>
        <CampoForm label="Fim da vigência" htmlFor={`${id}-fim`} dica="Vazio: sem data para acabar.">
          <CampoData id={`${id}-fim`} value={fim} onChange={setFim} />
        </CampoForm>
        <CampoForm label="Vencimento da conta" htmlFor={`${id}-venc-tipo`}>
          <Select id={`${id}-venc-tipo`} value={vencimentoTipo} onChange={(e) => setVencimentoTipo(e.target.value === "fixo" ? "fixo" : "dias")}>
            <option value="dias">Dias depois do faturamento</option>
            <option value="fixo">Dia fixo do mês</option>
          </Select>
        </CampoForm>
        <CampoForm label={vencimentoTipo === "fixo" ? "Dia do vencimento" : "Quantos dias"} htmlFor={`${id}-venc`} required>
          <Input id={`${id}-venc`} type="number" min={vencimentoTipo === "fixo" ? 1 : 0} max={vencimentoTipo === "fixo" ? 31 : 365} value={vencimento} onChange={(e) => setVencimento(e.target.value)} required />
        </CampoForm>
      </FieldGrid>

      <FieldGrid>
        <CampoForm label="Categoria" htmlFor={`${id}-cat`} required>
          <Select id={`${id}-cat`} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} required>
            <option value="">Escolha a categoria</option>
            {o.categorias.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Departamento" htmlFor={`${id}-dep`}>
          <Select id={`${id}-dep`} value={centroId} onChange={(e) => setCentroId(e.target.value)}>
            <option value="">Sem departamento</option>
            {o.centros.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Projeto" htmlFor={`${id}-proj`}>
          <Select id={`${id}-proj`} value={projetoId} onChange={(e) => setProjetoId(e.target.value)}>
            <option value="">Sem projeto</option>
            {o.projetos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <CampoForm label="Conta corrente" htmlFor={`${id}-conta`} dica="Onde o boleto e o PIX caem. Só as ligadas a uma conta corrente do Omie.">
          <Select id={`${id}-conta`} value={contaId} onChange={(e) => setContaId(e.target.value)}>
            <option value="">A padrão do Omie</option>
            {o.contas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
      </FieldGrid>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-label font-medium text-fg">Vai por e-mail ao cliente</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Checkbox id={`${id}-nfse`} label="Link da NFS-e" checked={email.linkNfse} onChange={(e) => setEmail((x) => ({ ...x, linkNfse: e.target.checked }))} />
          <Checkbox id={`${id}-boleto`} label="Boleto" checked={email.boleto} onChange={(e) => setEmail((x) => ({ ...x, boleto: e.target.checked }))} />
          <Checkbox id={`${id}-pix`} label="PIX" checked={email.pix} onChange={(e) => setEmail((x) => ({ ...x, pix: e.target.checked }))} />
          <Checkbox id={`${id}-recibo`} label="Recibo no lugar da NFS-e" checked={email.recibo} onChange={(e) => setEmail((x) => ({ ...x, recibo: e.target.checked }))} />
        </div>
        <CampoForm label="E-mails" htmlFor={`${id}-emails`} dica="Separados por vírgula. Vazio: o e-mail do cadastro do cliente no Omie.">
          <Input id={`${id}-emails`} maxLength={500} value={enderecos} onChange={(e) => setEnderecos(e.target.value)} />
        </CampoForm>
      </fieldset>

      <CampoForm label="Observação" htmlFor={`${id}-obs`} dica="Só no Omie; não sai na nota.">
        <Input id={`${id}-obs`} maxLength={1000} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </CampoForm>

      <FormFooter pending={pendente} submitLabel="Ver o que muda no Omie" pendingLabel="Preparando a prévia…" onCancel={onFechar} erro={erro} fixo="lateral" />
    </form>
  );
}
