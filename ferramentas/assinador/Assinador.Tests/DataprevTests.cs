using Xunit;

namespace Assinador.Tests;

/// <summary>A consulta do consignado na Dataprev (funcionalidade-1105), sem rede.</summary>
public class DataprevTests
{
    [Fact]
    public void Endereco_usa_a_raiz_do_cnpj_e_a_competencia_AAAAMM()
    {
        Assert.Equal(
            "https://hapidf-mssl.dataprev.gov.br/credito-trabalhador-empregador/v1.0.0/dados-consignacoes-empregador?codigoInscricao=1&numeroInscricao=31052957&competencia=202611",
            ClienteDataprev.Endereco("31.052.957/0001-05", "2026-11", homologacao: true));
        Assert.StartsWith(ClienteDataprev.Producao, ClienteDataprev.Endereco("31052957000105", "202611", homologacao: false));
    }

    [Fact]
    public void Recusa_cpf_e_competencia_invalida()
    {
        Assert.Throws<ErroParaOConnect>(() => ClienteDataprev.Endereco("123.456.789-09", "2026-11", true));
        Assert.Throws<ErroParaOConnect>(() => ClienteDataprev.Endereco("31052957000105", "2026-13", true));
        Assert.Throws<ErroParaOConnect>(() => ClienteDataprev.Endereco("31052957000105", "11/26", true));
    }

    [Fact]
    public void Le_o_codigo_da_falha_em_qualquer_campo_do_json()
    {
        Assert.Equal("LF", ClienteDataprev.LerFalha("{\"codigo\":\"LF\",\"mensagem\":\"Consulta não encontrou registros\"}").Codigo);
        Assert.Equal("PR", ClienteDataprev.LerFalha("[{\"code\":\"PR\",\"message\":\"sem procuração\"}]").Codigo);
        var (codigo, mensagem) = ClienteDataprev.LerFalha("{\"erro\":\"Algo diferente aconteceu\"}");
        Assert.Null(codigo);
        Assert.Contains("Algo diferente aconteceu", mensagem);
        Assert.Equal("A Dataprev recusou a consulta.", ClienteDataprev.LerFalha("").Mensagem);
    }
}
