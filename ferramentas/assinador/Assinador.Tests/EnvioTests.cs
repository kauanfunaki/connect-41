using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Xml;
using Xunit;

namespace Assinador.Tests;

/// <summary>O envio do lote ao eSocial (funcionalidade-668; produção pelo pedido, FUN-1353), sem rede.</summary>
public class EnvioTests
{
    private static X509Certificate2 CertificadoDeTeste()
    {
        using var rsa = RSA.Create(2048);
        var pedido = new CertificateRequest("CN=041 CONTABILIDADE LTDA:31052957000105", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var c = pedido.CreateSelfSigned(DateTimeOffset.Now.AddDays(-1), DateTimeOffset.Now.AddDays(30));
        return X509CertificateLoader.LoadPkcs12(c.Export(X509ContentType.Pfx), null);
    }

    private const string Id = "ID1310529570000002026120710000000001";

    private static string S1000(string tpAmb = "2", string nrInsc = "31052957", string id = Id) =>
        "<eSocial xmlns=\"http://www.esocial.gov.br/schema/evt/evtInfoEmpregador/v_S_01_03_00\">" +
        $"<evtInfoEmpregador Id=\"{id}\"><ideEvento><tpAmb>{tpAmb}</tpAmb><procEmi>1</procEmi><verProc>Connect-DP2-1.0</verProc></ideEvento>" +
        $"<ideEmpregador><tpInsc>1</tpInsc><nrInsc>{nrInsc}</nrInsc></ideEmpregador><infoEmpregador/></evtInfoEmpregador></eSocial>";

    [Fact]
    public void Lote_leva_o_evento_assinado_o_empregador_e_o_transmissor_do_certificado()
    {
        using var cert = CertificadoDeTeste();
        var lote = EnvioEsocial.MontarLote(cert, "31.052.957/0001-05", "1", [new(Id, S1000())]);

        var doc = new XmlDocument { PreserveWhitespace = true };
        doc.LoadXml(lote);
        Assert.Equal("http://www.esocial.gov.br/schema/lote/eventos/envio/v1_1_1", doc.DocumentElement!.NamespaceURI);
        Assert.Contains("<envioLoteEventos grupo=\"1\">", lote);
        Assert.Contains("<ideEmpregador><tpInsc>1</tpInsc><nrInsc>31052957</nrInsc></ideEmpregador>", lote);
        Assert.Contains("<ideTransmissor><tpInsc>1</tpInsc><nrInsc>31052957000105</nrInsc></ideTransmissor>", lote);
        Assert.Contains($"<evento Id=\"{Id}\"><eSocial xmlns=", lote);

        // A assinatura do evento confere sozinha, fora do lote.
        var evento = new XmlDocument { PreserveWhitespace = true };
        evento.LoadXml(doc.GetElementsByTagName("evento")[0]!.InnerXml);
        Assert.True(AssinaturaXml.Conferir(evento));
    }

    [Fact]
    public void Lote_do_empregador_pessoa_fisica_leva_o_cpf_inteiro_com_tpInsc_2()
    {
        // Empregador doméstico (funcionalidade-777): os eventos e o lote vão com o CPF.
        using var cert = CertificadoDeTeste();
        var s1000 = S1000(nrInsc: "52998224725").Replace("<tpInsc>1</tpInsc>", "<tpInsc>2</tpInsc>");
        var lote = EnvioEsocial.MontarLote(cert, "529.982.247-25", "1", [new(Id, s1000)]);
        Assert.Contains("<ideEmpregador><tpInsc>2</tpInsc><nrInsc>52998224725</nrInsc></ideEmpregador>", lote);
        Assert.Contains("<ideTransmissor><tpInsc>1</tpInsc><nrInsc>31052957000105</nrInsc></ideTransmissor>", lote);
        // O evento de outro CPF não entra.
        Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "111.444.777-35", "1", [new(Id, s1000)]));
    }

    [Fact]
    public void Consulta_do_empregador_pessoa_fisica_vai_com_tpInsc_2()
    {
        Assert.Equal("52998224725", ClienteEsocial.Raiz("529.982.247-25"));
        Assert.Equal(2, ClienteEsocial.TpInsc("52998224725"));
        Assert.Equal(1, ClienteEsocial.TpInsc("31052957"));
        Assert.Contains("<ideEmpregador><tpInsc>2</tpInsc><nrInsc>52998224725</nrInsc></ideEmpregador>",
            ClienteEsocial.XmlDoDownloadPorId("52998224725", ["ID1"]));
        Assert.Throws<ErroParaOConnect>(() => ClienteEsocial.Raiz("123"));
    }

    [Theory]
    [InlineData("1")]
    [InlineData("3")]
    public void Sem_ambiente_no_pedido_vale_a_producao_restrita_e_outro_tpAmb_e_recusado(string tpAmb)
    {
        using var cert = CertificadoDeTeste();
        var e = Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "1", [new(Id, S1000(tpAmb))]));
        Assert.Contains("produção restrita", e.Message);
    }

    [Fact]
    public void Sem_ambiente_vale_2()
    {
        Assert.Equal("2", EnvioEsocial.Ambiente(null));
        Assert.Equal("2", EnvioEsocial.Ambiente(" "));
        Assert.Equal("producao-restrita", EnvioEsocial.NomeDoAmbiente(EnvioEsocial.Ambiente(null)));
        Assert.Equal(EnvioEsocial.RestritaEnvio, EnvioEsocial.UrlDoEnvio(EnvioEsocial.Ambiente(null)));
        Assert.Equal(EnvioEsocial.RestritaConsultaLote, EnvioEsocial.UrlDaConsultaDoLote(EnvioEsocial.Ambiente(null)));
        Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.Ambiente("3"));
    }

    [Fact]
    public void Ambiente_1_escolhe_a_producao()
    {
        Assert.Equal("producao", EnvioEsocial.NomeDoAmbiente(EnvioEsocial.Ambiente("1")));
        Assert.Equal("https://webservices.envio.esocial.gov.br/servicos/empregador/enviarloteeventos/WsEnviarLoteEventos.svc", EnvioEsocial.UrlDoEnvio("1"));
        Assert.Equal("https://webservices.consulta.esocial.gov.br/servicos/empregador/consultarloteeventos/WsConsultarLoteEventos.svc", EnvioEsocial.UrlDaConsultaDoLote("1"));

        using var cert = CertificadoDeTeste();
        var lote = EnvioEsocial.MontarLote(cert, "31052957000105", "1", [new(Id, S1000("1"))], "1");
        Assert.Contains("<tpAmb>1</tpAmb>", lote);
        // Na produção, o evento da produção restrita é recusado.
        var e = Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "1", [new(Id, S1000("2"))], "1"));
        Assert.Contains("produção (tpAmb 1)", e.Message);
    }

    [Theory]
    [InlineData("1")]
    [InlineData("2")]
    public void Lote_com_tpAmb_misturado_e_recusado(string ambiente)
    {
        using var cert = CertificadoDeTeste();
        const string id2 = "ID1310529570000002026120710000000002";
        var e = Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "1",
            [new(Id, S1000("1")), new(id2, S1000("2", id: id2))], ambiente));
        Assert.Contains("tpAmb do evento tem de ser igual", e.Message);
    }

    [Fact]
    public void Evento_de_outro_empregador_e_recusado()
    {
        using var cert = CertificadoDeTeste();
        Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "1", [new(Id, S1000(nrInsc: "48291730"))]));
    }

    [Fact]
    public void Id_que_nao_confere_e_lote_grande_sao_recusados()
    {
        using var cert = CertificadoDeTeste();
        Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "1", [new("ID9", S1000())]));
        var muitos = Enumerable.Range(1, 51).Select(i => new EnvioEsocial.EventoParaEnviar($"ID{i}", S1000(id: $"ID{i}"))).ToList();
        Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "1", muitos));
        Assert.Throws<ErroParaOConnect>(() => EnvioEsocial.MontarLote(cert, "31052957000105", "4", [new(Id, S1000())]));
    }

    [Fact]
    public void Le_o_protocolo_do_envio()
    {
        const string soap = "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body><EnviarLoteEventosResponse xmlns=\"http://www.esocial.gov.br/servicos/empregador/lote/eventos/envio/v1_1_0\"><EnviarLoteEventosResult>" +
            "<eSocial xmlns=\"http://www.esocial.gov.br/schema/lote/eventos/envio/retornoEnvio/v1_1_0\"><retornoEnvioLoteEventos><ideEmpregador><tpInsc>1</tpInsc><nrInsc>31052957</nrInsc></ideEmpregador>" +
            "<status><cdResposta>201</cdResposta><descResposta>Lote Recebido com Sucesso.</descResposta></status>" +
            "<dadosRecepcaoLote><dhRecepcao>2026-12-07T10:00:00</dhRecepcao><versaoAplicativoRecepcao>1.0</versaoAplicativoRecepcao><protocoloEnvio>1.2.202612.0000000000000000001</protocoloEnvio></dadosRecepcaoLote>" +
            "</retornoEnvioLoteEventos></eSocial></EnviarLoteEventosResult></EnviarLoteEventosResponse></s:Body></s:Envelope>";
        var r = EnvioEsocial.LerEnvio(soap);
        Assert.Equal(201, r.CdResposta);
        Assert.Equal("1.2.202612.0000000000000000001", r.Protocolo);
    }

    [Fact]
    public void Le_o_recibo_e_as_ocorrencias_de_cada_evento()
    {
        const string soap = "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body><ConsultarLoteEventosResponse><ConsultarLoteEventosResult>" +
            "<eSocial xmlns=\"http://www.esocial.gov.br/schema/lote/eventos/envio/retornoProcessamento/v1_3_0\"><retornoProcessamentoLoteEventos>" +
            "<status><cdResposta>201</cdResposta><descResposta>Lote Processado com Sucesso.</descResposta></status><retornoEventos>" +
            "<evento Id=\"IDA\"><retornoEvento><eSocial xmlns=\"http://www.esocial.gov.br/schema/evt/retornoEvento/v1_2_1\"><retornoEvento Id=\"IDA\">" +
            "<processamento><cdResposta>201</cdResposta><descResposta>Sucesso.</descResposta></processamento><recibo><nrRecibo>1.1.0000000000000000001</nrRecibo></recibo>" +
            "</retornoEvento></eSocial></retornoEvento>" +
            "<tot tipo=\"S5001\"><eSocial xmlns=\"http://www.esocial.gov.br/schema/evt/evtBasesTrab/v_S_01_03_00\"><evtBasesTrab Id=\"IDT\"/></eSocial></tot></evento>" +
            "<evento Id=\"IDB\"><retornoEvento><eSocial xmlns=\"http://www.esocial.gov.br/schema/evt/retornoEvento/v1_2_1\"><retornoEvento Id=\"IDB\">" +
            "<processamento><cdResposta>401</cdResposta><descResposta>Evento rejeitado.</descResposta><ocorrencias><ocorrencia><tipo>1</tipo><codigo>1012</codigo><descricao>O empregador não está cadastrado.</descricao><localizacao>/eSocial/evtTabRubrica</localizacao></ocorrencia></ocorrencias></processamento>" +
            "</retornoEvento></eSocial></retornoEvento></evento>" +
            "</retornoEventos></retornoProcessamentoLoteEventos></eSocial></ConsultarLoteEventosResult></ConsultarLoteEventosResponse></s:Body></s:Envelope>";
        var r = EnvioEsocial.LerConsultaDoLote(soap);
        Assert.Equal(201, r.CdResposta);
        Assert.Equal(2, r.Eventos.Count);
        Assert.Equal("1.1.0000000000000000001", r.Eventos[0].NrRecibo);
        Assert.Equal(401, r.Eventos[1].CdResposta);
        Assert.Null(r.Eventos[1].NrRecibo);
        Assert.Equal("1012", Assert.Single(r.Eventos[1].Ocorrencias).Codigo);
        // O totalizador vem inteiro (funcionalidade-755); o evento rejeitado não tem.
        Assert.Contains("evtBasesTrab", Assert.Single(r.Eventos[0].Totalizadores));
        Assert.Empty(r.Eventos[1].Totalizadores);
    }

    [Fact]
    public void Enderecos_da_producao_restrita_e_da_producao_nao_se_misturam()
    {
        Assert.Contains("producaorestrita", EnvioEsocial.RestritaEnvio);
        Assert.Contains("producaorestrita", EnvioEsocial.RestritaConsultaLote);
        Assert.DoesNotContain("producaorestrita", EnvioEsocial.ProducaoEnvio);
        Assert.DoesNotContain("producaorestrita", EnvioEsocial.ProducaoConsultaLote);
        Assert.Equal("2", EnvioEsocial.AmbientePadrao);
    }
}
