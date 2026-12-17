"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { ArrowLeft, RefreshCw, RotateCcw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Stepper } from "@/components/ui/Stepper";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ValorComTrocar } from "@/components/ui/ValorComTrocar";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { useToastSeHouver } from "@/components/ui/Toast";
import { SubtituloComDica } from "@/components/dp2/Secao";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";
import type { Opcao } from "@/components/shared/SearchableSelect";

/** Um valor que o Connect deduz: o automático, o que vale agora (o trocado, se houver) e como se lê. */
export type Deduzido = { automatico: string; valor: string; texto: string; origem: string; vazio?: string };

export type CamposDaRescisao = { pessoa: string; desligamento: string; motivo: string; aviso: string };

const ESPERA_MS = 600;
const AVISOS = [
  { value: "INDENIZADO", label: "Indenizado" },
  { value: "TRABALHADO", label: "Trabalhado" },
  { value: "DISPENSADO", label: "Dispensado" },
];

const sessao = {
  renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
  falha: (texto: string) => ({ ok: false, texto }),
  repassar: unstable_rethrow,
};

/**
 * "+ Nova rescisão" (09/12/2026, MEL-1280, escolhas RES1, RES2 e X16 da página
 * de opções do DP): a janela em passos — 1. Quem e quando; 2. o recibo, com o
 * que o Connect deduziu (férias vencidas, faltas, 13º adiantado) e o "trocar";
 * 3. Gravar, pelo rodapé. Era o simulador no alto da tela, com tudo digitado,
 * e a lista das gravadas no fim.
 *
 * O recibo é calculado no servidor, como antes: os campos vão para o endereço
 * da tela e o servidor devolve o recibo novo, sem remontar a janela. Quando a
 * pessoa já tem rescisão gravada, o aviso traz o "Refazer" (exclui a gravada),
 * no lugar do "exclua a gravada abaixo".
 */
export function JanelaDeRescisao({
  acao,
  excluir,
  companyId,
  endereco,
  fecharHref,
  gravadaHref,
  pessoas,
  motivos,
  campos,
  passo,
  deduzidos,
  dataAviso,
  saldoFgts,
  jaGravada,
  podeGravar,
  recibo,
}: {
  acao: AcaoDoDp2;
  excluir: AcaoDoDp2;
  companyId: string;
  /** O endereço da janela aberta, sem os campos (`/dp/rescisoes?empresa=…&nova=1`). */
  endereco: string;
  fecharHref: string;
  gravadaHref: string;
  pessoas: Opcao[];
  motivos: { value: string; label: string }[];
  campos: CamposDaRescisao;
  passo: 1 | 2;
  /** Nulo no passo 1 ou enquanto falta a pessoa ou o último dia. */
  deduzidos: { vencidos: Deduzido; faltas: Deduzido; adiantado: Deduzido; saldoFgts: Deduzido | null } | null;
  /** A data do aviso deduzida (campo 25 do TRCT e a carta, FUN-1277); nula quando o motivo não tem aviso. */
  dataAviso: string | null;
  saldoFgts: string;
  /** A rescisão já gravada da pessoa: o "Refazer" exclui antes de gravar a nova. */
  jaGravada: { id: string; texto: string } | null;
  podeGravar: boolean;
  recibo: React.ReactNode;
}) {
  const { ir, pendente } = useNavegarSemRecarregar();
  const formulario = useRef<HTMLFormElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisos = useToastSeHouver();
  const [quem, setQuem] = useState<CamposDaRescisao>(campos);
  const [refazendo, setRefazendo] = useState(false);
  const [excluindo, iniciarExclusao] = useTransition();
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>((anterior, dados) => chamarComSessao(() => acao(anterior, dados), sessao), null);

  useEffect(() => {
    if (!estado?.ok) return;
    avisos?.success(estado.texto);
    ir(gravadaHref);
    // Só quando a gravação termina.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);
  useEffect(() => () => {
    if (espera.current) clearTimeout(espera.current);
  }, []);

  /** O endereço com os campos: o servidor refaz o recibo. No passo 2, os trocados vão junto. */
  function enderecoCom(c: CamposDaRescisao, p: 1 | 2, comTrocados: boolean) {
    const q = new URLSearchParams(endereco.split("?")[1] ?? "");
    if (c.pessoa) q.set("pessoa", c.pessoa);
    if (c.desligamento) q.set("desligamento", c.desligamento);
    q.set("motivo", c.motivo);
    q.set("aviso", c.aviso);
    if (p === 2) q.set("passo", "2");
    if (comTrocados && formulario.current && deduzidos) {
      const fd = new FormData(formulario.current);
      for (const [campo, d] of [["vencidos", deduzidos.vencidos], ["faltas", deduzidos.faltas], ["adiantado", deduzidos.adiantado]] as const) {
        const v = String(fd.get(campo) ?? "").trim();
        if (v && v !== d.automatico) q.set(campo, v);
      }
      const saldo = String(fd.get("saldoFgts") ?? "").trim();
      if (saldo && saldo !== deduzidos.saldoFgts?.automatico) q.set("saldoFgts", saldo);
    }
    return `${endereco.split("?")[0]}?${q.toString()}`;
  }
  function atualizar() {
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => ir(enderecoCom(campos, 2, true), undefined, { substituir: true }), ESPERA_MS);
  }

  function refazer() {
    if (!jaGravada) return;
    const dados = new FormData();
    dados.set("rescisaoId", jaGravada.id);
    iniciarExclusao(async () => {
      const r = await chamarComSessao(() => excluir(null, dados), sessao);
      setRefazendo(false);
      if (r?.ok) avisos?.success(`${r.texto} Confira o recibo e grave a nova.`);
      else if (r) avisos?.error(r.texto);
    });
  }

  const passos = [
    { label: "Quem e quando", status: passo === 1 ? ("current" as const) : ("done" as const) },
    { label: "Recibo", status: passo === 2 ? ("current" as const) : ("upcoming" as const) },
    { label: "Gravar", status: "upcoming" as const },
  ];
  const nomeDaPessoa = pessoas.find((p) => p.value === campos.pessoa)?.label ?? "";
  const nomeDoMotivo = motivos.find((m) => m.value === campos.motivo)?.label ?? campos.motivo;
  const chave = `${campos.pessoa}|${campos.desligamento}`;

  return (
    <Modal open onClose={() => ir(fecharHref)} title="Nova rescisão" maxWidth="max-w-4xl">
      <div className="mb-5">
        <Stepper steps={passos} compacto onStepClick={(i) => i === 0 && passo === 2 && ir(enderecoCom(campos, 1, false), undefined, { substituir: true })} />
      </div>
      <form
        ref={formulario}
        onSubmit={(e) => {
          e.preventDefault();
          if (passo === 1) {
            ir(enderecoCom(quem, 2, false), undefined, { substituir: true });
            return;
          }
          const dados = new FormData(e.currentTarget);
          startTransition(() => enviar(dados));
        }}
        onChange={(e) => {
          if (passo !== 2) return;
          const nome = (e.target as unknown as HTMLInputElement).name;
          if (nome === "vencidos" || nome === "faltas" || nome === "adiantado" || nome === "saldoFgts") atualizar();
        }}
      >
        <input type="hidden" name="companyId" value={companyId} />
        {passo === 1 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Colaborador" htmlFor="resc-pessoa" required dica="Só aparece quem tem contrato no DP, em Colaboradores.">
              <EscolhaComBusca id="resc-pessoa" opcoes={pessoas} value={quem.pessoa} required placeholder="Digite o nome…" onChange={(v) => setQuem((q) => ({ ...q, pessoa: v }))} />
            </CampoForm>
            <CampoForm label="Último dia trabalhado" htmlFor="resc-desligamento" required>
              <CampoData id="resc-desligamento" value={quem.desligamento} required onChange={(v) => setQuem((q) => ({ ...q, desligamento: v }))} />
            </CampoForm>
            <CampoForm label="Motivo" htmlFor="resc-motivo">
              <Select id="resc-motivo" value={quem.motivo} onChange={(e) => setQuem((q) => ({ ...q, motivo: e.target.value }))}>
                {motivos.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Aviso prévio" htmlFor="resc-aviso">
              <Select id="resc-aviso" value={quem.aviso} onChange={(e) => setQuem((q) => ({ ...q, aviso: e.target.value }))}>
                {AVISOS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </Select>
            </CampoForm>
          </div>
        ) : (
          <>
            <input type="hidden" name="personId" value={campos.pessoa} />
            <input type="hidden" name="desligamento" value={campos.desligamento} />
            <input type="hidden" name="motivo" value={campos.motivo} />
            <input type="hidden" name="aviso" value={campos.aviso} />
            <p className="flex flex-wrap items-center gap-x-2 text-ui text-fg">
              <span className="font-medium">{nomeDaPessoa}</span>
              <span className="text-fg-muted">
                · último dia {campos.desligamento.split("-").reverse().join("/")} · {nomeDoMotivo} · aviso {AVISOS.find((a) => a.value === campos.aviso)?.label.toLowerCase()}
              </span>
              <Button type="button" variant="link" className="text-helper" onClick={() => ir(enderecoCom(campos, 1, false), undefined, { substituir: true })}>
                Alterar
              </Button>
            </p>
            {jaGravada && (
              <Aviso tom="info" className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>{jaGravada.texto}</span>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setRefazendo(true)}>
                    <RotateCcw size={14} aria-hidden="true" />
                    Refazer
                  </Button>
                </div>
              </Aviso>
            )}
            {deduzidos && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <ValorComTrocar
                  key={`vencidos|${chave}`}
                  rotulo="Férias vencidas"
                  name="vencidos"
                  valor={deduzidos.vencidos.automatico}
                  texto={deduzidos.vencidos.texto}
                  origem={deduzidos.vencidos.origem}
                  dica="Períodos aquisitivos completos e não gozados: 0, 1 ou 2."
                  trocadoDeInicio={deduzidos.vencidos.valor !== deduzidos.vencidos.automatico}
                >
                  <CampoForm label="Férias vencidas" htmlFor="resc-vencidos" dica="Períodos completos e não gozados: 0, 1 ou 2.">
                    <CampoNumero id="resc-vencidos" name="vencidos" min={0} max={2} defaultValue={deduzidos.vencidos.valor} />
                  </CampoForm>
                </ValorComTrocar>
                <ValorComTrocar
                  key={`faltas|${chave}`}
                  rotulo="Faltas no período atual"
                  name="faltas"
                  valor={deduzidos.faltas.automatico}
                  texto={deduzidos.faltas.texto}
                  origem={deduzidos.faltas.origem}
                  trocadoDeInicio={deduzidos.faltas.valor !== deduzidos.faltas.automatico}
                >
                  <CampoForm label="Faltas no período atual" htmlFor="resc-faltas">
                    <CampoNumero id="resc-faltas" name="faltas" min={0} defaultValue={deduzidos.faltas.valor} />
                  </CampoForm>
                </ValorComTrocar>
                <ValorComTrocar
                  key={`adiantado|${chave}`}
                  rotulo="13º já adiantado"
                  name="adiantado"
                  valor={deduzidos.adiantado.automatico}
                  texto={deduzidos.adiantado.texto}
                  origem={deduzidos.adiantado.origem}
                  vazio={deduzidos.adiantado.vazio}
                  trocadoDeInicio={deduzidos.adiantado.valor !== deduzidos.adiantado.automatico}
                >
                  <CampoForm label="13º já adiantado" htmlFor="resc-adiantado">
                    <CampoComMascara id="resc-adiantado" name="adiantado" mascara="dinheiro" defaultValue={deduzidos.adiantado.valor} />
                  </CampoForm>
                </ValorComTrocar>
                {deduzidos.saldoFgts ? (
                  <ValorComTrocar
                    key={`saldo|${chave}`}
                    rotulo="Saldo do FGTS"
                    name="saldoFgts"
                    valor={deduzidos.saldoFgts.automatico}
                    texto={deduzidos.saldoFgts.texto}
                    origem={deduzidos.saldoFgts.origem}
                    dica="Para a multa. Confira com o extrato da Caixa antes de pagar."
                    trocadoDeInicio={deduzidos.saldoFgts.valor !== deduzidos.saldoFgts.automatico}
                  >
                    <CampoForm label="Saldo do FGTS" htmlFor="resc-saldo" dica="Do extrato da Caixa, para a multa.">
                      <CampoComMascara id="resc-saldo" name="saldoFgts" mascara="dinheiro" defaultValue={deduzidos.saldoFgts.valor} />
                    </CampoForm>
                  </ValorComTrocar>
                ) : (
                  <CampoForm label="Saldo do FGTS" htmlFor="resc-saldo" dica="Do extrato da Caixa, para a multa.">
                    <CampoComMascara id="resc-saldo" name="saldoFgts" mascara="dinheiro" defaultValue={saldoFgts} />
                  </CampoForm>
                )}
                {dataAviso !== null && (
                  <ValorComTrocar
                    key={`aviso|${chave}|${campos.motivo}|${campos.aviso}`}
                    rotulo="Data do aviso"
                    name="dataAviso"
                    valor={dataAviso}
                    texto={dataAviso.split("-").reverse().join("/")}
                    origem={campos.aviso === "TRABALHADO" ? "pelos dias de aviso devidos" : "o último dia"}
                    vazio="Sem data: sai em branco"
                    dica="Vai no campo 25 do TRCT e na carta do aviso prévio."
                  >
                    <CampoForm label="Data do aviso" htmlFor="resc-data-aviso">
                      <CampoData id="resc-data-aviso" name="dataAviso" defaultValue={dataAviso} />
                    </CampoForm>
                  </ValorComTrocar>
                )}
              </div>
            )}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <SubtituloComDica titulo="Recibo" dica="A simulação não grava nada nem desliga ninguém: confira o termo e grave pelo rodapé." />
              {deduzidos && (
                <Button type="button" variant="ghost" size="sm" loading={pendente} loadingLabel="Atualizando…" onClick={atualizar}>
                  <RefreshCw size={14} aria-hidden="true" />
                  Atualizar o recibo
                </Button>
              )}
            </div>
            <div className={`mt-3 transition-opacity ${pendente ? "opacity-60" : ""}`} aria-busy={pendente}>
              {recibo}
            </div>
          </>
        )}

        <FormFooter
          fixo="modal"
          pending={enviando}
          submitLabel={passo === 1 ? "Ver o recibo" : "Gravar rescisão"}
          pendingLabel="Gravando…"
          submitDisabled={passo === 1 ? !quem.pessoa || quem.desligamento.length !== 10 : !podeGravar || !!jaGravada || pendente}
          onCancel={() => ir(fecharHref)}
          esquerda={
            passo === 2 ? (
              <Button type="button" variant="ghost" onClick={() => ir(enderecoCom(campos, 1, false), undefined, { substituir: true })}>
                <ArrowLeft size={14} aria-hidden="true" />
                Voltar
              </Button>
            ) : undefined
          }
          erro={estado && !estado.ok ? estado.texto : undefined}
        />
      </form>
      {jaGravada && (
        <ConfirmDialog
          open={refazendo}
          title="Refazer a rescisão?"
          description="A rescisão gravada é excluída: a pessoa volta para a folha mensal do mês do desligamento, e o S-2299 que ainda não foi enviado é apagado junto. Depois, grave a nova pelo rodapé."
          confirmLabel="Excluir e refazer"
          destructive
          pending={excluindo}
          onConfirm={refazer}
          onCancel={() => setRefazendo(false)}
        />
      )}
    </Modal>
  );
}
