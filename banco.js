// ============================================================
// banco.js — Camada de banco de dados (SQLite) do projeto
// Cadastro de Alunos v3.
//
// Responsabilidades deste arquivo:
// - Abrir o arquivo do banco (alunos.db) usando o SQLite que
//   já vem dentro do Node (módulo node:sqlite), sem nenhuma
//   dependência externa.
// - Criar as tabelas "alunos" e "administradores", se ainda
//   não existirem.
// - NÃO criar nenhum administrador padrão: não existe usuário
//   nem senha padrão neste projeto. O primeiro administrador
//   é criado pelo próprio dono, no primeiro acesso, com a
//   senha guardada como HASH com sal (scrypt), nunca em texto
//   puro.
// - Oferecer as funções de consulta e alteração dos alunos.
//   Todas as consultas usam parâmetros preparados (prepared
//   statements): os valores nunca são colados no texto do
//   SQL, o que protege contra SQL injection.
// ============================================================

const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");

// Cursos aceitos pelo cadastro (os mesmos da interface).
const LISTA_DE_CURSOS = [
  "Desenvolvimento de Sistemas",
  "Informática para Internet",
  "Redes de Computadores",
  "Administração",
  "Logística",
  "Eletrotécnica",
  "Mecânica",
  "Enfermagem"
];

// ============================================================
// Função: gerarHashDaSenha
// O que faz: gera o hash de uma senha usando scrypt com um
// sal aleatório por senha. Devolve "sal:hash" em hexadecimal.
// Recebe: senhaEmTextoPuro — a senha digitada.
// Devolve: a string "sal:hash" para guardar no banco.
// ============================================================
function gerarHashDaSenha(senhaEmTextoPuro) {
  const salAleatorio = crypto.randomBytes(16).toString("hex");
  const hashDaSenha = crypto.scryptSync(senhaEmTextoPuro, salAleatorio, 64).toString("hex");
  return salAleatorio + ":" + hashDaSenha;
}

// ============================================================
// Função: conferirSenhaComHash
// O que faz: confere uma senha digitada contra o "sal:hash"
// guardado, comparando em tempo constante (timingSafeEqual)
// para não vazar informação pelo tempo de resposta.
// Recebe: senhaDigitada e hashGuardado ("sal:hash").
// Devolve: true se a senha confere; false se não.
// ============================================================
function conferirSenhaComHash(senhaDigitada, hashGuardado) {
  const partesDoHash = String(hashGuardado || "").split(":");
  if (partesDoHash.length !== 2) return false;
  const salGuardado = partesDoHash[0];
  const hashEsperado = Buffer.from(partesDoHash[1], "hex");
  const hashDaSenhaDigitada = crypto.scryptSync(senhaDigitada, salGuardado, 64);
  return hashEsperado.length === hashDaSenhaDigitada.length
    && crypto.timingSafeEqual(hashEsperado, hashDaSenhaDigitada);
}

// ============================================================
// Função: abrirBancoDeDados
// O que faz: abre (criando, se preciso) o arquivo do banco e
// cria as tabelas. Nenhum administrador é criado aqui: o
// primeiro administrador nasce no primeiro acesso, pela
// função criarPrimeiroAdministrador.
// Recebe: caminhoDoArquivoDoBanco — onde fica o .db.
// Devolve: um objeto com as funções de acesso aos dados.
// ============================================================
function abrirBancoDeDados(caminhoDoArquivoDoBanco) {
  const bancoDeDados = new DatabaseSync(caminhoDoArquivoDoBanco);

  // Tabela de alunos: uma linha por aluno cadastrado.
  bancoDeDados.exec(`
    CREATE TABLE IF NOT EXISTS alunos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      telefone TEXT NOT NULL DEFAULT '',
      data_nascimento TEXT NOT NULL DEFAULT '',
      curso TEXT NOT NULL,
      curso_outro TEXT NOT NULL DEFAULT '',
      turno TEXT NOT NULL DEFAULT 'Manhã',
      status TEXT NOT NULL DEFAULT 'Ativo',
      observacoes TEXT NOT NULL DEFAULT ''
    )
  `);

  // Tabela de administradores: usuário e hash da senha.
  bancoDeDados.exec(`
    CREATE TABLE IF NOT EXISTS administradores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario TEXT NOT NULL UNIQUE,
      senha_hash TEXT NOT NULL
    )
  `);

  // NENHUM administrador é criado na abertura do banco.
  // Sem usuário nem senha padrão: quem cria o primeiro
  // administrador é o dono do sistema, no primeiro acesso
  // (ver criarPrimeiroAdministrador, mais abaixo).

  // Consultas preparadas, reutilizadas pelas funções abaixo.
  const consultaListarAlunos = bancoDeDados.prepare(
    "SELECT * FROM alunos ORDER BY nome COLLATE NOCASE ASC"
  );
  const consultaAlunoPorId = bancoDeDados.prepare(
    "SELECT * FROM alunos WHERE id = ?"
  );
  const consultaAlunoPorEmail = bancoDeDados.prepare(
    "SELECT * FROM alunos WHERE lower(email) = lower(?)"
  );
  const inserirAluno = bancoDeDados.prepare(`
    INSERT INTO alunos (nome, email, telefone, data_nascimento, curso, curso_outro, turno, status, observacoes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const atualizarAluno = bancoDeDados.prepare(`
    UPDATE alunos
    SET nome = ?, email = ?, telefone = ?, data_nascimento = ?, curso = ?, curso_outro = ?, turno = ?, status = ?, observacoes = ?
    WHERE id = ?
  `);
  const excluirAluno = bancoDeDados.prepare(
    "DELETE FROM alunos WHERE id = ?"
  );
  const consultaHashDoAdministrador = bancoDeDados.prepare(
    "SELECT senha_hash FROM administradores WHERE usuario = ?"
  );
  const consultaQuantidadeDeAdministradores = bancoDeDados.prepare(
    "SELECT COUNT(*) AS quantidade FROM administradores"
  );
  const inserirAdministrador = bancoDeDados.prepare(
    "INSERT INTO administradores (usuario, senha_hash) VALUES (?, ?)"
  );
  const consultaTotais = bancoDeDados.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN status = 'Ativo' THEN 1 ELSE 0 END) AS ativos,
           SUM(CASE WHEN status = 'Inativo' THEN 1 ELSE 0 END) AS inativos
    FROM alunos
  `);
  const consultaAlunosPorCurso = bancoDeDados.prepare(
    "SELECT curso, COUNT(*) AS quantidade FROM alunos GROUP BY curso ORDER BY curso ASC"
  );

  // Converte uma linha do banco para o formato usado pela API
  // (nomes de campos em camelCase, como o front-end espera).
  function converterLinhaParaAluno(linhaDoBanco) {
    if (!linhaDoBanco) return null;
    return {
      id: linhaDoBanco.id,
      nome: linhaDoBanco.nome,
      email: linhaDoBanco.email,
      telefone: linhaDoBanco.telefone,
      dataNascimento: linhaDoBanco.data_nascimento,
      curso: linhaDoBanco.curso,
      cursoOutro: linhaDoBanco.curso_outro,
      turno: linhaDoBanco.turno,
      status: linhaDoBanco.status,
      observacoes: linhaDoBanco.observacoes
    };
  }

  return {
    // Lista todos os alunos, em ordem alfabética de nome.
    listarAlunos() {
      return consultaListarAlunos.all().map(converterLinhaParaAluno);
    },

    // Busca um aluno pelo id; devolve null se não existir.
    buscarAlunoPorId(idDoAluno) {
      return converterLinhaParaAluno(consultaAlunoPorId.get(idDoAluno));
    },

    // Verifica se um e-mail já está em uso por outro aluno.
    emailJaEstaEmUso(emailDoAluno, idParaIgnorar) {
      const alunoComEsseEmail = consultaAlunoPorEmail.get(emailDoAluno);
      return Boolean(alunoComEsseEmail) && alunoComEsseEmail.id !== idParaIgnorar;
    },

    // Insere um aluno novo e devolve o aluno já com o id gerado.
    criarAluno(dadosDoAluno) {
      const resultadoDaInsercao = inserirAluno.run(
        dadosDoAluno.nome, dadosDoAluno.email, dadosDoAluno.telefone,
        dadosDoAluno.dataNascimento, dadosDoAluno.curso, dadosDoAluno.cursoOutro,
        dadosDoAluno.turno, dadosDoAluno.status, dadosDoAluno.observacoes
      );
      return this.buscarAlunoPorId(Number(resultadoDaInsercao.lastInsertRowid));
    },

    // Atualiza os dados de um aluno existente.
    // Devolve true se alguma linha foi alterada.
    atualizarAluno(idDoAluno, dadosDoAluno) {
      const resultadoDaAtualizacao = atualizarAluno.run(
        dadosDoAluno.nome, dadosDoAluno.email, dadosDoAluno.telefone,
        dadosDoAluno.dataNascimento, dadosDoAluno.curso, dadosDoAluno.cursoOutro,
        dadosDoAluno.turno, dadosDoAluno.status, dadosDoAluno.observacoes,
        idDoAluno
      );
      return resultadoDaAtualizacao.changes > 0;
    },

    // Exclui um aluno. Devolve true se alguma linha foi excluída.
    excluirAluno(idDoAluno) {
      return excluirAluno.run(idDoAluno).changes > 0;
    },

    // Diz se já existe algum administrador criado no sistema.
    existeAdministrador() {
      return consultaQuantidadeDeAdministradores.get().quantidade > 0;
    },

    // Cria o PRIMEIRO administrador do sistema, com o usuário
    // e a senha escolhidos pelo dono no primeiro acesso. A
    // senha é guardada só como hash com sal. Se já existir um
    // administrador, não cria outro e devolve false.
    criarPrimeiroAdministrador(usuario, senha) {
      if (this.existeAdministrador()) return false;
      inserirAdministrador.run(usuario, gerarHashDaSenha(senha));
      return true;
    },

    // Confere usuário e senha do administrador contra o hash.
    verificarCredenciaisDoAdministrador(usuario, senha) {
      const linhaDoAdministrador = consultaHashDoAdministrador.get(usuario);
      if (!linhaDoAdministrador) return false;
      return conferirSenhaComHash(senha, linhaDoAdministrador.senha_hash);
    },

    // Totais para o painel de estatísticas do administrador.
    obterEstatisticas() {
      const totais = consultaTotais.get();
      return {
        total: totais.total || 0,
        ativos: totais.ativos || 0,
        inativos: totais.inativos || 0,
        porCurso: consultaAlunosPorCurso.all().map(function (linhaDoBanco) {
          return { curso: linhaDoBanco.curso, quantidade: linhaDoBanco.quantidade };
        })
      };
    }
  };
}

module.exports = { abrirBancoDeDados, LISTA_DE_CURSOS };
