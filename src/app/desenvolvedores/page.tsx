import type { Metadata } from "next";
import { headers } from "next/headers";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { ERROS_DO_PORTAL, PRIMEIROS_PASSOS, receitas, referenciaDoPortal, type OperacaoNoPortal } from "@/lib/api-v1/portal";
import { chaveDoSandbox } from "@/lib/api-v1/sandbox";

// O portal da API do Connect (08/12/2026, fase 4, FUN-1219, decisão A de
// documentação do FUN-1151): aberto, sem login, no próprio Connect — sempre na
// versão do ar. A referência sai do mesmo OpenAPI do /api/v1/openapi.json; o
// guia e as receitas, de lib/api-v1/portal.ts. Com o sandbox ligado
// (API_SANDBOX_CHAVE), a chave pública de demonstração aparece aqui. Página no
// desenho da /sobre: sem o casco do app, com os tokens do design system.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "API do Connect · desenvolvedores",
  description: "Referência, primeiros passos, receitas e sandbox da API do Connect para integrar o escritório ao ERP, ao Power BI e ao n8n.",
};

const ROTULO_DA_CREDENCIAL: Record<OperacaoNoPortal["credencial"], string> = {
  chave: "chave do escritório", token: "token pessoal", qualquer: "chave ou token", publica: "sem credencial",
};

function Secao({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-xs">
      <h2 id={id} className="text-section font-semibold text-fg">{titulo}</h2>
      {children}
    </section>
  );
}

function Codigo({ rotulo, texto }: { rotulo: string; texto: string }) {
  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-label font-medium text-fg-secondary">{rotulo}</figcaption>
      <pre tabIndex={0} className="overflow-auto whitespace-pre rounded-md border border-border bg-surface-2 p-3 font-mono text-helper text-fg">{texto}</pre>
    </figure>
  );
}

export default async function DesenvolvedoresPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host") || "app.useconnect.com.br";
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" || host.startsWith("localhost") ? "http" : "https";
  const base = `${proto}://${host}`;
  const sandbox = chaveDoSandbox();
  const grupos = referenciaDoPortal(base);
  const r = receitas(base, sandbox ?? "c41k_SUA_CHAVE");

  return (
    <main className="min-h-screen px-4 py-10">
      <article className="mx-auto flex w-full max-w-[960px] flex-col gap-6">
        <header className="flex flex-col gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-horizontal-light.svg" alt="Connect" className="block h-9 w-auto self-start dark:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-horizontal-dark.svg" alt="Connect" className="hidden h-9 w-auto self-start dark:block" />
          <div className="flex flex-col gap-2">
            <h1 className="text-title font-bold text-fg">API do Connect</h1>
            <p className="max-w-[70ch] text-body leading-relaxed text-fg-secondary">
              Para o TI do escritório ligar o Connect ao ERP, ao Power BI, ao n8n ou ao Make: empresas, documentos fiscais com o XML,
              arquivos, chamados e tarefas, com webhooks para saber quando algo muda. Todo dado é sempre o do escritório da chave.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button href="/api/v1/openapi.json" nativo variant="secondary">OpenAPI (JSON)</Button>
            <Button href="#primeiros-passos" nativo variant="secondary">Primeiros passos</Button>
            <Button href="#referencia" nativo variant="secondary">Referência</Button>
          </div>
        </header>

        <Secao id="primeiros-passos" titulo="Primeiros passos">
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-body text-fg">
            {PRIMEIROS_PASSOS.map((p) => <li key={p}>{p}</li>)}
          </ol>
          <p className="text-helper text-fg-muted">
            Toda chamada leva <code className="font-mono">Authorization: Bearer &lt;chave&gt;</code>. Toda resposta traz{" "}
            <code className="font-mono">X-Request-Id</code> e os cabeçalhos <code className="font-mono">RateLimit-*</code>; todo erro vem como{" "}
            <code className="font-mono">{"{ \"error\": { \"code\", \"message\", \"requestId\" } }"}</code>.
          </p>
        </Secao>

        <Secao id="sandbox" titulo="Sandbox de demonstração">
          {sandbox ? (
            <>
              <p className="text-body text-fg-secondary">
                Um escritório de demonstração, com empresas fictícias e só leitura, recolocado toda noite. A chave abaixo é pública: serve só para
                testar a integração.
              </p>
              <Codigo rotulo="Chave de demonstração (escopo empresas:ler)" texto={sandbox} />
            </>
          ) : (
            <Aviso tom="info">O sandbox de demonstração ainda não está no ar. Teste com uma chave do ambiente Teste (c41t_) do seu escritório.</Aviso>
          )}
        </Secao>

        <Secao id="receitas" titulo="Receitas">
          <Codigo rotulo="curl: a primeira página de empresas" texto={r.curl} />
          <Codigo rotulo="n8n: todas as páginas, só o que mudou" texto={r.n8n} />
          <Codigo rotulo="Power BI (Power Query M): todas as páginas" texto={r.powerBi} />
          <Codigo rotulo="Webhook: conferir a assinatura (Node.js)" texto={r.webhook} />
        </Secao>

        <Secao id="referencia" titulo="Referência">
          {grupos.map((g) => (
            <div key={g.tag} className="flex flex-col gap-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
              <div>
                <h3 className="text-ui font-semibold text-fg">{g.tag}</h3>
                <p className="text-helper text-fg-muted">{g.descricao}</p>
              </div>
              <ul className="flex flex-col gap-3">
                {g.operacoes.map((op) => (
                  <li key={`${op.metodo} ${op.caminho}`} className="flex flex-col gap-1 rounded-md border border-border-soft p-3">
                    <p className="flex flex-wrap items-center gap-2">
                      <Selo tom={op.metodo === "GET" ? "neutro" : "marca"}>{op.metodo}</Selo>
                      <code className="font-mono text-ui text-fg">{op.caminho}</code>
                    </p>
                    <p className="text-ui text-fg">{op.resumo}</p>
                    {op.descricao && <p className="text-helper text-fg-secondary">{op.descricao}</p>}
                    <p className="text-helper text-fg-muted">
                      {ROTULO_DA_CREDENCIAL[op.credencial]}
                      {op.escopo && <> · escopo <code className="font-mono">{op.escopo}</code></>}
                    </p>
                    {op.parametros.length > 0 && (
                      <ul className="mt-1 flex flex-col gap-0.5 text-helper text-fg-secondary">
                        {op.parametros.map((p) => (
                          <li key={`${p.onde}-${p.nome}`}>
                            <code className="font-mono text-fg">{p.nome}</code> ({p.onde}{p.obrigatorio ? ", obrigatório" : ""}){p.descricao ? `: ${p.descricao}` : ""}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Secao>

        <Secao id="erros" titulo="Erros">
          <div className="overflow-x-auto">
            <table className="w-full text-ui">
              <thead>
                <tr className="text-left text-label text-fg-secondary">
                  <th className="py-1.5 pr-4 font-medium">Código</th>
                  <th className="py-1.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {ERROS_DO_PORTAL.map((e) => (
                  <tr key={e.codigo} className="border-t border-border-soft">
                    <td className="py-1.5 pr-4 font-mono text-fg">{e.codigo}</td>
                    <td className="py-1.5 tnum text-fg-secondary">{e.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Secao>
      </article>
    </main>
  );
}
