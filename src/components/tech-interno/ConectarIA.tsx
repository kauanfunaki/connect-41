"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Copy, Plus, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoForm } from "@/components/ui/CampoForm";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { Aviso } from "@/components/ui/Aviso";
import { Contador } from "@/components/ui/Contador";
import { SlideOver } from "@/components/ui/SlideOver";
import { Stepper, type StepStatus } from "@/components/ui/Stepper";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { VALIDADES, VALIDADE_PADRAO, type Escopo } from "@/lib/tokens-pessoais/regras";
import { ROTULO_DA_FERRAMENTA, configuracaoDaFerramenta, ferramentasDoToken, type FerramentaDeIA } from "@/lib/tokens-pessoais/ferramentas";
import type { TokenListado } from "@/lib/tokens-pessoais/servidor";
import { carregarTokensAction, criarTokenAction, revogarTokenAction, type DadosDosTokens } from "@/app/(app)/controle-interno/tokens-actions";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// "Conectar IA" (02/12/2026, melhoria-957, escolha P4 · D2 do Kauan): os
// tokens de acesso saíram de Configurações › Sua conta para um painel no topo
// do Controle interno, onde a pessoa já está quando quer ligar a IA. Três
// etapas: nome e acesso → copiar o token (aparece uma vez só) → configurar,
// com o texto pronto de cada ferramenta. Embaixo, os seus tokens e, para o
// administrador, os ativos do escritório — escopo, validade, último uso e
// revogar, com as mesmas regras de antes (`tokens-pessoais/servidor.ts`).

// "academia" (10/11/2026): só o ranking da Academia, para o fluxo do n8n que
// posta o ranking do mês no Slack.
type Acesso = "escrever" | "ler" | "academia";
const ESCOPOS_DO_ACESSO: Record<Acesso, Escopo[]> = {
  escrever: ["controle-interno:ler", "controle-interno:escrever"],
  ler: ["controle-interno:ler"],
  academia: ["academia:ler"],
};
const rotuloDoAcesso = (scopes: readonly Escopo[]) =>
  scopes.includes("controle-interno:escrever") ? "Consulta e registra" : scopes.includes("controle-interno:ler") ? "Só consulta" : "Ranking da Academia";
const AJUDA = "/ajuda/geral:tokens-de-acesso";
const DIA = 864e5;
type Etapa = 1 | 2 | 3;
type Criado = { nome: string; token: string; scopes: Escopo[]; expiresAt: string; dias: number };

const data = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
function haQuanto(iso: string | null, agora: number) {
  if (!iso) return "nunca usado";
  const dias = Math.floor((agora - new Date(iso).getTime()) / DIA);
  if (dias < 1) return "usado hoje";
  if (dias === 1) return "usado ontem";
  return `usado há ${dias} dias`;
}
function selo(t: TokenListado, agora: number): { tom: TomDoSelo; texto: string } {
  if (t.situacao === "revogado") return { tom: "neutro", texto: "Revogado" };
  if (t.situacao === "vencido") return { tom: "neutro", texto: "Vencido" };
  const faltam = (new Date(t.expiresAt).getTime() - agora) / DIA;
  return faltam <= 7 ? { tom: "atencao", texto: "Vence em breve" } : { tom: "sucesso", texto: "Ativo" };
}

/**
 * O painel dos tokens. Só aparece nas telas que já pedem ver o Controle
 * interno — a mesma régua de criar token. Desde 04/12/2026 (MEL-1050) quem o
 * abre é o "Conectar IA" de dentro do Configurar (`ConfigurarControle`), e
 * não mais um botão próprio no topo: `children` recebe o `abrir`. O painel
 * fica montado aqui, fora do menu, para o token recém-criado não se perder
 * quando o menu fecha.
 */
export function ConectarIA({ children }: { children: (abrir: () => void) => ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState<DadosDosTokens | null>(null);
  const [erroAoCarregar, setErroAoCarregar] = useState("");
  const [, iniciarCarga] = useTransition();
  const [etapa, setEtapa] = useState<Etapa>(1);
  const [nome, setNome] = useState("");
  const [acesso, setAcesso] = useState<Acesso | null>(null);
  const [dias, setDias] = useState<number>(VALIDADE_PADRAO);
  const [erro, setErro] = useState("");
  // O token em claro fica só aqui, na memória da página, até "Concluir": fechar
  // e reabrir o painel não o perde, sair da tela perde (como era no perfil).
  const [criado, setCriado] = useState<Criado | null>(null);
  const [ferramenta, setFerramenta] = useState<FerramentaDeIA>("claude-code");
  const [criando, iniciarCriacao] = useTransition();
  const [revogando, setRevogando] = useState<string | null>(null);
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();

  function carregar() {
    setErroAoCarregar("");
    iniciarCarga(async () => {
      const r = await carregarTokensAction();
      if ("error" in r) { setErroAoCarregar(r.error); return; }
      setDados(r.dados);
    });
  }
  // Lê de novo a cada abertura: o "último uso" e a lista do escritório mudam com o tempo.
  function abrir() { setAberto(true); carregar(); }

  const podeEscrever = dados?.podeEscrever ?? false;
  const acessoEscolhido: Acesso = acesso ?? (podeEscrever ? "escrever" : "ler");
  const agora = dados ? new Date(dados.agora).getTime() : 0;

  function criar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    iniciarCriacao(async () => {
      const r = await criarTokenAction({ name: nome, scopes: ESCOPOS_DO_ACESSO[acessoEscolhido], days: dias });
      if ("error" in r) { setErro(r.error); return; }
      setDados(d => d && { ...d, meus: [r.registro, ...d.meus], doEscritorio: d.doEscritorio && [r.registro, ...d.doEscritorio] });
      setCriado({ nome: r.registro.name, token: r.token, scopes: r.registro.scopes, expiresAt: r.registro.expiresAt, dias });
      setFerramenta(ferramentasDoToken(r.registro.scopes)[0] ?? "script");
      setNome(""); setEtapa(2);
    });
  }

  function concluir() { setCriado(null); setEtapa(1); }

  function revogar(t: TokenListado) {
    const deOutraPessoa = !t.proprio;
    requestConfirm({
      title: `Revogar o token "${t.name}"${deOutraPessoa ? ` de ${t.userName}` : ""}?`,
      description: "A IA ou o script que usa este token para de funcionar na hora. Não dá para desfazer: para voltar, é preciso criar outro token.",
      confirmLabel: "Revogar token", destructive: true,
    }, async () => {
      setRevogando(t.id);
      try {
        const r = await revogarTokenAction(t.id);
        if ("error" in r) { toast.error(r.error); return; }
        setDados(d => d && { ...d, meus: d.meus.map(x => x.id === t.id ? r.registro : x), doEscritorio: d.doEscritorio?.filter(x => x.id !== t.id) ?? null });
        toast.success("Token revogado.");
      } finally { setRevogando(null); }
    });
  }

  const copiar = (texto: string, oQue: string) => void navigator.clipboard.writeText(texto)
    .then(() => toast.success(`${oQue} copiado.`), () => toast.error("Não foi possível copiar. Selecione o texto e copie manualmente."));

  const status = (n: Etapa): StepStatus => (etapa === n ? "current" : etapa > n ? "done" : "upcoming");
  const ferramentas = criado ? ferramentasDoToken(criado.scopes) : [];
  const config = criado && dados ? configuracaoDaFerramenta(ferramenta, dados.origem, criado.token, criado.scopes) : null;

  const linha = (t: TokenListado, comDono = false) => {
    const s = selo(t, agora);
    return (
      <li key={t.id} className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate text-ui font-medium text-fg" title={t.name}>{t.name}</span>
            <Selo tom={s.tom}>{s.texto}</Selo>
          </div>
          <p className="mt-0.5 text-helper text-fg-muted">
            {comDono && <><span className="text-fg-secondary">{t.userName}</span> · </>}
            <span className="font-mono">{t.hint}</span> · {rotuloDoAcesso(t.scopes)} · {t.situacao === "revogado" && t.revokedAt
              ? `revogado em ${data(t.revokedAt)}`
              : `${t.situacao === "vencido" ? "venceu" : "até"} ${data(t.expiresAt)}`} · {haQuanto(t.lastUsedAt, agora)}
          </p>
        </div>
        {t.situacao === "ativo" && (
          <Button type="button" size="sm" variant="danger" disabled={revogando === t.id} onClick={() => revogar(t)}
            aria-label={`Revogar o token ${t.name}${comDono ? ` de ${t.userName}` : ""}`}>
            {revogando === t.id ? "Revogando…" : "Revogar"}
          </Button>
        )}
      </li>
    );
  };

  const ativos = dados?.meus.filter(t => t.situacao === "ativo") ?? [];
  const inativos = dados?.meus.filter(t => t.situacao !== "ativo") ?? [];

  return (
    <>
      {children(abrir)}
      <SlideOver open={aberto} onClose={() => setAberto(false)} title="Conectar sua IA" width="max-w-2xl">
        {/* O Stepper de borda a borda do painel, com a linha de baixo separando as etapas do conteúdo. */}
        <div className="-mx-5 -mt-4 mb-5">
          <Stepper
            steps={[
              // Voltar à 1ª com um token na tela o perderia: por "Concluir", e não pelo número.
              { label: "Nome e acesso", status: status(1), disabled: criado !== null },
              { label: "Copiar o token", status: status(2) },
              { label: "Configurar", status: status(3), disabled: criado === null },
            ]}
            onStepClick={i => { if (criado && i > 0) setEtapa((i + 1) as Etapa); }}
          />
        </div>

        {!dados ? (
          erroAoCarregar ? (
            <div className="flex flex-col items-start gap-3">
              <Aviso>{erroAoCarregar}</Aviso>
              <Button type="button" variant="secondary" size="sm" onClick={carregar}>Tentar de novo</Button>
            </div>
          ) : (
            <p className="py-6 text-center text-ui text-fg-muted" role="status">Carregando os seus tokens…</p>
          )
        ) : (
          <div className="flex flex-col gap-6">
            {etapa === 1 && (dados.noEscritorioDeOrigem ? (
              <form onSubmit={criar} className="flex flex-col gap-4" aria-label="Criar token de acesso">
                <p className="text-ui text-fg-secondary">
                  O token age com o seu acesso: cada alteração que a sua IA ou um script fizer fica no histórico com o seu nome.
                </p>
                <CampoForm label="Nome do token" htmlFor="token-nome" required dica="Onde ele vai ser usado, para você reconhecer depois.">
                  <Input id="token-nome" value={nome} maxLength={120} required autoComplete="off" placeholder="Ex.: Claude Code no notebook" onChange={e => setNome(e.target.value)} />
                </CampoForm>
                <RadioGroup<Acesso>
                  legenda="O que o token pode fazer"
                  valor={acessoEscolhido}
                  onChange={setAcesso}
                  opcoes={[
                    {
                      valor: "escrever", rotulo: "Consultar e registrar",
                      descricao: podeEscrever ? "Lista e abre itens; cria, atualiza, muda a situação, comenta e anexa." : "Seu acesso ao Controle interno é só de consulta.",
                      disabled: !podeEscrever,
                    },
                    { valor: "ler", rotulo: "Só consultar", descricao: "Lista e abre itens, sem alterar nada." },
                    ...(dados.academiaLigada
                      ? [{ valor: "academia" as const, rotulo: "Ranking da Academia", descricao: "Só lê o ranking do mês da Academia (o post do Slack). Não abre o Controle interno." }]
                      : []),
                  ]}
                />
                <CampoForm label="Validade" htmlFor="token-validade" className="w-full sm:w-48">
                  <Select id="token-validade" value={String(dias)} onChange={e => setDias(Number(e.target.value))}>
                    {VALIDADES.map(d => <option key={d} value={d}>{d === 365 ? "1 ano" : `${d} dias`}</option>)}
                  </Select>
                </CampoForm>
                {erro && <Aviso>{erro}</Aviso>}
                <div className="flex justify-end">
                  <Button type="submit" disabled={criando || !nome.trim()}>
                    <Plus size={14} aria-hidden /> {criando ? "Criando…" : "Criar token"}
                  </Button>
                </div>
              </form>
            ) : (
              <Aviso tom="info">Você está em outro escritório. Para criar um token, volte ao seu escritório de origem: o token vale lá.</Aviso>
            ))}

            {etapa === 2 && criado && (
              <section aria-labelledby="token-criado-titulo" className="flex flex-col gap-3 rounded-lg border border-success/40 bg-success-bg p-4">
                <div>
                  <h3 id="token-criado-titulo" className="text-ui font-semibold text-fg">Token “{criado.nome}” criado</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-helper font-medium text-fg-secondary">
                    <TriangleAlert size={14} aria-hidden className="flex-shrink-0 text-warning-fg" />
                    Copie agora: ele aparece só até você concluir, e não dá para ver de novo.
                  </p>
                </div>
                <CampoForm label="Token" htmlFor="token-criado">
                  <div className="flex gap-2">
                    {/* O foco vai para o token assim que ele aparece: quem usa teclado ou leitor de tela cai nele, já selecionado. */}
                    <Input id="token-criado" value={criado.token} readOnly autoFocus className="min-w-0 font-mono" onFocus={e => e.target.select()} />
                    <Button type="button" variant="secondary" aria-label="Copiar o token" onClick={() => copiar(criado.token, "Token")}><Copy size={14} aria-hidden /> Copiar</Button>
                  </div>
                </CampoForm>
                <div className="flex flex-wrap gap-2">
                  <Selo tom="marca">{rotuloDoAcesso(criado.scopes)}</Selo>
                  <Selo tom="neutro">Vale {criado.dias === 365 ? "1 ano" : `${criado.dias} dias`} · até {data(criado.expiresAt)}</Selo>
                </div>
                <div className="flex justify-end">
                  <Button type="button" onClick={() => setEtapa(3)}>Próximo: configurar</Button>
                </div>
              </section>
            )}

            {etapa === 3 && criado && config && (
              <section aria-labelledby="token-configurar-titulo" className="flex flex-col gap-3">
                <h3 id="token-configurar-titulo" className="text-ui font-semibold text-fg">Configure “{criado.nome}” na sua ferramenta</h3>
                {ferramentas.length > 1 && (
                  <SegmentedControl<FerramentaDeIA>
                    label="Ferramenta"
                    tocavel
                    className="self-start"
                    active={ferramenta}
                    onChange={setFerramenta}
                    items={ferramentas.map(f => ({ key: f, label: ROTULO_DA_FERRAMENTA[f] }))}
                  />
                )}
                <p className="text-helper text-fg-secondary">{config.onde}</p>
                <div className="relative">
                  <pre
                    tabIndex={0}
                    aria-label={`Configuração para ${ROTULO_DA_FERRAMENTA[ferramenta]}`}
                    className="max-h-64 overflow-auto whitespace-pre rounded-md border border-border bg-surface-hover p-3 pr-24 font-mono text-helper text-fg"
                  >{config.texto}</pre>
                  <Button type="button" size="sm" variant="secondary" className="absolute right-2 top-2 bg-surface-elevated"
                    aria-label={`Copiar a configuração para ${ROTULO_DA_FERRAMENTA[ferramenta]}`} onClick={() => copiar(config.texto, "Texto")}>
                    <Copy size={14} aria-hidden /> Copiar
                  </Button>
                </div>
                <p className="text-helper text-fg-muted">
                  O texto leva o token: trate como uma senha e não cole em chat, e-mail ou repositório.{" "}
                  <Link href={AJUDA} className="text-brand underline-offset-2 hover:underline focus-visible:underline">Como usar a IA com o Controle interno</Link>
                </p>
                <div className="flex flex-wrap justify-between gap-2">
                  <Button type="button" variant="ghost" onClick={() => setEtapa(2)}>Voltar ao token</Button>
                  <Button type="button" onClick={concluir}>Concluir</Button>
                </div>
              </section>
            )}

            <section aria-labelledby="tokens-meus-titulo" className="flex flex-col gap-1 border-t border-border pt-5">
              <h3 id="tokens-meus-titulo" className="c41-rotulo flex items-center gap-2">Seus tokens <Contador valor={ativos.length} pequeno /></h3>
              {ativos.length ? <ul className="divide-y divide-border">{ativos.map(t => linha(t))}</ul>
                : <VazioDeSecao>Nenhum token ativo. Crie um acima para conectar a sua IA ao Controle interno.</VazioDeSecao>}
              {inativos.length > 0 && (
                <BlocoRecolhivel titulo="Vencidos e revogados" resumo={`${inativos.length}`} className="mt-2">
                  <ul className="divide-y divide-border">{inativos.map(t => linha(t))}</ul>
                </BlocoRecolhivel>
              )}
            </section>

            {dados.doEscritorio && (
              <BlocoRecolhivel titulo="Tokens ativos do escritório" resumo={`${dados.doEscritorio.length} ${dados.doEscritorio.length === 1 ? "ativo" : "ativos"}`}>
                {dados.doEscritorio.length
                  ? <ul className="divide-y divide-border">{dados.doEscritorio.map(t => linha(t, true))}</ul>
                  : <p className="py-2 text-helper text-fg-muted">Ninguém do escritório tem token ativo.</p>}
              </BlocoRecolhivel>
            )}
          </div>
        )}
        {dialog}
      </SlideOver>
    </>
  );
}
