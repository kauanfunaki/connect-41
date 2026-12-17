import { CalendarClock, CircleCheck, ClipboardCheck, FileSignature, Users, Wallet } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { ColunasDoPeriodo, mesCurtoDe } from "@/components/shared/ColunasDoPeriodo";
import { LinhaSobreColunas } from "@/components/shared/Graficos";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { Button } from "@/components/ui/Button";
import { Contador } from "@/components/ui/Contador";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { serieDaCarteira } from "@/lib/controladoria/clientes";
import { carteiraDoEscritorio, movimentacaoDaCarteira } from "@/lib/controladoria/clientesServidor";
import { mesCurto, mesLongo, primeiroDia, somarDias, ultimoDia, ultimosMeses } from "@/lib/controladoria/datas";
import { contarEntregas } from "@/lib/controladoria/entregas";
import { entregasDoPeriodo } from "@/lib/controladoria/entregasServidor";
import { contarReajustes } from "@/lib/controladoria/reajustesServidor";
import { contratosPendentes, inicioDoDia } from "@/lib/controladoria/relatorioServidor";
import { porcento } from "@/lib/controladoria/relatorio";
import { resumirContatos } from "@/lib/controladoria/resposta";
import { contatosDoPeriodo } from "@/lib/controladoria/respostaServidor";
import { formatarNumero } from "@/lib/format";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { moeda } from "@/lib/honorarios/rotulos";

export const dynamic = "force-dynamic";

const n0 = (n: number) => formatarNumero(n, 0);
const diferenca = (n: number, f: (v: number) => string) => (n === 0 ? "igual ao fim do mês passado" : `${n > 0 ? "+" : "−"}${f(Math.abs(n))} desde o mês passado`);

/**
 * A área da Controladoria abre aqui (17/12/2026, FUN-1427): quatro ou cinco
 * números, o que pede ação hoje e a evolução em 12 meses. Receita 4 (painel).
 */
export default async function PainelDaControladoriaPage() {
  const { tenantId, poderes } = await abrirControladoria();
  const hoje = hojeEmBrasilia();
  const mes = hoje.slice(0, 7);
  const agora = new Date();

  const [carteira, entregas, contatos, honorarios] = await Promise.all([
    carteiraDoEscritorio(tenantId),
    entregasDoPeriodo(tenantId, primeiroDia(mes), ultimoDia(mes)),
    contatosDoPeriodo(tenantId, inicioDoDia(somarDias(hoje, -30)), agora),
    poderes.verHonorarios ? Promise.all([contarReajustes(tenantId), contratosPendentes(tenantId)]) : null,
  ]);
  const { aCompletar } = await movimentacaoDaCarteira(tenantId, carteira, primeiroDia(mes), hoje);
  const serie = serieDaCarteira(carteira, ultimosMeses(mes, 12), hoje);
  const atual = serie.at(-1)!;
  const antes = serie.at(-2)!;
  const conta = contarEntregas(entregas, hoje);
  const atrasados = resumirContatos(null, contatos.filter((c) => !c.respondidoEm && !c.resolvidoEm), agora).foraDoPrazo;
  const [reajustes, pendentes] = honorarios ?? [null, null];

  const acoes = [
    reajustes && { rotulo: "Reajustes que passaram da data-base", n: reajustes.vencidos, href: "/controladoria/reajustes", botao: "Ver reajustes", alerta: true },
    { rotulo: "Entregas vencidas neste mês, ainda abertas", n: conta.vencida, href: "/controladoria/entregas", botao: "Ver entregas", alerta: true },
    { rotulo: "Contatos sem resposta e fora do prazo, nos últimos 30 dias", n: atrasados, href: "/controladoria/resposta", botao: "Ver setores", alerta: true },
    pendentes !== null && { rotulo: "Contratos que a auditoria ainda cobra", n: pendentes, href: "/honorarios/contratos", botao: "Ver contratos", alerta: false },
    { rotulo: "Saídas de clientes sem data ou sem motivo", n: aCompletar.length, href: "/controladoria/clientes", botao: "Completar", alerta: false },
    reajustes && { rotulo: "Reajustes que vencem em 60 dias", n: reajustes.aVencer, href: "/controladoria/reajustes", botao: "Ver reajustes", alerta: false },
  ].filter((a) => !!a && a.n > 0) as { rotulo: string; n: number; href: string; botao: string; alerta: boolean }[];

  return (
    <PageContainer>
      <CabecalhoDaControladoria ativa="geral" verHonorarios={poderes.verHonorarios} />
      <FaixaDeTotais
        className="mb-5"
        itens={[
          { rotulo: "Clientes ativos", valor: n0(atual.clientes), icone: <Users />, detalhe: diferenca(atual.clientes - antes.clientes, n0), href: "/controladoria/clientes" },
          ...(poderes.verHonorarios ? [{ rotulo: "Honorários por mês", valor: moeda(atual.honorarios), icone: <Wallet />, detalhe: diferenca(Math.round((atual.honorarios - antes.honorarios) * 100) / 100, moeda), href: "/honorarios" }] : []),
          { rotulo: `No prazo em ${mesCurto(mes)}`, valor: porcento(conta.pct), icone: <ClipboardCheck />, tom: conta.pct !== null && conta.pct < 90 ? "text-warning-fg" : undefined, detalhe: `${n0(conta.vencida)} ${conta.vencida === 1 ? "vencida" : "vencidas"}, ${n0(conta.a_vencer)} a vencer`, href: "/controladoria/entregas" },
          ...(reajustes ? [{ rotulo: "Reajustes vencidos", valor: n0(reajustes.vencidos), icone: <CalendarClock />, tom: reajustes.vencidos > 0 ? "text-warning-fg" : undefined, detalhe: `${n0(reajustes.aVencer)} em 60 dias`, href: "/controladoria/reajustes" }] : []),
          ...(pendentes !== null ? [{ rotulo: "Contratos pendentes", valor: n0(pendentes), icone: <FileSignature />, tom: pendentes > 0 ? "text-warning-fg" : undefined, detalhe: "na auditoria", href: "/honorarios/contratos" }] : []),
        ]}
      />

      <ListaComTitulo titulo="Pede ação" contagem={acoes.length} rotuloDaContagem={`${acoes.length} ${acoes.length === 1 ? "assunto" : "assuntos"}`} className="mb-5">
        {acoes.length === 0 ? (
          <EmptyState icon={<CircleCheck />} title="Nada pendente" description="Entregas, respostas e saídas de clientes estão em dia." />
        ) : (
          <ul className="divide-y divide-border">
            {acoes.map((a) => (
              <li key={a.rotulo} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
                <span className="min-w-10 text-right">
                  <Contador valor={a.n} tom={a.alerta ? "alerta" : "neutro"} teto={9999} />
                </span>
                <span className="min-w-0 flex-1 basis-56 text-body text-fg">{a.rotulo}</span>
                <Button href={a.href} variant="secondary" size="xs" aria-label={`${a.botao}: ${a.rotulo}`}>
                  {a.botao}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </ListaComTitulo>

      <div className={`grid gap-5 ${poderes.verHonorarios ? "xl:grid-cols-2" : ""}`}>
        <SecaoDaTela titulo="Clientes em 12 meses" descricao="Quantos havia no fim de cada mês, e quem entrou e saiu nele.">
          <LinhaSobreColunas
            titulo="Clientes em 12 meses"
            serieDaLinha="Clientes ativos"
            seriesDasColunas={["Entraram", "Saíram"]}
            meses={serie.map((m) => ({ chave: m.mes, rotulo: mesCurtoDe(m.mes), rotuloLongo: mesLongo(m.mes), linha: m.clientes, colunas: [m.entradas, m.saidas] }))}
          />
        </SecaoDaTela>
        {poderes.verHonorarios && (
          <ColunasDoPeriodo
            titulo="Honorários em 12 meses"
            descricao={`A soma do honorário de cada cliente no fim do mês.${atual.semValor > 0 ? ` ${n0(atual.semValor)} sem valor cadastrado ${atual.semValor === 1 ? "fica" : "ficam"} de fora.` : ""}`}
            eixoVertical="Honorários por mês (R$)"
            eixoDeBaixo="Mês"
            meses={serie.map((m) => ({ chave: m.mes, mes: mesCurtoDe(m.mes), ano: Number(m.mes.slice(0, 4)), valor: m.honorarios > 0 ? m.honorarios : null, vazio: "nenhum valor cadastrado para este mês" }))}
            formatar={moeda}
          />
        )}
      </div>
    </PageContainer>
  );
}
