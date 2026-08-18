# Entrega — pedrolds19

## 1. Resumo

Implementei o módulo de Beneficiários por completo, tanto na API quanto na interface web,
seguindo o padrão já estabelecido pelo módulo de Planos.

**Backend (.NET):**
- Corrigi os defeitos existentes em `POST /beneficiarios` e `GET /beneficiarios`.
- Implementei os endpoints que faltavam: `GET /beneficiarios/{id}`, `PUT /beneficiarios/{id}` e
  `DELETE /beneficiarios/{id}`.
- Implementei paginação e filtros combináveis (`status`, `plano_id`) na listagem.
- Reescrevi a entidade `Beneficiario`, que estava anêmica (sem validação, sem encapsulamento,
  sem suporte a exclusão lógica), seguindo o padrão de `Plano.cs`.
- Adicionei validação completa de CPF (dígitos verificadores e sequências repetidas),
  validação de nome e data de nascimento.
- Resolvi a concorrência de criação de CPF duplicado com constraint única no banco.
- Escrevi 41 testes automatizados cobrindo os cenários de sucesso, validação, conflito e
  casos de borda. dotnet test passa 100% (suíte original + os novos testes), sem nenhum teste vermelho.

**Frontend (Angular):**
- Implementei a listagem de Beneficiários com filtros combináveis, paginação, e resolução do
  nome do plano (não exibe `plano_id` cru).
- Implementei o formulário de cadastro e edição, isolado em um componente próprio
  (`BeneficiarioFormulario`).
- Tratamento de erro em tela para todos os cenários da API (400, 409, 422), com mensagens
  legíveis.
- Confirmação antes de excluir um beneficiário.
- Estados de carregamento e lista vazia tratados.

**O que ficou de fora:** nada do escopo pedido na SPEC.md ficou de fora. Não implementei
funcionalidades além do pedido (ex: máscara de CPF em tempo real no campo, edição em lote),
por decisão consciente de manter o escopo fiel ao solicitado.

## 2. Decisões

**Concorrência de CPF.** A unicidade de CPF é garantida em dois níveis: uma checagem otimista
antes do insert (`GarantirCpfDisponivelAsync`, em `BeneficiarioServico.cs`), que responde rápido
no caso comum, e uma constraint única no banco (`HasIndex(b => b.Cpf).IsUnique()`, em
`AppDbContext.cs`), que é a garantia real contra requisições simultâneas. A violação da
constraint é capturada como `DbUpdateException` com `PostgresException.SqlState == "23505"` e
traduzida para `409`, no mesmo padrão que `PlanoServico` já usava para nome e código ANS.

**Entidade `Beneficiario` estava anêmica.** O código original tinha todas as propriedades com
setter público, sem nenhuma validação e sem campo `ExcluidoEm`, permitindo que qualquer camada
setasse `status`, `id` ou `data_cadastro` livremente, violando o requisito da spec de que esses
campos são responsabilidade exclusiva do servidor. Reescrevi seguindo o padrão de `Plano.cs`:
construtor privado, construção via `DefinirDadosCadastrais` com validação centralizada, e
métodos específicos (`AtualizarDadosCadastrais`, `AlterarStatus`, `Excluir`) para cada operação
permitida.

**Beneficiário INATIVO e o "registro congelado".** A spec diz que dados cadastrais de um
INATIVO não podem ser alterados, mas a mudança de status continua permitida. Decidi que a
checagem de "congelado" só bloqueia quando os dados realmente diferem dos atuais — isso permite
reenviar um PUT idêntico (ex: só trocando o status) sem ser barrado à toa. Também decidi **não**
permitir reativar e editar dados cadastrais no mesmo PUT: se o beneficiário está INATIVO e o
PUT tenta mudar `nome_completo`/`data_nascimento`/`plano_id` (mesmo enviando `status: ATIVO`
junto), a operação é recusada com `409`. Um beneficiário precisa ser reativado primeiro (PUT só
com status), e só então seus dados voltam a ser editáveis numa chamada seguinte. Optei pelo
caminho mais restritivo porque a spec não define esse cenário combinado explicitamente, e evita
ambiguidade sobre se uma edição "aproveitou" a reativação para escapar da regra de congelamento.

**Ordenação padrão da listagem.** A spec deixa em aberto de propósito. Escolhi ordenar por
`DataCadastro` seguido de `Id` como desempate, garantindo estabilidade entre páginas (nomes
podem empatar entre pessoas diferentes; `DataCadastro` + `Id` nunca empata).

**Bug corrigido — N+1 na listagem original.** O código de `GET /beneficiarios` original
resolvia o plano de cada beneficiário com `_db.Planos.FindAsync(b.PlanoId)` dentro de um loop.
O comentário no código afirmava que isso mantinha "uma única ida ao banco" graças ao cache do
`FindAsync`, mas isso só é verdade quando o mesmo `PlanoId` já foi buscado antes na mesma
instância do contexto — com beneficiários de planos diferentes (o caso normal), cada `PlanoId`
novo dispara uma query extra. Isso violava o requisito da spec de que "a quantidade de consultas
ao banco não pode crescer com a quantidade de itens da página". Corrigi usando
`Include(b => b.Plano)`, resolvendo tudo em uma única query com join.

**Bug corrigido — filtro `plano_id` silenciosamente ignorado.** O parâmetro do Controller era
`[FromQuery] Guid? planoId`, mas a query string da API usa `plano_id` (snake_case). O model
binding de query string do ASP.NET Core não aplica a mesma conversão de nomenclatura que o
`JsonNamingPolicy.SnakeCaseLower` aplica ao corpo JSON — ele casa por correspondência exata de
nome. Resultado: o filtro de plano nunca era aplicado, e uma consulta filtrando por um plano
específico retornava beneficiários de todos os planos, silenciosamente. Corrigi anotando o
parâmetro com `[FromQuery(Name = "plano_id")]`.

**Bug corrigido — validação de data de nascimento comparava com UTC, não com a data civil
local.** A validação original comparava `dataNascimento >= DateOnly.FromDateTime(DateTime.UtcNow)`.
Como o servidor roda em UTC e o público-alvo do sistema está no fuso de Brasília (UTC-3), isso
causava uma janela de até 3 horas por dia (entre meia-noite e 3h da manhã em UTC) em que "hoje"
segundo o servidor já era o dia seguinte ao "hoje" civil no Brasil — permitindo cadastrar uma
data de nascimento que, para qualquer usuário no Brasil, ainda era o dia atual. Corrigi fixando
o fuso horário explicitamente com `TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo")`,
convertendo o instante UTC para a data civil de Brasília antes de comparar. Como a imagem base
`aspnet:10.0` não inclui dados de fuso horário (`tzdata`) por padrão, também precisei adicionar
`RUN apt-get install -y tzdata` no Dockerfile — sem isso, a conversão de fuso lançaria exceção
dentro do container.

**Bug corrigido — `takeUntilDestroyed()` sem `DestroyRef` explícito (frontend).** O componente
`PlanosLista` original (parte do código de referência) chamava `takeUntilDestroyed()` sem
argumento dentro do método `carregar()`. Isso funciona apenas quando `carregar()` é chamado
durante a construção do componente (contexto de injeção válido), mas lança `NG0203` quando
chamado depois, por exemplo a partir de um clique no botão "Recarregar". Apliquei o mesmo
padrão de correção (capturar `DestroyRef` via `inject()` como campo da classe, passá-lo
explicitamente a cada `takeUntilDestroyed(this.destroyRef)`) tanto em `PlanosLista` quanto em
`BeneficiarioFormulario`/`BeneficiariosLista`.

**Separação do formulário em componente próprio.** Optei por isolar o formulário de
cadastro/edição em `BeneficiarioFormulario`, comunicando-se com `BeneficiariosLista` via
`input()`/`output()` (Angular Signals), em vez de manter tudo em um único componente. A spec
não exige nenhuma estrutura específica ("gerenciamento de estado... fica a seu critério"), e
essa separação deixou cada componente com responsabilidade única e mais fácil de explicar.

## 3. Uso de IA

**Nível de uso:** intenso. Usei o Claude (Anthropic), via chat conversacional, do início ao
fim do desafio — leitura do código de referência, diagnóstico de defeitos, decisões de
arquitetura, escrita de código, testes, debug de ambiente (Docker, WSL2, virtualização de BIOS)
e montagem da entrega.

**Ferramentas:** Claude (Anthropic), chat conversacional. Nenhuma outra ferramenta de IA foi
usada.

**Os prompts que mais influenciaram o resultado:**

1. Pedir para a IA ler o módulo de Planos (`Plano.cs`, `PlanoServico.cs`,
   `PlanosController.cs`) antes de sugerir qualquer código para Beneficiários. Isso garantiu
   que a estrutura nova seguisse fielmente o padrão do projeto (construtor privado, validação
   centralizada, exceções customizadas, `IgnoreQueryFilters` para checagem de unicidade), em
   vez de uma abordagem genérica.
2. Perguntar se a checagem de "beneficiário inativo congelado" deveria bloquear uma tentativa
   de reativar e editar dados cadastrais no mesmo PUT. A IA apresentou os dois caminhos
   possíveis com os trade-offs de cada um; decidi pelo mais restritivo (reativar primeiro,
   editar depois), documentado na seção de Decisões.
3. Colar o resultado do `dotnet test` mostrando a divergência de paginação (`Expected: 20,
   Actual: 10`). A IA apontou que a `SPEC.md` definia 10 como default, não 20; conferi
   pessoalmente no documento antes de decidir ajustar o teste, em vez de aceitar de imediato.

**O que fiz com IA:** toda a implementação de código (entidade, serviço, controller,
contratos, migrations, testes automatizados, componentes Angular) foi escrita com apoio direto
da IA, sempre depois de eu mostrar o código de referência do projeto para que o padrão fosse
seguido fielmente — nunca aplicado sem eu revisar e testar antes de seguir para o próximo passo.

**O que fiz sem IA:** toda a validação manual de cada regra de negócio no Swagger e na
interface web antes de considerar algo pronto; a decisão final de cada ponto ambíguo da spec
(a IA apresentava as opções com trade-offs, a escolha era sempre minha); a investigação de
problemas de ambiente (virtualização na BIOS, WSL2, cache de build do Angular, nomes de
arquivo com erro de digitação), resolvidos testando e colando o resultado de cada tentativa; e
a percepção do bug de fuso horário — notei que consegui cadastrar uma data de nascimento igual
ao dia atual antes de qualquer IA ter apontado isso, e levei essa observação para investigação.

**O que ainda não explicaria linha a linha:** a implementação interna do `Testcontainers`
(usado em `ApiFixture.cs`, que já vinha pronto no projeto) — entendo o contrato que ele
oferece (sobe um Postgres descartável, compartilhado pela suíte, resetado entre testes por
`LimparAsync`), mas não escrevi essa infraestrutura nem dominaria seus detalhes internos se
perguntado.

## 4. Perguntas de compreensão

### Concorrência

Se duas requisições simultâneas tentarem criar beneficiários com o mesmo CPF, no máximo uma
recebe `201` e a outra recebe `409`. A unicidade é garantida em duas camadas, em
`BeneficiarioServico.cs`: primeiro, `GarantirCpfDisponivelAsync` faz uma checagem otimista
consultando se já existe um beneficiário com aquele CPF (ignorando o filtro de exclusão lógica,
já que CPF de excluído continua ocupado). Essa checagem sozinha **não** resolve concorrência,
porque duas requisições podem passar por ela antes de qualquer uma commitar. A garantia real
está no índice único `HasIndex(b => b.Cpf).IsUnique()`, definido em `AppDbContext.cs` — o
próprio PostgreSQL rejeita atomicamente a segunda inserção, não importa a ordem de chegada.
O método `SalvarAsync` captura essa violação (`DbUpdateException` com
`PostgresException.SqlState == "23505"`) e a traduz em `ConflitoException`, que o
`TratamentoDeErroMiddleware` converte em `409`.

### Um defeito que corrigi

O `GET /beneficiarios` original resolvia o nome do plano de cada beneficiário dentro de um
loop, chamando `_db.Planos.FindAsync(b.PlanoId)` para cada item da lista. O comentário do
código afirmava que isso mantinha "uma única ida ao banco" graças ao cache interno do
`FindAsync`, mas essa afirmação só é verdadeira quando o mesmo `PlanoId` já foi consultado
antes, na mesma instância do `DbContext`. Numa listagem real, com beneficiários de planos
diferentes, cada `PlanoId` novo dispara uma consulta adicional ao banco — ou seja, o número de
queries cresce linearmente com o tamanho da página, exatamente o que a spec proíbe
explicitamente ("a quantidade de consultas ao banco não pode crescer com a quantidade de itens
da página"). Em produção, numa listagem de 50 beneficiários vinculados a planos variados, isso
significaria até 50 consultas extras por requisição de listagem — um problema real de
performance sob carga. Corrigi trocando por `Include(b => b.Plano)` na query principal, que
resolve tudo com um único `JOIN`.

### O trecho mais complexo

O trecho mais complexo foi a correção da validação de data de nascimento considerando fuso
horário, em `Beneficiario.cs`:

```csharp
private static readonly TimeZoneInfo FusoBrasilia =
    TimeZoneInfo.FindSystemTimeZoneById("America/Sao_Paulo");

private static DateOnly HojeNoBrasil() =>
    DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, FusoBrasilia));
```

A primeira linha carrega, uma única vez (campo estático), a definição do fuso horário de
Brasília a partir do identificador IANA `"America/Sao_Paulo"`. A segunda pega o instante atual
em UTC (`DateTime.UtcNow`), converte esse instante para o horário local de Brasília usando
`ConvertTimeFromUtc`, e descarta a parte de hora, mantendo só a data civil (`DateOnly`). Isso
é necessário porque comparar `data_nascimento` (um conceito de calendário civil) diretamente
contra `DateTime.UtcNow` causa um deslocamento de até um dia: entre meia-noite e 3h da manhã em
UTC, o servidor já considera "hoje" o dia seguinte ao dia civil que ainda está em curso no
Brasil. Descobri esse bug testando manualmente: consegui cadastrar um beneficiário com a data
de nascimento igual ao dia corrente, porque o servidor (rodando em UTC) já tinha virado o dia
seguinte no momento do teste. A correção também exigiu adicionar `tzdata` ao Dockerfile da API,
porque a imagem base `aspnet:10.0` não inclui dados de fuso horário — sem isso,
`FindSystemTimeZoneById` lançaria exceção dentro do container, mesmo funcionando localmente no
Windows.
