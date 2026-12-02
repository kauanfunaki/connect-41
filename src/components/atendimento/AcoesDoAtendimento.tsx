"use client";

// Os painéis das ações da conversa: encaminhar (direto ou por pedido), o
// contato, encerrar e transferir, e a faixa do pedido de encaminhamento.

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Info, Lock } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Input } from "@/components/ui/Input";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { useToast } from "@/components/ui/Toast";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import type { DetalheDoAtendimento } from "@/lib/atendimento/consultas";
import { DESFECHO_OUTRO } from "@/lib/atendimento/regras";
import {
  empresasParaVincularAction,
  convidarParaOPortalAction,
  decidirPedidoAction,
  decidirPedidoDeAssumirAction,
  tirarDaConversaAction,
  encaminharAction,
  encerrarAction,
  pedirEncaminhamentoAction,
  transferirAction,
  vincularContatoAction,
  type Resultado,
} from "@/app/(app)/atendimento/actions";

/** Valor do seletor que quer dizer "não sei o setor". */
const A_DEFINIR = "__a_definir__";

function useAcao(aoTerminar: () => void) {
  const [ocupado, iniciar] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  function rodar(acao: () => Promise<Resultado>, sucesso: string) {
    setErro(null);
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      toast.success(sucesso);
      aoTerminar();
      router.refresh();
    });
  }
  return { ocupado, erro, rodar };
}

// Os campos usam o CampoForm, com a ajuda no "?" (02/12/2026, melhoria-977):
// o `Campo` local repetia o desenho com o rótulo em 13px, menor que o texto do
// campo. Os rodapés são o FormFooter — Cancelar e o botão principal à direita,
// o erro à esquerda e o "Enviando…" do componente.

function Erro({ erro }: { erro: string | null }) {
  return erro ? (
    <p role="alert" className="text-ui text-danger">
      {erro}
    </p>
  ) : null;
}

const Ponto = ({ cor }: { cor: string }) => <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: cor }} aria-hidden />;

// ─── Encaminhar ──────────────────────────────────────────────────────────────

export function PainelDeEncaminhar({ d, aberto, aoFechar }: { d: DetalheDoAtendimento; aberto: boolean; aoFechar: () => void }) {
  const direto = d.pode.encaminharDireto;
  const opcoes = d.setores.filter((s) => s.code !== d.ciclo.setor?.code);
  // Nenhum setor marcado de saída: quem encaminha escolhe, em vez de mandar
  // para o primeiro da lista por descuido.
  const [setor, setSetor] = useState<string>("");
  const [pessoa, setPessoa] = useState("");
  const [nota, setNota] = useState("");
  const [avisar, setAvisar] = useState(true);
  /** O texto ao cliente, quando a pessoa mexeu nele; sem mexer, vale o padrão do setor escolhido. */
  const [mensagemEditada, setMensagemEditada] = useState<string | null>(null);
  const { ocupado, erro, rodar } = useAcao(aoFechar);

  const rotuloDoSetor = opcoes.find((s) => s.code === setor)?.label ?? "";
  const mensagem = mensagemEditada ?? (rotuloDoSetor ? `Vou passar para o setor ${rotuloDoSetor}, que cuida disso. Já já falam com você por aqui.` : "");
  const pessoas = direto && setor ? (d.pessoasPorSetor[setor] ?? []) : [];

  function escolherSetor(code: string) {
    setSetor(code);
    setPessoa("");
    setMensagemEditada(null);
  }

  function confirmar() {
    if (direto) {
      rodar(
        () => encaminharAction({ cicloId: d.ciclo.id, sectorCode: setor, paraUserId: pessoa || null, nota, avisarCliente: avisar && d.janela.ok ? mensagem : null }),
        `Encaminhada ao ${rotuloDoSetor}.`
      );
    } else {
      rodar(
        () => pedirEncaminhamentoAction({ cicloId: d.ciclo.id, paraSector: setor === A_DEFINIR || !setor ? null : setor, motivo: nota, avisarCliente: avisar }),
        "Pedido enviado à triagem."
      );
    }
  }

  return (
    <SlideOver open={aberto} onClose={aoFechar} title={direto ? "Encaminhar ao setor" : "Encaminhar a outro setor"} width="max-w-lg">
      <div className="flex flex-col gap-5">
        {!direto && (
          <div className="flex gap-2.5 rounded-lg border border-brand/30 bg-brand/5 px-3.5 py-3 text-ui">
            <Info size={16} className="text-brand shrink-0 mt-0.5" aria-hidden />
            <p>
              <b>A {d.setorDaTriagem.label} aprova antes.</b> Até ela aprovar, a conversa continua com você. Se não souber para onde vai, escolha “A definir”.
            </p>
          </div>
        )}

        <RadioGroup
          legenda="Para qual setor"
          name="atd-setor"
          valor={setor || null}
          onChange={escolherSetor}
          colunas="grid-cols-2"
          opcoes={[
            ...opcoes.map((s) => ({ valor: s.code, rotulo: s.label, icone: <Ponto cor={s.cor} /> })),
            ...(direto ? [] : [{ valor: A_DEFINIR, rotulo: "A definir", descricao: `Não sei qual setor. A ${d.setorDaTriagem.label} escolhe.` }]),
          ]}
        />

        {direto && setor && (
          <CampoForm label="Para uma pessoa (opcional)" htmlFor="atd-pessoa" dica="Sem pessoa, a conversa fica em “Sem responsável” até alguém do setor assumir.">
            <Select id="atd-pessoa" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
              <option value="">Ninguém: avisar o setor inteiro</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </Select>
          </CampoForm>
        )}

        <CampoForm
          label={direto ? "Nota interna" : "Motivo (nota interna)"}
          htmlFor="atd-nota"
          required={!direto}
          dica={direto ? "Só a equipe vê. Vai junto do aviso ao setor." : "Só a equipe vê. A triagem lê antes de aprovar."}
        >
          <Textarea id="atd-nota" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />
        </CampoForm>

        <div className="flex flex-col gap-2.5 rounded-lg border border-border p-3.5">
          <Checkbox
            id="atd-avisar"
            checked={avisar}
            onChange={(e) => setAvisar(e.target.checked)}
            label={direto ? "Avisar o cliente que a conversa mudou de setor" : "Avisar o cliente quando a triagem aprovar"}
          />
          {direto &&
            avisar &&
            (d.janela.ok ? (
              <Textarea aria-label="Mensagem ao cliente" rows={2} value={mensagem} onChange={(e) => setMensagemEditada(e.target.value)} />
            ) : (
              <p className="text-micro text-fg-muted">{d.janela.motivo}</p>
            ))}
        </div>

        <FormFooter
          pending={ocupado}
          pendingLabel="Enviando…"
          erro={erro}
          onCancel={aoFechar}
          onSubmit={confirmar}
          submitDisabled={!setor || (!direto && !nota.trim())}
          submitLabel={direto ? `Encaminhar${rotuloDoSetor ? ` ao ${rotuloDoSetor}` : ""}` : "Pedir encaminhamento"}
        />
      </div>
    </SlideOver>
  );
}

// ─── Pedido de encaminhamento ────────────────────────────────────────────────

export function FaixaDoPedido({ d, podeDecidir }: { d: DetalheDoAtendimento; podeDecidir: boolean }) {
  const p = d.pedido!;
  const [setor, setSetor] = useState(p.paraCode ?? "");
  const [nota, setNota] = useState("");
  const [decidindo, setDecidindo] = useState(false);
  const { ocupado, erro, rodar } = useAcao(() => setDecidindo(false));
  return (
    <div className="rounded-lg border border-warning/50 bg-warning/10 px-3.5 py-3 flex flex-col gap-2 text-ui">
      <p>
        <b>Pedido de encaminhamento.</b> {p.por} ({p.de}) pede para passar a conversa {p.para ? `ao ${p.para}` : "a outro setor (a definir)"}.
      </p>
      <p className="text-fg-secondary">“{p.motivo}”</p>
      {podeDecidir &&
        (decidindo ? (
          <div className="flex flex-col gap-2">
            {!p.paraCode && (
              <Select aria-label="Setor" value={setor} onChange={(e) => setSetor(e.target.value)}>
                <option value="">Escolha o setor</option>
                {d.setores
                  .filter((s) => s.code !== d.ciclo.setor?.code)
                  .map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
              </Select>
            )}
            <Input aria-label="Nota (opcional)" placeholder="Nota para quem pediu (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
            <Erro erro={erro} />
            {/* O principal por último, à direita do Cancelar (melhoria-977): o
                Aprovar abria a fileira e o Cancelar a fechava. Três botões, por
                isso não cabe no FormFooter. */}
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setDecidindo(false)} disabled={ocupado}>
                Cancelar
              </Button>
              <Button size="sm" variant="danger" onClick={() => rodar(() => decidirPedidoAction({ pedidoId: p.id, aprovar: false, sectorCode: null, nota }), "Pedido recusado.")} disabled={ocupado}>
                Recusar
              </Button>
              <Button size="sm" onClick={() => rodar(() => decidirPedidoAction({ pedidoId: p.id, aprovar: true, sectorCode: setor || null, nota }), "Pedido aprovado.")} loading={ocupado} disabled={!setor}>
                Aprovar
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button size="sm" onClick={() => setDecidindo(true)}>
              Decidir
            </Button>
          </div>
        ))}
      {!podeDecidir && <p className="text-micro text-fg-muted">Esperando a {d.setorDaTriagem.label} decidir.</p>}
    </div>
  );
}

// ─── Contato ─────────────────────────────────────────────────────────────────

type Empresa = Awaited<ReturnType<typeof empresasParaVincularAction>>[number];

/**
 * O convite para o portal sai da tela do Atendimento por enquanto (17/11/2026,
 * melhoria-728, pedido do Victor). O código fica: é só ligar de novo.
 */
const CONVITE_NA_TELA = false;

export function PainelDoContato({ d, aberto, aoFechar }: { d: DetalheDoAtendimento; aberto: boolean; aoFechar: () => void }) {
  const [tipo, setTipo] = useState<"CLIENTE" | "NOVO">(d.contato.tipo === "NOVO" ? "NOVO" : "CLIENTE");
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [escolhida, setEscolhida] = useState<string>(d.contato.empresa?.id ?? "");
  const { ocupado, erro, rodar } = useAcao(aoFechar);

  // A lista de empresas vem uma vez, quando o painel abre (12/11/2026): todas
  // as ativas, e o campo filtra enquanto se digita.
  useEffect(() => {
    if (!aberto || empresas !== null) return;
    let vivo = true;
    void empresasParaVincularAction().then((lista) => {
      if (vivo) setEmpresas(lista);
    });
    return () => {
      vivo = false;
    };
  }, [aberto, empresas]);

  const opcoes = useMemo(() => {
    if (!empresas) return [];
    const portal = new Map(empresas.map((e) => [e.id, e.temPortal]));
    return opcoesDeEmpresa(empresas).map((o) => ({
      ...o,
      descricao: [o.descricao, portal.get(o.value) ? "tem portal" : "sem portal"].filter(Boolean).join(" · "),
    }));
  }, [empresas]);
  const escolhidaTemPortal = !!empresas?.find((e) => e.id === escolhida)?.temPortal;

  return (
    <SlideOver open={aberto} onClose={aoFechar} title="Quem é este contato?" width="max-w-lg">
      <div className="flex flex-col gap-5">
        <p className="text-ui text-fg-secondary">
          {d.contato.telefone}
          {d.contato.nomeNoWhatsapp ? ` · “${d.contato.nomeNoWhatsapp}” no WhatsApp` : ""}
        </p>

        <RadioGroup
          legenda="É de um cliente?"
          name="atd-tipo"
          valor={tipo}
          onChange={(v) => setTipo(v as "CLIENTE" | "NOVO")}
          opcoes={[
            { valor: "CLIENTE", rotulo: "Sim, é contato de uma empresa", descricao: "O telefone fica guardado na empresa; da próxima vez o Connect reconhece sozinho." },
            { valor: "NOVO", rotulo: "Não, é um contato novo", descricao: "Ainda não é cliente. A Controladoria cuida do resto." },
          ]}
        />

        {tipo === "CLIENTE" && (
          <div className="flex flex-col gap-3">
            <CampoForm label="Empresa" htmlFor="atd-empresa">
              {empresas === null ? (
                <p className="text-ui text-fg-muted">Carregando as empresas…</p>
              ) : empresas.length === 0 ? (
                <p className="text-ui text-fg-muted">Não deu para carregar as empresas. Feche e abra de novo.</p>
              ) : (
                <SearchableSelect
                  id="atd-empresa"
                  name="companyId"
                  options={opcoes}
                  defaultValue={escolhida}
                  onChange={setEscolhida}
                  avatar
                  placeholder="Digite o nome ou o CNPJ…"
                />
              )}
            </CampoForm>
            {CONVITE_NA_TELA &&
              (d.contato.empresa && escolhida === d.contato.empresa.id && !d.contato.temPortal && d.pode.convidar ? (
              <ConviteParaOPortal d={d} aoTerminar={aoFechar} />
            ) : (
              <p className="text-micro text-fg-muted">
                {escolhida && escolhidaTemPortal ? "Esta empresa já tem acesso ao portal." : "Depois de ligar o contato à empresa, o convite para o portal aparece aqui."}
              </p>
              ))}
          </div>
        )}

        <FormFooter
          pending={ocupado}
          erro={erro}
          onCancel={aoFechar}
          submitDisabled={tipo === "CLIENTE" && !escolhida}
          submitLabel={tipo === "CLIENTE" ? "Ligar à empresa" : "Marcar como contato novo"}
          onSubmit={() =>
            rodar(
              () =>
                tipo === "CLIENTE"
                  ? vincularContatoAction({ cicloId: d.ciclo.id, tipo: "CLIENTE", companyId: escolhida })
                  : vincularContatoAction({ cicloId: d.ciclo.id, tipo: "NOVO" }),
              "Contato atualizado."
            )
          }
        />
      </div>
    </SlideOver>
  );
}

// ─── Encerrar ────────────────────────────────────────────────────────────────

export function JanelaDeEncerrar({ d, aberta, aoFechar }: { d: DetalheDoAtendimento; aberta: boolean; aoFechar: () => void }) {
  const [desfecho, setDesfecho] = useState(d.desfechos[0]?.id ?? DESFECHO_OUTRO);
  const [outro, setOutro] = useState("");
  const [resumo, setResumo] = useState("");
  const [despedir, setDespedir] = useState(d.janela.ok);
  const [pedirNota, setPedirNota] = useState(d.janela.ok);
  const nome = (d.contato.nome ?? d.contato.nomeNoWhatsapp ?? "").split(/\s+/)[0];
  const [despedida, setDespedida] = useState(`${nome ? `${nome}, vou` : "Vou"} encerrar por aqui. Se precisar de mais alguma coisa, é só mandar mensagem neste número.`);
  const { ocupado, erro, rodar } = useAcao(aoFechar);

  return (
    <Modal open={aberta} onClose={aoFechar} title="Encerrar atendimento" maxWidth="max-w-lg">
      <div className="flex flex-col gap-4">
        <CampoForm label="Desfecho" htmlFor="atd-desfecho" dica="A lista vem das configurações do Atendimento. Escolha “Outro” para escrever um que não está nela.">
          <Select id="atd-desfecho" value={desfecho} onChange={(e) => setDesfecho(e.target.value)}>
            {d.desfechos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
            <option value={DESFECHO_OUTRO}>Outro</option>
          </Select>
        </CampoForm>
        {desfecho === DESFECHO_OUTRO && (
          <CampoForm label="Qual foi o desfecho?" htmlFor="atd-desfecho-outro" required>
            <Input id="atd-desfecho-outro" value={outro} onChange={(e) => setOutro(e.target.value)} placeholder="Escreva em poucas palavras" maxLength={120} />
          </CampoForm>
        )}
        <CampoForm label="Resumo (opcional)" htmlFor="atd-resumo" dica="Fica no histórico do atendimento.">
          <Textarea id="atd-resumo" rows={3} value={resumo} onChange={(e) => setResumo(e.target.value)} />
        </CampoForm>
        <div className="flex flex-col gap-2.5 rounded-lg border border-border p-3.5">
          <Checkbox id="atd-despedida" checked={despedir} disabled={!d.janela.ok} onChange={(e) => setDespedir(e.target.checked)} label="Mandar uma mensagem de despedida" />
          {d.janela.ok ? (
            despedir && <Textarea aria-label="Mensagem de despedida" rows={2} value={despedida} onChange={(e) => setDespedida(e.target.value)} />
          ) : (
            <p className="text-micro text-fg-muted">{d.janela.motivo}</p>
          )}
          <Checkbox
            id="atd-pedir-nota"
            checked={pedirNota && d.janela.ok}
            disabled={!d.janela.ok}
            onChange={(e) => setPedirNota(e.target.checked)}
            label="Pedir uma nota de 1 a 5 ao cliente"
          />
        </div>
        <FormFooter
          pending={ocupado}
          pendingLabel="Encerrando…"
          erro={erro}
          cancelLabel="Voltar à conversa"
          onCancel={aoFechar}
          submitLabel="Encerrar"
          submitDisabled={desfecho === DESFECHO_OUTRO && !outro.trim()}
          onSubmit={() =>
            rodar(
              () =>
                encerrarAction({
                  cicloId: d.ciclo.id,
                  desfechoId: desfecho,
                  desfechoOutro: outro,
                  resumo,
                  despedida: despedir && d.janela.ok ? despedida : null,
                  pedirNota: pedirNota && d.janela.ok,
                }),
              "Atendimento encerrado."
            )
          }
        />
      </div>
    </Modal>
  );
}

// ─── Transferir ──────────────────────────────────────────────────────────────

export function JanelaDeTransferir({ d, aberta, aoFechar }: { d: DetalheDoAtendimento; aberta: boolean; aoFechar: () => void }) {
  const [para, setPara] = useState(d.pessoasDoSetor[0]?.id ?? "");
  const { ocupado, erro, rodar } = useAcao(aoFechar);
  const setor = d.ciclo.setor?.label ?? d.setorDaTriagem.label;
  return (
    <Modal open={aberta} onClose={aoFechar} title="Transferir conversa" maxWidth="max-w-md">
      <div className="flex flex-col gap-4">
        <CampoForm label={`Para quem do ${setor}`} htmlFor="atd-transferir" dica="A pessoa recebe um aviso e a conversa fica em destaque para ela, que assume para responder. Para outro setor, use Encaminhar.">
          <Select id="atd-transferir" value={para} onChange={(e) => setPara(e.target.value)}>
            {d.pessoasDoSetor.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
        <p className="flex items-center gap-1.5 text-micro text-fg-muted">
          <Lock size={12} aria-hidden /> Até ela assumir, os avisos de mensagem nova vão para ela, e não mais para você.
        </p>
        <FormFooter
          pending={ocupado}
          erro={erro}
          onCancel={aoFechar}
          submitLabel="Transferir"
          submitDisabled={!para}
          onSubmit={() => rodar(() => transferirAction(d.ciclo.id, para), "Conversa transferida.")}
        />
      </div>
    </Modal>
  );
}

// ─── Convite para o portal ───────────────────────────────────────────────────

/** Cria o acesso do cliente à empresa e manda o link de definir a senha pela conversa. */
function ConviteParaOPortal({ d, aoTerminar }: { d: DetalheDoAtendimento; aoTerminar: () => void }) {
  const [nome, setNome] = useState(d.contato.nome ?? d.contato.nomeNoWhatsapp ?? "");
  const [email, setEmail] = useState("");
  const { ocupado, erro, rodar } = useAcao(aoTerminar);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border p-3.5">
      <b className="text-ui">Convidar para o portal</b>
      <p className="text-micro text-fg-muted">
        A {d.contato.empresa?.nome} ainda não tem acesso. O Connect cria o acesso e manda pela conversa o link para definir a senha (vale por 1 hora).
      </p>
      {!d.janela.ok && <p className="text-micro text-warning-fg">{d.janela.motivo}</p>}
      <div className="grid grid-cols-2 gap-3">
        <CampoForm label="Nome de quem acessa" htmlFor="atd-convite-nome">
          <Input id="atd-convite-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
        </CampoForm>
        <CampoForm label="E-mail (o login)" htmlFor="atd-convite-email">
          <Input id="atd-convite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </CampoForm>
      </div>
      <Erro erro={erro} />
      <Button
        variant="secondary"
        className="self-start"
        loading={ocupado}
        loadingLabel="Convidando…"
        disabled={!nome.trim() || !email.trim() || !d.janela.ok}
        onClick={() => rodar(() => convidarParaOPortalAction({ cicloId: d.ciclo.id, nome, email }), "Acesso criado e link enviado.")}
      >
        Criar acesso e mandar o link
      </Button>
    </div>
  );
}

// ─── Pedido para assumir e tirar da conversa (13/11/2026) ────────────────────

/**
 * Alguém pediu para assumir a conversa: quem está com ela (ou a triagem)
 * passa ou recusa; os outros só veem que há um pedido esperando.
 */
export function FaixaDoPedidoDeAssumir({ d }: { d: DetalheDoAtendimento }) {
  const p = d.pedidoAssumir!;
  const { ocupado, erro, rodar } = useAcao(() => {});
  return (
    <div className="rounded-lg border border-warning/50 bg-warning/10 px-3.5 py-3 flex flex-col gap-2 text-ui">
      <p>
        <b>{p.por} pediu para assumir esta conversa.</b>{" "}
        {d.pode.decidirPedidoDeAssumir ? "Ela só passa se você autorizar." : `Esperando ${d.ciclo.responsavel?.nome ?? "quem atende"} decidir.`}
      </p>
      {d.pode.decidirPedidoDeAssumir && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={ocupado} onClick={() => rodar(() => decidirPedidoDeAssumirAction(d.ciclo.id, true), `Conversa passada para ${p.por}.`)}>
            Passar para {p.por}
          </Button>
          <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => rodar(() => decidirPedidoDeAssumirAction(d.ciclo.id, false), "Pedido recusado.")}>
            Recusar
          </Button>
        </div>
      )}
      <Erro erro={erro} />
    </div>
  );
}

/**
 * A triagem tira a pessoa da conversa (mau trato ou algo do tipo). O motivo é
 * obrigatório: fica no caminho da conversa e vai no aviso para a pessoa.
 */
export function JanelaDeTirar({ d, aberta, aoFechar }: { d: DetalheDoAtendimento; aberta: boolean; aoFechar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const { ocupado, erro, rodar } = useAcao(aoFechar);
  const quem = d.ciclo.responsavel?.nome ?? "a pessoa";
  return (
    <Modal open={aberta} onClose={aoFechar} title={`Tirar ${quem} da conversa`} maxWidth="max-w-md">
      <div className="flex flex-col gap-4">
        <p className="text-ui text-fg-secondary">
          A conversa volta para a triagem, sem responsável, e {quem} deixa de poder responder. Depois, a triagem assume ou encaminha.
        </p>
        <CampoForm label="Motivo" htmlFor="atd-tirar-motivo" required dica="Fica no caminho da conversa e vai no aviso para a pessoa.">
          <Textarea id="atd-tirar-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
        </CampoForm>
        <FormFooter
          pending={ocupado}
          erro={erro}
          onCancel={aoFechar}
          submitVariant="danger"
          submitLabel="Tirar da conversa"
          submitDisabled={!motivo.trim()}
          onSubmit={() => rodar(() => tirarDaConversaAction(d.ciclo.id, motivo), "Pessoa tirada da conversa.")}
        />
      </div>
    </Modal>
  );
}

