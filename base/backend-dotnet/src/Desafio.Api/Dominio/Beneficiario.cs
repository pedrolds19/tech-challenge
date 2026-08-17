namespace Desafio.Api.Dominio;

public enum StatusBeneficiario
{
    ATIVO,
    INATIVO
}

public partial class Beneficiario
{
    private static readonly TimeZoneInfo FusoBrasilia =
        TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

    private Beneficiario()
    {
    }

    public Beneficiario(string? nomeCompleto, string? cpf, DateOnly? dataNascimento, Guid planoId)
        : this(Guid.NewGuid(), nomeCompleto, cpf, dataNascimento, planoId)
    {
    }

    public Beneficiario(Guid id, string? nomeCompleto, string? cpf, DateOnly? dataNascimento, Guid planoId)
    {
        Id = id;
        Status = StatusBeneficiario.ATIVO;
        DataCadastro = DateTime.UtcNow;
        DefinirDadosCadastrais(nomeCompleto, cpf, dataNascimento, planoId);
    }

    public Guid Id { get; private set; }

    public string NomeCompleto { get; private set; } = null!;

    public string Cpf { get; private set; } = null!;

    public DateOnly DataNascimento { get; private set; }

    public StatusBeneficiario Status { get; private set; }

    public Guid PlanoId { get; private set; }

    public Plano? Plano { get; private set; }

    public DateTime DataCadastro { get; private set; }

    public DateTime? ExcluidoEm { get; private set; }

    public void AtualizarDadosCadastrais(string? nomeCompleto, DateOnly? dataNascimento, Guid planoId)
    {
        nomeCompleto = nomeCompleto?.Trim() ?? string.Empty;

        var houveMudanca =
            nomeCompleto != NomeCompleto ||
            dataNascimento != DataNascimento ||
            planoId != PlanoId;

        if (!houveMudanca)
            return;

        if (Status == StatusBeneficiario.INATIVO)
            throw new ConflitoException(
                "Beneficiário inativo: dados cadastrais não podem ser alterados",
                [new DetalheErro("status", "beneficiario_inativo")]);

        var detalhes = new List<DetalheErro>();

        if (nomeCompleto.Length is 0)
            detalhes.Add(new DetalheErro("nome_completo", "obrigatorio"));
        else if (nomeCompleto.Length is < 3 or > 120)
            detalhes.Add(new DetalheErro("nome_completo", "tamanho_invalido"));

        if (dataNascimento is null)
            detalhes.Add(new DetalheErro("data_nascimento", "obrigatorio"));
        else if (dataNascimento >= HojeNoBrasil())
            detalhes.Add(new DetalheErro("data_nascimento", "deve_ser_passado"));

        if (planoId == Guid.Empty)
            detalhes.Add(new DetalheErro("plano_id", "obrigatorio"));

        if (detalhes.Count > 0)
            throw new ValidacaoException("Dados do beneficiário inválidos", detalhes);

        NomeCompleto = nomeCompleto;
        DataNascimento = dataNascimento!.Value;
        PlanoId = planoId;
    }

    public void AlterarStatus(StatusBeneficiario status) => Status = status;

    public void Excluir() => ExcluidoEm = DateTime.UtcNow;

    private void DefinirDadosCadastrais(string? nomeCompleto, string? cpf, DateOnly? dataNascimento, Guid planoId)
    {
        var detalhes = new List<DetalheErro>();

        nomeCompleto = nomeCompleto?.Trim() ?? string.Empty;
        if (nomeCompleto.Length is 0)
            detalhes.Add(new DetalheErro("nome_completo", "obrigatorio"));
        else if (nomeCompleto.Length is < 3 or > 120)
            detalhes.Add(new DetalheErro("nome_completo", "tamanho_invalido"));

        cpf = cpf?.Trim() ?? string.Empty;
        if (cpf.Length is 0)
            detalhes.Add(new DetalheErro("cpf", "obrigatorio"));
        else if (!CpfValido(cpf))
            detalhes.Add(new DetalheErro("cpf", "formato_invalido"));

        if (dataNascimento is null)
            detalhes.Add(new DetalheErro("data_nascimento", "obrigatorio"));
        else if (dataNascimento >= HojeNoBrasil())
            detalhes.Add(new DetalheErro("data_nascimento", "deve_ser_passado"));

        if (planoId == Guid.Empty)
            detalhes.Add(new DetalheErro("plano_id", "obrigatorio"));

        if (detalhes.Count > 0)
            throw new ValidacaoException("Dados do beneficiário inválidos", detalhes);

        NomeCompleto = nomeCompleto;
        Cpf = cpf;
        DataNascimento = dataNascimento!.Value;
        PlanoId = planoId;
    }

    private static DateOnly HojeNoBrasil() =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, FusoBrasilia));

    private static bool CpfValido(string cpf)
    {
        if (cpf.Length != 11 || !cpf.All(char.IsDigit))
            return false;

        if (cpf.Distinct().Count() == 1)
            return false;

        return DigitoVerificadorValido(cpf);
    }

    private static bool DigitoVerificadorValido(string cpf)
    {
        int[] pesos1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
        int[] pesos2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

        var soma = cpf[..9].Select((c, i) => (c - '0') * pesos1[i]).Sum();
        var resto = soma % 11;
        var digito1 = resto < 2 ? 0 : 11 - resto;

        var comDigito1 = cpf[..9] + digito1;
        soma = comDigito1.Select((c, i) => (c - '0') * pesos2[i]).Sum();
        resto = soma % 11;
        var digito2 = resto < 2 ? 0 : 11 - resto;

        return cpf.EndsWith($"{digito1}{digito2}");
    }
}