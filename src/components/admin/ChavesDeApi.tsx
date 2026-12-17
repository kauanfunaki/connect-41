"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, Plus, RefreshCw, ShieldOff, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoForm } from "@/components/ui/CampoForm";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { SlideOver } from "@/components/ui/SlideOver";
import { EmptyState } from "@/components/ui/EmptyState";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { FormFooter } from "@/components/ui/FormFooter";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import {
  Cartao, CartoesNoCelular, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TextoDaCelula, TopoDoCartao,
} from "@/components/shared/ListaResponsiva";
import {
  AMBIENTES, ESCOPOS_DA_CHAVE, ESCOPOS_EM_DESTAQUE, LISTA_DE_ESCOPOS_DA_CHAVE, ROTULO_DA_SITUACAO, ROTULO_DO_AMBIENTE, SOBREPOSICAO_PADRAO, SOBREPOSICOES,
  VALIDADES_DA_CHAVE, VALIDADE_PADRAO_DA_CHAVE, type Ambiente, type ChaveListada, type EscopoDaChave, type SituacaoDaChave,
} from "@/lib/chaves-api/regras";
import { criarChaveAction, revogarChaveAction, trocarChaveAction } from "@/app/(app)/admin/integracoes/api/actions";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

// A tela das chaves de API do escritório (07/12/2026, FUN-1161): a lista com a
// pista, os escopos, o ambiente, a situação e o último uso; "Nova chave" abre o
// painel ao lado (criar em painel, não em página — CRITERIO-CRIACAO-INLINE-VS-NOVO).
// A chave em claro aparece uma vez, no painel, até "Concluir". Trocar e revogar
// ficam no "⋯" da linha; revogar pede confirmação.

const TOM: Record<SituacaoDaChave, TomDoSelo> = { ativa: "sucesso", em_troca: "atencao", vencida: "neutro", revogada: "neutro" };
const data = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
const dataEHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const rotuloDaValidade = (d: number) => (d === 0 ? "Não vence" : d === 365 ? "1 ano" : `${d} dias`);
const rotuloDosEscopos = (s: readonly EscopoDaChave[]) => s.map((e) => ESCOPOS_DA_CHAVE[e].rotulo).join(", ");

function validade(c: ChaveListada): string {
  if (c.situacao === "revogada" && c.revokedAt) return `revogada em ${data(c.revokedAt)}`;
  if (!c.expiresAt) return "não vence";
  if (c.situacao === "em_troca") return `vale até ${dataEHora(c.expiresAt)}`;
  return `${c.situacao === "vencida" ? "venceu" : "até"} ${data(c.expiresAt)}`;
}
const ultimoUso = (c: ChaveListada) => (c.lastUsedAt ? `usada ${dataEHora(c.lastUsedAt)}` : "nunca usada");

type Mostrada = { titulo: string; chave: string; escopos: EscopoDaChave[]; aviso?: string };

/** `faixa`: os números do dia (chaves ativas, chamadas, recusadas), montados pela página. */
export function ChavesDeApi({ chaves, apiLigada, origem, faixa, abas }: { chaves: ChaveListada[]; apiLigada: boolean; origem: string; faixa?: React.ReactNode; abas?: React.ReactNode }) {
  const [painel, setPainel] = useState<null | { modo: "nova" } | { modo: "trocar"; chave: ChaveListada }>(null);
  const [mostrada, setMostrada] = useState<Mostrada | null>(null);
  const [nome, setNome] = useState("");
  const [escopos, setEscopos] = useState<EscopoDaChave[]>([]);
  const [ambiente, setAmbiente] = useState<Ambiente>("producao");
  const [dias, setDias] = useState<number>(VALIDADE_PADRAO_DA_CHAVE);
  const [ips, setIps] = useState("");
  const [sobreposicao, setSobreposicao] = useState<number>(SOBREPOSICAO_PADRAO);
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();

  function abrirNova() {
    setNome(""); setEscopos([]); setAmbiente("producao"); setDias(VALIDADE_PADRAO_DA_CHAVE); setIps(""); setErro(""); setMostrada(null);
    setPainel({ modo: "nova" });
  }
  function abrirTroca(c: ChaveListada) {
    setSobreposicao(SOBREPOSICAO_PADRAO); setErro(""); setMostrada(null);
    setPainel({ modo: "trocar", chave: c });
  }
  // Fechar com a chave na tela a perderia: pede confirmação.
  function fechar() {
    if (!mostrada) { setPainel(null); return; }
    requestConfirm(
      { title: "Fechar sem copiar a chave?", description: "Ela não aparece de novo. Se não copiou, revogue e crie outra.", confirmLabel: "Fechar" },
      async () => { setMostrada(null); setPainel(null); },
    );
  }

  function criar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    iniciar(async () => {
      const r = await criarChaveAction({ name: nome, scopes: escopos, environment: ambiente, days: dias, ips });
      if ("error" in r) { setErro(r.error); return; }
      setMostrada({ titulo: `Chave “${r.registro.name}” criada`, chave: r.chave, escopos: r.registro.scopes });
    });
  }

  function trocar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    if (painel?.modo !== "trocar") return;
    const antiga = painel.chave;
    iniciar(async () => {
      const r = await trocarChaveAction(antiga.id, sobreposicao);
      if ("error" in r) { setErro(r.error); return; }
      setMostrada({
        titulo: `Chave nova de “${r.registro.name}”`, chave: r.chave, escopos: r.registro.scopes,
        aviso: `A antiga (${antiga.hint}) vale por mais ${sobreposicao === 1 ? "1 dia" : `${sobreposicao} dias`}. Troque na integração até lá.`,
      });
    });
  }

  function revogar(c: ChaveListada) {
    requestConfirm(
      {
        title: `Revogar a chave “${c.name}”?`,
        description: "A integração que usa esta chave para na hora. Não dá para desfazer.",
        confirmLabel: "Revogar chave", destructive: true,
      },
      async () => {
        const r = await revogarChaveAction(c.id);
        if ("error" in r) toast.error(r.error);
        else toast.success("Chave revogada.");
      },
    );
  }

  const copiar = (texto: string) => void navigator.clipboard.writeText(texto)
    .then(() => toast.success("Chave copiada."), () => toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."));
  const alternar = (e: EscopoDaChave, marcado: boolean) => setEscopos((s) => (marcado ? [...s, e] : s.filter((x) => x !== e)));

  const acoes = (c: ChaveListada) =>
    c.situacao === "ativa" || c.situacao === "em_troca" ? (
      <MenuDeMaisAcoes rotulo={`Mais ações da chave ${c.name}`} sempreMenu>
        {({ close: fecharMenu }) => (
          <>
            {c.situacao === "ativa" && (
              <ItemDoMenu icone={<RefreshCw />} descricao="Nova chave, a antiga vale por mais uns dias" onClick={() => { fecharMenu(); abrirTroca(c); }}>
                Trocar
              </ItemDoMenu>
            )}
            <ItemDoMenu icone={<ShieldOff />} danger onClick={() => { fecharMenu(); revogar(c); }}>
              Revogar
            </ItemDoMenu>
          </>
        )}
      </MenuDeMaisAcoes>
    ) : null;

  const exemplo = mostrada
    // A /eu responde com qualquer escopo (fase 5: há escopos de escrita, de DP e do Ops, que não leem lista).
    ? `curl "${origem}/api/v1/eu" \\\n  -H "Authorization: Bearer ${mostrada.chave}"`
    : "";

  return (
    <>
      <PageHeader
        title="API do Connect"
        voltar={{ rotulo: "Integrações", href: "/admin/integracoes" }}
        action={
          <Button type="button" onClick={abrirNova} disabled={!apiLigada}>
            <Plus size={14} aria-hidden /> Nova chave
          </Button>
        }
      />
      {abas}

      {!apiLigada && (
        <Aviso tom="atencao" className="mb-4">
          A API está desligada neste escritório. Ligue o módulo API (leitura) em Setores e módulos.
        </Aviso>
      )}

      {faixa}

      {chaves.length === 0 ? (
        <div className="bg-surface border border-border rounded-lg shadow-xs">
          <EmptyState
            icon={<KeyRound />}
            title="Nenhuma chave ainda."
            description="Crie uma chave para o n8n, o Power BI ou o ERP lerem os dados do escritório."
          />
        </div>
      ) : (
        <>
          <CartoesNoCelular>
            {chaves.map((c) => (
              <Cartao key={c.id}>
                <TopoDoCartao nome={c.name} valor={<Selo tom={TOM[c.situacao]}>{ROTULO_DA_SITUACAO[c.situacao]}</Selo>} />
                <InfoDoCartao><span className="font-mono">{c.hint}</span> · {rotuloDosEscopos(c.scopes)}</InfoDoCartao>
                <InfoDoCartao className="mt-1">{validade(c)} · {ultimoUso(c)}</InfoDoCartao>
                <PeDoCartao>
                  {c.environment === "teste" && <Selo tom="marca">Teste</Selo>}
                  <span className="ml-auto">{acoes(c)}</span>
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className="px-3 c41-a-esquerda">Chave</th>
                  <th className="px-3">Pode</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Situação</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Validade</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Último uso</th>
                  <CabecalhoDeAcoes className="px-3" />
                </tr>
              </thead>
              <tbody>
                {chaves.map((c) => (
                  <tr key={c.id} className="border-b border-border-soft">
                    <td className="px-3 c41-a-esquerda">
                      <span className="flex items-center gap-2">
                        <TextoDaCelula className="font-medium text-fg">{c.name}</TextoDaCelula>
                        {c.environment === "teste" && <Selo tom="marca">Teste</Selo>}
                      </span>
                      <span className="block font-mono text-fs-1 text-fg-muted">{c.hint}</span>
                    </td>
                    <td className="px-3">
                      <TextoDaCelula largura="max-w-72">{rotuloDosEscopos(c.scopes)}</TextoDaCelula>
                      {c.allowedIps.length > 0 && <span className="block text-fs-1 text-fg-muted">{c.allowedIps.length === 1 ? "1 IP" : `${c.allowedIps.length} IPs`}</span>}
                    </td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}><Selo tom={TOM[c.situacao]}>{ROTULO_DA_SITUACAO[c.situacao]}</Selo></td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{validade(c)}</td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>
                      {ultimoUso(c)}
                      {c.lastUsedIp && <span className="block text-fs-1 text-fg-muted">{c.lastUsedIp}</span>}
                    </td>
                    <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{acoes(c)}</td>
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
        title={painel?.modo === "trocar" ? `Trocar “${painel.chave.name}”` : "Nova chave de API"}
        width="max-w-xl"
      >
        {mostrada ? (
          <section aria-labelledby="chave-mostrada-titulo" className="flex flex-col gap-3 rounded-lg border border-success/40 bg-success-bg p-4">
            <div>
              <h3 id="chave-mostrada-titulo" className="text-ui font-semibold text-fg">{mostrada.titulo}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-helper font-medium text-fg-secondary">
                <TriangleAlert size={14} aria-hidden className="flex-shrink-0 text-warning-fg" />
                Copie agora: ela não aparece de novo.
              </p>
            </div>
            <CampoForm label="Chave" htmlFor="chave-mostrada">
              <div className="flex gap-2">
                <Input id="chave-mostrada" value={mostrada.chave} readOnly autoFocus className="min-w-0 font-mono" onFocus={(e) => e.target.select()} />
                <Button type="button" variant="secondary" onClick={() => copiar(mostrada.chave)}>
                  <Copy size={14} aria-hidden /> Copiar
                </Button>
              </div>
            </CampoForm>
            {mostrada.aviso && <Aviso tom="info">{mostrada.aviso}</Aviso>}
            <CampoForm label="Teste" htmlFor="chave-exemplo" dica="Leva a chave: não cole em chat, e-mail ou repositório.">
              <pre id="chave-exemplo" tabIndex={0} className="max-h-40 overflow-auto whitespace-pre rounded-md border border-border bg-surface p-3 font-mono text-helper text-fg">{exemplo}</pre>
            </CampoForm>
            <RodapeDaJanela>
              <Button type="button" onClick={() => { setMostrada(null); setPainel(null); }}>Concluir</Button>
            </RodapeDaJanela>
          </section>
        ) : painel?.modo === "trocar" ? (
          <form onSubmit={trocar} className="flex flex-col gap-4" aria-label="Trocar a chave">
            <p className="text-ui text-fg-secondary">
              Nasce uma chave nova, com os mesmos escopos, validade e IPs. A antiga continua valendo enquanto você troca na integração.
            </p>
            <CampoForm label="A antiga vale por mais" htmlFor="chave-sobreposicao" className="w-full sm:w-48">
              <Select id="chave-sobreposicao" value={String(sobreposicao)} onChange={(e) => setSobreposicao(Number(e.target.value))}>
                {SOBREPOSICOES.map((d) => <option key={d} value={d}>{d === 1 ? "1 dia" : `${d} dias`}</option>)}
              </Select>
            </CampoForm>
            <FormFooter pending={enviando} submitLabel="Trocar chave" pendingLabel="Trocando…" onCancel={fechar} erro={erro || undefined} />
          </form>
        ) : (
          <form onSubmit={criar} className="flex flex-col gap-4" aria-label="Criar chave de API">
            <CampoForm label="Nome" htmlFor="chave-nome" required dica="A integração que vai usar, para reconhecer depois.">
              <Input id="chave-nome" value={nome} maxLength={120} required autoComplete="off" placeholder="Ex.: Power BI da controladoria" onChange={(e) => setNome(e.target.value)} />
            </CampoForm>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-label font-medium text-fg-secondary">O que a chave pode fazer</legend>
              {LISTA_DE_ESCOPOS_DA_CHAVE.map((e) => (
                <Checkbox
                  key={e}
                  id={`chave-escopo-${e}`}
                  label={ESCOPOS_DA_CHAVE[e].rotulo}
                  helper={ESCOPOS_DA_CHAVE[e].descricao}
                  checked={escopos.includes(e)}
                  onChange={(ev) => alternar(e, ev.target.checked)}
                />
              ))}
              {/* Dado pessoal em destaque (fase 5, FUN-1220): o CPF inteiro e a data de nascimento saem por esta chave. */}
              {escopos.some((e) => ESCOPOS_EM_DESTAQUE.has(e)) && (
                <Aviso tom="atencao" className="mt-1">
                  Com “Dados pessoais”, o CPF inteiro e a data de nascimento saem por esta chave. Marque só se a integração precisa deles (LGPD).
                </Aviso>
              )}
            </fieldset>
            <RadioGroup<Ambiente>
              legenda="Ambiente"
              valor={ambiente}
              onChange={setAmbiente}
              colunas="sm:grid-cols-2"
              opcoes={AMBIENTES.map((a) => ({
                valor: a,
                rotulo: ROTULO_DO_AMBIENTE[a],
                descricao: a === "producao" ? "c41k_ · a integração de uso" : "c41t_ · para homologar a integração",
              }))}
            />
            <CampoForm label="Validade" htmlFor="chave-validade" className="w-full sm:w-48">
              <Select id="chave-validade" value={String(dias)} onChange={(e) => setDias(Number(e.target.value))}>
                {VALIDADES_DA_CHAVE.map((d) => <option key={d} value={d}>{rotuloDaValidade(d)}</option>)}
              </Select>
            </CampoForm>
            <CampoForm label="IPs permitidos" htmlFor="chave-ips" dica="Um por linha; faixa em CIDR (200.10.0.0/24). Vazio: qualquer IP.">
              <Textarea id="chave-ips" value={ips} rows={3} placeholder="200.10.0.1" className="font-mono" onChange={(e) => setIps(e.target.value)} />
            </CampoForm>
            <FormFooter
              pending={enviando}
              submitLabel="Criar chave"
              pendingLabel="Criando…"
              onCancel={fechar}
              submitDisabled={!nome.trim() || escopos.length === 0}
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
