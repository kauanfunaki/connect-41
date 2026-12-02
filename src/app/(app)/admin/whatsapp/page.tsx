import { notFound } from "next/navigation";
import { AlertTriangle, Building2, Send, Smartphone, UserSearch, Wallet } from "lucide-react";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Cartao, CartoesNoCelular, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { ProvedorDoNumeroBadge, SituacaoDoNumero } from "@/components/admin/whatsapp/pecas";
import { TabelaDePrecos } from "@/components/admin/whatsapp/TabelaDePrecos";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { integracaoDoCatalogo } from "@/lib/integracoes/catalogo";
import { painelDoWhatsapp, type NumeroNaTela } from "@/lib/whatsapp/custos-dados";
import {
  CATEGORIAS,
  USOS,
  agruparPorUso,
  somarCustos,
  tabelaVigente,
  totaisDoMes,
  type ProvedorDoNumero,
  type UsoDoNumero,
} from "@/lib/whatsapp/custos";

type Aba = UsoDoNumero | "custos";

/** Uma linha da aba de um uso: o número conectado, ou o lugar vazio de um provedor ainda sem conexão. */
type LinhaDoUso = { codigo: string; provedor: ProvedorDoNumero; numero: NumeroNaTela | null };

/**
 * WhatsApp (02/12/2026, FUN-966, escolha "A" do Kauan: abas por uso).
 *
 * Os quatro números de WhatsApp — o do escritório (Atendimento) e o do
 * Recrutamento, cada um na Meta ou na Evolution — numa tela só, com o que cada
 * um enviou e gastou no mês. Eram quatro cartões em Integrações, cada um com o
 * painel de 512 px; agora "Configurar" abre a página do número. Os códigos de
 * integração seguem os mesmos no banco: a tela agrupa por uso.
 *
 * Mora em `/admin/whatsapp` porque `/whatsapp` já é a caixa de conversas do
 * Recrutamento. Só administrador, como as conexões em Integrações.
 */
export default async function WhatsappPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  const { aba } = await searchParams;
  const agora = new Date();
  const { numeros, precos } = await painelDoWhatsapp(ctx.tenantId, agora);
  const semCusto = precos === null;

  const totais = totaisDoMes(numeros.map((n) => ({ ligada: n.ligada, problema: n.problema, enviadas: n.enviadas, centavos: n.custo?.centavos ?? 0 })));
  const linhasDo = (uso: UsoDoNumero): LinhaDoUso[] =>
    agruparPorUso(
      numeros.map((n) => ({ ...n, integrationCode: n.codigo })),
      uso
    ).map((l) => ({ codigo: l.codigo, provedor: l.provedor, numero: l.conexao }));

  const ativa: Aba = aba === "recrutamento" || aba === "custos" ? aba : "escritorio";
  const contar = (uso: UsoDoNumero) => numeros.filter((n) => n.uso === uso).length;
  const abas = [
    { chave: "escritorio", rotulo: "Escritório", href: "/admin/whatsapp", icone: <Building2 />, contagem: contar("escritorio") },
    { chave: "recrutamento", rotulo: "Recrutamento", href: "/admin/whatsapp?aba=recrutamento", icone: <UserSearch />, contagem: contar("recrutamento") },
    { chave: "custos", rotulo: "Custos", href: "/admin/whatsapp?aba=custos", icone: <Wallet /> },
  ];

  return (
    <PageContainer>
      <PageHeader title="WhatsApp" />

      {semCusto && (
        <Aviso tom="atencao" className="mb-4">
          O custo por mensagem aparece depois da atualização do banco do Connect.
        </Aviso>
      )}

      <FaixaDeTotais
        className="mb-5"
        itens={[
          { rotulo: "Números conectados", valor: formatarNumero(totais.conectados, 0), icone: <Smartphone /> },
          { rotulo: "Enviadas no mês", valor: formatarNumero(totais.enviadas, 0), icone: <Send /> },
          { rotulo: "Gasto no mês", valor: semCusto ? "—" : formatarReaisDeCentavos(totais.centavos), icone: <Wallet /> },
          {
            rotulo: "Com problema",
            valor: formatarNumero(totais.comProblema, 0),
            icone: <AlertTriangle />,
            tom: totais.comProblema > 0 ? "text-danger" : "text-fg-muted",
          },
        ]}
      />

      <AbasDeLink abas={abas} ativa={ativa} aria-label="Usos do WhatsApp" />

      {ativa === "custos" ? (
        <Custos numeros={numeros} precos={precos} agora={agora} />
      ) : (
        <NumerosDoUso linhas={linhasDo(ativa)} semCusto={semCusto} />
      )}
    </PageContainer>
  );
}

/** O link da página de um número: pelo id da conexão, ou pelo código, para conectar. */
function hrefDoNumero(l: LinhaDoUso): string {
  return `/admin/whatsapp/${l.numero?.id ?? l.codigo}`;
}

function rotuloDaLinha(l: LinhaDoUso): string {
  return l.numero?.rotulo ?? integracaoDoCatalogo(l.codigo)?.label ?? l.codigo;
}

/** O gasto no mês de um número: a Evolution não tem custo; sem a migration, traço. */
function GastoDoNumero({ n, semCusto }: { n: NumeroNaTela | null; semCusto: boolean }) {
  if (!n) return <span className="text-fg-muted">—</span>;
  if (n.provedor === "evolution") return <span className="text-fg-muted">Sem custo</span>;
  if (semCusto || !n.custo) return <span className="text-fg-muted">—</span>;
  return (
    <span className="inline-flex flex-col items-center">
      <span className="tabular-nums">{formatarReaisDeCentavos(n.custo.centavos)}</span>
      {n.custo.semPreco > 0 && <span className="text-fs-1 text-warning-fg">{formatarNumero(n.custo.semPreco, 0)} sem preço</span>}
    </span>
  );
}

/** O detalhe da situação, numa linha: o último erro, ou o motivo do achado mais grave. */
function detalheDaSituacao(n: NumeroNaTela | null): string | null {
  if (!n || !n.ligada) return null;
  if (n.faltando.length > 0) return `Falta: ${n.faltando.join(", ")}`;
  if (n.lastError) return n.lastError;
  return n.saude && n.saude.nivel !== "ok" ? (n.saude.motivos[0] ?? null) : null;
}

/** Os números de um uso (Escritório ou Recrutamento): uma linha por conexão. */
function NumerosDoUso({ linhas, semCusto }: { linhas: LinhaDoUso[]; semCusto: boolean }) {
  return (
    <>
      <CartoesNoCelular>
        {linhas.map((l) => {
          const detalhe = detalheDaSituacao(l.numero);
          return (
            <Cartao key={l.numero?.id ?? l.codigo}>
              <TopoDoCartao nome={rotuloDaLinha(l)} valor={<GastoDoNumero n={l.numero} semCusto={semCusto} />} />
              <InfoDoCartao className="tabular-nums">
                {l.numero ? `${formatarNumero(l.numero.enviadas, 0)} enviadas no mês` : "Sem conexão"}
              </InfoDoCartao>
              {detalhe && <InfoDoCartao className="mt-1">{detalhe}</InfoDoCartao>}
              <PeDoCartao>
                <ProvedorDoNumeroBadge provedor={l.provedor} />
                <SituacaoDoNumero conectada={Boolean(l.numero)} ligada={l.numero?.ligada ?? false} faltando={l.numero?.faltando ?? []} saude={l.numero?.saude ?? null} />
                <Button href={hrefDoNumero(l)} variant="secondary" size="sm" className="ml-auto">
                  {l.numero ? "Configurar" : "Conectar"}
                </Button>
              </PeDoCartao>
            </Cartao>
          );
        })}
      </CartoesNoCelular>
      <TabelaNoDesktop padrao>
        <table className="w-full min-w-[820px]">
          <thead>
            <tr>
              <th className="px-3 c41-a-esquerda">Número</th>
              <th className="px-3">Provedor</th>
              <th className="px-3">Situação</th>
              <th className="px-3">Enviadas no mês</th>
              <th className="px-3">Gasto no mês</th>
              <th className="px-3">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const detalhe = detalheDaSituacao(l.numero);
              return (
                <tr key={l.numero?.id ?? l.codigo} className="border-b border-border-soft">
                  <td className="px-3 c41-a-esquerda">
                    <span className="font-medium text-fg">{rotuloDaLinha(l)}</span>
                    {l.numero?.instancia && <span className="block text-fs-1 text-fg-muted">Instância {l.numero.instancia}</span>}
                  </td>
                  <td className="px-3">
                    <ProvedorDoNumeroBadge provedor={l.provedor} comNota />
                  </td>
                  <td className="px-3">
                    <span className="inline-flex max-w-[260px] flex-col items-center gap-0.5">
                      <SituacaoDoNumero conectada={Boolean(l.numero)} ligada={l.numero?.ligada ?? false} faltando={l.numero?.faltando ?? []} saude={l.numero?.saude ?? null} />
                      {detalhe && (
                        <span className="block max-w-full truncate text-fs-1 text-fg-muted" title={detalhe}>
                          {detalhe}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 tabular-nums">{l.numero ? formatarNumero(l.numero.enviadas, 0) : <span className="text-fg-muted">—</span>}</td>
                  <td className="px-3">
                    <GastoDoNumero n={l.numero} semCusto={semCusto} />
                  </td>
                  <td className="px-3">
                    <Button href={hrefDoNumero(l)} variant="secondary" size="sm">
                      {l.numero ? "Configurar" : "Conectar"}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaNoDesktop>
    </>
  );
}

/** A aba Custos: o mês por número e por categoria, e a tabela de preço editável. */
function Custos({ numeros, precos, agora }: { numeros: NumeroNaTela[]; precos: Awaited<ReturnType<typeof painelDoWhatsapp>>["precos"]; agora: Date }) {
  const total = somarCustos(numeros.flatMap((n) => (n.custo ? [n.custo] : [])));
  const vigente = precos ? tabelaVigente(precos, agora) : null;
  const usoDe = (u: UsoDoNumero) => USOS.find((x) => x.chave === u)?.rotulo ?? u;
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3" aria-labelledby="custo-por-numero">
        <h2 id="custo-por-numero" className="text-section font-semibold text-fg">
          Por número
        </h2>
        {numeros.length === 0 ? (
          <p className="text-fs-3 text-fg-muted">Nenhum número conectado.</p>
        ) : (
          <div className="c41-tabela overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className="px-3 c41-a-esquerda">Número</th>
                  <th className="px-3">Uso</th>
                  <th className="px-3">Provedor</th>
                  <th className="px-3">Cobradas</th>
                  <th className="px-3">Gasto no mês</th>
                </tr>
              </thead>
              <tbody>
                {numeros.map((n) => (
                  <tr key={n.id} className="border-b border-border-soft">
                    <td className="px-3 c41-a-esquerda font-medium text-fg">{n.rotulo}</td>
                    <td className="px-3">{usoDe(n.uso)}</td>
                    <td className="px-3">
                      <ProvedorDoNumeroBadge provedor={n.provedor} />
                    </td>
                    <td className="px-3 tabular-nums">{n.custo ? formatarNumero(n.custo.cobradas, 0) : <span className="text-fg-muted">—</span>}</td>
                    <td className="px-3">
                      <GastoDoNumero n={n} semCusto={precos === null} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="custo-por-categoria">
        <h2 id="custo-por-categoria" className="text-section font-semibold text-fg">
          Por categoria
        </h2>
        <div className="c41-tabela overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full min-w-[520px]">
            <thead>
              <tr>
                <th className="px-3 c41-a-esquerda">Categoria</th>
                <th className="px-3">Cobradas</th>
                <th className="px-3">Gasto no mês</th>
              </tr>
            </thead>
            <tbody>
              {CATEGORIAS.map((c) => (
                <tr key={c.chave} className="border-b border-border-soft">
                  <td className="px-3 c41-a-esquerda">{c.rotulo}</td>
                  <td className="px-3 tabular-nums">{formatarNumero(total.porCategoria[c.chave].cobradas, 0)}</td>
                  <td className="px-3 tabular-nums">{precos === null ? "—" : formatarReaisDeCentavos(total.porCategoria[c.chave].centavos)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="px-3 c41-a-esquerda">Total</td>
                <td className="px-3 tabular-nums">{formatarNumero(total.cobradas, 0)}</td>
                <td className="px-3 tabular-nums">{precos === null ? "—" : formatarReaisDeCentavos(total.centavos)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {total.semPreco > 0 && (
          <Aviso tom="atencao">
            {total.semPreco === 1 ? "1 mensagem cobrada está sem preço na tabela." : `${formatarNumero(total.semPreco, 0)} mensagens cobradas estão sem preço na tabela.`}
          </Aviso>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="preco-por-mensagem">
        <h2 id="preco-por-mensagem" className="text-section font-semibold text-fg">
          Preço por mensagem
        </h2>
        {vigente ? (
          <div className="rounded-lg border border-border bg-surface p-4">
            <TabelaDePrecos
              vigente={Object.fromEntries(
                CATEGORIAS.map((c) => [c.chave, vigente[c.chave] ? { dentroDaJanela: vigente[c.chave]!.dentroDaJanela, foraDaJanela: vigente[c.chave]!.foraDaJanela } : null])
              ) as Parameters<typeof TabelaDePrecos>[0]["vigente"]}
            />
          </div>
        ) : (
          <p className="text-fs-3 text-fg-muted">A tabela de preço aparece depois da atualização do banco do Connect.</p>
        )}
      </section>
    </div>
  );
}
