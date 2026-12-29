// ============================================================
// server.js — Servidor do Cadastro de Alunos v3.
//
// Um servidor HTTP feito só com módulos que já vêm no Node
// (http, fs, path, crypto) — nenhuma dependência externa.
// Ele faz duas coisas:
// 1. Entrega a página do projeto (pasta public/).
// 2. Expõe a API REST dos alunos, lendo e gravando no banco
//    de dados SQLite (banco.js).
//
// Rotas da API:
//   POST   /api/configurar-administrador
//                              primeiro acesso: o dono cria o
//                              administrador (não há senha padrão)
//   POST   /api/login          entra como administrador
//   POST   /api/logout         sai do modo administrador
//   GET    /api/sessao         diz se o administrador está logado
//                              e se falta configurar o primeiro
//                              administrador
//   GET    /api/alunos         lista os alunos
//   POST   /api/alunos         cadastra um aluno (visitante pode)
//   PUT    /api/alunos/:id     edita um aluno (só administrador)
//   DELETE /api/alunos/:id     exclui um aluno (só administrador)
//   GET    /api/estatisticas   estatísticas (só administrador)
//   GET    /api/exportar.csv   exporta a lista (só administrador)
//
// A sessão do administrador é um token aleatório guardado no
// servidor e enviado ao navegador num cookie httpOnly (o
// JavaScript da página não lê o token).
// ============================================================

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { abrirBancoDeDados, LISTA_DE_CURSOS } = require("./banco");

// Porta do servidor (pode ser trocada pela variável PORT).
const PORTA_DO_SERVIDOR = Number(process.env.PORT) || 3000;
// Caminho do arquivo do banco de dados (variável BANCO, para testes).
const CAMINHO_DO_BANCO = process.env.BANCO || path.join(__dirname, "alunos.db");
// Pasta com os arquivos da página.
const PASTA_PUBLICA = path.join(__dirname, "public");

// Acesso aos dados (alunos e administrador) no SQLite.
const acessoAoBanco = abrirBancoDeDados(CAMINHO_DO_BANCO);

// Sessões ativas do administrador: token -> data de expiração.
// Guardadas em memória: reiniciar o servidor desloga todos.
const sessoesDoAdministrador = new Map();
// Tempo de vida de uma sessão: 2 horas.
const DURACAO_DA_SESSAO_EM_MS = 2 * 60 * 60 * 1000;

// ============================================================
// PROTEÇÃO DO LOGIN CONTRA FORÇA BRUTA
// Falhas de login por endereço de origem (IP): depois de 5
// falhas em até 10 minutos, a origem fica bloqueada por 5
// minutos. Sem isso, um programa poderia testar senhas sem
// parar até acertar a do administrador.
// ============================================================
const tentativasDeLoginPorOrigem = new Map();
const LIMITE_DE_FALHAS_DE_LOGIN = 5;
const JANELA_DAS_FALHAS_DE_LOGIN_EM_MS = 10 * 60 * 1000;
const DURACAO_DO_BLOQUEIO_DE_LOGIN_EM_MS = 5 * 60 * 1000;

// Diz se a origem está temporariamente bloqueada no login.
function origemEstaBloqueadaNoLogin(origemDaRequisicao) {
  const registroDaOrigem = tentativasDeLoginPorOrigem.get(origemDaRequisicao);
  return Boolean(registroDaOrigem && registroDaOrigem.bloqueadoAte > Date.now());
}

// Anota uma falha de login da origem e bloqueia ao atingir o limite.
function registrarFalhaDeLogin(origemDaRequisicao) {
  const instanteAtual = Date.now();
  let registroDaOrigem = tentativasDeLoginPorOrigem.get(origemDaRequisicao);
  if (!registroDaOrigem || instanteAtual - registroDaOrigem.inicioDaJanela > JANELA_DAS_FALHAS_DE_LOGIN_EM_MS) {
    registroDaOrigem = { quantidadeDeFalhas: 0, inicioDaJanela: instanteAtual, bloqueadoAte: 0 };
  }
  registroDaOrigem.quantidadeDeFalhas += 1;
  if (registroDaOrigem.quantidadeDeFalhas >= LIMITE_DE_FALHAS_DE_LOGIN) {
    registroDaOrigem.bloqueadoAte = instanteAtual + DURACAO_DO_BLOQUEIO_DE_LOGIN_EM_MS;
  }
  tentativasDeLoginPorOrigem.set(origemDaRequisicao, registroDaOrigem);
}

// Zera as falhas da origem (login bem-sucedido).
function limparFalhasDeLogin(origemDaRequisicao) {
  tentativasDeLoginPorOrigem.delete(origemDaRequisicao);
}

// ============================================================
// SESSÃO DO ADMINISTRADOR
// ============================================================

// Cria uma sessão nova e devolve o token dela.
function criarSessaoDoAdministrador() {
  const tokenDaSessao = crypto.randomBytes(32).toString("hex");
  sessoesDoAdministrador.set(tokenDaSessao, Date.now() + DURACAO_DA_SESSAO_EM_MS);
  return tokenDaSessao;
}

// Lê o token de sessão do cookie da requisição.
function lerTokenDaSessao(requisicao) {
  const cabecalhoDeCookies = requisicao.headers.cookie || "";
  const parteDaSessao = cabecalhoDeCookies.split(";").map(function (parte) { return parte.trim(); })
    .find(function (parte) { return parte.startsWith("sessao="); });
  return parteDaSessao ? parteDaSessao.slice("sessao=".length) : "";
}

// Diz se a requisição traz uma sessão de administrador válida.
function requisicaoEhDoAdministrador(requisicao) {
  const tokenDaSessao = lerTokenDaSessao(requisicao);
  if (!tokenDaSessao) return false;
  const expiracaoDaSessao = sessoesDoAdministrador.get(tokenDaSessao);
  if (!expiracaoDaSessao) return false;
  if (Date.now() > expiracaoDaSessao) {
    sessoesDoAdministrador.delete(tokenDaSessao);
    return false;
  }
  return true;
}

// Encerra a sessão da requisição (logout).
function encerrarSessao(requisicao) {
  const tokenDaSessao = lerTokenDaSessao(requisicao);
  if (tokenDaSessao) sessoesDoAdministrador.delete(tokenDaSessao);
}

// ============================================================
// RESPOSTAS E LEITURA DO CORPO
// ============================================================

// Envia uma resposta JSON com o código de status informado.
function enviarRespostaJson(resposta, codigoDeStatus, objetoDaResposta) {
  resposta.writeHead(codigoDeStatus, { "Content-Type": "application/json; charset=utf-8" });
  resposta.end(JSON.stringify(objetoDaResposta));
}

// Lê o corpo JSON de uma requisição POST/PUT.
// Limite de 100 KB: corpo maior é recusado (413), sem cortar a
// conexão no meio. Os pedaços são juntados como Buffer e só
// convertidos em texto no fim — converter pedaço a pedaço
// pode partir um acento no meio e corromper o texto.
// O corpo precisa ser um objeto JSON: null, lista ou texto
// solto são recusados (400).
function lerCorpoJsonDaRequisicao(requisicao) {
  return new Promise(function (resolver, rejeitar) {
    const pedacosDoCorpo = [];
    let tamanhoTotalDoCorpo = 0;
    let corpoExcedeuOLimite = false;
    requisicao.on("data", function (pedacoDoCorpo) {
      tamanhoTotalDoCorpo += pedacoDoCorpo.length;
      if (tamanhoTotalDoCorpo > 100 * 1024) {
        corpoExcedeuOLimite = true;
        return;
      }
      pedacosDoCorpo.push(pedacoDoCorpo);
    });
    requisicao.on("end", function () {
      if (corpoExcedeuOLimite) {
        const erroDeTamanho = new Error("Corpo da requisição grande demais.");
        erroDeTamanho.codigoDeStatus = 413;
        return rejeitar(erroDeTamanho);
      }
      const textoDoCorpo = Buffer.concat(pedacosDoCorpo).toString("utf-8");
      if (!textoDoCorpo) return resolver({});
      let corpoConvertido;
      try {
        corpoConvertido = JSON.parse(textoDoCorpo);
      } catch (erroDeJson) {
        const erroDeCorpoInvalido = new Error("O corpo da requisição não é um JSON válido.");
        erroDeCorpoInvalido.codigoDeStatus = 400;
        return rejeitar(erroDeCorpoInvalido);
      }
      if (corpoConvertido === null || typeof corpoConvertido !== "object" || Array.isArray(corpoConvertido)) {
        const erroDeFormato = new Error("O corpo da requisição deve ser um objeto JSON.");
        erroDeFormato.codigoDeStatus = 400;
        return rejeitar(erroDeFormato);
      }
      resolver(corpoConvertido);
    });
    requisicao.on("error", rejeitar);
  });
}

// ============================================================
// VALIDAÇÃO DOS DADOS DO ALUNO (no servidor)
// A mesma validação do formulário, repetida aqui porque o
// servidor nunca confia só no que o navegador conferiu.
// Devolve "" quando está tudo certo, ou o texto do erro.
// ============================================================
function validarDadosDoAluno(dadosDoAluno, idParaIgnorarNoEmail) {
  if (!dadosDoAluno.nome || dadosDoAluno.nome.length < 2) {
    return "Digite o nome completo do aluno (mínimo 2 caracteres).";
  }
  if (dadosDoAluno.nome.length > 120) {
    return "O nome pode ter até 120 caracteres.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dadosDoAluno.email || "") || dadosDoAluno.email.length > 254) {
    return "Digite um e-mail válido.";
  }
  if (acessoAoBanco.emailJaEstaEmUso(dadosDoAluno.email, idParaIgnorarNoEmail)) {
    return "Este e-mail já está cadastrado para outro aluno.";
  }
  if (!LISTA_DE_CURSOS.includes(dadosDoAluno.curso) && dadosDoAluno.curso !== "Outro") {
    return "Escolha um curso da lista.";
  }
  if (dadosDoAluno.curso === "Outro" && !dadosDoAluno.cursoOutro) {
    return "Digite o nome do curso no campo 'Qual curso?'.";
  }
  if ((dadosDoAluno.cursoOutro || "").length > 80) {
    return "O nome do curso pode ter até 80 caracteres.";
  }
  if (!["Manhã", "Tarde", "Noite"].includes(dadosDoAluno.turno)) {
    return "Escolha um turno da lista.";
  }
  if (!["Ativo", "Inativo"].includes(dadosDoAluno.status)) {
    return "Escolha um status da lista.";
  }
  if (dadosDoAluno.telefone) {
    // Telefone só aceita números e os sinais de formatação comuns;
    // letra no meio reprova (antes as letras eram ignoradas).
    if (!/^[\d\s()+-]+$/.test(dadosDoAluno.telefone)) {
      return "Digite um telefone válido com DDD (10 ou 11 números).";
    }
    const somenteDigitosDoTelefone = dadosDoAluno.telefone.replace(/\D/g, "");
    if (somenteDigitosDoTelefone.length !== 10 && somenteDigitosDoTelefone.length !== 11) {
      return "Digite um telefone válido com DDD (10 ou 11 números).";
    }
  }
  if (dadosDoAluno.dataNascimento) {
    // Validação estrita da data: formato AAAA-MM-DD e existência
    // real no calendário. Converter direto com new Date aceitaria
    // 31/02 virando 3 de março — aqui dia, mês e ano são
    // conferidos de volta depois da conversão.
    const partesDaData = dadosDoAluno.dataNascimento.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!partesDaData) {
      return "Digite uma data de nascimento válida.";
    }
    const anoDoNascimento = Number(partesDaData[1]);
    const mesDoNascimento = Number(partesDaData[2]);
    const diaDoNascimento = Number(partesDaData[3]);
    const dataDeNascimento = new Date(anoDoNascimento, mesDoNascimento - 1, diaDoNascimento);
    if (dataDeNascimento.getFullYear() !== anoDoNascimento
      || dataDeNascimento.getMonth() !== mesDoNascimento - 1
      || dataDeNascimento.getDate() !== diaDoNascimento) {
      return "Essa data não existe no calendário. Confira o dia e o mês.";
    }
    if (anoDoNascimento < 1900) {
      return "Digite uma data de nascimento válida.";
    }
    const dataDeHoje = new Date();
    dataDeHoje.setHours(0, 0, 0, 0);
    if (dataDeNascimento > dataDeHoje) {
      return "A data de nascimento não pode ser no futuro.";
    }
  }
  if ((dadosDoAluno.observacoes || "").length > 200) {
    return "As observações podem ter até 200 caracteres.";
  }
  return "";
}

// Normaliza os dados recebidos: textos sem espaços nas pontas
// e campos opcionais como "" quando não vierem.
function normalizarDadosDoAluno(corpoDaRequisicao) {
  const textoLimpo = function (valor) { return typeof valor === "string" ? valor.trim() : ""; };
  return {
    nome: textoLimpo(corpoDaRequisicao.nome),
    email: textoLimpo(corpoDaRequisicao.email),
    telefone: textoLimpo(corpoDaRequisicao.telefone),
    dataNascimento: textoLimpo(corpoDaRequisicao.dataNascimento),
    curso: textoLimpo(corpoDaRequisicao.curso),
    cursoOutro: textoLimpo(corpoDaRequisicao.cursoOutro),
    turno: textoLimpo(corpoDaRequisicao.turno) || "Manhã",
    status: textoLimpo(corpoDaRequisicao.status) || "Ativo",
    observacoes: textoLimpo(corpoDaRequisicao.observacoes)
  };
}

// ============================================================
// EXPORTAÇÃO CSV (mesmo formato da v2: BOM + separador ";")
// ============================================================

// Protege um campo do CSV: neutraliza início de fórmula e
// coloca entre aspas quando necessário.
// Um campo que começa com =, +, - ou @ pode ser interpretado
// como FÓRMULA pelo Excel (injeção de fórmula em CSV): um nome
// malicioso cadastrado por um visitante executaria no
// computador do administrador ao abrir a planilha. Prefixar
// uma aspa simples faz a planilha tratar o campo como texto.
function escaparCampoDoCsv(textoDoCampo) {
  let texto = String(textoDoCampo || "");
  if (/^\s*[=+\-@\t\r]/.test(texto)) {
    texto = "'" + texto;
  }
  if (/[";\n\r]/.test(texto)) {
    return '"' + texto.replace(/"/g, '""') + '"';
  }
  return texto;
}

// Monta o conteúdo CSV de uma lista de alunos.
function gerarConteudoCsv(listaDeAlunos) {
  const cabecalhoDoCsv = ["Nome", "E-mail", "Telefone", "Data de nascimento", "Curso", "Turno", "Status", "Observações"];
  const linhasDoCsv = [cabecalhoDoCsv.join(";")];
  listaDeAlunos.forEach(function (alunoDaLista) {
    const textoDoCurso = alunoDaLista.curso === "Outro"
      ? (alunoDaLista.cursoOutro ? "Outro: " + alunoDaLista.cursoOutro : "Outro")
      : alunoDaLista.curso;
    const camposDoAluno = [
      alunoDaLista.nome, alunoDaLista.email, alunoDaLista.telefone,
      alunoDaLista.dataNascimento, textoDoCurso, alunoDaLista.turno,
      alunoDaLista.status, alunoDaLista.observacoes
    ].map(escaparCampoDoCsv);
    linhasDoCsv.push(camposDoAluno.join(";"));
  });
  return "\uFEFF" + linhasDoCsv.join("\n");
}

// ============================================================
// ARQUIVOS ESTÁTICOS (a página em si)
// ============================================================

const TIPOS_DE_CONTEUDO = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8"
};

// Entrega um arquivo da pasta public/, sem sair dela.
// A conferência usa path.relative: conferir só o começo do
// texto do caminho (startsWith) aceitaria uma pasta vizinha
// com o mesmo prefixo; o caminho relativo que começa com
// ".." é que prova a tentativa de sair da pasta pública.
function servirArquivoEstatico(resposta, caminhoSolicitado) {
  const nomeDoArquivo = caminhoSolicitado === "/" ? "index.html" : caminhoSolicitado.replace(/^\//, "");
  const caminhoCompleto = path.join(PASTA_PUBLICA, nomeDoArquivo);
  const caminhoRelativoAPastaPublica = path.relative(PASTA_PUBLICA, caminhoCompleto);
  if (caminhoRelativoAPastaPublica.startsWith("..") || path.isAbsolute(caminhoRelativoAPastaPublica)) {
    return enviarRespostaJson(resposta, 403, { erro: "Acesso negado." });
  }
  fs.readFile(caminhoCompleto, function (erroDeLeitura, conteudoDoArquivo) {
    if (erroDeLeitura) {
      return enviarRespostaJson(resposta, 404, { erro: "Arquivo não encontrado." });
    }
    const tipoDeConteudo = TIPOS_DE_CONTEUDO[path.extname(caminhoCompleto)] || "application/octet-stream";
    resposta.writeHead(200, { "Content-Type": tipoDeConteudo });
    resposta.end(conteudoDoArquivo);
  });
}

// ============================================================
// ROTAS DA API
// ============================================================

async function tratarRequisicaoDaApi(requisicao, resposta, caminhoSolicitado) {
  const metodoDaRequisicao = requisicao.method;

  // --- Primeiro acesso: criar o administrador ---
  // Não existe usuário nem senha padrão neste sistema. Enquanto
  // não houver administrador, esta rota permite ao dono criar o
  // primeiro, com usuário e senha escolhidos por ele. Depois
  // que um administrador existe, a rota é recusada (409).
  if (caminhoSolicitado === "/api/configurar-administrador" && metodoDaRequisicao === "POST") {
    if (acessoAoBanco.existeAdministrador()) {
      return enviarRespostaJson(resposta, 409, { erro: "O administrador já foi configurado. Use o login." });
    }
    const corpoDaRequisicao = await lerCorpoJsonDaRequisicao(requisicao);
    const usuario = typeof corpoDaRequisicao.usuario === "string" ? corpoDaRequisicao.usuario.trim() : "";
    const senha = typeof corpoDaRequisicao.senha === "string" ? corpoDaRequisicao.senha : "";
    if (usuario.length < 3 || usuario.length > 40) {
      return enviarRespostaJson(resposta, 400, { erro: "Escolha um usuário com 3 a 40 caracteres." });
    }
    if (senha.length < 12 || senha.length > 128) {
      return enviarRespostaJson(resposta, 400, { erro: "Escolha uma senha com 12 a 128 caracteres." });
    }
    // A criação é conferida DE NOVO aqui, depois da leitura do
    // corpo: se outra requisição criou o administrador enquanto
    // esta esperava o corpo chegar, criarPrimeiroAdministrador
    // devolve false e esta requisição é recusada (409), SEM
    // ganhar sessão. Ignorar esse retorno entregaria acesso de
    // administrador a quem nem sabe a senha (falha encontrada
    // na auditoria da equipe e reproduzida em teste).
    const administradorFoiCriado = acessoAoBanco.criarPrimeiroAdministrador(usuario, senha);
    if (!administradorFoiCriado) {
      return enviarRespostaJson(resposta, 409, { erro: "O administrador já foi configurado. Use o login." });
    }
    const tokenDaSessao = criarSessaoDoAdministrador();
    resposta.writeHead(201, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": "sessao=" + tokenDaSessao + "; HttpOnly; SameSite=Strict; Path=/"
    });
    return resposta.end(JSON.stringify({ ok: true }));
  }

  // --- Login do administrador ---
  if (caminhoSolicitado === "/api/login" && metodoDaRequisicao === "POST") {
    const origemDaRequisicao = requisicao.socket.remoteAddress || "origem-desconhecida";
    if (origemEstaBloqueadaNoLogin(origemDaRequisicao)) {
      return enviarRespostaJson(resposta, 429, { erro: "Muitas tentativas de login. Aguarde alguns minutos e tente de novo." });
    }
    const corpoDaRequisicao = await lerCorpoJsonDaRequisicao(requisicao);
    const usuario = typeof corpoDaRequisicao.usuario === "string" ? corpoDaRequisicao.usuario.trim() : "";
    const senha = typeof corpoDaRequisicao.senha === "string" ? corpoDaRequisicao.senha : "";
    if (!acessoAoBanco.verificarCredenciaisDoAdministrador(usuario, senha)) {
      registrarFalhaDeLogin(origemDaRequisicao);
      return enviarRespostaJson(resposta, 401, { erro: "Usuário ou senha incorretos." });
    }
    limparFalhasDeLogin(origemDaRequisicao);
    const tokenDaSessao = criarSessaoDoAdministrador();
    resposta.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": "sessao=" + tokenDaSessao + "; HttpOnly; SameSite=Strict; Path=/"
    });
    return resposta.end(JSON.stringify({ ok: true }));
  }

  // --- Logout do administrador ---
  if (caminhoSolicitado === "/api/logout" && metodoDaRequisicao === "POST") {
    encerrarSessao(requisicao);
    resposta.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Set-Cookie": "sessao=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"
    });
    return resposta.end(JSON.stringify({ ok: true }));
  }

  // --- Estado da sessão ---
  if (caminhoSolicitado === "/api/sessao" && metodoDaRequisicao === "GET") {
    return enviarRespostaJson(resposta, 200, {
      administrador: requisicaoEhDoAdministrador(requisicao),
      precisaConfigurarAdministrador: !acessoAoBanco.existeAdministrador()
    });
  }

  // --- Listar alunos ---
  // Visitante vê só os dados de exibição (nome, curso, turno e
  // status). E-mail, telefone, data de nascimento e observações
  // são dados pessoais: só o administrador logado recebe a
  // lista completa (mesma regra da demonstração do projeto).
  if (caminhoSolicitado === "/api/alunos" && metodoDaRequisicao === "GET") {
    const listaCompletaDeAlunos = acessoAoBanco.listarAlunos();
    if (requisicaoEhDoAdministrador(requisicao)) {
      return enviarRespostaJson(resposta, 200, listaCompletaDeAlunos);
    }
    const listaPublicaDeAlunos = listaCompletaDeAlunos.map(function (alunoDaLista) {
      return {
        id: alunoDaLista.id,
        nome: alunoDaLista.nome,
        curso: alunoDaLista.curso,
        cursoOutro: alunoDaLista.cursoOutro,
        turno: alunoDaLista.turno,
        status: alunoDaLista.status
      };
    });
    return enviarRespostaJson(resposta, 200, listaPublicaDeAlunos);
  }

  // --- Cadastrar aluno (público) ---
  if (caminhoSolicitado === "/api/alunos" && metodoDaRequisicao === "POST") {
    const dadosDoAluno = normalizarDadosDoAluno(await lerCorpoJsonDaRequisicao(requisicao));
    const textoDoErro = validarDadosDoAluno(dadosDoAluno, null);
    if (textoDoErro === "Este e-mail já está cadastrado para outro aluno.") {
      return enviarRespostaJson(resposta, 409, { erro: textoDoErro });
    }
    if (textoDoErro) {
      return enviarRespostaJson(resposta, 400, { erro: textoDoErro });
    }
    return enviarRespostaJson(resposta, 201, acessoAoBanco.criarAluno(dadosDoAluno));
  }

  // --- Estatísticas (só administrador) ---
  if (caminhoSolicitado === "/api/estatisticas" && metodoDaRequisicao === "GET") {
    if (!requisicaoEhDoAdministrador(requisicao)) {
      return enviarRespostaJson(resposta, 401, { erro: "Entre no modo administrador para ver as estatísticas." });
    }
    return enviarRespostaJson(resposta, 200, acessoAoBanco.obterEstatisticas());
  }

  // --- Exportar CSV (só administrador) ---
  if (caminhoSolicitado === "/api/exportar.csv" && metodoDaRequisicao === "GET") {
    if (!requisicaoEhDoAdministrador(requisicao)) {
      return enviarRespostaJson(resposta, 401, { erro: "Entre no modo administrador para exportar a lista." });
    }
    resposta.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"alunos.csv\""
    });
    return resposta.end(gerarConteudoCsv(acessoAoBanco.listarAlunos()));
  }

  // --- Editar ou excluir aluno: /api/alunos/:id (só administrador) ---
  const correspondenciaAlunoPorId = caminhoSolicitado.match(/^\/api\/alunos\/(\d+)$/);
  if (correspondenciaAlunoPorId && (metodoDaRequisicao === "PUT" || metodoDaRequisicao === "DELETE")) {
    if (!requisicaoEhDoAdministrador(requisicao)) {
      return enviarRespostaJson(resposta, 401, { erro: "Entre no modo administrador para alterar alunos." });
    }
    const idDoAluno = Number(correspondenciaAlunoPorId[1]);

    if (metodoDaRequisicao === "DELETE") {
      if (!acessoAoBanco.excluirAluno(idDoAluno)) {
        return enviarRespostaJson(resposta, 404, { erro: "Aluno não encontrado." });
      }
      return enviarRespostaJson(resposta, 200, { ok: true });
    }

    const dadosDoAluno = normalizarDadosDoAluno(await lerCorpoJsonDaRequisicao(requisicao));
    const textoDoErro = validarDadosDoAluno(dadosDoAluno, idDoAluno);
    if (textoDoErro === "Este e-mail já está cadastrado para outro aluno.") {
      return enviarRespostaJson(resposta, 409, { erro: textoDoErro });
    }
    if (textoDoErro) {
      return enviarRespostaJson(resposta, 400, { erro: textoDoErro });
    }
    if (!acessoAoBanco.atualizarAluno(idDoAluno, dadosDoAluno)) {
      return enviarRespostaJson(resposta, 404, { erro: "Aluno não encontrado." });
    }
    return enviarRespostaJson(resposta, 200, acessoAoBanco.buscarAlunoPorId(idDoAluno));
  }

  return enviarRespostaJson(resposta, 404, { erro: "Rota não encontrada." });
}

// ============================================================
// SERVIDOR
// ============================================================

const servidorHttp = http.createServer(function (requisicao, resposta) {
  // A leitura do caminho fica dentro de um try: uma URL
  // malformada (ex.: "//") fazia new URL lançar o erro fora de
  // qualquer proteção e DERRUBAVA o servidor inteiro — uma
  // visita só desligava o sistema (falha crítica encontrada na
  // auditoria da equipe e reproduzida em teste). Agora ela
  // recebe 400 e o servidor continua de pé.
  let caminhoSolicitado;
  try {
    caminhoSolicitado = new URL(requisicao.url, "http://localhost").pathname;
  } catch (erroDeUrlInvalida) {
    return enviarRespostaJson(resposta, 400, { erro: "Requisição inválida." });
  }
  if (caminhoSolicitado.startsWith("/api/")) {
    tratarRequisicaoDaApi(requisicao, resposta, caminhoSolicitado).catch(function (erroInesperado) {
      // Erro esperado e controlado (JSON inválido, corpo grande)
      // carrega o próprio status e pode mostrar a sua mensagem.
      if (erroInesperado && erroInesperado.codigoDeStatus) {
        return enviarRespostaJson(resposta, erroInesperado.codigoDeStatus, { erro: erroInesperado.message });
      }
      // Erro interno de verdade: o detalhe técnico fica no
      // terminal do servidor; o visitante recebe uma mensagem
      // genérica, sem expor o funcionamento interno.
      console.error("Erro inesperado ao tratar a requisição:", erroInesperado);
      if (!resposta.headersSent) {
        enviarRespostaJson(resposta, 500, { erro: "Não foi possível processar a solicitação." });
      }
    });
  } else {
    servirArquivoEstatico(resposta, caminhoSolicitado);
  }
});

// Só sobe o servidor quando este arquivo é executado direto
// (nos testes, quem importa controla quando ele escuta).
// O servidor escuta SOMENTE neste computador (127.0.0.1): sem
// o endereço, o Node aceitaria conexões de outros aparelhos
// da rede local, e qualquer um deles poderia tentar o login
// ou criar o primeiro administrador antes do dono.
if (require.main === module) {
  servidorHttp.listen(PORTA_DO_SERVIDOR, "127.0.0.1", function () {
    console.log("Cadastro de Alunos v3 rodando em http://localhost:" + PORTA_DO_SERVIDOR);
  });
}

module.exports = { servidorHttp };
