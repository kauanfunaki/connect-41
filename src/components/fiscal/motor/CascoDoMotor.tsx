import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { iconeDaAbaFiscal } from "@/components/fiscal/iconeDaAbaFiscal";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { menuSped } from "@/lib/fiscal/menu-sped";
import { PAGINAS_FISCAIS } from "@/lib/fiscal/previa/cenario";
import { hrefDoMotor } from "@/lib/fiscal/motor/url";
import { FALHAS_DA_TELA_INTEIRA, type FocoDoMotor, type TelaDoMotor } from "@/lib/fiscal/motor/tela";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FiltroDoMotor } from "./FiltroDoMotor";

/**
 * O casco das telas fiscais com o motor real (22/10/2026): cabeçalho, menu
 * contextual, abas internas, recorte, avisos e conteúdo, com o recorte na URL
 * e os avisos do motor no lugar dos da prévia. As abas ficam abaixo do título
 * desde 05/12/2026 (Ajustes Connect, ponto 20), como no resto do Connect.
 */
export function CascoDoMotor({ tela, caminho, abas, aba, titulo, acao, cabecalho, semEstabelecimento, rotuloDeTodos, faixaDeAbas, semEscritaNoMotor = false, children }: {
  tela: TelaDoMotor;
  caminho: string;
  /** `contagem` vira o número no canto do ícone da aba (os Recusados de Enviar documentos). */
  abas?: { chave: string; rotulo: string; contagem?: number }[];
  aba?: string;
  titulo: string;
  acao?: ReactNode;
  /**
   * O cabeçalho de uma tela que tem o motor numa aba só (a NFS-e dentro de
   * Documentos, 06/12/2026, MEL-1132): entra no lugar do `PageHeader` do casco,
   * com o título e as abas da tela de fora.
   */
  cabecalho?: ReactNode;
  semEstabelecimento?: boolean;
  /** O texto da opção sem estabelecimento no filtro (DCIP e DIME: "Escolha a filial de SC"). */
  rotuloDeTodos?: string;
  /**
   * A faixa de abas de uma área que junta telas de rotas diferentes (as
   * Contribuições, 04/12/2026, MIG-1056): entra na linha do título, no lugar das
   * fileiras de abas (telas do SPED e seções).
   */
  faixaDeAbas?: ReactNode;
  /**
   * Tela que só grava no Connect (as Questões fiscais, 05/12/2026): sem o
   * aviso da escrita do motor, que lá não vale.
   */
  semEscritaNoMotor?: boolean;
  children: ReactNode;
}) {
  const { contexto, motor, mapa } = tela;
  const telas = menuSped(PAGINAS_FISCAIS.filter((p) => tela.modulos.includes(p.modulo)).map((p) => ({ code: p.modulo, href: p.caminho })), { motor: true }).telas;
  // A troca entre ICMS/IPI e PIS e COFINS, que na prévia é o campo "Obrigação da apuração" (26/10/2026).
  const obrigacoes = ([["fiscal_icms_ipi", "/sped-fiscal/motor/icms-ipi", "ICMS/IPI"], ["fiscal_contribuicoes", "/sped-fiscal/motor/contribuicoes", "PIS e COFINS"]] as const).filter(([modulo]) => tela.modulos.includes(modulo));
  const trocaDeObrigacao = !faixaDeAbas && (caminho === "/sped-fiscal/motor/icms-ipi" || caminho === "/sped-fiscal/motor/contribuicoes") && obrigacoes.length > 1;
  const menuPrincipal = !faixaDeAbas && ["/sped-fiscal/motor/classificacao", "/sped-fiscal/motor/icms-ipi", "/sped-fiscal/motor/contribuicoes", "/sped-fiscal/motor/configuracoes"].includes(caminho) && telas.length > 0;
  // A falha que vale para a tela inteira aparece uma vez, no aviso do casco.
  const telaInteiraFalhou = !!tela.erro && !!tela.codigoDoErro && FALHAS_DA_TELA_INTEIRA.has(tela.codigoDoErro);
  const ativa = telas.find((t) => t.href === `${caminho}?aba=${aba}`) ?? telas.find((t) => t.href === caminho);
  // O que se está vendo fica na linha do título (17/12/2026, MEL-1416): a obrigação ou a parte das
  // Contribuições, o recorte e a competência. Com o cabeçalho de outra tela, seguem embaixo das abas.
  const recorte = <>
    {trocaDeObrigacao && <SegmentedControl label="Obrigação da apuração" active={caminho} items={obrigacoes.map(([, href, rotulo]) => ({ key: href as string, label: rotulo, href: hrefDoMotor(href, contexto) }))} />}
    {faixaDeAbas}
    {contexto && <FiltroDoMotor raizes={motor.raizes} raiz={contexto.raiz} estabelecimentos={mapa.visiveis.map((e) => ({ id: e.id, rotulo: `${e.companyNome} · ${e.uf}${e.matriz ? " · matriz" : ""}${e.ativo ? "" : " · inativo"}` }))} estabelecimentoId={contexto.estabelecimentoId} competencia={contexto.competencia} semEstabelecimento={semEstabelecimento} rotuloDeTodos={rotuloDeTodos} peloFoco={!!tela.foco} />}
  </>;
  return <>
    {cabecalho ?? <PageHeader title={titulo} action={<div className="flex flex-wrap items-center gap-2">{recorte}{acao}</div>} />}
    {menuPrincipal && <AbasDeLink className="mb-5" aria-label="Telas do SPED" ativa={caminho === "/sped-fiscal/motor/contribuicoes" ? "Apuração" : ativa?.label ?? ""} abas={telas.map((t) => {
      const [base, query] = t.href.split("?");
      const extra = Object.fromEntries(new URLSearchParams(query ?? ""));
      return { chave: t.label, rotulo: t.label, href: hrefDoMotor(base, contexto, extra), icone: iconeDaAbaFiscal(t.label) };
    })} />}
    {!faixaDeAbas && abas && abas.length > 1 && <AbasDeLink className="mb-5" aria-label={`Seções de ${titulo}`} ativa={aba ?? ""} abas={abas.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDoMotor(caminho, contexto, { aba: a.chave }), icone: iconeDaAbaFiscal(a.chave, a.rotulo), ...(a.contagem ? { contagem: a.contagem } : {}) }))} />}
    {cabecalho && <div className="mb-4 flex flex-wrap items-center gap-2">{recorte}</div>}
    {/* Pela faixa (06/12/2026, MEL-1132): a tela confere a empresa com a faixa
        e avisa quando o endereço pedia outra, como as telas locais. */}
    {tela.foco && <FiltroDaEmpresa foco={tela.foco.naTela} />}
    <div className="mb-5 flex flex-col gap-3">
      {tela.erro && <div role="alert"><Aviso tom="atencao">{tela.erro}</Aviso></div>}
      {!motor.escrita && !semEscritaNoMotor && <Aviso tom="info">Escrita do SPED não habilitada: o Connect só consulta o motor. As ações ficam desabilitadas até o token de escrita ser configurado na integração. O Gerar SPED não depende dele.</Aviso>}
    </div>
    {telaInteiraFalhou ? null : tela.foco?.falta
      ? <FaltaDaEmpresaNoMotor foco={tela.foco} podeConfigurar={tela.modulos.includes("fiscal_configuracoes")} />
      : !contexto
        ? <EmptyState title="Nenhuma raiz de CNPJ liberada" description="Peça ao responsável pela integração para liberar a raiz do cliente." />
        : children}
  </>;
}

/**
 * O lugar do conteúdo quando a empresa da faixa não abre no motor
 * (06/12/2026, MEL-1132): sem empresa escolhida, o mesmo pedido das telas
 * locais; com a empresa fora do motor, o porquê e o caminho.
 */
function FaltaDaEmpresaNoMotor({ foco, podeConfigurar }: { foco: FocoDoMotor; podeConfigurar: boolean }) {
  if (foco.falta === "escolher" || !foco.naTela) {
    return <EscolhaAEmpresa escolha={{ tipo: "escolher", motivo: "sem-foco" }} porQue="As telas do SPED mostram uma empresa por vez, a da faixa “Trabalhando em”." />;
  }
  const nome = foco.naTela.nome;
  // "12.345.678": a raiz aparece só aqui, para quem for pedir a liberação.
  const raiz = foco.raiz ? ` (${foco.raiz.replace(/^(\d{2})(\d{3})(\d{3})$/, "$1.$2.$3")})` : "";
  const descricao = foco.falta === "sem_cnpj"
    ? "O motor reconhece a empresa pelo CNPJ, e a ficha dela está sem o CNPJ completo. Complete o CNPJ na ficha da empresa, ou troque de empresa na faixa acima."
    : foco.falta === "raiz_nao_liberada"
      ? `A raiz do CNPJ dela${raiz} não está liberada para o escritório no motor. Quem libera é o responsável pela integração do motor SPED. Para ver outra empresa, troque na faixa acima.`
      : `A raiz do CNPJ dela${raiz} está no motor, mas este estabelecimento não está, ou não tem empresa com o mesmo CNPJ no Connect. ${podeConfigurar ? "Em Configurações do motor aparecem as empresas da raiz e o que falta no vínculo." : "Peça a quem cuida das Configurações do motor para conferir o vínculo."}`;
  const href = foco.falta === "sem_estabelecimento" && foco.raiz ? `/sped-fiscal/motor/configuracoes?raiz=${foco.raiz}` : "/sped-fiscal/motor/configuracoes";
  return <EmptyState
    title={`${nome} não está no motor do SPED`}
    description={descricao}
    action={podeConfigurar && foco.falta !== "sem_cnpj" ? <Button variant="secondary" href={href}>Abrir Configurações do motor</Button> : undefined}
  />;
}

/** Área que o motor ainda não expõe: escondida, nunca preenchida com dado fictício (§8.3). */
export function SemFonteNoMotor({ area }: { area: string }) {
  return <EmptyState title={`${area}: ainda não disponível no Connect`} description="Continue usando o painel do motor para esta área." />;
}
