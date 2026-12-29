// ============================================================
// testes/teste-api.js — Testes automatizados da API (v3)
//
// Como rodar:  node testes/teste-api.js
// O que faz: sobe o servidor de verdade numa porta de teste,
// com um banco temporário (nada toca o alunos.db do projeto),
// executa as verificações abaixo pela rede e derruba o
// servidor no fim. Sai com código 0 se tudo passar.
//
// Cobertura: fluxo do primeiro acesso (criação do
// administrador), a corrida do primeiro administrador, URL
// malformada sem derrubar o servidor, privacidade da lista
// pública, validações do servidor, força bruta no login,
// injeção de fórmula no CSV, SQL injection, persistência e
// permissões das rotas do administrador.
// ============================================================

const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");

const PORTA_DE_TESTE = 3459;
const ENDERECO_BASE = "http://127.0.0.1:" + PORTA_DE_TESTE;
const PASTA_DO_PROJETO = path.join(__dirname, "..");
const CAMINHO_DO_BANCO_DE_TESTE = path.join(os.tmpdir(), "cadastro-alunos-teste-" + process.pid + ".db");

let quantidadeDeTestes = 0;
let quantidadeDeFalhas = 0;

function verificar(nomeDoTeste, condicaoDoTeste) {
  quantidadeDeTestes += 1;
  if (condicaoDoTeste) {
    console.log("  ok — " + nomeDoTeste);
  } else {
    quantidadeDeFalhas += 1;
    console.log("  FALHOU — " + nomeDoTeste);
  }
}

function esperar(milissegundos) {
  return new Promise(function (resolver) { setTimeout(resolver, milissegundos); });
}

async function chamarApi(caminhoDaRota, opcoesDaChamada) {
  const resposta = await fetch(ENDERECO_BASE + caminhoDaRota, opcoesDaChamada);
  const textoDaResposta = await resposta.text();
  let corpoDaResposta = null;
  try { corpoDaResposta = JSON.parse(textoDaResposta); } catch (erro) { corpoDaResposta = textoDaResposta; }
  return { status: resposta.status, corpo: corpoDaResposta, cookie: resposta.headers.get("set-cookie") };
}

function opcoesPostJson(corpoDaRequisicao, cookieDaSessao) {
  const opcoes = {
    method: "POST",
    headers: { "Content-Type": "application/json" }
  };
  if (corpoDaRequisicao !== undefined) opcoes.body = typeof corpoDaRequisicao === "string" ? corpoDaRequisicao : JSON.stringify(corpoDaRequisicao);
  if (cookieDaSessao) opcoes.headers.Cookie = cookieDaSessao;
  return opcoes;
}

async function subirServidor() {
  const processoDoServidor = spawn("node", ["server.js"], {
    cwd: PASTA_DO_PROJETO,
    env: { ...process.env, PORT: String(PORTA_DE_TESTE), BANCO: CAMINHO_DO_BANCO_DE_TESTE },
    stdio: ["ignore", "ignore", "pipe"]
  });
  processoDoServidor.stderr.on("data", function () { });
  for (let tentativa = 0; tentativa < 40; tentativa++) {
    try {
      const resposta = await fetch(ENDERECO_BASE + "/api/sessao");
      if (resposta.ok) return processoDoServidor;
    } catch (erro) { /* servidor ainda subindo */ }
    await esperar(150);
  }
  throw new Error("O servidor de teste não subiu.");
}

async function main() {
  let processoDoServidor = await subirServidor();
  try {
    console.log("== Primeiro acesso e administrador ==");
    const sessaoInicial = await chamarApi("/api/sessao");
    verificar("sessão inicial pede para configurar o administrador", sessaoInicial.corpo.precisaConfigurarAdministrador === true && sessaoInicial.corpo.administrador === false);

    // URL malformada não pode derrubar o servidor (falha crítica da auditoria).
    let statusDaBarraDupla = 0;
    try {
      const respostaBarraDupla = await fetch(ENDERECO_BASE + "//");
      statusDaBarraDupla = respostaBarraDupla.status;
    } catch (erro) { statusDaBarraDupla = 0; }
    verificar("GET // responde 400 (sem derrubar o servidor)", statusDaBarraDupla === 400);
    const sessaoDepoisDaBarraDupla = await chamarApi("/api/sessao");
    verificar("servidor continua de pé depois do GET //", sessaoDepoisDaBarraDupla.status === 200);

    const loginSenhaPadrao = await chamarApi("/api/login", opcoesPostJson({ usuario: "admin", senha: "admin123" }));
    verificar("login com a antiga senha padrão é recusado (401)", loginSenhaPadrao.status === 401);

    const criacaoSenhaCurta = await chamarApi("/api/configurar-administrador", opcoesPostJson({ usuario: "dono", senha: "curta123" }));
    verificar("criar administrador com senha de 8 caracteres é recusado (400)", criacaoSenhaCurta.status === 400);

    // Corrida do primeiro administrador: o "invasor" abre a
    // requisição e segura o corpo; o dono cria o administrador;
    // quando o corpo do invasor chega, ele NÃO pode ganhar sessão.
    const corpoDoInvasor = JSON.stringify({ usuario: "invasor", senha: "senha-do-invasor-12" });
    const metadeDoCorpo = Math.floor(corpoDoInvasor.length / 2);
    let enviarRestoDoCorpo = null;
    const respostaDoInvasor = new Promise(function (resolver) {
      const requisicaoDoInvasor = http.request(ENDERECO_BASE + "/api/configurar-administrador", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(corpoDoInvasor) }
      }, function (respostaDaRequisicao) {
        let textoDaResposta = "";
        respostaDaRequisicao.on("data", function (pedaco) { textoDaResposta += pedaco; });
        respostaDaRequisicao.on("end", function () {
          resolver({ status: respostaDaRequisicao.statusCode, cookie: respostaDaRequisicao.headers["set-cookie"] || null });
        });
      });
      requisicaoDoInvasor.on("error", function () { resolver({ status: 0, cookie: null }); });
      requisicaoDoInvasor.write(corpoDoInvasor.slice(0, metadeDoCorpo));
      enviarRestoDoCorpo = function () { requisicaoDoInvasor.end(corpoDoInvasor.slice(metadeDoCorpo)); };
    });
    await esperar(300);
    const criacaoDoDono = await chamarApi("/api/configurar-administrador", opcoesPostJson({ usuario: "dono", senha: "senha-do-dono-123" }));
    verificar("dono cria o primeiro administrador (201)", criacaoDoDono.status === 201 && Boolean(criacaoDoDono.cookie));
    const cookieDoDono = (criacaoDoDono.cookie || "").split(";")[0];
    enviarRestoDoCorpo();
    const resultadoDoInvasor = await respostaDoInvasor;
    verificar("corrida: invasor recebe 409 e NENHUM cookie de sessão", resultadoDoInvasor.status === 409 && !resultadoDoInvasor.cookie);

    const segundaCriacao = await chamarApi("/api/configurar-administrador", opcoesPostJson({ usuario: "outro", senha: "outra-senha-1234" }));
    verificar("segunda criação de administrador é recusada (409)", segundaCriacao.status === 409);

    console.log("== Alunos: cadastro público e privacidade da lista ==");
    const alunoValido = {
      nome: "Ana Teste", email: "ana@teste.com", telefone: "11987654321",
      dataNascimento: "2003-03-15", curso: "Desenvolvimento de Sistemas",
      cursoOutro: "", turno: "Manhã", status: "Ativo", observacoes: "Aluno de teste"
    };
    const cadastroValido = await chamarApi("/api/alunos", opcoesPostJson(alunoValido));
    verificar("cadastro público de aluno válido (201)", cadastroValido.status === 201 && cadastroValido.corpo.id > 0);
    const idDoAlunoValido = cadastroValido.corpo.id;

    const listaPublica = await chamarApi("/api/alunos");
    const alunoNaListaPublica = (listaPublica.corpo || []).find(function (aluno) { return aluno.id === idDoAlunoValido; });
    verificar("lista pública mostra nome, curso, turno e status",
      Boolean(alunoNaListaPublica) && alunoNaListaPublica.nome === "Ana Teste" && alunoNaListaPublica.curso === "Desenvolvimento de Sistemas");
    verificar("lista pública NÃO expõe e-mail, telefone, nascimento nem observações",
      Boolean(alunoNaListaPublica) && !("email" in alunoNaListaPublica) && !("telefone" in alunoNaListaPublica)
      && !("dataNascimento" in alunoNaListaPublica) && !("observacoes" in alunoNaListaPublica));

    const alunoFormula = { ...alunoValido, nome: "=2+5", email: "formula@teste.com" };
    const cadastroFormula = await chamarApi("/api/alunos", opcoesPostJson(alunoFormula));
    verificar("cadastro de aluno com nome '=2+5' (para o teste do CSV)", cadastroFormula.status === 201);

    console.log("== Validações do servidor ==");
    const casosInvalidos = [
      ["e-mail inválido", { ...alunoValido, email: "ana-sem-arroba" }, 400],
      ["e-mail duplicado", { ...alunoValido, email: "ana@teste.com" }, 409],
      ["telefone com letras", { ...alunoValido, email: "b@teste.com", telefone: "11abc987654" }, 400],
      ["telefone com dígitos a menos", { ...alunoValido, email: "c@teste.com", telefone: "1198765" }, 400],
      ["data de nascimento no futuro", { ...alunoValido, email: "d@teste.com", dataNascimento: "2999-01-01" }, 400],
      ["data inexistente 31/02", { ...alunoValido, email: "e@teste.com", dataNascimento: "2026-02-31" }, 400],
      ["nome com mais de 120 caracteres", { ...alunoValido, email: "f@teste.com", nome: "A".repeat(121) }, 400],
      ["curso fora da lista", { ...alunoValido, email: "g@teste.com", curso: "Curso Inventado" }, 400]
    ];
    for (const [nomeDoCaso, dadosDoCaso, statusEsperado] of casosInvalidos) {
      const respostaDoCaso = await chamarApi("/api/alunos", opcoesPostJson(dadosDoCaso));
      verificar("validação: " + nomeDoCaso + " (" + statusEsperado + ")", respostaDoCaso.status === statusEsperado);
    }
    const corpoNulo = await chamarApi("/api/alunos", opcoesPostJson("null"));
    verificar("corpo JSON null é recusado (400)", corpoNulo.status === 400);
    const corpoLista = await chamarApi("/api/alunos", opcoesPostJson("[]"));
    verificar("corpo JSON em lista é recusado (400)", corpoLista.status === 400);
    const corpoQuebrado = await chamarApi("/api/alunos", opcoesPostJson("{json quebrado"));
    verificar("JSON inválido é recusado (400)", corpoQuebrado.status === 400);

    const nomeComInjecao = "Robert'); DROP TABLE alunos;--";
    const cadastroInjecao = await chamarApi("/api/alunos", opcoesPostJson({ ...alunoValido, nome: nomeComInjecao, email: "injecao@teste.com" }));
    verificar("nome com tentativa de SQL injection é guardado como texto (201)", cadastroInjecao.status === 201);
    const listaDepoisDaInjecao = await chamarApi("/api/alunos");
    verificar("tabela de alunos continua íntegra depois da injeção", listaDepoisDaInjecao.status === 200 && Array.isArray(listaDepoisDaInjecao.corpo) && listaDepoisDaInjecao.corpo.length >= 3);

    console.log("== Persistência (reinício do servidor) ==");
    processoDoServidor.kill("SIGKILL");
    await esperar(400);
    processoDoServidor = await subirServidor();
    const listaAposReinicio = await chamarApi("/api/alunos");
    verificar("alunos continuam no banco depois do reinício",
      listaAposReinicio.status === 200 && listaAposReinicio.corpo.some(function (aluno) { return aluno.id === idDoAlunoValido; }));
    const sessaoAposReinicio = await chamarApi("/api/sessao");
    verificar("administrador continua existindo depois do reinício", sessaoAposReinicio.corpo.precisaConfigurarAdministrador === false);

    console.log("== Rotas do administrador: permissões ==");
    const edicaoSemLogin = await fetch(ENDERECO_BASE + "/api/alunos/" + idDoAlunoValido, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(alunoValido)
    });
    verificar("editar sem login é recusado (401)", edicaoSemLogin.status === 401);
    const exclusaoSemLogin = await fetch(ENDERECO_BASE + "/api/alunos/" + idDoAlunoValido, { method: "DELETE" });
    verificar("excluir sem login é recusado (401)", exclusaoSemLogin.status === 401);
    const estatisticasSemLogin = await chamarApi("/api/estatisticas");
    verificar("estatísticas sem login são recusadas (401)", estatisticasSemLogin.status === 401);
    const csvSemLogin = await chamarApi("/api/exportar.csv");
    verificar("exportar CSV sem login é recusado (401)", csvSemLogin.status === 401);

    const loginSenhaErrada = await chamarApi("/api/login", opcoesPostJson({ usuario: "dono", senha: "senha-errada-123" }));
    verificar("login com senha errada é recusado (401)", loginSenhaErrada.status === 401);
    const loginCorreto = await chamarApi("/api/login", opcoesPostJson({ usuario: "dono", senha: "senha-do-dono-123" }));
    verificar("login com a senha do dono funciona (200)", loginCorreto.status === 200 && Boolean(loginCorreto.cookie));
    const cookieDoLogin = (loginCorreto.cookie || "").split(";")[0];

    const listaDoAdministrador = await chamarApi("/api/alunos", { headers: { Cookie: cookieDoLogin } });
    const alunoNaListaDoAdmin = (listaDoAdministrador.corpo || []).find(function (aluno) { return aluno.id === idDoAlunoValido; });
    verificar("lista do administrador inclui o e-mail do aluno",
      Boolean(alunoNaListaDoAdmin) && alunoNaListaDoAdmin.email === "ana@teste.com");

    const edicaoValida = await fetch(ENDERECO_BASE + "/api/alunos/" + idDoAlunoValido, {
      method: "PUT", headers: { "Content-Type": "application/json", Cookie: cookieDoLogin },
      body: JSON.stringify({ ...alunoValido, turno: "Noite" })
    });
    verificar("editar com login funciona (200)", edicaoValida.status === 200);

    const estatisticas = await chamarApi("/api/estatisticas", { headers: { Cookie: cookieDoLogin } });
    verificar("estatísticas com login funcionam (200)", estatisticas.status === 200 && estatisticas.corpo.total >= 3);

    const respostaCsv = await fetch(ENDERECO_BASE + "/api/exportar.csv", { headers: { Cookie: cookieDoLogin } });
    const bytesDoCsv = Buffer.from(await respostaCsv.arrayBuffer());
    verificar("CSV com login funciona (200)", respostaCsv.status === 200);
    verificar("CSV começa com BOM (abre certo no Excel)", bytesDoCsv[0] === 0xEF && bytesDoCsv[1] === 0xBB && bytesDoCsv[2] === 0xBF);
    verificar("CSV neutraliza nome que começa com '=' (anti-fórmula)", bytesDoCsv.toString("utf-8").includes("'=2+5"));

    const exclusaoValida = await fetch(ENDERECO_BASE + "/api/alunos/" + cadastroFormula.corpo.id, {
      method: "DELETE", headers: { Cookie: cookieDoLogin }
    });
    verificar("excluir com login funciona (200)", exclusaoValida.status === 200);
    const exclusaoInexistente = await fetch(ENDERECO_BASE + "/api/alunos/999999", {
      method: "DELETE", headers: { Cookie: cookieDoLogin }
    });
    verificar("excluir aluno inexistente devolve 404", exclusaoInexistente.status === 404);

    console.log("== Página e arquivos ==");
    const paginaInicial = await fetch(ENDERECO_BASE + "/");
    const textoDaPagina = await paginaInicial.text();
    verificar("página inicial é servida (200)", paginaInicial.status === 200 && textoDaPagina.includes("Cadastro de Alunos"));
    const tentativaDeSaida = await new Promise(function (resolver) {
      const requisicao = http.request(ENDERECO_BASE + "/../server.js", function (respostaDaRequisicao) {
        respostaDaRequisicao.resume();
        respostaDaRequisicao.on("end", function () { resolver(respostaDaRequisicao.statusCode); });
      });
      requisicao.on("error", function () { resolver(0); });
      requisicao.end();
    });
    verificar("tentativa de sair da pasta pública é recusada (403/404)", tentativaDeSaida === 403 || tentativaDeSaida === 404);

    console.log("== Hash da senha no banco ==");
    processoDoServidor.kill("SIGKILL");
    await esperar(400);
    const bancoDeTeste = new DatabaseSync(CAMINHO_DO_BANCO_DE_TESTE, { readOnly: true });
    const linhaDoAdministrador = bancoDeTeste.prepare("SELECT senha_hash FROM administradores WHERE usuario = ?").get("dono");
    bancoDeTeste.close();
    verificar("senha do administrador está como hash com sal (sem a senha dentro)",
      Boolean(linhaDoAdministrador) && linhaDoAdministrador.senha_hash.includes(":")
      && !linhaDoAdministrador.senha_hash.includes("senha-do-dono-123") && !linhaDoAdministrador.senha_hash.includes("admin123"));

    console.log("== Força bruta no login (por último: bloqueia a origem) ==");
    processoDoServidor = await subirServidor();
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      await chamarApi("/api/login", opcoesPostJson({ usuario: "dono", senha: "tentativa-errada-" + tentativa }));
    }
    const loginBloqueado = await chamarApi("/api/login", opcoesPostJson({ usuario: "dono", senha: "senha-do-dono-123" }));
    verificar("depois de 5 falhas, até a senha certa é bloqueada por um tempo (429)", loginBloqueado.status === 429);
  } finally {
    if (processoDoServidor) processoDoServidor.kill("SIGKILL");
    fs.rmSync(CAMINHO_DO_BANCO_DE_TESTE, { force: true });
    fs.rmSync(CAMINHO_DO_BANCO_DE_TESTE + "-wal", { force: true });
    fs.rmSync(CAMINHO_DO_BANCO_DE_TESTE + "-shm", { force: true });
  }

  console.log("\nResultado: " + (quantidadeDeTestes - quantidadeDeFalhas) + "/" + quantidadeDeTestes + " testes passaram.");
  process.exit(quantidadeDeFalhas === 0 ? 0 : 1);
}

main().catch(function (erroDaExecucao) {
  console.error("Erro ao executar os testes:", erroDaExecucao);
  process.exit(1);
});
