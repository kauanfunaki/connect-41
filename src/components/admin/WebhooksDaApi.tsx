"use client";

import { useState, useTransition } from "react";
import { Copy, History, Pause, Play, Plus, RotateCw, Send, Trash2, TriangleAlert, Webhook } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoForm } from "@/components/ui/CampoForm";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { SlideOver } from "@/components/ui/SlideOver";
import { EmptyState } from "@/components/ui/EmptyState";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { FormFooter } from "@/components/ui/FormFooter";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import {
  Cartao, CartoesNoCelular, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TextoDaCelula, TopoDoCartao,
} from "@/components/shared/ListaResponsiva";
import {
  EVENTOS_DO_WEBHOOK, LISTA_DE_EVENTOS, ROTULO_DA_ENTREGA, ROTULO_DA_SITUACAO_DO_ENDPOINT,
  type EndpointListado, type EntregaListada, type EventoDoWebhook, type SituacaoDoEndpoint, type StatusDaEntrega,
} from "@/lib/webhooks/regras";
import {
  criarWebhookAction, entregasDoWebhookAction, excluirWebhookAction, ligarWebhookAction, reenviarEntregaAction, testarWebhookAction,
} from "@/app/(app)/admin/integracoes/api/webhooks/actions";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

// A tela dos webhooks de saída (08/12/2026, fase 3 da API, FUN-1218), no mesmo
// desenho da tela das chaves: a lista com a situação e as entregas dos últimos
// 30 dias; "Novo webhook" abre o painel ao lado, e o segredo aparece uma vez
// nele. Testar, ver as entregas, pausar ou retomar e excluir ficam no "⋯" da
// linha; excluir pede confirmação. As entregas abrem no mesmo painel, com
// "Reenviar" em cada uma.

const TOM: Record<SituacaoDoEndpoint, TomDoSelo> = { ativo: "sucesso", falhando: "atencao", desligado: "neutro" };
const TOM_DA_ENTREGA: Record<StatusDaEntrega, TomDoSelo> = { entregue: "sucesso", pendente: "atencao", falhou: "perigo" };
const dataEHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const host = (url: string) => { try { return new URL(url).host; } catch { return url; } };
const rotuloDoEvento = (e: string) => (e in EVENTOS_DO_WEBHOOK ? EVENTOS_DO_WEBHOOK[e as EventoDoWebhook].rotulo : e);
const resumoDosEventos = (ev: readonly EventoDoWebhook[]) => (ev.length === LISTA_DE_EVENTOS.length ? "Todos os eventos" : ev.map(rotuloDoEvento).join(", "));
function resumoDasEntregas(e: EndpointListado): string {
  const { entregues, pendentes, falharam } = e.entregas;
  const partes = [entregues ? `${entregues} entregue${entregues > 1 ? "s" : ""}` : null, pendentes ? `${pendentes} na fila` : null, falharam ? `${falharam} falh${falharam > 1 ? "aram" : "ou"}` : null].filter(Boolean);
  return partes.length ? partes.join(" · ") : "nenhuma ainda";
}
const GRUPOS = [...new Set(LISTA_DE_EVENTOS.map((e) => EVENTOS_DO_WEBHOOK[e].grupo))];

type Painel = null | { modo: "novo" } | { modo: "entregas"; endpoint: EndpointListado };

export function WebhooksDaApi({ endpoints, ligado, abas }: { endpoints: EndpointListado[]; ligado: boolean; abas?: React.ReactNode }) {
  const [painel, setPainel] = useState<Painel>(null);
  const [segredo, setSegredo] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [eventos, setEventos] = useState<EventoDoWebhook[]>([]);
  const [entregas, setEntregas] = useState<EntregaListada[] | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();

  function abrirNovo() {
    setNome(""); setUrl(""); setEventos([]); setErro(""); setSegredo(null);
    setPainel({ modo: "novo" });
  }
  function fechar() {
    if (!segredo) { setPainel(null); return; }
    requestConfirm(
      { title: "Fechar sem copiar o segredo?", description: "Ele não aparece de novo. Sem ele, o sistema que recebe não confere a assinatura; exclua e cadastre de novo.", confirmLabel: "Fechar" },
      async () => { setSegredo(null); setPainel(null); },
    );
  }
  function criar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    iniciar(async () => {
      const r = await criarWebhookAction({ name: nome, url, events: eventos });
      if ("error" in r) { setErro(r.error); return; }
      setSegredo(r.segredo);
    });
  }
  function abrirEntregas(ep: EndpointListado) {
    setEntregas(null); setPainel({ modo: "entregas", endpoint: ep });
    void entregasDoWebhookAction(ep.id).then((r) => ("error" in r ? toast.error(r.error) : setEntregas(r.entregas)));
  }
  function testar(ep: EndpointListado) {
    iniciar(async () => {
      const r = await testarWebhookAction(ep.id);
      if ("error" in r) { toast.error(r.error); return; }
      if (r.resultado.ok) toast.success(`Teste entregue (${r.resultado.codigo}, ${r.resultado.duracaoMs} ms).`);
      else toast.error(`O teste não foi entregue: ${r.resultado.codigo ? `respondeu ${r.resultado.codigo}` : r.resultado.resposta}`);
    });
  }
  function ligar(ep: EndpointListado, ativo: boolean) {
    iniciar(async () => {
      const r = await ligarWebhookAction(ep.id, ativo);
      if ("error" in r) toast.error(r.error);
      else toast.success(ativo ? "Webhook retomado." : "Webhook pausado.");
    });
  }
  function excluir(ep: EndpointListado) {
    requestConfirm(
      { title: `Excluir o webhook “${ep.name}”?`, description: "O sistema que recebe para de ser avisado, e o registro das entregas sai junto. Não dá para desfazer.", confirmLabel: "Excluir webhook", destructive: true },
      async () => {
        const r = await excluirWebhookAction(ep.id);
        if ("error" in r) toast.error(r.error);
        else toast.success("Webhook excluído.");
      },
    );
  }
  function reenviar(d: EntregaListada) {
    if (painel?.modo !== "entregas") return;
    const ep = painel.endpoint;
    iniciar(async () => {
      const r = await reenviarEntregaAction(d.id);
      if ("error" in r) { toast.error(r.error); return; }
      if (r.resultado.ok) toast.success("Entrega reenviada.");
      else toast.error(`Não foi entregue: ${r.resultado.codigo ? `respondeu ${r.resultado.codigo}` : r.resultado.resposta} Vai tentar de novo.`);
      const lista = await entregasDoWebhookAction(ep.id);
      if (!("error" in lista)) setEntregas(lista.entregas);
    });
  }

  const copiar = (texto: string) => void navigator.clipboard.writeText(texto)
    .then(() => toast.success("Segredo copiado."), () => toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."));
  const alternar = (e: EventoDoWebhook, marcado: boolean) => setEventos((s) => (marcado ? [...s, e] : s.filter((x) => x !== e)));

  const acoes = (ep: EndpointListado) => (
    <MenuDeMaisAcoes rotulo={`Mais ações do webhook ${ep.name}`} sempreMenu>
      {({ close: fecharMenu }) => (
        <>
          <ItemDoMenu icone={<History />} onClick={() => { fecharMenu(); abrirEntregas(ep); }}>Ver entregas</ItemDoMenu>
          {ep.situacao !== "desligado" && (
            <ItemDoMenu icone={<Send />} descricao="Manda um evento ping assinado agora" onClick={() => { fecharMenu(); testar(ep); }}>Testar</ItemDoMenu>
          )}
          {ep.situacao === "desligado" ? (
            <ItemDoMenu icone={<Play />} onClick={() => { fecharMenu(); ligar(ep, true); }}>Retomar</ItemDoMenu>
          ) : (
            <ItemDoMenu icone={<Pause />} onClick={() => { fecharMenu(); ligar(ep, false); }}>Pausar</ItemDoMenu>
          )}
          <ItemDoMenu icone={<Trash2 />} danger onClick={() => { fecharMenu(); excluir(ep); }}>Excluir</ItemDoMenu>
        </>
      )}
    </MenuDeMaisAcoes>
  );

  const motivo = (ep: EndpointListado) =>
    ep.situacao === "desligado" && ep.disabledReason ? ep.disabledReason : ep.situacao === "falhando" && ep.failingSince ? `falhando desde ${dataEHora(ep.failingSince)}` : null;

  return (
    <>
      <PageHeader
        title="API do Connect"
        voltar={{ rotulo: "Integrações", href: "/admin/integracoes" }}
        action={
          <Button type="button" onClick={abrirNovo} disabled={!ligado}>
            <Plus size={14} aria-hidden /> Novo webhook
          </Button>
        }
      />
      {abas}

      {!ligado && (
        <Aviso tom="atencao" className="mb-4">
          Os webhooks são do módulo API (escrita), desligado neste escritório. Ligue em Setores e módulos.
        </Aviso>
      )}

      {endpoints.length === 0 ? (
        <div className="bg-surface border border-border rounded-lg shadow-xs">
          <EmptyState
            icon={<Webhook />}
            title="Nenhum webhook ainda."
            description="Cadastre o endereço do n8n, do Make ou do seu sistema para o Connect avisar quando algo mudar."
          />
        </div>
      ) : (
        <>
          <CartoesNoCelular>
            {endpoints.map((ep) => (
              <Cartao key={ep.id}>
                <TopoDoCartao nome={ep.name} valor={<Selo tom={TOM[ep.situacao]}>{ROTULO_DA_SITUACAO_DO_ENDPOINT[ep.situacao]}</Selo>} />
                <InfoDoCartao><span className="font-mono">{host(ep.url)}</span> · {resumoDosEventos(ep.events)}</InfoDoCartao>
                <InfoDoCartao className="mt-1">{motivo(ep) ?? resumoDasEntregas(ep)}</InfoDoCartao>
                <PeDoCartao><span className="ml-auto">{acoes(ep)}</span></PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className="px-3 c41-a-esquerda">Webhook</th>
                  <th className="px-3">Eventos</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Situação</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Entregas (30 dias)</th>
                  <CabecalhoDeAcoes className="px-3" />
                </tr>
              </thead>
              <tbody>
                {endpoints.map((ep) => (
                  <tr key={ep.id} className="border-b border-border-soft">
                    <td className="px-3 c41-a-esquerda">
                      <TextoDaCelula className="font-medium text-fg">{ep.name}</TextoDaCelula>
                      <span className="block font-mono text-fs-1 text-fg-muted">{host(ep.url)} · {ep.secretHint}</span>
                    </td>
                    <td className="px-3"><TextoDaCelula largura="max-w-72">{resumoDosEventos(ep.events)}</TextoDaCelula></td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                      <Selo tom={TOM[ep.situacao]}>{ROTULO_DA_SITUACAO_DO_ENDPOINT[ep.situacao]}</Selo>
                      {motivo(ep) && <span className="block text-fs-1 text-fg-muted">{motivo(ep)}</span>}
                    </td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{resumoDasEntregas(ep)}</td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{acoes(ep)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
        </>
      )}

      <SlideOver
        open={painel !== null}
        onClose={fechar}
        title={painel?.modo === "entregas" ? `Entregas de “${painel.endpoint.name}”` : "Novo webhook"}
        width="max-w-xl"
      >
        {painel?.modo === "entregas" ? (
          entregas === null ? (
            <VazioDeSecao anunciar>Carregando as entregas…</VazioDeSecao>
          ) : entregas.length === 0 ? (
            <VazioDeSecao icone={<History />}>Nenhuma entrega nos últimos 30 dias.</VazioDeSecao>
          ) : (
            <ul className="flex flex-col divide-y divide-border-soft" aria-label="Entregas">
              {entregas.map((d) => (
                <li key={d.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-ui text-fg">
                      <span className="font-medium">{rotuloDoEvento(d.evento)}</span>
                      {d.resumo && <span className="text-fg-secondary">· {d.resumo}</span>}
                      <Selo tom={TOM_DA_ENTREGA[d.status]}>{ROTULO_DA_ENTREGA[d.status]}</Selo>
                    </p>
                    <p className="mt-0.5 text-helper text-fg-muted">
                      {dataEHora(d.criadaEm)}
                      {d.tentativas > 0 && ` · ${d.tentativas} tentativa${d.tentativas > 1 ? "s" : ""}`}
                      {d.codigo !== null && ` · respondeu ${d.codigo}`}
                      {d.duracaoMs !== null && ` em ${d.duracaoMs} ms`}
                      {d.proximaTentativa && ` · de novo às ${dataEHora(d.proximaTentativa)}`}
                    </p>
                    {d.resposta && d.status !== "entregue" && <p className="mt-0.5 truncate font-mono text-helper text-fg-muted">{d.resposta}</p>}
                  </div>
                  {d.status !== "entregue" && painel.endpoint.situacao !== "desligado" && (
                    <Button type="button" variant="secondary" size="sm" onClick={() => reenviar(d)} disabled={enviando}>
                      <RotateCw size={14} aria-hidden /> Reenviar
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        ) : segredo ? (
          <section aria-labelledby="segredo-titulo" className="flex flex-col gap-3 rounded-lg border border-success/40 bg-success-bg p-4">
            <div>
              <h3 id="segredo-titulo" className="text-ui font-semibold text-fg">Webhook “{nome}” cadastrado</h3>
              <p className="mt-1 flex items-center gap-1.5 text-helper font-medium text-fg-secondary">
                <TriangleAlert size={14} aria-hidden className="flex-shrink-0 text-warning-fg" />
                Copie o segredo agora: ele não aparece de novo.
              </p>
            </div>
            <CampoForm label="Segredo" htmlFor="webhook-segredo" dica="Confira a assinatura: HMAC-SHA256 de “t.corpo” com este segredo, no cabeçalho Connect-Signature.">
              <div className="flex gap-2">
                <Input id="webhook-segredo" value={segredo} readOnly autoFocus className="min-w-0 font-mono" onFocus={(e) => e.target.select()} />
                <Button type="button" variant="secondary" onClick={() => copiar(segredo)}>
                  <Copy size={14} aria-hidden /> Copiar
                </Button>
              </div>
            </CampoForm>
            <RodapeDaJanela>
              <Button type="button" onClick={() => { setSegredo(null); setPainel(null); }}>Concluir</Button>
            </RodapeDaJanela>
          </section>
        ) : (
          <form onSubmit={criar} className="flex flex-col gap-4" aria-label="Cadastrar webhook">
            <CampoForm label="Nome" htmlFor="webhook-nome" required dica="O sistema que vai receber, para reconhecer depois.">
              <Input id="webhook-nome" value={nome} maxLength={120} required autoComplete="off" placeholder="Ex.: ERP do escritório" onChange={(e) => setNome(e.target.value)} />
            </CampoForm>
            <CampoForm label="Endereço" htmlFor="webhook-url" required dica="https, público na internet. O Connect manda um POST com o evento.">
              <Input id="webhook-url" type="url" value={url} maxLength={500} required autoComplete="off" placeholder="https://" className="font-mono" onChange={(e) => setUrl(e.target.value)} />
            </CampoForm>
            {GRUPOS.map((g) => (
              <fieldset key={g} className="flex flex-col gap-2">
                <legend className="mb-1 text-label font-medium text-fg-secondary">{g}</legend>
                {LISTA_DE_EVENTOS.filter((e) => EVENTOS_DO_WEBHOOK[e].grupo === g).map((e) => (
                  <Checkbox key={e} id={`webhook-evento-${e}`} label={EVENTOS_DO_WEBHOOK[e].rotulo} helper={e} checked={eventos.includes(e)} onChange={(ev) => alternar(e, ev.target.checked)} />
                ))}
              </fieldset>
            ))}
            <FormFooter
              pending={enviando}
              submitLabel="Cadastrar webhook"
              pendingLabel="Cadastrando…"
              onCancel={fechar}
              submitDisabled={!nome.trim() || !url.trim() || eventos.length === 0}
              erro={erro || undefined}
            />
          </form>
        )}
        {dialog}
      </SlideOver>
      {!painel && dialog}
    </>
  );
}
