using Desafio.Api.Dominio;
using Desafio.Api.Infraestrutura;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Desafio.Api.Controllers;

[ApiController]
[Route("beneficiarios")]
[Produces("application/json")]
public class BeneficiariosController : ControllerBase
{
    private readonly AppDbContext _db;

    public BeneficiariosController(AppDbContext db)
    {
        _db = db;
    }

    [HttpPost]
    public async Task<IActionResult> Criar([FromBody] Beneficiario beneficiario)
    {
        if (beneficiario.Cpf.Length == 11)
        {

            var existe = _db.Beneficiarios.Any(b => b.Cpf == beneficiario.Cpf);

            if (!existe)
            {
                _db.Beneficiarios.Add(beneficiario);
                await _db.SaveChangesAsync();

                return Ok(beneficiario);
            }

            return BadRequest("CPF ja cadastrado");
        }

        return BadRequest("CPF invalido");
    }

    [HttpGet]
    public async Task<IActionResult> Listar()
    {
        var lista = await _db.Beneficiarios.ToListAsync();

        foreach (var b in lista)
        {
            b.Plano = await _db.Planos.FindAsync(b.PlanoId);
        }

        return Ok(lista);
    }
}
