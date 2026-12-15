import Link from "next/link";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Input } from "@/components/ui/Input";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { Select } from "@/components/ui/Select";
import { FileDropzoneField } from "@/components/ui/FileDropzoneField";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { LancarPorRubrica } from "@/components/dp2/LancarPorRubrica";
import { ImportarLancamentos } from "@/components/dp2/ImportarLancamentos";
import { LinkDoCliente } from "@/components/dp2/LinkDoCliente";
import { formatInstantDateTime } from "@/lib/format";
import { brl } from "@/lib/dp2/tela";
import { CATEGORIAS } from "@/lib/dp2/categorias";
import { INSTRUMENTOS } from "@/lib/dp2/diferencasRetroativas";
import { TIPOS_DE_INFORMACAO } from "@/lib/dp2/apuracao";
import { dataBr, dtPgtoDoXml } from "@/lib/dp2/dataDePagamento";
import { RETENCAO_CESSAO, RETENCAO_MINIMA, rotuloDoTomador } from "@/lib/dp2/alocacao";
import { camposAjustaveis } from "@/lib/dp2/ajustesDoCalculo";
import type { ItemDoHolerite, Provisoes } from "@/lib/dp2/mensal";
import {
  acertarDataDePagamentoAction,
  ajustarCalculoAction,
  anexarGfdAction,
  calcularCompetenciaAction,
  cancelarPedidoDeEventosAction,
  copiarOutrasBasesInssAction,
  incluirInformacaoDaApuracaoAction,
  incluirOutraBaseInssAction,
  lancarAdiantamentoAction,
  lancarDiferencasAction,
  lancarEventoAction,
  lancarPorRubricaAction,
  lancarRetencaoDaNotaAction,
  pedirEventosAoClienteAction,
  reabrirCompetenciaAction,
} from "../../../actions";
import type { DadosDaFolha } from "../_dados";
import { JanelaDaFolha } from "./JanelaDaFolha";
import { JanelaDeLancamento } from "./JanelaDeLancamento";
import { JanelaDasDiferencas } from "./JanelaDasDiferencas";

const n = (v: unknown) => Number(v ?? 0);

/**
 * A janela aberta por cima da folha (`?janela=`), 09/12/2026, MEL-1280,
 * escolhas X10/X11: o que era formulário sempre aberto numa etapa. Cada uma
 * só abre para quem pode e quando vale (folha aberta, mensal…); as ações
 * conferem tudo de novo no servidor.
 */
export function JanelaDaCompetencia({
  janela,
  d,
  podeAgir,
  podeGerir,
  holerite,
  fecharHref,
  holeriteHref,
}: {
  janela: string;
  d: DadosDaFolha;
  podeAgir: boolean;
  podeGerir: boolean;
  /** O personId do holerite aberto (para o Ajustar). */
  holerite?: string;
  fecharHref: string;
  /** Para onde o Ajustar volta: o holerite aberto. */
  holeriteHref: string;
}) {
  const id = d.comp.id;
  const editavel = podeAgir && !d.fechada;
  const competenciaId = <input type="hidden" name="competenciaId" value={id} />;

  if (janela === "sem-contrato" && d.semContrato.length > 0) {
    return (
      <JanelaDaFolha titulo="Sem contrato no DP" apoio="Ficam fora do cálculo até ter contrato no DP." fecharHref={fecharHref} largura="max-w-md">
        <ul className="flex flex-col divide-y divide-border">
          {d.semContrato.map((p) => (
            <li key={p.id} className="py-2">
              <Link className="text-ui text-brand hover:underline" href={`/dp/colaboradores?pessoa=${p.id}`}>
                {p.name}
              </Link>
            </li>
          ))}
        </ul>
      </JanelaDaFolha>
    );
  }

  if (janela === "calcular" && editavel) {
    return (
      <JanelaDaFolha titulo="Calcular a folha de novo" acao={calcularCompetenciaAction} rotulo="Calcular de novo" rotuloEnviando="Calculando…" fecharHref={fecharHref} largura="max-w-md">
        {competenciaId}
        <p className="text-ui text-fg-secondary">
          O cálculo é refeito com os lançamentos de agora.
          {d.ajustes.length > 0 && ` ${d.ajustes.length === 1 ? "O ajuste manual continua" : `Os ${d.ajustes.length} ajustes manuais continuam`}; para voltar ao valor do motor, retire o ajuste no holerite da pessoa.`}
        </p>
      </JanelaDaFolha>
    );
  }

  if (janela === "reabrir" && d.fechada && podeGerir) {
    return (
      <JanelaDaFolha titulo="Reabrir a competência" acao={reabrirCompetenciaAction} rotulo="Reabrir" rotuloEnviando="Reabrindo…" variante="danger" fecharHref={fecharHref} largura="max-w-md">
        {competenciaId}
        <CampoForm label="Por que reabrir" htmlFor="reabrir-motivo">
          <Input id="reabrir-motivo" name="motivo" placeholder="Ex.: comissão lançada a menor" required />
        </CampoForm>
      </JanelaDaFolha>
    );
  }

  if (janela === "data" && podeAgir && d.calculada) {
    return (
      <JanelaDaFolha
        titulo="Acertar a data do pagamento"
        apoio="Vai no S-1210 do eSocial e decide o mês do IRRF; a remessa do banco sai com ela. Os S-1210 ainda não enviados passam a sair com a data nova."
        acao={acertarDataDePagamentoAction}
        rotulo="Acertar a data"
        rotuloEnviando="Acertando…"
        fecharHref={fecharHref}
        largura="max-w-lg"
      >
        {competenciaId}
        <div className="flex flex-col gap-4">
          <p className="text-ui">
            {d.pagamentoDaFolha ? (
              <>
                Hoje: <span className="font-medium">{dataBr(d.pagamentoDaFolha)}</span>
                <span className="text-fg-muted">{d.pagamentoAcertado ? " · acertada" : " · da Configuração da empresa"}</span>
              </>
            ) : (
              <span className="text-fg-muted">A folha ainda não tem data do pagamento.</span>
            )}
            {d.s1210DaCompetencia.length > 0 && (
              <span className="text-fg-muted">
                {" "}
                · {contarItens(d.s1210DaCompetencia.length, "S-1210 gerado", "S-1210 gerados")}
                {d.s1210AEnviar ? `, ${d.s1210AEnviar} a enviar` : ""}
              </span>
            )}
          </p>
          {d.s1210ARetificar.length > 0 && (
            <Aviso tom="atencao">
              {d.s1210ARetificar.length === 1 ? "1 S-1210 já enviado" : `${d.s1210ARetificar.length} S-1210 já enviados`} ao eSocial com outra data (
              {[...new Set(d.s1210ARetificar.map((e) => dtPgtoDoXml(e.xml)).filter((x): x is string => !!x))].map(dataBr).join(", ")}): é preciso retificar. Os aceitos saem como retificação ao
              gerar os periódicos de novo em DP › eSocial; os enviados ainda sem recibo, depois de registrar o recibo.
            </Aviso>
          )}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <CampoForm label="Nova data do pagamento" htmlFor="acerto-data">
              <CampoData id="acerto-data" name="dataPagamento" required />
            </CampoForm>
            <CampoForm label="Motivo" htmlFor="acerto-motivo">
              <Input id="acerto-motivo" name="motivo" placeholder="Ex.: o cliente pagou no dia 7" required />
            </CampoForm>
          </div>
        </div>
      </JanelaDaFolha>
    );
  }

  if (janela === "gfd" && podeAgir && d.mensal) {
    return (
      <JanelaDaFolha
        titulo={d.gfdDoMes ? "Anexar outra GFD" : "Anexar a GFD"}
        apoio="A GFD é a guia do FGTS Digital. O portal não tem API para o Connect buscar: baixe a guia lá e anexe aqui."
        acao={anexarGfdAction}
        rotulo="Anexar"
        rotuloEnviando="Anexando…"
        fecharHref={fecharHref}
        largura="max-w-lg"
      >
        {competenciaId}
        <div className="flex flex-col gap-4">
          <CampoForm label="PDF da GFD" htmlFor="gfd-arquivo">
            <FileDropzoneField id="gfd-arquivo" name="arquivo" accept=".pdf" maxSizeMb={10} required compacto convite="Anexar o PDF da GFD" />
          </CampoForm>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Valor total" htmlFor="gfd-valor">
              <CampoComMascara id="gfd-valor" name="valor" mascara="dinheiro" placeholder="0,00" required />
            </CampoForm>
            <CampoForm label="Vencimento" htmlFor="gfd-vencimento">
              <CampoData id="gfd-vencimento" name="vencimento" required />
            </CampoForm>
          </div>
        </div>
      </JanelaDaFolha>
    );
  }

  if (janela === "ajustar" && editavel && holerite) {
    const calc = d.calculos.find((c) => c.personId === holerite);
    if (calc) {
      const opcoes = camposAjustaveis({ itens: (calc.itens as unknown as ItemDoHolerite[]) ?? [], fgts: n(calc.fgts), provisoes: calc.provisoes as unknown as Provisoes });
      return (
        <JanelaDaFolha
          titulo={`Ajustar o holerite de ${calc.person.name}`}
          apoio="O valor ajustado vale no lugar do que o motor calculou, e a folha é recalculada. Calcular de novo mantém o ajuste."
          acao={ajustarCalculoAction}
          rotulo="Ajustar e recalcular"
          rotuloEnviando="Recalculando…"
          fecharHref={holeriteHref}
        >
          {competenciaId}
          <input type="hidden" name="personId" value={calc.personId} />
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
              <CampoForm label="Valor a ajustar" htmlFor="ajuste-campo">
                <EscolhaComBusca
                  id="ajuste-campo"
                  name="campo"
                  required
                  mensagemObrigatoria="Escolha o valor a ajustar."
                  opcoes={opcoes.map((o) => ({ value: o.campo, label: o.nome, descricao: brl(o.valor) }))}
                />
              </CampoForm>
              <CampoForm label="Novo valor" htmlFor="ajuste-valor">
                <CampoComMascara id="ajuste-valor" name="valor" mascara="dinheiro" placeholder="0,00" required />
              </CampoForm>
            </div>
            <CampoForm label="Motivo" htmlFor="ajuste-motivo">
              <Input id="ajuste-motivo" name="motivo" maxLength={500} required placeholder="Ex.: valor conferido com a Domínio, acordo com o cliente" />
            </CampoForm>
          </div>
        </JanelaDaFolha>
      );
    }
  }

  if (!editavel) return null;

  if (janela === "lancar" && d.mensal) {
    return (
      <JanelaDeLancamento
        acao={lancarEventoAction}
        competenciaId={id}
        pessoas={d.pessoasParaLancar}
        rubricas={d.rubricasParaLancar.map((r) => ({ id: r.id, codigo: r.codigo, nome: r.nome, unidade: r.unidade }))}
        fecharHref={fecharHref}
      />
    );
  }

  if (janela === "por-rubrica" && d.mensal && d.pessoasParaLancar.length > 0) {
    return (
      <JanelaDaFolha titulo="Lançar por rubrica ou em grupo" apoio="Uma rubrica, um campo por colaborador; marque vários para aplicar o mesmo valor de uma vez." fecharHref={fecharHref} largura="max-w-3xl">
        <LancarPorRubrica acao={lancarPorRubricaAction} competenciaId={id} rubricas={d.rubricasParaLancar.map((r) => ({ id: r.id, rotulo: r.rotulo, unidade: r.unidade }))} pessoas={d.pessoasParaLancar} />
      </JanelaDaFolha>
    );
  }

  if (janela === "importar" && d.mensal) {
    return (
      <JanelaDaFolha titulo="Importar planilha ou Pontomais" fecharHref={fecharHref} largura="max-w-3xl">
        <ImportarLancamentos competenciaId={id} />
      </JanelaDaFolha>
    );
  }

  if (janela === "cliente" && d.mensal) {
    const p = d.pedidoAtual;
    return (
      <JanelaDaFolha titulo="Pedir os eventos ao cliente" apoio="Um link para o cliente informar os eventos do mês, sem entrar no Connect." fecharHref={fecharHref} largura="max-w-xl">
        {p ? (
          <div className="flex flex-col gap-3">
            <p className="flex flex-wrap items-center gap-2 text-ui">
              {p.situacao === "RESPONDIDO" ? (
                <Selo tom="sucesso">{p.semEventos ? "Cliente disse que não houve eventos" : "Cliente respondeu"}</Selo>
              ) : p.expiraEm < new Date() ? (
                <Selo tom="perigo">Link vencido</Selo>
              ) : (
                <Selo tom="atencao">Aguardando o cliente</Selo>
              )}
              <span className="text-fg-muted">{p.respondidoEm ? `em ${formatInstantDateTime(p.respondidoEm)}` : `vale até ${formatInstantDateTime(p.expiraEm)}`}</span>
            </p>
            {p.observacao && <Aviso tom="info">Recado do cliente: {p.observacao}</Aviso>}
            <LinkDoCliente token={p.token} urlPublica={d.urlPublica} />
            <div className="flex flex-wrap gap-3">
              <FormularioDoDp2 acao={pedirEventosAoClienteAction} rotulo="Gerar outro link" rotuloEnviando="Gerando…" variante="secondary" tamanho="sm">
                {competenciaId}
              </FormularioDoDp2>
              {p.situacao === "ABERTO" && (
                <FormularioDoDp2 acao={cancelarPedidoDeEventosAction} rotulo="Cancelar o link" rotuloEnviando="Cancelando…" variante="ghost" tamanho="sm">
                  <input type="hidden" name="pedidoId" value={p.id} />
                </FormularioDoDp2>
              )}
            </div>
          </div>
        ) : (
          <FormularioDoDp2 acao={pedirEventosAoClienteAction} rotulo="Gerar o link" rotuloEnviando="Gerando…">
            {competenciaId}
          </FormularioDoDp2>
        )}
      </JanelaDaFolha>
    );
  }

  if (janela === "adiantamento" && d.mensal && d.cfgDaEmpresa.adiantamento) {
    return (
      <JanelaDaFolha titulo="Lançar o adiantamento" acao={lancarAdiantamentoAction} rotulo="Lançar o adiantamento" rotuloEnviando="Lançando…" fecharHref={fecharHref} largura="max-w-lg">
        {competenciaId}
        <div className="flex flex-col gap-3 text-ui text-fg-secondary">
          <p>
            {d.cfgDaEmpresa.adiantamento.percentual}% do salário, dia {d.cfgDaEmpresa.adiantamento.dia}, para os empregados com contrato, na rubrica de adiantamento; a folha desconta. Quem já
            tem adiantamento no mês fica como está.
          </p>
          <p>
            {/* Os recibos do vale para assinatura (funcionalidade-758). */}
            <Button href={`/api/dp2/competencias/${id}/adiantamento`} variant="link" size="sm" download>
              Recibos do adiantamento (PDF)
            </Button>
          </p>
        </div>
      </JanelaDaFolha>
    );
  }

  if (janela === "diferencas" && d.mensal && d.pessoasParaLancar.length > 0) {
    return (
      <JanelaDasDiferencas
        acao={lancarDiferencasAction}
        competenciaId={id}
        instrumentos={INSTRUMENTOS}
        rubricas={d.rubricasParaDiferenca.map((r) => ({ codigo: r.codigo, nome: r.nome }))}
        pessoas={d.pessoasParaLancar}
        fecharHref={fecharHref}
      />
    );
  }

  if (janela === "copiar-bases" && d.mensal) {
    return (
      <JanelaDaFolha
        titulo="Copiar outras bases do mês anterior"
        apoio="Quem tinha remuneração em outra empresa na folha do mês anterior entra aqui com o mesmo valor; quem já tem outra base neste mês fica como está. Confira os valores e calcule de novo."
        acao={copiarOutrasBasesInssAction}
        rotulo="Copiar"
        rotuloEnviando="Copiando…"
        fecharHref={fecharHref}
        largura="max-w-md"
      >
        {competenciaId}
      </JanelaDaFolha>
    );
  }

  if (janela === "outra-base" && (d.mensal || d.comp.tipo === "DECIMO_2")) {
    return (
      <JanelaDaFolha
        titulo="Informar outra base de INSS"
        apoio="Quem tem mais de um vínculo: a remuneração na outra empresa entra no teto do INSS desta folha."
        acao={incluirOutraBaseInssAction}
        rotulo="Informar"
        rotuloEnviando="Incluindo…"
        fecharHref={fecharHref}
      >
        {competenciaId}
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Colaborador" htmlFor="outra-pessoa" className="sm:col-span-2">
            <EscolhaComBusca id="outra-pessoa" name="personId" required mensagemObrigatoria="Escolha o colaborador." opcoes={d.pessoasDeOutraBase.map((p) => ({ value: p.id, label: p.nome }))} />
          </CampoForm>
          <CampoForm label="CNPJ ou CPF da outra empresa" htmlFor="outra-documento">
            <CampoComMascara id="outra-documento" name="documento" mascara="cpfOuCnpj" required placeholder="00.000.000/0000-00" />
          </CampoForm>
          <CampoForm label={d.mensal ? "Remuneração no mês" : "13º pago lá"} htmlFor="outra-remuneracao">
            <CampoComMascara id="outra-remuneracao" name="remuneracao" mascara="dinheiro" placeholder="0,00" required />
          </CampoForm>
          <CampoForm label="Categoria na outra empresa" htmlFor="outra-categoria" className="sm:col-span-2" dica="A categoria do trabalhador no eSocial (código da Tabela 1) na outra empresa.">
            <EscolhaComBusca id="outra-categoria" name="codCateg" defaultValue="101" opcoes={CATEGORIAS.map(([codigo, nome]) => ({ value: codigo, label: nome, busca: codigo }))} />
          </CampoForm>
        </div>
      </JanelaDaFolha>
    );
  }

  if (janela === "retencao" && d.mensal) {
    const tipos = Object.entries(TIPOS_DE_INFORMACAO)
      // As receitas só aparecem para quem usa: a bruta na desonerada, as do Simples no concomitante (classTrib 03).
      .filter(([k]) => (k === "RECEITA_BRUTA" ? !!d.cfgDaEmpresa.empresa.cprbAliquota : k === "RECEITA_SIMPLES" || k === "RECEITA_ANEXO_IV" ? d.cfgDaEmpresa.concomitante : true));
    return (
      <JanelaDaFolha
        titulo="Informar retenção ou compensação"
        apoio="Entram na apuração do mês: a retenção sai do INSS a recolher, a compensação abate o débito. A Apuração, no Conferir, só lê."
        acao={incluirInformacaoDaApuracaoAction}
        rotulo="Informar"
        rotuloEnviando="Incluindo…"
        fecharHref={fecharHref}
      >
        {competenciaId}
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Tipo" htmlFor="info-tipo">
            <Select id="info-tipo" name="tipo" required defaultValue="">
              <option value="" disabled>
                Escolha…
              </option>
              {tipos.map(([k, t]) => (
                <option key={k} value={k}>
                  {t.nome}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Valor" htmlFor="info-valor">
            <CampoComMascara id="info-valor" name="valor" mascara="dinheiro" placeholder="0,00" required />
          </CampoForm>
          <CampoForm label="CNPJ do tomador" htmlFor="info-documento" dica="Só na retenção.">
            <CampoComMascara id="info-documento" name="documento" mascara="cnpj" />
          </CampoForm>
          <CampoForm label="Nota ou mês de origem" htmlFor="info-referencia" dica="O número da nota, na retenção; o mês do crédito, na compensação.">
            <Input id="info-referencia" name="referencia" maxLength={30} placeholder="NF 123 ou 2026-10" />
          </CampoForm>
          <CampoForm label="Observação" htmlFor="info-observacao" className="sm:col-span-2">
            <Input id="info-observacao" name="observacao" maxLength={300} />
          </CampoForm>
        </div>
      </JanelaDaFolha>
    );
  }

  if (janela === "retencao-nota" && d.tomadoresDoMes.length > 0) {
    return (
      <JanelaDaFolha
        titulo="Retenção na nota de serviço"
        apoio={`${RETENCAO_CESSAO}% do valor bruto da nota, menos os materiais e equipamentos discriminados nela (abaixo de ${brl(RETENCAO_MINIMA)}, a retenção é dispensada). Entra na apuração e sai do INSS a recolher na DCTFWeb.`}
        acao={lancarRetencaoDaNotaAction}
        rotulo="Lançar a retenção"
        rotuloEnviando="Lançando…"
        fecharHref={fecharHref}
      >
        {competenciaId}
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Tomador" htmlFor="ret-tomador" className="sm:col-span-2">
            <Select id="ret-tomador" name="tomadorCnpj" required defaultValue={d.tomadoresDoMes.length === 1 ? d.tomadoresDoMes[0].tomadorCnpj : ""}>
              <option value="" disabled>
                Escolha…
              </option>
              {d.tomadoresDoMes.map((t) => (
                <option key={t.tomadorCnpj} value={t.tomadorCnpj}>
                  {rotuloDoTomador(t)}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Número da nota" htmlFor="ret-nota">
            <Input id="ret-nota" name="nota" maxLength={30} required />
          </CampoForm>
          <CampoForm label="Valor bruto da nota" htmlFor="ret-bruto">
            <CampoComMascara id="ret-bruto" name="bruto" mascara="dinheiro" required />
          </CampoForm>
          <CampoForm label="Materiais e equipamentos" htmlFor="ret-deducoes" dica="Só os discriminados na nota. Em branco, nenhum." className="sm:col-span-2">
            <CampoComMascara id="ret-deducoes" name="deducoes" mascara="dinheiro" />
          </CampoForm>
        </div>
      </JanelaDaFolha>
    );
  }

  return null;
}
