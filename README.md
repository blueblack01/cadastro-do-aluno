# Cadastro de Alunos — v3 (com banco de dados)

Aplicação web completa (front-end + back-end) para cadastrar, listar, buscar, filtrar, editar e excluir alunos, com estatísticas, exportação em CSV e login de administrador de verdade. Os dados ficam guardados num **banco de dados SQLite**, no servidor — não mais no navegador.

Esta é a evolução da v2 (que guardava tudo no `localStorage` do navegador, com uma "senha" apenas demonstrativa no front-end). A v3 mantém a mesma interface e as mesmas regras, mas com servidor, banco de dados e autenticação real.

## Tecnologias

- **Node.js** (servidor HTTP feito com os módulos que já vêm no Node — nenhuma dependência externa, nem `npm install` é necessário)
- **SQLite** pelo módulo `node:sqlite`, que já vem no Node 22+
- **HTML, CSS e JavaScript puro** no front-end
- Senha do administrador com **hash scrypt + sal** (`node:crypto`), sessão em **cookie httpOnly** e consultas SQL com **parâmetros preparados** (proteção contra SQL injection)

## Como rodar

Pré-requisito: Node.js **22.13 ou mais novo** (é a partir dessa versão que o módulo `node:sqlite` funciona sem flag experimental; o projeto foi desenvolvido e testado no Node 24).

```bash
node server.js
```

Depois abra no navegador: **http://localhost:3000**

Na primeira execução, o servidor cria o arquivo `alunos.db` com as tabelas. **Não existe usuário nem senha padrão**: no primeiro acesso, a própria página pede para você criar o administrador, com o usuário e a senha que você escolher. A senha é guardada no banco somente como hash com sal. Não publique o `alunos.db`.

## Estrutura dos arquivos

- `server.js`: servidor HTTP, rotas da API REST, sessões do administrador, validação no servidor e exportação CSV.
- `banco.js`: camada de banco de dados — abre o SQLite, cria as tabelas `alunos` e `administradores`, faz o hash das senhas e concentra todas as consultas (sempre com parâmetros preparados).
- `public/index.html`: estrutura da página (login, estatísticas, formulário, busca, filtros e tabela).
- `public/style.css`: estilos da página e adaptação para telas pequenas.
- `public/script.js`: front-end — conversa com o servidor pela API (`fetch`), desenha a tabela, aplica busca/filtros/ordenação e controla o que o visitante e o administrador veem.
- `testes/teste-api.js`: testes automatizados da API (ver a seção Testes).
- `alunos.db`: o banco de dados SQLite (criado ao rodar; está no `.gitignore`, não deve ser versionado).

## API REST

| Método | Rota | Quem pode | O que faz |
| --- | --- | --- | --- |
| POST | `/api/configurar-administrador` | primeiro acesso | Cria o primeiro administrador (só enquanto não existe nenhum) |
| POST | `/api/login` | público | Entra como administrador (cria a sessão) |
| POST | `/api/logout` | administrador | Encerra a sessão |
| GET | `/api/sessao` | público | Diz se o administrador está logado e se falta configurar o primeiro administrador |
| GET | `/api/alunos` | público / administrador | Lista os alunos: o visitante vê nome, curso, turno e status; a lista completa (com e-mail, telefone, nascimento e observações) é só do administrador logado |
| POST | `/api/alunos` | público | Cadastra um aluno |
| PUT | `/api/alunos/:id` | administrador | Edita um aluno |
| DELETE | `/api/alunos/:id` | administrador | Exclui um aluno |
| GET | `/api/estatisticas` | administrador | Total, ativos, inativos e alunos por curso |
| GET | `/api/exportar.csv` | administrador | Baixa a lista em CSV (formato do Excel em português) |

A validação dos dados acontece **no servidor** (nome, e-mail válido e único, curso da lista, telefone com DDD, data de nascimento válida e não futura, observações até 200 caracteres) — o servidor não confia só na conferência do navegador.

## Segurança — o que foi feito e os limites

Feito: nenhum usuário ou senha padrão (o administrador é criado no primeiro acesso, pelo dono, com senha de 12 a 128 caracteres); senha guardada como hash com sal (nunca em texto puro); comparação de senha em tempo constante; sessão com token aleatório em cookie `httpOnly` e `SameSite=Strict`; consultas com parâmetros preparados; validação no servidor (inclui data de nascimento conferida no calendário — 31/02 é recusado — e limites de tamanho por campo); corpo das requisições com limite de tamanho; **o servidor escuta somente neste computador (`127.0.0.1`)**, não aceita conexões de outros aparelhos da rede; **limite de tentativas de login** (5 falhas bloqueiam a origem por 5 minutos, contra força bruta); a **lista pública de alunos não expõe dados pessoais** (e-mail, telefone, nascimento e observações só aparecem para o administrador logado); exportação CSV protegida contra injeção de fórmula (campos que começam com `=`, `+`, `-` ou `@` são neutralizados); erros internos não vazam detalhes técnicos para o visitante.

Este projeto passou por uma auditoria de segurança da equipe (revisão de código por várias IAs + testes de reprodução) antes da publicação, e as correções encontradas entraram no código e nos testes.

Limites conhecidos (escopo de estudo): as sessões ficam em memória (reiniciar o servidor desloga todo mundo); não há HTTPS nem cadastro de novos administradores pela interface; o banco é um arquivo SQLite local, pensado para um servidor só; o cadastro de aluno é público por desenho (é um formulário de inscrição) — para uso com dados reais, o ideal é protegê-lo também. Próximos passos naturais: troca de senha pela interface, sessões persistidas e deploy com HTTPS.

## Testes

```bash
node testes/teste-api.js
```

A suíte sobe o servidor numa porta de teste com um banco temporário (não toca no `alunos.db` do projeto) e faz **45 verificações** pela rede: primeiro acesso e criação do administrador, a corrida do primeiro administrador (uma requisição que segura o corpo não pode ganhar sessão depois que o dono se cadastra), URL malformada sem derrubar o servidor, privacidade da lista pública, validações, força bruta no login, injeção de fórmula no CSV, SQL injection, persistência após reinício e permissões das rotas do administrador.

## Melhorias futuras

O projeto está em evolução. As próximas melhorias planejadas são:

- Cabeçalhos de segurança HTTP (`X-Content-Type-Options`, `Content-Security-Policy`, `Referrer-Policy`);
- Troca de senha do administrador pela interface;
- Validação do cabeçalho `Origin` nas rotas que alteram dados (reforço contra CSRF);
- Hash de senha com a versão assíncrona do `scrypt` (hoje a versão síncrona pausa o servidor por alguns milissegundos a cada login);
- Índice único de e-mail sem diferenciar maiúsculas de minúsculas;
- Limpeza periódica das sessões expiradas;
- Deploy com HTTPS (o cookie de sessão ganharia o atributo `Secure`).

Sugestões são bem-vindas: abra uma issue usando o modelo de sugestão de melhoria. Para contribuir com código, leia o [CONTRIBUTING.md](CONTRIBUTING.md).

## Decisões técnicas e aprendizados

Problemas reais que apareceram no desenvolvimento, como foram resolvidos e o que ficou de lição:

- **Uma URL derrubava o servidor.** A leitura do caminho da requisição ficava fora de qualquer proteção: um endereço malformado (`//`) lançava um erro que encerrava o processo. Hoje a leitura é protegida, responde 400 e o servidor continua no ar — com teste de regressão permanente.
- **A corrida do primeiro administrador.** A rota de criação do administrador conferia "ainda não existe administrador" antes de ler o corpo da requisição; quem segurasse o envio até o dono se cadastrar recebia uma sessão de administrador sem saber a senha, porque o resultado da criação não era conferido. Hoje a criação é verificada depois da leitura do corpo e a segunda tentativa recebe 409, sem sessão — também com teste de regressão.
- **Dados pessoais na lista pública.** A primeira versão da API entregava e-mail, telefone e nascimento de todos os alunos a qualquer visitante. A lista pública passou a trazer só nome, curso, turno e status; os dados completos são só do administrador logado.
- **CSV que vira fórmula.** Um nome começando com `=` seria interpretado como fórmula pelo Excel do administrador (injeção de fórmula). A exportação neutraliza esses inícios.
- **Data que não existe.** Converter a data direto com `new Date` aceitava 31/02 (virava 3 de março). A validação passou a conferir dia, mês e ano de volta: data inexistente é recusada.
- **Testes que tentam quebrar.** A primeira bateria só confirmava o caminho feliz e deixou os dois primeiros problemas passarem. A suíte atual inclui os ataques e os casos malformados que a auditoria encontrou — cada falha corrigida virou um teste, para não voltar sem ser percebida.

## Contribuindo

Quer sugerir ou implementar uma melhoria? Leia o [CONTRIBUTING.md](CONTRIBUTING.md). Nenhum código entra na branch principal sem revisão e sem os testes passando.

## Nota

Projeto de estudo desenvolvido com desenvolvimento assistido por IA (vibe coding): direção, revisão e testes do autor; código gerado com apoio de IA e revisado linha a linha.

## Licença

MIT — veja o arquivo [LICENSE](LICENSE).
