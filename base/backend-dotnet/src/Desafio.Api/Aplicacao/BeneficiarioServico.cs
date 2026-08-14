using Desafio.Api.Dominio;
using Desafio.Api.Infraestrutura;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Desafio.Api.Aplicacao;

public class BeneficiarioServico(AppDbContext db)
{
    private const string CodigoViolacaoDeUnicidade = "23505";

    public async Task<Beneficiario> CriarAsync(BeneficiarioRequestDados dados, CancellationToken cancellationToken)
    {
        await GarantirPlanoExisteAsync(dados.PlanoId, cancellationToken);

        var beneficiario = new Beneficiario(dados.NomeCompleto, dados.Cpf, dados.DataNascimento, dados.PlanoId);

        await GarantirCpfDisponivelAsync(beneficiario.Cpf, cancellationToken);
        db.Beneficiarios.Add(beneficiario);
        await SalvarAsync(cancellationToken);

        return beneficiario;
    }

    public async Task<Beneficiario> ObterAsync(Guid id, CancellationToken cancellationToken)
    {
        return await db.Beneficiarios
            .Include(b => b.Plano)
            .FirstOrDefaultAsync(b => b.Id == id, cancellationToken)
            ?? throw new NaoEncontradoException("Beneficiário não encontrado");
    }

    public async Task<Beneficiario> AtualizarAsync(Guid id, BeneficiarioAtualizacaoDados dados, CancellationToken cancellationToken)
    {
        var beneficiario = await ObterAsync(id, cancellationToken);

        await GarantirPlanoExisteAsync(dados.PlanoId, cancellationToken);

        
        beneficiario.AtualizarDadosCadastrais(dados.NomeCompleto, dados.DataNascimento, dados.PlanoId);

        beneficiario.AlterarStatus(dados.Status);

        await db.SaveChangesAsync(cancellationToken);
        return beneficiario;
    }

    public async Task ExcluirAsync(Guid id, CancellationToken cancellationToken)
    {
        var beneficiario = await ObterAsync(id, cancellationToken);
        beneficiario.Excluir();
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<(IReadOnlyList<Beneficiario> Dados, int Total)> ListarAsync(
        int pagina, int tamanho, StatusBeneficiario? status, Guid? planoId, CancellationToken cancellationToken)
    {
        var query = db.Beneficiarios.AsNoTracking().AsQueryable();

        if (status is not null)
            query = query.Where(b => b.Status == status);

        if (planoId is not null)
            query = query.Where(b => b.PlanoId == planoId);


        query = query.OrderBy(b => b.DataCadastro).ThenBy(b => b.Id);

        var total = await query.CountAsync(cancellationToken);


        var dados = await query
            .Include(b => b.Plano)
            .Skip((pagina - 1) * tamanho)
            .Take(tamanho)
            .ToListAsync(cancellationToken);

        return (dados, total);
    }

    private async Task GarantirPlanoExisteAsync(Guid planoId, CancellationToken cancellationToken)
    {
        var existe = await db.Planos.AnyAsync(p => p.Id == planoId, cancellationToken);
        if (!existe)
            throw new NaoProcessavelException(
                "Plano informado não existe",
                [new DetalheErro("plano_id", "nao_encontrado")]);
    }

    private async Task GarantirCpfDisponivelAsync(string cpf, CancellationToken cancellationToken)
    {

        var existe = await db.Beneficiarios
            .IgnoreQueryFilters()
            .AnyAsync(b => b.Cpf == cpf, cancellationToken);

        if (existe)
            throw new ConflitoException(
                "Já existe beneficiário cadastrado com esse CPF",
                [new DetalheErro("cpf", "duplicado")]);
    }


    private async Task SalvarAsync(CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException excecao) when (EhViolacaoDeUnicidade(excecao))
        {
            throw new ConflitoException(
                "Já existe beneficiário cadastrado com esse CPF",
                [new DetalheErro("cpf", "duplicado")]);
        }
    }

    private static bool EhViolacaoDeUnicidade(DbUpdateException excecao) =>
        excecao.InnerException is PostgresException postgres &&
        postgres.SqlState == CodigoViolacaoDeUnicidade;
}

public sealed record BeneficiarioRequestDados(string? NomeCompleto, string? Cpf, DateOnly? DataNascimento, Guid PlanoId);

public sealed record BeneficiarioAtualizacaoDados(string? NomeCompleto, DateOnly? DataNascimento, Guid PlanoId, StatusBeneficiario Status);