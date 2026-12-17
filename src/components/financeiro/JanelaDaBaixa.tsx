"use client";

import { useId, useState, useTransition } from "react";
import { CheckCircle2, CloudUpload, FileDown, Lock, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { confirmarBaixaNoOmie, confirmarDesfazerNoOmie, previaDaBaixaNoOmie, previaDoDesfazerNoOmie } from "@/lib/financeiro/acoesNoOmie";
import type { PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import { SlideOver } from "@/components/ui/SlideOver";
import { Selo } from "@/components/ui/Selo";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatarReaisDeCentavos } from "@/lib/format";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { dadosDaBaixa, registrarPagamento, desfazerBaixa, type DadosDaBaixa, type BaixaDaConta } from "@/lib/financeiro/acoes";
import { contaSugeridaNaBaixa } from "@/lib/financeiro/contaPrevista";
import { cicloDaCompra, mesDoCiclo } from "@/lib/financeiro/cartao";
import { descricaoDaRegra, encargosDaBaixa } from "@/lib/financeiro/baixa/encargos";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

/** Os campos que a regra de juros e multa preenche (22/10/2026). */
type CampoDoEncargo = "juros" | "multa" | "desconto";

// A janela da baixa (19/10, lote C — pedidos 4 e 6 do BPO). Abre do botão
// Pagar/Receber e do "⋯ › Baixas" de Contas a pagar e a receber. Era um balão
// com a data só; agora pede a conta bancária, juros, multa e desconto, aceita
// valor menor que o saldo (baixa parcial) e lista as baixas que a conta já
// tem, para desfazer uma a uma.

type Carregado = Extract<DadosDaBaixa, { ok: true }>;

const dataBr = (key: string) => key.split("-").reverse().join("/");
const reais = (centavos: number) => formatarReaisDeCentavos(centavos);
/** "1.234,56" — como o campo de valor recebe. */
const noCampo = (centavos: number) => Number(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ORIGEM: Record<BaixaDaConta["origem"], string> = {
  MANUAL: "baixa manual",
  LANCAMENTO: "no lançamento",
  CONCILIACAO: "pela conciliação",
  TRANSFERENCIA: "transferência",
  OMIE: "pelo Omie",
  MIGRACAO: "anterior a 19/10",
};

/**
 * Como o `useConfirm`: `abrir(entryId)` e o elemento a pôr na tela. Abre na
 * hora, com "Carregando…", e busca saldo, contas bancárias e baixas — que são
 * da empresa da conta, e a tabela mistura empresas.
 */
export function useJanelaDaBaixa(hojeISO: string, aoTerminar?: (aviso: string | null) => void) {
  const [estado, setEstado] = useState<{ entryId: string; dados: DadosDaBaixa | null } | null>(null);

  function carregar(entryId: string) {
    void dadosDaBaixa(entryId).then((dados) =>
      setEstado((atual) => (atual && atual.entryId === entryId ? { entryId, dados } : atual))
    );
  }
  function abrir(entryId: string) {
    setEstado({ entryId, dados: null });
    carregar(entryId);
  }

  const janela = estado ? (
    <Janela
      key={estado.entryId}
      entryId={estado.entryId}
      dados={estado.dados}
      hojeISO={hojeISO}
      onFechar={() => setEstado(null)}
      onPago={(aviso) => {
        setEstado(null);
        aoTerminar?.(aviso);
      }}
      onDesfeito={() => carregar(estado.entryId)}
    />
  ) : null;
  return { abrir, janela };
}

function Janela({
  entryId,
  dados,
  hojeISO,
  onFechar,
  onPago,
  onDesfeito,
}: {
  entryId: string;
  dados: DadosDaBaixa | null;
  hojeISO: string;
  onFechar: () => void;
  onPago: (aviso: string | null) => void;
  onDesfeito: () => void;
}) {
  const [pendente, setPendente] = useState(false);
  const aPagar = dados?.ok ? dados.kind === "PAGAR" : true;
  return (
    // Painel lateral (Pagar/Receber A, página de opções de 04/11/2026): era uma
    // janela no meio da tela, com a frase "fornecedor · valor · já pago ·
    // saldo" numa linha só e a tabela das baixas rolando de lado.
    <SlideOver open onClose={() => !pendente && onFechar()} title={aPagar ? "Pagamento" : "Recebimento"} width="max-w-lg">
      {dados === null ? (
        <p className="py-6 text-center text-fs-2 text-fg-muted">Carregando…</p>
      ) : !dados.ok ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao" icone={<Lock />}>
            {dados.erro}
          </Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3">
            <p className="text-ui font-semibold text-fg break-words">{dados.contraparteNome}</p>
            {/* Valor, pago e saldo em números grandes, lado a lado. */}
            <dl className="grid grid-cols-3 gap-2">
              {[
                { rotulo: "Valor", valor: dados.valorCentavos, cor: "text-fg" },
                {
                  rotulo: aPagar ? "Pago" : "Recebido",
                  valor: dados.valorCentavos - dados.saldoCentavos,
                  cor: dados.saldoCentavos < dados.valorCentavos ? "text-success-fg" : "text-fg-muted",
                },
                { rotulo: "Saldo", valor: dados.saldoCentavos, cor: dados.saldoCentavos > 0 ? "text-fg" : "text-fg-muted" },
              ].map((n) => (
                <div key={n.rotulo} className="rounded-md border border-border bg-surface px-3 py-2">
                  <dt className="c41-rotulo">{n.rotulo}</dt>
                  <dd className={`mt-0.5 text-fs-4 font-semibold tabular-nums ${n.cor}`}>{reais(n.valor)}</dd>
                </div>
              ))}
            </dl>
          </div>

          {dados.saldoCentavos > 0 &&
            (dados.bloqueio ? (
              <Aviso tom="atencao" icone={<Lock />}>
                {dados.bloqueio}
              </Aviso>
            ) : (
              <FormularioDaBaixa entryId={entryId} dados={dados} hojeISO={hojeISO} aoMudarPendente={setPendente} onPago={onPago} onCancelar={onFechar} />
            ))}

          {dados.baixas.length > 0 && <ListaDeBaixas baixas={dados.baixas} aPagar={aPagar} omie={dados.omie} onDesfeito={onDesfeito} />}

          {dados.saldoCentavos === 0 && (
            <RodapeDaJanela>
              <Button variant="secondary" onClick={onFechar}>
                Fechar
              </Button>
            </RodapeDaJanela>
          )}
        </div>
      )}
    </SlideOver>
  );
}

function FormularioDaBaixa({
  entryId,
  dados,
  hojeISO,
  aoMudarPendente,
  onPago,
  onCancelar,
}: {
  entryId: string;
  dados: Carregado;
  hojeISO: string;
  aoMudarPendente: (p: boolean) => void;
  onPago: (aviso: string | null) => void;
  onCancelar: () => void;
}) {
  const id = useId();
  const aPagar = dados.kind === "PAGAR";
  // A prevista no título (lote D, 20/10), se ainda ativa — banco, caixinha, cartão ou outra —; senão a única conta da empresa.
  const contaSugerida = [...dados.cartoes, ...dados.outras].some((c) => c.id === dados.contaPrevistaId)
    ? dados.contaPrevistaId!
    : contaSugeridaNaBaixa(dados.contas, dados.contaPrevistaId);
  const [contaEscolhida, setContaEscolhida] = useState(contaSugerida);
  const [dataKey, setDataKey] = useState(hojeISO);
  // O adiantamento de quem é a conta (lote D, 20/10): a baixa sai dele, e o banco não se mexe.
  const peloAdiantamento = dados.adiantamento !== null && contaEscolhida === dados.adiantamento.contaId;
  // O cartão de crédito (lote D, 20/10): a compra entra na fatura do ciclo do dia.
  const cartao = dados.cartoes.find((c) => c.id === contaEscolhida) ?? null;
  const fatura = cartao && dataKey ? cicloDaCompra(dataKey, cartao) : null;
  // As fora do caixa — empréstimo, administradora de cartões… (lote D, 20/10): a baixa não mexe no caixa.
  const outra = dados.outras.find((c) => c.id === contaEscolhida) ?? null;
  const semConta = dados.contas.length === 0 && !dados.adiantamento && dados.cartoes.length === 0 && dados.outras.length === 0;
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const [valor, setValor] = useState(noCampo(dados.saldoCentavos));
  const [digitado, setDigitado] = useState<Record<CampoDoEncargo, string>>({ juros: "", multa: "", desconto: "" });
  // Juros e multa pelo atraso (22/10/2026): com regra, os três campos vêm
  // calculados pela data e pelo valor da baixa, e acompanham as mudanças até a
  // pessoa digitar neles — daí vale o que ela digitou. Sem regra, ficam vazios
  // (zero), como antes.
  const [aMao, setAMao] = useState<ReadonlySet<CampoDoEncargo>>(new Set());

  // O total ao vivo: o que vai bater com a linha do extrato.
  const lido = (t: string) => (t.trim() === "" ? 0 : centavosDeTexto(t));
  const regra = dados.regraDeEncargos;
  const calculado = encargosDaBaixa({ principalCentavos: lido(valor) ?? 0, vencimentoKey: dados.vencimentoKey, pagamentoKey: dataKey }, regra);
  const doCampo = (c: CampoDoEncargo, centavos: number) => (aMao.has(c) || !regra ? digitado[c] : centavos ? noCampo(centavos) : "");
  const juros = doCampo("juros", calculado.jurosCentavos);
  const multa = doCampo("multa", calculado.multaCentavos);
  const desconto = doCampo("desconto", calculado.descontoCentavos);
  const digitar = (c: CampoDoEncargo) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const texto = e.target.value;
    setDigitado((d) => ({ ...d, [c]: texto }));
    setAMao((m) => new Set(m).add(c));
  };
  const partes = [lido(valor), lido(juros), lido(multa), lido(desconto)];
  const legivel = partes.every((p) => p !== null);
  const [p, j, m, d] = partes.map((x) => x ?? 0) as [number, number, number, number];
  const total = p + j + m - d;
  const saldoDepois = dados.saldoCentavos - p;
  // Pelo Omie (08/12/2026, MEL-1150 fase 2): o formulário pede a prévia, e a
  // prévia confirma. O formulário fica montado (escondido) para o "Voltar".
  const omie = dados.omie;
  const [previa, setPrevia] = useState<{ form: FormData; resposta: Extract<PreviaParaATela, { ok: true }> } | null>(null);
  const [erroDaPrevia, setErroDaPrevia] = useState<string | null>(null);

  function confirmarNoOmie() {
    if (!previa) return;
    const form = previa.form;
    form.set("versao", previa.resposta.versao);
    setErroDaPrevia(null);
    aoMudarPendente(true);
    startTransition(async () => {
      const r = await confirmarBaixaNoOmie(form);
      aoMudarPendente(false);
      if (!r.ok) setErroDaPrevia(r.erro);
      else onPago(r.aviso ?? (saldoDepois > 0 ? `Baixa parcial lançada no Omie — a conta continua em aberto com ${reais(saldoDepois)}.` : null));
    });
  }

  return (
    <>
    {previa && omie && (
      <PreviaNoOmie
        empresa={previa.resposta.empresa}
        previas={previa.resposta.previas}
        pendente={pendente}
        erro={erroDaPrevia}
        rotuloDoConfirmar={aPagar ? "Lançar o pagamento no Omie" : "Lançar o recebimento no Omie"}
        onConfirmar={confirmarNoOmie}
        onVoltar={() => {
          setPrevia(null);
          setErroDaPrevia(null);
        }}
        rodape="lateral"
      />
    )}
    <form
      className={`flex flex-col gap-4 ${previa ? "hidden" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        setErro(null);
        aoMudarPendente(true);
        startTransition(async () => {
          if (omie) {
            const r = await previaDaBaixaNoOmie(form);
            aoMudarPendente(false);
            if (!r.ok) setErro(r.erro);
            else setPrevia({ form, resposta: r });
            return;
          }
          const r = await registrarPagamento(form);
          aoMudarPendente(false);
          if ("error" in r) setErro(r.error);
          else onPago(r.quitada ? null : `Baixa parcial registrada — a conta continua em aberto com ${reais(saldoDepois)}.`);
        });
      }}
    >
      {omie && (
        <Aviso tom="marca" icone={<CloudUpload />}>
          Esta conta vem do Omie: o {aPagar ? "pagamento" : "recebimento"} vai para o Omie da empresa {omie.empresa}. Antes de gravar, o Connect mostra o
          que muda lá.
        </Aviso>
      )}
      <input type="hidden" name="entryId" value={entryId} />
      <FieldGrid>
        <CampoForm label={aPagar ? "Data do pagamento" : "Data do recebimento"} htmlFor={`${id}-data`} required>
          <CampoData id={`${id}-data`} name="data" defaultValue={hojeISO} max={hojeISO} onChange={setDataKey} required />
        </CampoForm>
        <CampoForm
          label={aPagar ? "Saiu da conta" : "Entrou na conta"}
          htmlFor={`${id}-conta`}
          travado={
            semConta
              ? dados.omie
                ? "Nenhuma conta desta empresa está ligada a uma conta corrente do Omie — o \"Ler agora\" liga as contas pelo banco e pelo número."
                : "Nenhuma conta bancária cadastrada nesta empresa (Finanças › Conciliação bancária)."
              : undefined
          }
          dica={semConta ? undefined : "É a conta que a conciliação procura."}
          helper={
            peloAdiantamento
              ? `Usa o adiantamento: o banco não se mexe agora — o dinheiro saiu quando se adiantou. Disponível: ${reais(dados.adiantamento!.disponivelCentavos)}.`
              : cartao
                ? fatura
                  ? `Entra na fatura de ${mesDoCiclo(fatura.ciclo)}, que fecha em ${dataBr(fatura.fechamentoKey)} e vence em ${dataBr(fatura.vencimentoKey)}. O banco não se mexe agora: o dinheiro sai quando a fatura for paga.`
                  : "Entra na fatura do ciclo da data do pagamento."
                : outra
                  ? `Fica em ${outra.nome}, fora do caixa: o dinheiro anda quando ela for transferida para o banco (ou do banco para ela).`
                  : !semConta && contaSugerida && contaSugerida === dados.contaPrevistaId && contaEscolhida === contaSugerida
                    ? "A prevista no título."
                    : undefined
          }
        >
          <Select
            id={`${id}-conta`}
            name="contaBancariaId"
            value={contaEscolhida}
            onChange={(e) => setContaEscolhida(e.target.value)}
            disabled={semConta}
            required={!!dados.omie}
          >
            {/* No Omie a conta corrente é obrigatória na baixa. */}
            <option value="">{dados.omie ? "Escolha a conta corrente" : "Não informada"}</option>
            {dados.contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
            {dados.adiantamento && (
              <option value={dados.adiantamento.contaId}>
                {dados.adiantamento.nome} — disponível {reais(dados.adiantamento.disponivelCentavos)}
              </option>
            )}
            {dados.cartoes.length > 0 && (
              <optgroup label="Cartão de crédito">
                {dados.cartoes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </optgroup>
            )}
            {dados.outras.length > 0 && (
              <optgroup label="Fora do caixa">
                {dados.outras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </CampoForm>
      </FieldGrid>

      <FieldGrid columns="sm:grid-cols-2 lg:grid-cols-4">
        <CampoForm
          label="Valor da baixa"
          htmlFor={`${id}-valor`}
          required
          helper={legivel && p > 0 && p < dados.saldoCentavos ? `Parcial: fica ${reais(saldoDepois)} em aberto.` : undefined}
          dica="Vem com o saldo do título. Menos que o saldo é baixa parcial."
        >
          <Input id={`${id}-valor`} name="valor" prefix="R$" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required />
        </CampoForm>
        <CampoForm label="Juros" htmlFor={`${id}-juros`}>
          <Input id={`${id}-juros`} name="juros" prefix="R$" inputMode="decimal" value={juros} onChange={digitar("juros")} placeholder="0,00" />
        </CampoForm>
        <CampoForm label="Multa" htmlFor={`${id}-multa`}>
          <Input id={`${id}-multa`} name="multa" prefix="R$" inputMode="decimal" value={multa} onChange={digitar("multa")} placeholder="0,00" />
        </CampoForm>
        <CampoForm label="Desconto" htmlFor={`${id}-desconto`}>
          <Input id={`${id}-desconto`} name="desconto" prefix="R$" inputMode="decimal" value={desconto} onChange={digitar("desconto")} placeholder="0,00" />
        </CampoForm>
      </FieldGrid>

      {regra && (
        <p className="-mt-2 text-helper text-fg-muted">
          {calculado.diasDeAtraso > 0
            ? `${calculado.diasDeAtraso} ${calculado.diasDeAtraso === 1 ? "dia" : "dias"} depois do vencimento (${dataBr(dados.vencimentoKey)}). `
            : `Até o vencimento (${dataBr(dados.vencimentoKey)}). `}
          Calculado pela regra {regra.origem === "contraparte" ? (aPagar ? "do fornecedor" : "do cliente") : "da empresa"}: {descricaoDaRegra(regra).toLowerCase()}.
          {aMao.size > 0 && (
            <>
              {" "}
              <Button variant="link" onClick={() => setAMao(new Set())}>
                Recalcular
              </Button>
            </>
          )}
        </p>
      )}

      <CampoForm label="Observação" htmlFor={`${id}-obs`}>
        <Input id={`${id}-obs`} name="observacao" maxLength={255} placeholder="Ex.: pago com atraso, juros do boleto" />
      </CampoForm>

      <p className="text-ui text-fg-secondary">
        Total {aPagar ? "pago" : "recebido"}:{" "}
        <strong className="text-fg tabular-nums">{legivel && total >= 0 ? reais(total) : "—"}</strong>
        <span className="text-helper text-fg-muted"> · valor + juros + multa − desconto</span>
      </p>

      <FormFooter
        pending={pendente}
        submitLabel={omie ? "Ver o que muda no Omie" : aPagar ? "Registrar pagamento" : "Registrar recebimento"}
        pendingLabel={omie ? "Preparando a prévia…" : "Registrando…"}
        onCancel={onCancelar}
        erro={erro}
      />
    </form>
    </>
  );
}

function ListaDeBaixas({
  baixas,
  aPagar,
  omie,
  onDesfeito,
}: {
  baixas: BaixaDaConta[];
  aPagar: boolean;
  /** A conta vem do Omie (08/12/2026): a baixa de lá se desfaz no Omie, com prévia, pelo administrador do setor. */
  omie: Carregado["omie"];
  onDesfeito: () => void;
}) {
  const { dialog, requestConfirm } = useConfirm();
  const [noOmie, setNoOmie] = useState<{ baixa: BaixaDaConta; resposta: Extract<PreviaParaATela, { ok: true }> } | null>(null);
  const [erroNoOmie, setErroNoOmie] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const doOmie = (b: BaixaDaConta) => !!omie && (b.origem === "OMIE" || b.origem === "MIGRACAO");

  function desfazer(b: BaixaDaConta) {
    if (doOmie(b)) {
      setErroNoOmie(null);
      startTransition(async () => {
        const r = await previaDoDesfazerNoOmie(b.id);
        if (!r.ok) setErroNoOmie(r.erro);
        else setNoOmie({ baixa: b, resposta: r });
      });
      return;
    }
    requestConfirm(
      {
        title: aPagar ? "Desfazer este pagamento?" : "Desfazer este recebimento?",
        description: `A baixa de ${reais(b.caixaCentavos)} em ${dataBr(b.dataKey)} sai, e o valor volta para o saldo em aberto da conta.`,
        confirmLabel: "Desfazer",
        destructive: true,
      },
      async () => {
        const r = await desfazerBaixa(b.id);
        if (r?.error) throw new Error(r.error);
        onDesfeito();
      }
    );
  }

  // Uma baixa por bloco (04/11/2026): a tabela de sete colunas pedia 640px e
  // rolava de lado; "conciliada" e o recibo ficavam miúdos no fim da linha.
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-label font-semibold text-fg">{baixas.length === 1 ? "Baixa desta conta" : `As ${baixas.length} baixas desta conta`}</h3>
      <ul className="flex flex-col gap-2">
        {baixas.map((b) => {
          const encargos = b.jurosCentavos + b.multaCentavos;
          const detalhe = [
            encargos > 0 && `${reais(b.principalCentavos)} + ${reais(encargos)} de encargos`,
            b.descontoCentavos > 0 && `${reais(b.descontoCentavos)} de desconto`,
          ].filter(Boolean);
          return (
            <li key={b.id} className="flex flex-col gap-2 rounded-md border border-border px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="text-ui font-semibold tabular-nums text-fg">{dataBr(b.dataKey)}</span>
                  <span className="block text-micro text-fg-muted">
                    {[ORIGEM[b.origem], b.contaNome].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-ui font-semibold tabular-nums text-fg whitespace-nowrap">{reais(b.caixaCentavos)}</span>
              </div>
              {(detalhe.length > 0 || b.observacao) && (
                <p className="text-micro text-fg-muted tabular-nums">{[...detalhe, b.observacao].filter(Boolean).join(" · ")}</p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {b.conciliada ? (
                  <Selo tom="sucesso">
                    <CheckCircle2 size={12} aria-hidden /> Conciliada
                  </Selo>
                ) : doOmie(b) && !omie?.podeDesfazer ? (
                  // Desfazer no Omie é do administrador do setor (a regra da base, fase 1).
                  <span title="Só o administrador do setor desfaz no Omie." className="inline-flex">
                    <Button variant="ghost" size="xs" disabled>
                      <Undo2 size={12} /> Desfazer no Omie
                    </Button>
                  </span>
                ) : (
                  <Button variant="ghost" size="xs" onClick={() => desfazer(b)} disabled={pendente}>
                    <Undo2 size={12} /> {doOmie(b) ? "Desfazer no Omie" : "Desfazer"}
                  </Button>
                )}
                {/* O recibo da baixa em PDF (22/10/2026): só leitura, sai de toda baixa. */}
                <Button href={`/api/financeiro/baixas/${b.id}/recibo`} download variant="secondary" size="xs" className="ml-auto">
                  <FileDown size={12} /> Baixar recibo
                </Button>
              </div>
              {b.conciliada && <p className="text-micro text-fg-muted">Para desfazer, use a Conciliação: ela devolve a linha do extrato junto.</p>}
            </li>
          );
        })}
      </ul>
      {erroNoOmie && !noOmie && <Aviso>{erroNoOmie}</Aviso>}
      {dialog}
      {noOmie && (
        <Modal open onClose={() => !pendente && setNoOmie(null)} title={aPagar ? "Desfazer o pagamento no Omie" : "Desfazer o recebimento no Omie"} maxWidth="max-w-lg">
          <PreviaNoOmie
            empresa={noOmie.resposta.empresa}
            previas={noOmie.resposta.previas}
            pendente={pendente}
            erro={erroNoOmie}
            rotuloDoConfirmar={aPagar ? "Cancelar o pagamento no Omie" : "Cancelar o recebimento no Omie"}
            onVoltar={() => setNoOmie(null)}
            onConfirmar={() => {
              const alvo = noOmie;
              setErroNoOmie(null);
              startTransition(async () => {
                const r = await confirmarDesfazerNoOmie(alvo.baixa.id, alvo.resposta.versao);
                if (!r.ok) setErroNoOmie(r.erro);
                else {
                  setNoOmie(null);
                  onDesfeito();
                }
              });
            }}
          />
        </Modal>
      )}
    </div>
  );
}
