// O Assinador do Connect (13/11/2026, funcionalidades 668 e 671). MEDIDA
// TEMPORÁRIA: sai quando a assinatura definitiva (CertificadoConnect ou
// certificado no servidor) entrar.
//
// Atende só em 127.0.0.1 e só aceita chamadas das páginas do Connect
// (cabeçalho Origin na lista de OrigensPermitidas). Usa o certificado que o
// CertDigital liga no Windows de quem está usando; a chave nunca sai daqui.
//
// Instala e ativa sozinho no primeiro clique (FUN-1353, Instalacao.cs). Os
// valores padrão (porta e origens do Connect) valem sem o appsettings.json; o
// arquivo, se houver, troca a porta e acrescenta origens.

using System.Reflection;
using Assinador;

var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });
var porta = builder.Configuration.GetValue("Porta", Instalacao.PortaPadrao);
var origens = Instalacao.Origens(builder.Configuration.GetSection("OrigensPermitidas").Get<string[]>());
var versao = Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "0.0.0";

// Primeiro clique: instala, ativa e fecha; já aberto: avisa e fecha (FUN-1353).
if (Instalacao.Preparar(args, versao, porta) is int saida) return saida;

builder.WebHost.UseUrls($"http://127.0.0.1:{porta}");
builder.Logging.ClearProviders();
// Sem o appsettings.json, o padrão continua só avisos; o "Logging" do arquivo manda.
builder.Logging.SetMinimumLevel(LogLevel.Warning);
builder.Logging.AddSimpleConsole(o => o.SingleLine = true);

var app = builder.Build();

app.Use(async (ctx, next) =>
{
    // Contra "DNS rebinding": o endereço pedido tem de ser o próprio computador.
    var host = ctx.Request.Host.Host;
    if (host is not ("127.0.0.1" or "localhost"))
    {
        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }
    var origem = ctx.Request.Headers.Origin.ToString();
    if (ctx.Request.Path.Equals("/encerrar", StringComparison.OrdinalIgnoreCase))
    {
        // Só outro programa deste computador (o Assinador novo, ao se instalar)
        // pede para fechar: nenhuma página, nem do Connect (navegador sempre manda Origin).
        var local = ctx.Connection.RemoteIpAddress is { } ip && System.Net.IPAddress.IsLoopback(ip);
        if (!HttpMethods.IsPost(ctx.Request.Method) || !string.IsNullOrEmpty(origem) || !local)
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
        await next();
        return;
    }
    var permitida = origens.Any(o => string.Equals(o.TrimEnd('/'), origem.TrimEnd('/'), StringComparison.OrdinalIgnoreCase));
    if (!string.IsNullOrEmpty(origem))
    {
        if (!permitida)
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
        ctx.Response.Headers.AccessControlAllowOrigin = origem;
        ctx.Response.Headers.Vary = "Origin";
        ctx.Response.Headers.AccessControlAllowHeaders = "Content-Type";
        ctx.Response.Headers.AccessControlAllowMethods = "GET, POST, OPTIONS";
        // O Chrome pede licença para um site público falar com o próprio computador.
        ctx.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
    }
    else if (!HttpMethods.IsGet(ctx.Request.Method))
    {
        // Só o /status responde sem Origin (para o TI conferir no navegador).
        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }
    if (HttpMethods.IsOptions(ctx.Request.Method))
    {
        ctx.Response.StatusCode = StatusCodes.Status204NoContent;
        return;
    }
    await next();
});

// `ambientes`: o que o envio do lote aceita (FUN-1353: produção desde a 1.3.0).
app.MapGet("/status", () => Results.Json(new { ok = true, versao, ambientes = new[] { "1", "2" }, certificados = Certificados.Listar() }));

app.MapPost("/encerrar", (IHostApplicationLifetime vida) =>
{
    Console.WriteLine("Outro Assinador pediu para este fechar (atualização).");
    vida.StopApplication();
    return Results.Json(new { ok = true });
});

app.MapPost("/esocial/consultar-trabalhador", async (PedidoDeConsulta p, CancellationToken ct) =>
    await Responder(async () =>
    {
        var cert = Certificados.Escolher(p.Thumbprint, p.Cnpj);
        var r = await ClienteEsocial.ConsultarTrabalhador(cert, p.Cnpj, p.Cpf, p.DtIni, p.DtFim, p.Restrita, ct);
        return new
        {
            ok = true,
            certificado = Certificados.NomeDe(cert),
            cdResposta = r.CdResposta,
            descResposta = r.DescResposta,
            qtdeTotal = r.QtdeTotal,
            dhUltimoEvt = r.DhUltimoEvt,
            identificadores = r.Identificadores.Select(i => new { id = i.Id, nrRec = i.NrRec }),
        };
    }));

app.MapPost("/esocial/baixar", async (PedidoDeDownload p, CancellationToken ct) =>
    await Responder(async () =>
    {
        var cert = Certificados.Escolher(p.Thumbprint, p.Cnpj);
        var r = await ClienteEsocial.BaixarPorId(cert, p.Cnpj, p.Ids, p.Restrita, ct);
        return new { ok = true, certificado = Certificados.NomeDe(cert), cdResposta = r.CdResposta, descResposta = r.DescResposta, xml = r.Xml };
    }));

// Envio do lote e consulta do retorno (07/12/2026, funcionalidade-668). O ambiente vem
// no pedido (FUN-1353, 15/12/2026): "1" produção, "2" produção restrita; sem ele, "2".
app.MapPost("/esocial/enviar-lote", async (PedidoDeEnvio p, CancellationToken ct) =>
    await Responder(async () =>
    {
        var cert = Certificados.Escolher(p.Thumbprint, p.Cnpj);
        var eventos = (p.Eventos ?? []).Select(e => new EnvioEsocial.EventoParaEnviar(e.Id, e.Xml)).ToList();
        var ambiente = EnvioEsocial.Ambiente(p.Ambiente);
        var r = await EnvioEsocial.Enviar(cert, p.Cnpj, p.Grupo, eventos, ambiente, ct);
        return new { ok = true, certificado = Certificados.NomeDe(cert), ambiente = EnvioEsocial.NomeDoAmbiente(ambiente), cdResposta = r.CdResposta, descResposta = r.DescResposta, protocolo = r.Protocolo, ocorrencias = r.Ocorrencias };
    }));

app.MapPost("/esocial/consultar-lote", async (PedidoDaConsultaDoLote p, CancellationToken ct) =>
    await Responder(async () =>
    {
        var cert = Certificados.Escolher(p.Thumbprint, p.Cnpj);
        var ambiente = EnvioEsocial.Ambiente(p.Ambiente);
        var r = await EnvioEsocial.Consultar(cert, p.Cnpj, p.Protocolo, ambiente, ct);
        return new { ok = true, certificado = Certificados.NomeDe(cert), ambiente = EnvioEsocial.NomeDoAmbiente(ambiente), cdResposta = r.CdResposta, descResposta = r.DescResposta, ocorrencias = r.Ocorrencias, eventos = r.Eventos };
    }));

// Contratos do consignado pela API da Dataprev (08/12/2026, funcionalidade-1105): só leitura.
app.MapPost("/consignado/consultar", async (PedidoDoConsignado p, CancellationToken ct) =>
    await Responder(async () =>
    {
        var cert = Certificados.Escolher(p.Thumbprint, p.Cnpj);
        var r = await ClienteDataprev.ConsultarConsignacoes(cert, p.Cnpj, p.Competencia, p.Homologacao, ct);
        return new { ok = true, certificado = Certificados.NomeDe(cert), ambiente = p.Homologacao ? "homologacao" : "producao", semContratos = r.SemContratos, json = r.Json };
    }));

Console.WriteLine($"Assinador do Connect {versao} em http://127.0.0.1:{porta} — deixe esta janela aberta enquanto usa o eSocial no Connect.");
app.Run();
return 0;

static async Task<IResult> Responder(Func<Task<object>> trabalho)
{
    try
    {
        return Results.Json(await trabalho());
    }
    catch (ErroParaOConnect e)
    {
        return Results.Json(new { ok = false, erro = e.Message });
    }
    catch (Exception e)
    {
        Console.Error.WriteLine($"[erro] {e.GetType().Name}: {e.Message}");
        return Results.Json(new { ok = false, erro = "O Assinador teve um erro inesperado. Veja a janela dele e avise a Tech." });
    }
}

internal sealed record PedidoDeConsulta(string Cnpj, string Cpf, DateTime DtIni, DateTime DtFim, string? Thumbprint, bool Restrita = false);

internal sealed record PedidoDeDownload(string Cnpj, string[] Ids, string? Thumbprint, bool Restrita = false);

internal sealed record EventoDoPedido(string Id, string Xml);

/// <param name="Ambiente">"1" produção, "2" produção restrita; sem ele, "2" (Connect antigo).</param>
internal sealed record PedidoDeEnvio(string Cnpj, string Grupo, EventoDoPedido[]? Eventos, string? Thumbprint, string? Ambiente = null);

internal sealed record PedidoDoConsignado(string Cnpj, string Competencia, string? Thumbprint, bool Homologacao = false);

internal sealed record PedidoDaConsultaDoLote(string Cnpj, string Protocolo, string? Thumbprint, string? Ambiente = null);

public partial class Program;
