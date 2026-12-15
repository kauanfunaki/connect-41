"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";
import { TIPOS_DE_PARCELAMENTO } from "@/lib/dp2/parcelamentos";
import { criarParcelamentoAction, excluirParcelamentoAction, pagarParcelaAction } from "@/app/(app)/dp/actions";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

/**
 * Os parcelamentos de encargos no Painel do DP (09/12/2026, MEL-1280, escolha
 * P3 da página de opções do DP): "+ Cadastrar parcelamento" na linha de título
 * abre uma janela com o rodapé padrão; "Marcar paga" abre uma janela pequena
 * (data e valor pago); Excluir e "Desfazer o pagamento" vão no "⋯". Antes o
 * cadastro era um formulário sempre aberto no fim do painel e a data e o valor
 * pago ficavam dentro da célula da parcela.
 */

/** A ação da janela: o resultado no aviso rápido, a janela fecha e a tela relê. */
function useAcaoDaJanela(acao: AcaoDoDp2, fechar: () => void) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao, null);
  const visto = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado?.ok || visto.current === estado) return;
    visto.current = estado;
    avisos?.success(estado.texto);
    fechar();
    router.refresh();
  }, [estado, avisos, fechar, router]);
  const aoEnviar = (e: React.FormEvent<HTMLFormElement>) => {
    // onSubmit, e não action={enviar}: com action o React limpa o formulário
    // ao terminar, e quem errou um campo perdia o que tinha digitado.
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(() => enviar(dados));
  };
  return { aoEnviar, enviando, erro: estado && !estado.ok ? estado.texto : undefined };
}

export function CadastrarParcelamento({ empresas, empresaInicial }: { empresas: { id: string; nome: string }[]; empresaInicial: string | null }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button size="xs" variant="secondary" onClick={() => setAberta(true)}>
        <Plus size={12} /> Cadastrar parcelamento
      </Button>
      {aberta && <JanelaDoParcelamento empresas={empresas} empresaInicial={empresaInicial} fechar={() => setAberta(false)} />}
    </>
  );
}

function JanelaDoParcelamento({ empresas, empresaInicial, fechar }: { empresas: { id: string; nome: string }[]; empresaInicial: string | null; fechar: () => void }) {
  const { aoEnviar, enviando, erro } = useAcaoDaJanela(criarParcelamentoAction, fechar);
  return (
    <Modal open onClose={fechar} title="Cadastrar parcelamento" maxWidth="max-w-2xl">
      <p className="text-helper text-fg-muted -mt-1 mb-3">O pedido e as guias continuam no e-CAC, no Regularize ou na Caixa; aqui o DP acompanha as parcelas e marca as pagas.</p>
      <form onSubmit={aoEnviar}>
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Empresa" htmlFor="parc-empresa" className="sm:col-span-2">
            <EscolhaComBusca
              id="parc-empresa"
              name="companyId"
              opcoes={empresas.map((e) => ({ value: e.id, label: e.nome }))}
              defaultValue={empresaInicial ?? ""}
              required
              mensagemObrigatoria="Escolha a empresa do parcelamento."
            />
          </CampoForm>
          <CampoForm label="Tipo" htmlFor="parc-tipo">
            <Select id="parc-tipo" name="tipo" defaultValue="INSS_RFB">
              {Object.entries(TIPOS_DE_PARCELAMENTO).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Número do parcelamento" htmlFor="parc-numero">
            <Input id="parc-numero" name="numero" maxLength={40} required />
          </CampoForm>
          <CampoForm label="Valor consolidado" htmlFor="parc-valor">
            <CampoComMascara id="parc-valor" name="valorConsolidado" mascara="dinheiro" required />
          </CampoForm>
          <CampoForm label="Parcelas" htmlFor="parc-qtd">
            <CampoComMascara id="parc-qtd" name="quantidade" mascara="inteiro" maxDigitos={3} required />
          </CampoForm>
          <CampoForm label="Vencimento da 1ª parcela" htmlFor="parc-venc">
            <CampoData id="parc-venc" name="primeiroVencimento" required />
          </CampoForm>
          <CampoForm label="Observação" htmlFor="parc-obs">
            <Input id="parc-obs" name="observacao" maxLength={300} placeholder="Competências 01 a 06/2026" />
          </CampoForm>
        </div>
        <FormFooter fixo="modal" pending={enviando} submitLabel="Cadastrar parcelamento" pendingLabel="Cadastrando…" onCancel={fechar} erro={erro} />
      </form>
    </Modal>
  );
}

/** "Marcar paga" da primeira parcela em aberto: a janela pequena com a data e o valor pago. */
export function MarcarParcelaPaga({ parcelaId, descricao, valor, hoje }: { parcelaId: string; descricao: string; valor: string; hoje: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button size="xs" variant="secondary" onClick={() => setAberta(true)}>
        Marcar paga
      </Button>
      {aberta && <JanelaDoPagamento parcelaId={parcelaId} descricao={descricao} valor={valor} hoje={hoje} fechar={() => setAberta(false)} />}
    </>
  );
}

function JanelaDoPagamento({ parcelaId, descricao, valor, hoje, fechar }: { parcelaId: string; descricao: string; valor: string; hoje: string; fechar: () => void }) {
  const { aoEnviar, enviando, erro } = useAcaoDaJanela(pagarParcelaAction, fechar);
  return (
    <Modal open onClose={fechar} title="Marcar a parcela como paga" maxWidth="max-w-md">
      <p className="text-helper text-fg-muted -mt-1 mb-3">{descricao}</p>
      <form onSubmit={aoEnviar}>
        <input type="hidden" name="parcelaId" value={parcelaId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Pago em" htmlFor={`pg-${parcelaId}`}>
            <CampoData id={`pg-${parcelaId}`} name="pagaEm" defaultValue={hoje} required />
          </CampoForm>
          <CampoForm label="Valor pago" htmlFor={`pv-${parcelaId}`} dica="Vazio: o valor da parcela. Com juros ou multa, o valor efetivamente pago.">
            <CampoComMascara id={`pv-${parcelaId}`} name="valorPago" mascara="dinheiro" placeholder={valor} />
          </CampoForm>
        </div>
        <FormFooter fixo="modal" pending={enviando} submitLabel="Marcar paga" pendingLabel="Marcando…" onCancel={fechar} erro={erro} />
      </form>
    </Modal>
  );
}

/** Chama a ação de um botão do "⋯" com os campos dados; devolve o resultado. */
async function chamar(acao: AcaoDoDp2, campos: Record<string, string>): Promise<EstadoDoDp2> {
  const dados = new FormData();
  for (const [k, v] of Object.entries(campos)) dados.set(k, v);
  try {
    return await acao(null, dados);
  } catch {
    return { ok: false, texto: "Não deu para concluir. Tente de novo." };
  }
}

/** O "⋯" da parcela paga: desfazer o pagamento (volta para em aberto). */
export function MenuDaParcelaPaga({ parcelaId, numero }: { parcelaId: string; numero: string }) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  return (
    <MenuDeMaisAcoes rotulo={`Ações da parcela ${numero}`} width={220} sempreMenu>
      {({ close }) => (
        <ItemDoMenu
          icone={<RotateCcw />}
          onClick={async () => {
            close();
            const r = await chamar(pagarParcelaAction, { parcelaId, desfazer: "1" });
            if (r?.ok) {
              avisos?.success(r.texto);
              router.refresh();
            } else avisos?.error(r?.texto ?? "Não deu para desfazer.");
          }}
        >
          Desfazer o pagamento
        </ItemDoMenu>
      )}
    </MenuDeMaisAcoes>
  );
}

/** O "⋯" do parcelamento: Excluir, em vermelho, com confirmação. */
export function MenuDoParcelamento({ parcelamentoId, numero }: { parcelamentoId: string; numero: string }) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const [perguntando, setPerguntando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const excluir = async () => {
    setExcluindo(true);
    setErro(null);
    const r = await chamar(excluirParcelamentoAction, { parcelamentoId });
    setExcluindo(false);
    if (r?.ok) {
      setPerguntando(false);
      avisos?.success(r.texto);
      router.refresh();
    } else setErro(r?.texto ?? "Não deu para excluir.");
  };
  return (
    <>
      <MenuDeMaisAcoes rotulo={`Ações do parcelamento ${numero}`} width={200}>
        {({ close }) => (
          <ItemDoMenu
            icone={<Trash2 />}
            danger
            onClick={() => {
              close();
              setPerguntando(true);
            }}
          >
            Excluir
          </ItemDoMenu>
        )}
      </MenuDeMaisAcoes>
      <ConfirmDialog
        open={perguntando}
        title="Excluir o parcelamento?"
        description={`O parcelamento ${numero} e as parcelas saem do Connect (não muda nada no e-CAC, no Regularize ou na Caixa).`}
        confirmLabel="Excluir"
        pendingLabel="Excluindo…"
        destructive
        pending={excluindo}
        error={erro}
        onConfirm={() => void excluir()}
        onCancel={() => {
          setPerguntando(false);
          setErro(null);
        }}
      />
    </>
  );
}
