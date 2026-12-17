"use client";

// O boleto e o PIX do título pelo Omie, na gaveta da conta a receber
// (08/12/2026, FUN-1263, módulo 6 do plano do BPO, MEL-1150, caminho A). É a
// aba "Boleto e PIX" da gaveta, só no título que vem do Omie.
//
// - Sem boleto: "Gerar boleto no Omie" e "Gerar PIX", cada um com a prévia de
//   sempre (`PreviaNoOmie`). O título que não pode ter boleto (sem conta
//   corrente com cobrança, quitado) diz o porquê no lugar do botão.
// - Com boleto: o número, o nosso número, o vencimento, a situação da remessa
//   e a linha digitável com "Copiar"; "Abrir PDF", "Mandar ao cliente",
//   "Prorrogar" e "Marcar remessa gerada". Cancelar fica no "⋯" (o que
//   encerra vai no menu) e é do administrador do setor.
// - A remessa CNAB continua no Omie: o boleto gerado ou prorrogado pelo
//   Connect leva o selo "Esperando remessa" até alguém marcar que foi na
//   remessa gerada lá. O gerado direto no Omie leva só "Gerado no Omie": a
//   remessa dele é feita lá (medição de 09/12, decisão D3).

import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { CalendarClock, ExternalLink, Mail, QrCode, Receipt, Send, Undo2 } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { SlideOver } from "@/components/ui/SlideOver";
import { useToast } from "@/components/ui/Toast";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { PreviaNoOmie } from "@/components/omie/PreviaNoOmie";
import { CodigoParaCopiar } from "@/components/shared/CodigoParaCopiar";
import { formatarReaisDeCentavos, formatInstantDate } from "@/lib/format";
import { diaDaChave } from "@/lib/financeiro/paginaDeContas";
import {
  abrirBoleto,
  cobrancaDoTitulo,
  confirmarBoleto,
  confirmarCancelamentoDoBoleto,
  confirmarCancelamentoDoPix,
  confirmarPix,
  confirmarProrrogacao,
  mandarAoCliente,
  marcarRemessaGerada,
  previaDaProrrogacao,
  previaDoBoleto,
  previaDoCancelamentoDoBoleto,
  previaDoCancelamentoDoPix,
  previaDoPix,
  type CobrancaDoTitulo,
} from "@/lib/financeiro/acoesDoBoleto";
import type { GravacaoParaATela, PreviaParaATela } from "@/lib/integracoes/omie/contasNoOmieFluxo";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

type Pronta = Extract<CobrancaDoTitulo, { ok: true }>;
type PreviaPronta = Extract<PreviaParaATela, { ok: true }>;

/** O título de cada bloco, em caixa alta como o resto da gaveta. */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-micro font-semibold uppercase tracking-wide text-fg-muted">{children}</h3>;
}

/** Pares rótulo e valor, como na aba Detalhes; o que não tem valor não aparece. */
function Pares({ itens }: { itens: [string, React.ReactNode | null | undefined][] }) {
  const presentes = itens.filter(([, v]) => v !== null && v !== undefined && v !== "");
  return (
    <dl className="grid grid-cols-1 gap-y-2 text-ui sm:grid-cols-2 sm:gap-x-4">
      {presentes.map(([rotulo, valor]) => (
        <div key={rotulo} className="flex items-baseline justify-between gap-2 border-b border-border-soft pb-1">
          <dt className="text-fg-secondary">{rotulo}</dt>
          <dd className="min-w-0 break-words text-right font-medium">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Uma gravação no Omie com prévia, num painel ao lado (como o "Editar no
 * Omie"): `pedir` monta a prévia, `confirmar` grava com a versão (e o código).
 */
type Gravacao = {
  titulo: string;
  pedir: () => Promise<PreviaParaATela>;
  confirmar: (p: PreviaPronta) => Promise<GravacaoParaATela>;
  rotuloDoConfirmar: string;
  /** O formulário antes da prévia (a data do prorrogar). */
  antes?: (enviar: () => void, pendente: boolean, erro: string | null) => React.ReactNode;
};

function PainelDaGravacao({ g, onFechar, onFeito }: { g: Gravacao; onFechar: () => void; onFeito: (r: Extract<GravacaoParaATela, { ok: true }>) => void }) {
  const [previa, setPrevia] = useState<PreviaPronta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const pedir = () => {
    setErro(null);
    startTransition(async () => {
      const r = await g.pedir();
      if (r.ok) setPrevia(r);
      else setErro(r.erro);
    });
  };
  // Sem formulário antes, a prévia abre direto.
  useEffect(() => {
    if (g.antes) return;
    let vivo = true;
    void g.pedir().then((r) => {
      if (!vivo) return;
      if (r.ok) setPrevia(r);
      else setErro(r.erro);
    });
    return () => {
      vivo = false;
    };
  }, [g]);
  return (
    <SlideOver open onClose={() => !pendente && onFechar()} title={g.titulo} width="max-w-lg">
      {previa ? (
        <PreviaNoOmie
          empresa={previa.empresa}
          previas={previa.previas}
          pendente={pendente}
          erro={erro}
          rodape="lateral"
          rotuloDoConfirmar={g.rotuloDoConfirmar}
          onVoltar={() => {
            if (!g.antes) return onFechar();
            setPrevia(null);
            setErro(null);
          }}
          onConfirmar={() => {
            setErro(null);
            startTransition(async () => {
              const r = await g.confirmar(previa);
              if (r.ok) onFeito(r);
              else setErro(r.erro);
            });
          }}
        />
      ) : g.antes ? (
        g.antes(pedir, pendente, erro)
      ) : erro ? (
        <div className="flex flex-col gap-4">
          <Aviso tom="atencao">{erro}</Aviso>
          <RodapeDaJanela>
            <Button variant="secondary" onClick={onFechar}>
              Fechar
            </Button>
          </RodapeDaJanela>
        </div>
      ) : (
        <p className="py-6 text-center text-ui text-fg-muted">Montando a prévia…</p>
      )}
    </SlideOver>
  );
}

function FormularioDoProrrogar({ vencimentoKey, hojeISO, onMudar, enviar, pendente, erro, onFechar }: {
  vencimentoKey: string;
  hojeISO: string;
  /** A data escolhida vai para quem pede a prévia (e a confirmação leva a mesma). */
  onMudar: (v: string) => void;
  enviar: () => void;
  pendente: boolean;
  erro: string | null;
  onFechar: () => void;
}) {
  const id = useId();
  const [valor, setValor] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <p className="text-ui text-fg-secondary">O boleto vence em {diaDaChave(vencimentoKey)}. O Omie prorroga o boleto e o vencimento do título.</p>
      <CampoForm label="Novo vencimento" htmlFor={`${id}-venc`} required>
        <CampoData
          id={`${id}-venc`}
          value={valor}
          onChange={(v) => {
            setValor(v);
            onMudar(v);
          }}
          min={hojeISO}
          required
        />
      </CampoForm>
      <FormFooter pending={pendente} submitLabel="Ver a prévia" pendingLabel="Montando a prévia…" cancelLabel="Cancelar" onCancel={onFechar} erro={erro} fixo="lateral" />
    </form>
  );
}

function JanelaDoEnvio({ entryId, emailDoCliente, temEmailDeEnvio, onFechar, onFeito }: { entryId: string; emailDoCliente: string | null; temEmailDeEnvio: boolean; onFechar: () => void; onFeito: (msg: string) => void }) {
  const id = useId();
  const [para, setPara] = useState(emailDoCliente ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  return (
    <SlideOver open onClose={() => !pendente && onFechar()} title="Mandar ao cliente" width="max-w-lg">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          startTransition(async () => {
            const r = await mandarAoCliente(entryId, para);
            if (r.ok) onFeito(r.mensagem);
            else setErro(r.erro);
          });
        }}
      >
        {!temEmailDeEnvio && (
          <Aviso tom="atencao">O e-mail de envio do escritório ainda não está configurado: sem ele, nada sai. Copie a linha digitável e mande por outro caminho, ou peça ao administrador para configurar.</Aviso>
        )}
        <p className="text-ui text-fg-secondary">
          Vai pelo e-mail do escritório, em nome da empresa: o valor, o vencimento, a linha digitável, o link do PDF (o Omie o dá por 24 horas) e o PIX, se houver.
        </p>
        <CampoForm label="Para" htmlFor={`${id}-para`} required helper="Até cinco endereços, separados por vírgula. Vem o e-mail do cadastro do cliente.">
          <Input id={`${id}-para`} type="text" inputMode="email" value={para} onChange={(e) => setPara(e.target.value)} required />
        </CampoForm>
        <FormFooter pending={pendente} submitLabel="Mandar" pendingLabel="Mandando…" cancelLabel="Cancelar" onCancel={onFechar} erro={erro} fixo="lateral" />
      </form>
    </SlideOver>
  );
}

export function BoletoDoTitulo({ entryId, hojeISO }: { entryId: string; hojeISO: string }) {
  const toast = useToast();
  const [dados, setDados] = useState<CobrancaDoTitulo | null>(null);
  const [gravacao, setGravacao] = useState<Gravacao | null>(null);
  const [envio, setEnvio] = useState(false);
  // A data do prorrogar: a prévia e a confirmação leem a mesma, na hora do clique.
  const novoVencimento = useRef("");
  const [ocupado, startTransition] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(() => {
    void cobrancaDoTitulo(entryId).then(setDados);
  }, [entryId]);
  useEffect(() => {
    let vivo = true;
    void cobrancaDoTitulo(entryId).then((d) => vivo && setDados(d));
    return () => {
      vivo = false;
    };
  }, [entryId]);

  if (dados === null) return <p className="py-4 text-ui text-fg-muted">Carregando…</p>;
  if (!dados.ok) return <Aviso tom="atencao">{dados.erro}</Aviso>;
  const d: Pronta = dados;
  const b = d.boleto?.situacao === "GERADO" ? d.boleto : null;
  const pix = d.boleto?.pix?.situacao === "REGISTRADO" ? d.boleto.pix : null;
  const cancelado = d.boleto?.situacao === "CANCELADO";

  function feito(r: Extract<GravacaoParaATela, { ok: true }>) {
    setGravacao(null);
    setAviso(r.aviso);
    toast.success(r.mensagem);
    carregar();
  }

  const gerarBoleto: Gravacao = {
    titulo: "Gerar boleto no Omie",
    pedir: () => previaDoBoleto(entryId),
    confirmar: (p) => confirmarBoleto(entryId, p.versao),
    rotuloDoConfirmar: "Gerar o boleto no Omie",
  };
  const gerarPix: Gravacao = {
    titulo: "Gerar PIX no Omie",
    pedir: () => previaDoPix(entryId),
    confirmar: (p) => confirmarPix(entryId, p.codigos[0] ?? "", p.versao),
    rotuloDoConfirmar: "Gerar o PIX no Omie",
  };
  const cancelarBoleto: Gravacao = {
    titulo: "Cancelar o boleto no Omie",
    pedir: () => previaDoCancelamentoDoBoleto(entryId),
    confirmar: (p) => confirmarCancelamentoDoBoleto(entryId, p.versao),
    rotuloDoConfirmar: "Cancelar o boleto no Omie",
  };
  const cancelarPix: Gravacao = {
    titulo: "Cancelar o PIX no Omie",
    pedir: () => previaDoCancelamentoDoPix(entryId),
    confirmar: (p) => confirmarCancelamentoDoPix(entryId, p.versao),
    rotuloDoConfirmar: "Cancelar o PIX no Omie",
  };
  const prorrogar: Gravacao = {
    titulo: "Prorrogar o boleto",
    pedir: () => previaDaProrrogacao(entryId, novoVencimento.current),
    confirmar: (p) => confirmarProrrogacao(entryId, novoVencimento.current, p.versao),
    rotuloDoConfirmar: "Prorrogar no Omie",
    antes: (enviar, pendente, erro) => (
      <FormularioDoProrrogar
        vencimentoKey={d.vencimentoKey}
        hojeISO={hojeISO}
        onMudar={(v) => (novoVencimento.current = v)}
        enviar={enviar}
        pendente={pendente}
        erro={erro}
        onFechar={() => setGravacao(null)}
      />
    ),
  };

  function abrirPdf() {
    // A aba abre no clique (depois da espera, o navegador a bloquearia) e
    // recebe o endereço quando o Omie responde.
    const aba = window.open("about:blank", "_blank");
    if (aba) aba.opener = null;
    startTransition(async () => {
      const r = await abrirBoleto(entryId);
      if (!r.ok || !r.link) {
        aba?.close();
        return toast.error(r.ok ? "O Omie não devolveu o link do PDF. Copie a linha digitável." : r.erro);
      }
      if (aba) aba.location.href = r.link;
      else window.open(r.link, "_blank", "noopener,noreferrer");
    });
  }

  function marcarRemessa() {
    startTransition(async () => {
      const r = await marcarRemessaGerada([entryId]);
      if (!r.ok) return toast.error(r.erro);
      toast.success(r.marcados ? "Marcado: o boleto foi na remessa gerada no Omie." : "Este boleto já estava marcado.");
      carregar();
    });
  }

  const travado = !d.podeGravar ? "Só quem é do setor que opera Contas a receber gera boleto no Omie." : null;

  return (
    <div className="space-y-5">
      {aviso && <Aviso tom="atencao">{aviso}</Aviso>}

      <section aria-label="Boleto">
        <Rotulo>Boleto</Rotulo>
        {b ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {!b.remessaEm ? (
                <Selo tom="atencao" dica="Gere a remessa de cobrança no Omie e mande ao banco; depois marque aqui.">
                  Esperando remessa
                </Selo>
              ) : b.origem !== "OMIE" ? (
                <Selo tom="neutro">Foi na remessa em {formatInstantDate(b.remessaEm)}</Selo>
              ) : null}
              {b.origem === "OMIE" && (
                <Selo tom="neutro" dica={b.remessaEm ? "Gerado direto no Omie: a remessa dele é feita lá." : undefined}>
                  Gerado no Omie
                </Selo>
              )}
            </div>
            <Pares
              itens={[
                ["Nº do boleto", b.numero],
                ["Nosso número", b.numeroBancario],
                ["Vencimento", b.vencimentoKey ? diaDaChave(b.vencimentoKey) : null],
                ["Valor em aberto", formatarReaisDeCentavos(d.saldoCentavos)],
                ["Último envio", b.enviadoEm ? `${formatInstantDate(b.enviadoEm)}${b.enviadoPara ? ` para ${b.enviadoPara}` : ""}` : null],
              ]}
            />
            {b.linhaDigitavel ? (
              <CodigoParaCopiar rotulo="Linha digitável" codigo={b.linhaDigitavel} />
            ) : b.codigoBarras ? (
              <CodigoParaCopiar rotulo="Código de barras" codigo={b.codigoBarras} />
            ) : (
              <p className="text-helper text-fg-muted">A linha digitável vem com o PDF: use &quot;Abrir PDF&quot;.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={abrirPdf} loading={ocupado} loadingLabel="Buscando…" disabled={!d.podeGravar}>
                <ExternalLink size={14} /> Abrir PDF
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setEnvio(true)} disabled={!d.podeGravar}>
                <Mail size={14} /> Mandar ao cliente
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  novoVencimento.current = "";
                  setGravacao(prorrogar);
                }}
                disabled={!d.podeGravar}
              >
                <CalendarClock size={14} /> Prorrogar
              </Button>
              {!b.remessaEm && (
                <Button size="sm" variant="secondary" onClick={marcarRemessa} disabled={!d.podeGravar || ocupado}>
                  <Send size={14} /> Marcar remessa gerada
                </Button>
              )}
              <MenuDeMaisAcoes rotulo="Mais ações do boleto" width={240}>
                <ItemDoMenu
                  danger
                  icone={<Undo2 size={14} />}
                  disabled={!d.podeCancelar}
                  descricao={d.podeCancelar ? undefined : "Só o administrador do setor cancela no Omie."}
                  onClick={() => setGravacao(cancelarBoleto)}
                >
                  Cancelar o boleto
                </ItemDoMenu>
              </MenuDeMaisAcoes>
            </div>
          </div>
        ) : d.motivoSemBoleto ? (
          <VazioDeSecao icone={<Receipt />}>{d.motivoSemBoleto}</VazioDeSecao>
        ) : (
          <VazioDeSecao
            icone={<Receipt />}
            acao={
              <Button size="sm" onClick={() => setGravacao(gerarBoleto)} disabled={!d.podeGravar} title={travado ?? undefined}>
                <Receipt size={14} /> {cancelado ? "Gerar outro boleto" : "Gerar boleto no Omie"}
              </Button>
            }
          >
            {cancelado ? "O boleto deste título foi cancelado." : "Este título ainda não tem boleto."} A remessa para o banco continua no Omie.
          </VazioDeSecao>
        )}
      </section>

      <section aria-label="PIX">
        <Rotulo>PIX</Rotulo>
        {pix ? (
          <div className="space-y-3">
            {pix.copiaCola && <CodigoParaCopiar rotulo="PIX copia e cola" codigo={pix.copiaCola} />}
            <div className="flex flex-wrap items-center gap-2">
              {pix.link && (
                <Button size="sm" variant="secondary" href={pix.link} nativo target="_blank" rel="noopener noreferrer">
                  <QrCode size={14} /> Abrir o QR Code
                </Button>
              )}
              {!b && (
                <Button size="sm" variant="secondary" onClick={() => setEnvio(true)} disabled={!d.podeGravar}>
                  <Mail size={14} /> Mandar ao cliente
                </Button>
              )}
              <MenuDeMaisAcoes rotulo="Mais ações do PIX" width={240}>
                <ItemDoMenu
                  danger
                  icone={<Undo2 size={14} />}
                  disabled={!d.podeCancelar}
                  descricao={d.podeCancelar ? "A conta a receber continua no Omie." : "Só o administrador do setor cancela no Omie."}
                  onClick={() => setGravacao(cancelarPix)}
                >
                  Cancelar o PIX
                </ItemDoMenu>
              </MenuDeMaisAcoes>
            </div>
          </div>
        ) : d.saldoCentavos > 0 ? (
          <VazioDeSecao
            icone={<QrCode />}
            acao={
              <Button size="sm" variant="secondary" onClick={() => setGravacao(gerarPix)} disabled={!d.podeGravar} title={travado ?? undefined}>
                <QrCode size={14} /> Gerar PIX
              </Button>
            }
          >
            {d.boleto?.pix?.situacao === "LIQUIDADO" ? "O PIX deste título foi pago." : `Sem PIX. Gera um de ${formatarReaisDeCentavos(d.saldoCentavos)}, o que está em aberto.`}
          </VazioDeSecao>
        ) : (
          <VazioDeSecao icone={<QrCode />}>Título sem saldo em aberto.</VazioDeSecao>
        )}
      </section>

      {gravacao && (
        <PainelDaGravacao
          g={gravacao}
          onFechar={() => setGravacao(null)}
          onFeito={feito}
        />
      )}
      {envio && (
        <JanelaDoEnvio
          entryId={entryId}
          emailDoCliente={d.emailDoCliente}
          temEmailDeEnvio={d.temEmailDeEnvio}
          onFechar={() => setEnvio(false)}
          onFeito={(msg) => {
            setEnvio(false);
            toast.success(msg);
            carregar();
          }}
        />
      )}
    </div>
  );
}
