"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { FormFooter } from "@/components/ui/FormFooter";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoHora } from "@/components/ui/CampoHora";
import { SlideOver } from "@/components/ui/SlideOver";
import { SeletorDeSetores } from "@/components/ui/SeletorDeSetores";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { IconButton } from "@/components/ui/IconButton";
import { ASSINATURA_AUTOMATICA, ASSINATURA_MAXIMA, type QuemVeTudo } from "@/lib/atendimento/regras";
import type { AbaDoAtendimento, UsoDoCanal } from "@/lib/atendimento/telaDeConfiguracao";
import { AVISO_DE_TRANSFERENCIA, CAMPO_DO_ESCRITORIO } from "@/lib/whatsapp/canalDoRecrutamento";
import { avisoDeRobo } from "@/lib/whatsapp/decisao";
import { MAX_DESFECHO_DO_RECRUTAMENTO } from "@/lib/whatsapp/atendimentos";
import { useToast } from "@/components/ui/Toast";
import {
  criarDesfechoAction,
  editarDesfechoAction,
  removerMensagemPadraoAction,
  reordenarDesfechosAction,
  salvarConfiguracaoAction,
  salvarConfiguracaoDoRecrutamentoAction,
  salvarMensagemPadraoAction,
  salvarModeloAction,
  removerModeloAction,
  type Resultado,
} from "@/app/(app)/atendimento/actions";

// A configuração do Atendimento em abas (Ajustes Gerais 6F, escolha P5 · B:A
// do Kauan, 02/12/2026): Geral · Horário · Equipe · Desfechos · Mensagens
// padrão · Modelos da Meta, no padrão das telas de IA e Portal. Era uma página
// só, no formato do Meu perfil (título e texto à esquerda), com os
// formulários de cadastro sempre abertos e dois jeitos de salvar. Agora cada
// aba de ajustes tem o seu Salvar, e cada lista cria e edita num painel ao lado.
//
// Desde 07/12/2026 (Notion 07/12, ponto 34, MEL-1211, escolha 13 · A) mora em
// Configurações › Atendimento, e as abas são Canais · Horário · Equipe e
// setores · Desfechos · Mensagens prontas · Modelos da Meta. A Geral virou
// Canais, com os dois números; a entrada foi para Equipe e setores e a
// assinatura para Horário, ao lado das mensagens automáticas que ela assina.

export type { AbaDoAtendimento };

/**
 * Um canal na aba Canais: o número em uso e a situação dele, a da tela de
 * WhatsApp (bug-1025), e para onde vai o botão (a página do número, ou
 * conectar).
 */
export type CanalNaTela = {
  uso: UsoDoCanal;
  titulo: string;
  para: string;
  /** A caixa de conversas do canal. */
  caixa: string;
  numero: string | null;
  situacao: { tom: TomDoSelo; rotulo: string };
  detalhe: string | null;
  href: string;
  conectado: boolean;
};
type Config = {
  integrationId: string | null;
  diasDaSemana: number[];
  abreAs: string;
  fechaAs: string;
  boasVindas: string;
  foraDoHorario: string;
  respostasAutomaticas: boolean;
  diasParaReabrir: number;
  setores: string[];
  ceciLigada: boolean;
  veemTudo: QuemVeTudo[];
  assinatura: string;
};
type Setor = { code: string; label: string; cor: string };
type Desfecho = { id: string; label: string; ativo: boolean; ordem: number };
type Modelo = { id: string; rotulo: string; nomeNaMeta: string; idioma: string; texto: string; ativo: boolean };
type Mensagem = { id: string; titulo: string; sectorCode: string | null; texto: string; ativo: boolean };

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function useAcao() {
  const [ocupado, iniciar] = useTransition();
  const router = useRouter();
  const toast = useToast();
  return {
    ocupado,
    rodar(acao: () => Promise<Resultado>, sucesso?: string, depois?: () => void) {
      iniciar(async () => {
        const r = await acao();
        if (!r.ok) toast.error(r.erro);
        else {
          if (sucesso) toast.success(sucesso);
          depois?.();
          router.refresh();
        }
      });
    },
  };
}

/**
 * O pé das abas de ajustes: um Salvar por aba. É o `FormFooter` (02/12/2026,
 * melhoria-977): era um botão à mão, sem o "Salvando…" do componente.
 */
function Rodape({ ocupado, onSalvar }: { ocupado: boolean; onSalvar: () => void }) {
  return <FormFooter pending={ocupado} onSubmit={onSalvar} />;
}

/** Título de um grupo de campos dentro do cartão da aba. */
function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="c41-rotulo">{titulo}</h2>
      {children}
    </section>
  );
}

/** Os dias da semana e o abre/fecha: o mesmo desenho nos dois canais. */
function DiasEHorario({ c, mudar, legenda }: { c: Pick<Config, "diasDaSemana" | "abreAs" | "fechaAs">; mudar: (x: Partial<Config>) => void; legenda: string }) {
  return (
    <>
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">{legenda}</legend>
        {DIAS.map((rot, i) => (
          <label key={rot} className={`inline-flex h-9 cursor-pointer items-center justify-center rounded-md border px-3 text-ui ${c.diasDaSemana.includes(i) ? "border-brand bg-brand/10 font-semibold text-brand" : "border-border text-fg-secondary"}`}>
            <input
              type="checkbox"
              className="sr-only"
              checked={c.diasDaSemana.includes(i)}
              onChange={(e) => mudar({ diasDaSemana: e.target.checked ? [...c.diasDaSemana, i] : c.diasDaSemana.filter((x) => x !== i) })}
            />
            {rot}
          </label>
        ))}
      </fieldset>
      <FieldGrid columns="grid-cols-2 sm:grid-cols-[10rem_10rem]">
        <CampoForm label="Abre" htmlFor="atd-abre">
          <CampoHora id="atd-abre" value={c.abreAs} onChange={(v) => mudar({ abreAs: v })} />
        </CampoForm>
        <CampoForm label="Fecha" htmlFor="atd-fecha">
          <CampoHora id="atd-fecha" value={c.fechaAs} onChange={(v) => mudar({ fechaAs: v })} />
        </CampoForm>
      </FieldGrid>
    </>
  );
}

export function ConfiguracoesDoAtendimento(p: {
  aba: AbaDoAtendimento;
  /** O canal escolhido no topo (08/12/2026, MEL-1211): de qual número são as abas. */
  canal: UsoDoCanal;
  triagem: string;
  canais: CanalNaTela[];
  config: Config;
  setores: Setor[];
  pessoas: { id: string; nome: string }[];
  /** No Recrutamento: quem opera o WhatsApp do Recrutamento (a aba Transbordo). */
  transbordo: { id: string; nome: string }[];
  desfechos: Desfecho[];
  mensagens: Mensagem[];
  modelos: Modelo[];
}) {
  // As três abas de ajustes gravam a configuração inteira (a mesma action de
  // sempre); a aba muda pelo endereço e remonta, então cada uma parte do salvo.
  const [c, setC] = useState<Config>(p.config);
  const { ocupado, rodar } = useAcao();
  const mudar = (x: Partial<Config>) => setC((a) => ({ ...a, ...x }));
  const salvar = () => rodar(() => salvarConfiguracaoAction(c), "Configurações salvas.");
  const recrutamento = p.canal === "recrutamento";

  if (p.aba === "desfechos") return <Desfechos desfechos={p.desfechos} canal={p.canal} />;
  if (p.aba === "mensagens") return <MensagensPadrao mensagens={p.mensagens} setores={p.setores} canal={p.canal} />;
  if (p.aba === "modelos") return <ModelosDaMeta modelos={p.modelos} canal={p.canal} />;

  if (p.aba === "horario" && recrutamento) {
    const salvarDoRecrutamento = () =>
      rodar(
        () => salvarConfiguracaoDoRecrutamentoAction({ diasDaSemana: c.diasDaSemana, abreAs: c.abreAs, fechaAs: c.fechaAs, boasVindas: c.boasVindas, foraDoHorario: c.foraDoHorario }),
        "Configurações do Recrutamento salvas."
      );
    return (
      <Card className="flex max-w-3xl flex-col gap-6 p-6">
        <Grupo titulo="Horário da equipe">
          <p className="text-helper text-fg-muted">O assistente responde a qualquer hora. Este é o horário de quem assume quando ele passa a conversa.</p>
          <DiasEHorario c={c} mudar={mudar} legenda="Dias da equipe do Recrutamento" />
        </Grupo>
        <Grupo titulo="Mensagens do assistente">
          <FieldGrid>
            <CampoForm
              label="Apresentação"
              htmlFor="atd-rec-apresentacao"
              dica={`Abre cada atendimento novo. ${CAMPO_DO_ESCRITORIO} vira o nome do escritório. Em branco, sai o texto de sempre.`}
            >
              <Textarea id="atd-rec-apresentacao" rows={4} value={c.boasVindas} onChange={(e) => mudar({ boasVindas: e.target.value })} placeholder={avisoDeRobo(CAMPO_DO_ESCRITORIO)} />
            </CampoForm>
            <CampoForm
              label="Fora do horário"
              htmlFor="atd-rec-fora"
              dica="Vai no lugar do aviso de transferência quando o assistente passa a conversa fora do horário. Em branco, sai o aviso de sempre."
            >
              <Textarea id="atd-rec-fora" rows={4} value={c.foraDoHorario} onChange={(e) => mudar({ foraDoHorario: e.target.value })} placeholder={AVISO_DE_TRANSFERENCIA} />
            </CampoForm>
          </FieldGrid>
        </Grupo>
        <Rodape ocupado={ocupado} onSalvar={salvarDoRecrutamento} />
      </Card>
    );
  }

  if (p.aba === "horario") {
    return (
      <Card className="flex max-w-3xl flex-col gap-6 p-6">
        <Grupo titulo="Dias e horário">
          <DiasEHorario c={c} mudar={mudar} legenda="Dias de atendimento" />
        </Grupo>
        <Grupo titulo="Mensagens automáticas">
          <Checkbox
            id="atd-automaticas"
            checked={c.respostasAutomaticas}
            onChange={(e) => mudar({ respostasAutomaticas: e.target.checked })}
            label="Mandar respostas automáticas"
          />
          <FieldGrid>
            <CampoForm label="Boas-vindas" htmlFor="atd-boas-vindas">
              <Textarea id="atd-boas-vindas" rows={3} value={c.boasVindas} onChange={(e) => mudar({ boasVindas: e.target.value })} placeholder="Olá! Recebemos sua mensagem. Em instantes alguém da equipe responde por aqui." />
            </CampoForm>
            <CampoForm label="Fora do horário" htmlFor="atd-fora">
              <Textarea id="atd-fora" rows={3} value={c.foraDoHorario} onChange={(e) => mudar({ foraDoHorario: e.target.value })} placeholder="Nosso atendimento é de segunda a sexta, das 8h às 18h. Respondemos assim que abrirmos." />
            </CampoForm>
          </FieldGrid>
          {/* A assinatura veio da aba Geral (07/12/2026, MEL-1211): fica com as mensagens que ela assina. */}
          <CampoForm label="Assinatura das mensagens automáticas" htmlFor="atd-assinatura" dica="Vai nas boas-vindas, no fora do horário e na confirmação do PARAR. Em branco, sai “Atendimento 41”." className="max-w-md">
            <Input id="atd-assinatura" value={c.assinatura} onChange={(e) => mudar({ assinatura: e.target.value })} maxLength={ASSINATURA_MAXIMA} placeholder={ASSINATURA_AUTOMATICA} />
          </CampoForm>
        </Grupo>
        <Rodape ocupado={ocupado} onSalvar={salvar} />
      </Card>
    );
  }

  if (p.aba === "equipe" && recrutamento) return <Transbordo pessoas={p.transbordo} />;

  if (p.aba === "equipe") {
    return (
      <Card className="flex max-w-3xl flex-col gap-6 p-6">
        <Grupo titulo="Setores que atendem">
          {/* O seletor de setores padrão (25/11/2026, melhoria-812). */}
          <SeletorDeSetores
            rotulo="Setores no “Encaminhar”"
            opcoes={p.setores.map((s) => ({ value: s.code, label: s.label, cor: s.cor }))}
            valor={c.setores}
            onChange={(setores) => mudar({ setores })}
            className="max-w-md"
          />
        </Grupo>
        <Grupo titulo={`Quem vê todos os atendimentos, além da ${p.triagem}`}>
          <QuemVeTudoNaTela lista={c.veemTudo} mudar={(veemTudo) => mudar({ veemTudo })} pessoas={p.pessoas} setores={p.setores} />
        </Grupo>
        {/* A entrada veio da aba Geral (07/12/2026, MEL-1211): é para quem a conversa vai. */}
        <Grupo titulo="Entrada">
          {/* Rótulo do CampoForm (02/12/2026, melhoria-977): a frase em volta do
              campo era um rótulo à mão em 13px, menor que o número digitado. */}
          <CampoForm
            label="Dias para voltar à mesma pessoa"
            htmlFor="atd-reabrir"
            dica="Se o contato escrever de novo até esse número de dias depois de encerrada a conversa, ela volta para quem atendeu."
            className="max-w-xs"
          >
            <Input id="atd-reabrir" type="number" min={0} max={60} value={c.diasParaReabrir} onChange={(e) => mudar({ diasParaReabrir: Number(e.target.value) })} className="w-24" />
          </CampoForm>
          <Checkbox id="atd-ceci" checked={c.ceciLigada} onChange={(e) => mudar({ ceciLigada: e.target.checked })} label="Ceci registra uma sugestão de setor em cada triagem" />
        </Grupo>
        <Rodape ocupado={ocupado} onSalvar={salvar} />
      </Card>
    );
  }

  return <Canais canais={p.canais} />;
}

// ─── Canais ──────────────────────────────────────────────────────────────────

/**
 * Os dois números do escritório, lado a lado (07/12/2026, MEL-1211, escolha
 * 13 · A): o WhatsApp do escritório e o do Recrutamento, cada um com o número
 * em uso, a situação da tela de WhatsApp (bug-1025: não só a chave de ligar) e
 * o caminho para a página do número. A conexão mora na tela de WhatsApp desde
 * o 6F; aqui é leitura.
 */
function Canais({ canais }: { canais: CanalNaTela[] }) {
  return (
    <div className="grid max-w-4xl gap-4 md:grid-cols-2">
      {canais.map((canal) => (
        <Card key={canal.uso} as="section" className="flex flex-col gap-3 p-5" aria-label={canal.titulo}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-card-title font-semibold text-fg">{canal.titulo}</h2>
              <p className="text-helper text-fg-muted">{canal.para}</p>
            </div>
            <Selo tom={canal.situacao.tom}>{canal.situacao.rotulo}</Selo>
          </div>
          <p className="truncate text-ui text-fg" title={canal.numero ?? undefined}>
            {canal.numero ?? <span className="text-fg-muted">Nenhum número conectado.</span>}
          </p>
          {canal.detalhe && <p className="text-helper text-danger">{canal.detalhe}</p>}
          <div className="mt-auto flex flex-wrap gap-2">
            <Button href={canal.href} variant="secondary" size="sm">
              {canal.conectado ? "Configurar o número" : "Conectar"}
            </Button>
            {canal.conectado && (
              <Button href={canal.caixa} variant="ghost" size="sm">
                <ExternalLink size={13} aria-hidden /> Abrir as conversas
              </Button>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ─── Transbordo (Recrutamento) ───────────────────────────────────────────────

/**
 * No Recrutamento quem atende é o assistente; a equipe entra quando ele passa
 * a conversa (08/12/2026, MEL-1211). Leitura: a ordem de quem é avisado vem
 * do código (`destinoDoAviso`), e quem opera o WhatsApp do Recrutamento é
 * quem está no setor do módulo — muda no cadastro das pessoas.
 */
function Transbordo({ pessoas }: { pessoas: { id: string; nome: string }[] }) {
  return (
    <Card className="flex max-w-3xl flex-col gap-6 p-6">
      <Grupo titulo="Quando o assistente passa a conversa">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-ui text-fg">
          <li>Avisa quem já assumiu a conversa.</li>
          <li>Sem ninguém nela, avisa o responsável pela vaga da candidatura.</li>
          <li>Sem vaga ligada, avisa quem opera o WhatsApp do Recrutamento.</li>
        </ol>
        <p className="text-helper text-fg-muted">O candidato recebe o aviso de transferência; fora do horário da equipe, o da aba Horário.</p>
      </Grupo>
      <Grupo titulo="Quem opera o WhatsApp do Recrutamento">
        {pessoas.length === 0 ? (
          <p className="text-ui text-fg-muted">Ninguém no setor do WhatsApp do Recrutamento.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {pessoas.map((x) => (
              <li key={x.id}>
                <Selo tom="neutro">{x.nome}</Selo>
              </li>
            ))}
          </ul>
        )}
        <p className="text-helper text-fg-muted">Quem é do setor do módulo, e a administração do escritório. Muda no cadastro das pessoas.</p>
      </Grupo>
    </Card>
  );
}

// ─── Desfechos ───────────────────────────────────────────────────────────────

function Desfechos({ desfechos, canal }: { desfechos: Desfecho[]; canal: UsoDoCanal }) {
  const [painel, setPainel] = useState<{ id: string | null; label: string } | null>(null);
  const { ocupado, rodar } = useAcao();
  const recrutamento = canal === "recrutamento";
  const ids = desfechos.map((d) => d.id);
  const mover = (i: number, delta: number) => {
    const n = [...ids];
    const j = i + delta;
    if (j < 0 || j >= n.length) return;
    [n[i], n[j]] = [n[j]!, n[i]!];
    rodar(() => reordenarDesfechosAction(n, canal));
  };
  const botao = "inline-flex items-center justify-center w-8 h-8 rounded-md text-fg-secondary hover:bg-surface-hover hover:text-fg disabled:opacity-40";

  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-card-title font-semibold text-fg">{recrutamento ? "Opções do “Encerrar” na caixa do Recrutamento" : "Opções do “Encerrar atendimento”"}</h2>
        <Button variant="secondary" size="sm" onClick={() => setPainel({ id: null, label: "" })}>
          <Plus size={14} /> Novo desfecho
        </Button>
      </div>
      <ul className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface">
        {desfechos.map((d, i) => (
          <li key={d.id} className="flex min-h-11 items-center gap-2 border-t border-border px-3 first:border-t-0">
            <span className={`flex-1 text-ui ${d.ativo ? "text-fg" : "text-fg-muted line-through"}`}>{d.label}</span>
            {!d.ativo && <Selo tom="neutro">Desligado</Selo>}
            <button type="button" className={botao} aria-label={`Subir ${d.label}`} disabled={i === 0 || ocupado} onClick={() => mover(i, -1)}>
              <ArrowUp size={15} />
            </button>
            <button type="button" className={botao} aria-label={`Descer ${d.label}`} disabled={i === desfechos.length - 1 || ocupado} onClick={() => mover(i, 1)}>
              <ArrowDown size={15} />
            </button>
            <button type="button" className={botao} aria-label={`Editar ${d.label}`} onClick={() => setPainel({ id: d.id, label: d.label })}>
              <Pencil size={15} />
            </button>
            <Button size="xs" variant="ghost" onClick={() => rodar(() => editarDesfechoAction(d.id, { ativo: !d.ativo }))}>
              {d.ativo ? "Desligar" : "Ligar"}
            </Button>
          </li>
        ))}
        {/* No Recrutamento o "Outro" é um desfecho como os outros (era assim na caixa); o escrito à mão é só do escritório. */}
        {!recrutamento && (
          <li className="flex min-h-11 items-center gap-2 border-t border-border bg-surface-2 px-3 text-ui text-fg-secondary">
            <Lock size={15} aria-hidden /> <span className="flex-1">Outro (a pessoa escreve)</span>
            <span className="text-micro text-fg-muted">sempre por último</span>
          </li>
        )}
      </ul>

      <SlideOver open={painel !== null} onClose={() => setPainel(null)} title={painel?.id ? "Editar desfecho" : "Novo desfecho"} width="max-w-md">
        {painel && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const feito = () => setPainel(null);
              if (painel.id) rodar(() => editarDesfechoAction(painel.id!, { label: painel.label }), "Desfecho salvo.", feito);
              else rodar(() => criarDesfechoAction(painel.label, canal), "Desfecho criado.", feito);
            }}
          >
            <CampoForm label="Nome" htmlFor="atd-desfecho" required>
              <Input
                id="atd-desfecho"
                value={painel.label}
                onChange={(e) => setPainel({ ...painel, label: e.target.value })}
                maxLength={recrutamento ? MAX_DESFECHO_DO_RECRUTAMENTO : 60}
                placeholder={recrutamento ? "Entrevista marcada" : "Reunião marcada"}
                autoFocus
              />
            </CampoForm>
            <PeDoPainel ocupado={ocupado} pronto={!!painel.label.trim()} onCancelar={() => setPainel(null)} />
          </form>
        )}
      </SlideOver>
    </div>
  );
}

/** Os botões do pé de um painel de cadastro — o `FormFooter` (melhoria-977). */
function PeDoPainel({ ocupado, pronto, onCancelar }: { ocupado: boolean; pronto: boolean; onCancelar: () => void }) {
  return <FormFooter pending={ocupado} submitDisabled={!pronto} onCancel={onCancelar} />;
}

// ─── Mensagens prontas ───────────────────────────────────────────────────────

const CAMPOS = ["{nome do contato}", "{empresa}", "{seu nome}", "{seu setor}"];
/** No Recrutamento a conversa é com o candidato, sem empresa nem setor. */
const CAMPOS_DO_RECRUTAMENTO = ["{nome do contato}", "{seu nome}"];

function MensagensPadrao({ mensagens, setores, canal }: { mensagens: Mensagem[]; setores: Setor[]; canal: UsoDoCanal }) {
  const vazia: Mensagem = { id: "", titulo: "", sectorCode: null, texto: "", ativo: true };
  const [form, setForm] = useState<Mensagem | null>(null);
  const { ocupado, rodar } = useAcao();
  const recrutamento = canal === "recrutamento";
  const campos = recrutamento ? CAMPOS_DO_RECRUTAMENTO : CAMPOS;
  const nomeDoSetor = (code: string | null) => (code ? (setores.find((s) => s.code === code)?.label ?? code) : "Todos");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-card-title font-semibold text-fg">{recrutamento ? "Textos prontos da conversa com o candidato" : "Textos prontos da conversa"}</h2>
        <Button variant="secondary" size="sm" onClick={() => setForm(vazia)}>
          <Plus size={14} /> Nova mensagem
        </Button>
      </div>
      {mensagens.length === 0 ? (
        <p className="text-ui text-fg-muted">Nenhuma mensagem pronta ainda.</p>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[34rem]">
            <thead>
              <tr>
                <th className="px-3">Título</th>
                {!recrutamento && <th className="px-3">Para</th>}
                <th className="px-3">Texto</th>
                <CabecalhoDeAcoes className="px-3" />
              </tr>
            </thead>
            <tbody>
              {mensagens.map((m) => (
                <tr key={m.id} className="border-b border-border">
                  <td className="px-3 font-medium">
                    <TextoDaCelula largura="max-w-56">
                      {m.titulo}
                      {!m.ativo && <span className="text-fg-muted"> (desligada)</span>}
                    </TextoDaCelula>
                  </td>
                  {!recrutamento && <td className="px-3 text-fg-secondary">{nomeDoSetor(m.sectorCode)}</td>}
                  <td className="px-3 text-fg-secondary">
                    <TextoDaCelula largura="max-w-md">{m.texto}</TextoDaCelula>
                  </td>
                  <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                    <div className="inline-flex items-center gap-1">
                      <IconButton variant="ghost" size="sm" aria-label={`Editar ${m.titulo}`} title="Editar" onClick={() => setForm(m)}>
                        <Pencil size={15} aria-hidden />
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        className="text-danger"
                        aria-label={`Remover ${m.titulo}`}
                        title="Remover"
                        onClick={() => rodar(() => removerMensagemPadraoAction(m.id), "Mensagem removida.")}
                      >
                        <Trash2 size={15} aria-hidden />
                      </IconButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      <SlideOver open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Editar mensagem pronta" : "Nova mensagem pronta"} width="max-w-lg">
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(() => salvarMensagemPadraoAction({ ...form, id: form.id || null }, canal), form.id ? "Mensagem salva." : "Mensagem criada.", () => setForm(null));
            }}
          >
            <CampoForm label="Título" htmlFor="atd-msg-titulo" required>
              <Input id="atd-msg-titulo" value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} maxLength={80} autoFocus />
            </CampoForm>
            {!recrutamento && (
              <CampoForm label="Para" htmlFor="atd-msg-para">
                <Select id="atd-msg-para" value={form.sectorCode ?? ""} onChange={(e) => setForm({ ...form, sectorCode: e.target.value || null })}>
                  <option value="">Todos os setores</option>
                  {setores.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            )}
            <CampoForm label="Texto" htmlFor="atd-msg-texto" required>
              <Textarea id="atd-msg-texto" rows={5} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} />
            </CampoForm>
            <div className="flex flex-wrap items-center gap-1.5 text-fs-2 text-fg-muted">
              Inserir:
              {campos.map((campo) => (
                <button key={campo} type="button" className="h-7 rounded-full border border-border-strong px-2 text-fg hover:bg-surface-hover" onClick={() => setForm({ ...form, texto: `${form.texto}${form.texto && !form.texto.endsWith(" ") ? " " : ""}${campo}` })}>
                  {campo}
                </button>
              ))}
            </div>
            <Checkbox id="atd-mensagem-ligada" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} label="Ligada" />
            <PeDoPainel ocupado={ocupado} pronto={!!form.titulo.trim() && !!form.texto.trim()} onCancelar={() => setForm(null)} />
          </form>
        )}
      </SlideOver>
    </div>
  );
}

// ─── Modelos da Meta ─────────────────────────────────────────────────────────

function ModelosDaMeta({ modelos, canal }: { modelos: Modelo[]; canal: UsoDoCanal }) {
  const vazio: Modelo = { id: "", rotulo: "", nomeNaMeta: "", idioma: "pt_BR", texto: "", ativo: true };
  const [form, setForm] = useState<Modelo | null>(null);
  const { ocupado, rodar } = useAcao();
  const recrutamento = canal === "recrutamento";
  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-card-title font-semibold text-fg">{recrutamento ? "Modelos aprovados do número do Recrutamento" : "Modelos do “Retomar conversa”"}</h2>
        <Button variant="secondary" size="sm" onClick={() => setForm(vazio)}>
          <Plus size={14} /> Novo modelo
        </Button>
      </div>
      {recrutamento && (
        <p className="text-helper text-fg-muted">Cadastre aqui os modelos aprovados na Meta para o número do Recrutamento. A caixa do Recrutamento ainda não retoma conversa por modelo.</p>
      )}
      {modelos.length === 0 ? (
        <p className="text-ui text-fg-muted">Nenhum modelo cadastrado.</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface">
          {modelos.map((m) => (
            <li key={m.id} className="flex items-start gap-3 border-t border-border px-3 py-2.5 first:border-t-0">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-ui font-medium">
                  {m.rotulo} {!m.ativo && <span className="font-normal text-fg-muted">(desligado)</span>}
                </span>
                <span className="text-micro text-fg-muted">
                  {m.nomeNaMeta} · {m.idioma}
                </span>
                <span className="truncate text-micro text-fg-secondary">{m.texto}</span>
              </div>
              <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-surface-hover" aria-label={"Editar " + m.rotulo} onClick={() => setForm(m)}>
                <Pencil size={15} />
              </button>
              <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-md text-danger-fg hover:bg-danger/8" aria-label={"Remover " + m.rotulo} onClick={() => rodar(() => removerModeloAction(m.id), "Modelo removido.")}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <SlideOver open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Editar modelo" : "Novo modelo"} width="max-w-lg">
        {form && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              rodar(() => salvarModeloAction({ ...form, id: form.id || null }, canal), form.id ? "Modelo salvo." : "Modelo cadastrado.", () => setForm(null));
            }}
          >
            <CampoForm label="Nome na tela" htmlFor="atd-mod-rotulo" required>
              <Input id="atd-mod-rotulo" value={form.rotulo} onChange={(e) => setForm({ ...form, rotulo: e.target.value })} maxLength={80} placeholder="Continuar o atendimento" autoFocus />
            </CampoForm>
            <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_7rem]">
              <CampoForm label="Nome na Meta" htmlFor="atd-mod-meta" required>
                <Input id="atd-mod-meta" value={form.nomeNaMeta} onChange={(e) => setForm({ ...form, nomeNaMeta: e.target.value })} maxLength={120} placeholder="retomar_atendimento" />
              </CampoForm>
              <CampoForm label="Idioma" htmlFor="atd-mod-idioma">
                <Input id="atd-mod-idioma" value={form.idioma} onChange={(e) => setForm({ ...form, idioma: e.target.value })} maxLength={10} />
              </CampoForm>
            </FieldGrid>
            <CampoForm label="Texto aprovado" htmlFor="atd-mod-texto" required dica="Igual ao aprovado na Meta. O {{1}} recebe a assinatura de quem manda.">
              <Textarea id="atd-mod-texto" rows={5} value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} placeholder="*{{1}}*&#10;Olá! Ainda precisamos de {{2}} para seguir com o seu atendimento. Pode responder por aqui?" />
            </CampoForm>
            <Checkbox id="atd-modelo-ligado" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} label="Ligado" />
            <PeDoPainel ocupado={ocupado} pronto={!!form.rotulo.trim() && !!form.nomeNaMeta.trim() && !!form.texto.trim()} onCancelar={() => setForm(null)} />
          </form>
        )}
      </SlideOver>
    </div>
  );
}

// ─── Quem vê todos os atendimentos ───────────────────────────────────────────

/**
 * A lista de quem vê todos os atendimentos (12/11/2026): pessoas ou setores,
 * cada um com o aviso de conversa nova ligado ou não. Vale ao salvar a aba.
 */
function QuemVeTudoNaTela(p: {
  lista: QuemVeTudo[];
  mudar: (l: QuemVeTudo[]) => void;
  pessoas: { id: string; nome: string }[];
  setores: Setor[];
}) {
  const [tipo, setTipo] = useState<"PESSOA" | "SETOR">("PESSOA");
  const [escolha, setEscolha] = useState("");
  const [rodada, setRodada] = useState(0);
  const nomeDaPessoa = useMemo(() => new Map(p.pessoas.map((x) => [x.id, x.nome])), [p.pessoas]);
  const nomeDoSetor = useMemo(() => new Map(p.setores.map((x) => [x.code, x.label])), [p.setores]);
  const jaNaLista = new Set(p.lista.map((q) => `${q.tipo}:${q.id}`));
  const opcoesDePessoas = p.pessoas.filter((x) => !jaNaLista.has(`PESSOA:${x.id}`)).map((x) => ({ value: x.id, label: x.nome }));
  const setoresLivres = p.setores.filter((x) => !jaNaLista.has(`SETOR:${x.code}`));

  function adicionar() {
    if (!escolha) return;
    p.mudar([...p.lista, { tipo, id: escolha, avisos: false }]);
    setEscolha("");
    setRodada((n) => n + 1);
  }

  return (
    <div className="flex flex-col gap-3">
      {p.lista.length === 0 ? (
        <p className="text-ui text-fg-muted">Ninguém além da triagem.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {p.lista.map((q, i) => {
            const nome = q.tipo === "PESSOA" ? (nomeDaPessoa.get(q.id) ?? "Pessoa desativada") : `${nomeDoSetor.get(q.id) ?? q.id} (setor inteiro)`;
            return (
              <li key={`${q.tipo}:${q.id}`} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5">
                <span className="min-w-40 flex-1 text-ui font-semibold text-fg">{nome}</span>
                <Checkbox
                  id={`atd-vt-aviso-${i}`}
                  checked={q.avisos}
                  onChange={(e) => p.mudar(p.lista.map((x, j) => (j === i ? { ...x, avisos: e.target.checked } : x)))}
                  label="Receber aviso de conversa nova"
                />
                <Button variant="ghost" size="sm" aria-label={"Tirar " + nome} onClick={() => p.mudar(p.lista.filter((_, j) => j !== i))}>
                  <Trash2 size={14} />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Select
          aria-label="Pessoa ou setor"
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value as "PESSOA" | "SETOR");
            setEscolha("");
            setRodada((n) => n + 1);
          }}
          className="w-36"
        >
          <option value="PESSOA">Pessoa</option>
          <option value="SETOR">Setor inteiro</option>
        </Select>
        <div className="min-w-56 flex-1">
          {tipo === "PESSOA" ? (
            <SearchableSelect key={`p-${rodada}`} name="atd-vt-pessoa" aria-label="Escolha a pessoa" options={opcoesDePessoas} onChange={setEscolha} placeholder="Digite o nome…" />
          ) : (
            <Select key={`s-${rodada}`} aria-label="Escolha o setor" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
              <option value="">Escolha o setor…</option>
              {setoresLivres.map((x) => (
                <option key={x.code} value={x.code}>
                  {x.label}
                </option>
              ))}
            </Select>
          )}
        </div>
        <Button variant="secondary" disabled={!escolha} onClick={adicionar}>
          <Plus size={14} /> Adicionar
        </Button>
      </div>
    </div>
  );
}
