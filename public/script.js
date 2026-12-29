// Cadastro de Alunos — v3 (front-end)
// Esta página conversa com o servidor pela API REST (/api/...).
// Os dados NÃO ficam mais no navegador: quem guarda é o banco
// de dados SQLite, no servidor (ver banco.js e server.js).

// ============================================================
// 1. CONSTANTES E ESTADO DA PÁGINA
// ============================================================

// Cursos que aparecem na lista de seleção do formulário.
// Além destes, o usuário pode escolher "Outro" e digitar o nome.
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

// Lista de alunos carregada do servidor (GET /api/alunos).
let listaDeAlunos = [];
// true quando o administrador está logado (sessão no servidor).
let administradorEstaLogado = false;
// true enquanto o sistema ainda não tem administrador: é o
// primeiro acesso, e a página mostra a criação do administrador
// em vez do login. Não existe senha padrão neste sistema.
let sistemaPrecisaConfigurarAdministrador = false;

// ============================================================
// 2. ELEMENTOS DA PÁGINA
// ============================================================

// Formulário de cadastro e de edição do aluno.
const formularioDeCadastroDoAluno = document.getElementById("formulario-aluno");
// Campo oculto que guarda o id do aluno em edição (vazio = novo cadastro).
const campoDeIdDoAlunoEmEdicao = document.getElementById("id-aluno");
// Campo onde o usuário digita o nome completo do aluno.
const campoDeNomeDoAluno = document.getElementById("nome");
// Campo onde o usuário digita o e-mail do aluno.
const campoDeEmailDoAluno = document.getElementById("email");
// Campo onde o usuário digita o telefone do aluno (opcional).
const campoDeTelefoneDoAluno = document.getElementById("telefone");
// Campo onde o usuário informa a data de nascimento do aluno (opcional).
const campoDeDataDeNascimentoDoAluno = document.getElementById("data-nascimento");
// Lista de seleção onde o usuário escolhe o curso do aluno.
const campoDeCursoDoAluno = document.getElementById("curso");
// Grupo do campo de texto do curso "Outro" (aparece só nesse caso).
const grupoDoCampoDeCursoOutro = document.getElementById("grupo-curso-outro");
// Campo de texto onde o usuário digita o nome do curso "Outro".
const campoDeCursoOutroDoAluno = document.getElementById("curso-outro");
// Lista de seleção onde o usuário escolhe o turno do aluno.
const campoDeTurnoDoAluno = document.getElementById("turno");
// Lista de seleção onde o usuário escolhe o status do aluno.
const campoDeStatusDoAluno = document.getElementById("status");
// Campo de texto das observações sobre o aluno (opcional).
const campoDeObservacoesDoAluno = document.getElementById("observacoes");
// Botão que salva um aluno novo ou as alterações de um aluno existente.
const botaoDeSalvarAluno = document.getElementById("botao-salvar");
// Botão que limpa o formulário e a mensagem.
const botaoDeLimparFormulario = document.getElementById("botao-cancelar");
// Campo onde o usuário digita o nome para buscar na lista.
const campoDeBuscaPorNome = document.getElementById("busca");
// Lista de seleção que filtra a tabela por curso.
const campoDeFiltroPorCurso = document.getElementById("filtro-curso");
// Lista de seleção que filtra a tabela por status.
const campoDeFiltroPorStatus = document.getElementById("filtro-status");
// Lista de seleção que ordena a tabela por nome (A–Z ou Z–A).
const campoDeOrdenacaoPorNome = document.getElementById("ordenacao");
// Corpo da tabela onde as linhas dos alunos são criadas.
const corpoDaTabelaDeAlunos = document.getElementById("lista-alunos");
// Texto exibido quando a lista está vazia ou nenhum aluno combina com os filtros.
const textoDeListaVazia = document.getElementById("lista-vazia");
// Área onde as mensagens de confirmação ou de erro aparecem na tela.
const elementoDeMensagemNaTela = document.getElementById("mensagem");
// Área de primeiro acesso: criação do primeiro administrador.
const areaDeConfigurarAdministrador = document.getElementById("area-configurar-administrador");
// Campo onde o dono digita o usuário do primeiro administrador.
const campoDeUsuarioDoNovoAdministrador = document.getElementById("usuario-novo-administrador");
// Campo onde o dono escolhe a senha do primeiro administrador.
const campoDeSenhaDoNovoAdministrador = document.getElementById("senha-novo-administrador");
// Campo onde o dono repete a senha escolhida, para conferir.
const campoDeConfirmacaoDaSenhaDoAdministrador = document.getElementById("confirmacao-senha-administrador");
// Botão que cria o primeiro administrador.
const botaoDeCriarAdministrador = document.getElementById("botao-criar-administrador");
// Campo onde o administrador digita o usuário.
const campoDeUsuarioDoAdministrador = document.getElementById("usuario-administrador");
// Campo onde o administrador digita a senha.
const campoDeSenhaDoAdministrador = document.getElementById("senha-administrador");
// Botão que entra no modo administrador.
const botaoDeEntrarComoAdministrador = document.getElementById("botao-entrar-administrador");
// Botão que sai do modo administrador.
const botaoDeSairDoModoAdministrador = document.getElementById("botao-sair-administrador");
// Área com o formulário de entrada do administrador.
const areaDeLoginDoAdministrador = document.getElementById("area-login-administrador");
// Área mostrada quando o administrador já entrou.
const areaDeAdministradorLogado = document.getElementById("area-administrador-logado");
// Painel de estatísticas (visível só no modo administrador).
const painelDeEstatisticas = document.getElementById("painel-estatisticas");
// Número total de alunos nas estatísticas.
const elementoDeEstatisticaTotal = document.getElementById("estatistica-total");
// Número de alunos ativos nas estatísticas.
const elementoDeEstatisticaAtivos = document.getElementById("estatistica-ativos");
// Número de alunos inativos nas estatísticas.
const elementoDeEstatisticaInativos = document.getElementById("estatistica-inativos");
// Lista de alunos por curso nas estatísticas.
const elementoDeEstatisticaPorCurso = document.getElementById("estatistica-por-curso");
// Link que exporta a lista em CSV (só no modo administrador).
const botaoDeExportarCsv = document.getElementById("botao-exportar-csv");

// ============================================================
// 3. COMUNICAÇÃO COM O SERVIDOR (API)
// ============================================================

// ============================================================
// Função: chamarApiDoServidor
// O que faz: faz uma chamada à API do servidor e devolve a
// resposta já convertida de JSON. Se o servidor responder com
// erro, lança um Error com a mensagem que ele enviou.
// Recebe: enderecoDaRota — ex.: "/api/alunos";
// opcoesDaChamada — método e corpo, quando houver.
// Devolve: a resposta da API (objeto ou lista).
// ============================================================
async function chamarApiDoServidor(enderecoDaRota, opcoesDaChamada) {
  const respostaDoServidor = await fetch(enderecoDaRota, opcoesDaChamada);
  const dadosDaResposta = await respostaDoServidor.json().catch(function () { return {}; });
  if (!respostaDoServidor.ok) {
    const erroDaResposta = new Error(dadosDaResposta.erro || "O servidor não respondeu como esperado.");
    // O código de status vai junto no erro: quem chamou decide
    // o que fazer (ex.: 401 = a sessão caiu, ressincronizar).
    erroDaResposta.codigoDeStatus = respostaDoServidor.status;
    throw erroDaResposta;
  }
  return dadosDaResposta;
}

// ============================================================
// Função: carregarAlunosDoServidor
// O que faz: busca a lista atual de alunos no servidor e
// redesenha a tabela.
// Recebe: nada.
// Devolve: nada.
// ============================================================
async function carregarAlunosDoServidor() {
  listaDeAlunos = await chamarApiDoServidor("/api/alunos");
  exibirAlunosNaTabela();
}

// ============================================================
// Função: verificarSessaoDoAdministrador
// O que faz: pergunta ao servidor se o administrador está
// logado e ajusta a página (áreas visíveis e botões).
// Recebe: nada.
// Devolve: nada.
// ============================================================
async function verificarSessaoDoAdministrador() {
  const estadoDaSessao = await chamarApiDoServidor("/api/sessao");
  administradorEstaLogado = Boolean(estadoDaSessao.administrador);
  sistemaPrecisaConfigurarAdministrador = Boolean(estadoDaSessao.precisaConfigurarAdministrador);
  atualizarAreaDoAdministrador();
  if (administradorEstaLogado) {
    await carregarEstatisticasDoServidor();
  }
}

// ============================================================
// Função: carregarEstatisticasDoServidor
// O que faz: busca as estatísticas no servidor (rota só do
// administrador) e mostra no painel.
// Recebe: nada.
// Devolve: nada.
// ============================================================
async function carregarEstatisticasDoServidor() {
  const estatisticas = await chamarApiDoServidor("/api/estatisticas");
  elementoDeEstatisticaTotal.textContent = String(estatisticas.total);
  elementoDeEstatisticaAtivos.textContent = String(estatisticas.ativos);
  elementoDeEstatisticaInativos.textContent = String(estatisticas.inativos);
  elementoDeEstatisticaPorCurso.innerHTML = "";
  estatisticas.porCurso.forEach(function (itemPorCurso) {
    const itemDaLista = document.createElement("li");
    const nomeDoCurso = itemPorCurso.curso === "Outro" ? "Outro" : itemPorCurso.curso;
    itemDaLista.textContent = nomeDoCurso + ": " + itemPorCurso.quantidade;
    elementoDeEstatisticaPorCurso.appendChild(itemDaLista);
  });
}

// ============================================================
// 4. ADMINISTRADOR (login de verdade, no servidor)
// ============================================================

// ============================================================
// Função: atualizarAreaDoAdministrador
// O que faz: mostra ou esconde, conforme o login, a área de
// entrada, o painel de estatísticas, o link de exportar CSV
// e redesenha a tabela (botões Editar/Excluir são do admin).
// Recebe: nada.
// Devolve: nada.
// ============================================================
function atualizarAreaDoAdministrador() {
  // Primeiro acesso (sem administrador): mostra a criação do
  // administrador e esconde o login. Com administrador criado:
  // mostra o login (ou a área de logado, se houver sessão).
  areaDeConfigurarAdministrador.hidden = !sistemaPrecisaConfigurarAdministrador;
  areaDeLoginDoAdministrador.hidden = administradorEstaLogado || sistemaPrecisaConfigurarAdministrador;
  areaDeAdministradorLogado.hidden = !administradorEstaLogado;
  painelDeEstatisticas.hidden = !administradorEstaLogado;
  botaoDeExportarCsv.hidden = !administradorEstaLogado;
  exibirAlunosNaTabela();
}

// ============================================================
// Função: criarPrimeiroAdministrador
// O que faz: no primeiro acesso, envia o usuário e a senha
// escolhidos pelo dono ao servidor (POST
// /api/configurar-administrador). O servidor guarda a senha
// como hash e já abre a sessão. Se já existir administrador,
// o servidor recusa e a mensagem de erro aparece na tela.
// Recebe: nada (lê os campos da área de primeiro acesso).
// Devolve: nada.
// ============================================================
async function criarPrimeiroAdministrador() {
  const usuarioEscolhido = campoDeUsuarioDoNovoAdministrador.value.trim();
  const senhaEscolhida = campoDeSenhaDoNovoAdministrador.value;
  if (usuarioEscolhido.length < 3) {
    exibirMensagemNaTela("Escolha um usuário com pelo menos 3 caracteres.");
    return;
  }
  if (senhaEscolhida.length < 12) {
    exibirMensagemNaTela("Escolha uma senha com pelo menos 12 caracteres.");
    return;
  }
  if (senhaEscolhida !== campoDeConfirmacaoDaSenhaDoAdministrador.value) {
    exibirMensagemNaTela("A senha e a repetição da senha não são iguais.");
    return;
  }
  try {
    await chamarApiDoServidor("/api/configurar-administrador", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: usuarioEscolhido, senha: senhaEscolhida })
    });
    campoDeSenhaDoNovoAdministrador.value = "";
    campoDeConfirmacaoDaSenhaDoAdministrador.value = "";
    sistemaPrecisaConfigurarAdministrador = false;
    administradorEstaLogado = true;
    atualizarAreaDoAdministrador();
    await carregarEstatisticasDoServidor();
    exibirMensagemNaTela("Administrador criado. Você já entrou no modo administrador.");
  } catch (erroDeConfiguracao) {
    exibirMensagemNaTela(erroDeConfiguracao.message);
  }
}

// ============================================================
// Função: entrarComoAdministrador
// O que faz: envia usuário e senha ao servidor (POST
// /api/login). O servidor confere a senha contra o hash do
// banco e, se estiver certa, cria a sessão (cookie httpOnly).
// Recebe: nada (lê os campos de usuário e senha).
// Devolve: nada.
// ============================================================
async function entrarComoAdministrador() {
  try {
    await chamarApiDoServidor("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usuario: campoDeUsuarioDoAdministrador.value.trim(),
        senha: campoDeSenhaDoAdministrador.value
      })
    });
    campoDeSenhaDoAdministrador.value = "";
    administradorEstaLogado = true;
    atualizarAreaDoAdministrador();
    await carregarEstatisticasDoServidor();
    exibirMensagemNaTela("Modo administrador ativado.");
  } catch (erroDeLogin) {
    exibirMensagemNaTela(erroDeLogin.message);
  }
}

// ============================================================
// Função: sairDoModoAdministrador
// O que faz: encerra a sessão no servidor (POST /api/logout).
// Recebe: nada.
// Devolve: nada.
// ============================================================
async function sairDoModoAdministrador() {
  await chamarApiDoServidor("/api/logout", { method: "POST" }).catch(function () { });
  administradorEstaLogado = false;
  // Limpa o formulário: sem isso, os dados de um aluno que
  // estava em edição continuavam na tela depois do logout.
  limparFormularioDeCadastro();
  atualizarAreaDoAdministrador();
  exibirMensagemNaTela("Você saiu do modo administrador.");
}

// ============================================================
// 5. MENSAGENS E VALIDAÇÃO NO FORMULÁRIO
// A validação da página é uma conferência rápida para o
// usuário; a validação que vale é a do servidor.
// ============================================================

// ============================================================
// Função: exibirMensagemNaTela
// O que faz: mostra uma mensagem na tela, no parágrafo de
// mensagem da página.
// Recebe: textoDaMensagem — o texto a ser exibido.
// Devolve: nada.
// ============================================================
function exibirMensagemNaTela(textoDaMensagem) {
  elementoDeMensagemNaTela.textContent = textoDaMensagem;
}

// ============================================================
// Função: verificarSeEmailEValido
// O que faz: verifica se o e-mail tem um formato simples e
// válido (algo antes e depois do @, e um ponto no domínio).
// Recebe: enderecoDeEmail — o e-mail a ser verificado.
// Devolve: true quando o e-mail é válido; false quando não é.
// ============================================================
function verificarSeEmailEValido(enderecoDeEmail) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enderecoDeEmail);
}

// ============================================================
// Função: marcarCampoComErro / limparMarcacoesDeErro
// O que fazem: ligam e desligam o destaque visual de erro
// (classe .campo-erro do CSS) nos campos do formulário, para
// o usuário enxergar na hora qual campo precisa de correção —
// sem esperar a resposta do servidor.
// ============================================================
function marcarCampoComErro(campoDoFormulario, campoTemErro) {
  campoDoFormulario.classList.toggle("campo-erro", campoTemErro);
}

function limparMarcacoesDeErro() {
  [campoDeNomeDoAluno, campoDeEmailDoAluno, campoDeTelefoneDoAluno,
    campoDeDataDeNascimentoDoAluno, campoDeCursoOutroDoAluno].forEach(function (campoDoFormulario) {
    campoDoFormulario.classList.remove("campo-erro");
  });
}

// ============================================================
// 6. RENDERIZAÇÃO, FILTROS E ORDENAÇÃO (na página)
// ============================================================

// ============================================================
// Função: preencherOpcoesDeCurso
// O que faz: monta as opções do select de curso do formulário
// e do filtro por curso, a partir da LISTA_DE_CURSOS.
// Recebe: nada.
// Devolve: nada.
// ============================================================
function preencherOpcoesDeCurso() {
  const opcaoInicialDoFormulario = document.createElement("option");
  opcaoInicialDoFormulario.value = "";
  opcaoInicialDoFormulario.textContent = "Selecione um curso";
  campoDeCursoDoAluno.appendChild(opcaoInicialDoFormulario);

  const opcaoTodosDoFiltro = document.createElement("option");
  opcaoTodosDoFiltro.value = "";
  opcaoTodosDoFiltro.textContent = "Todos";
  campoDeFiltroPorCurso.appendChild(opcaoTodosDoFiltro);

  LISTA_DE_CURSOS.concat(["Outro"]).forEach(function (nomeDoCurso) {
    const opcaoDoFormulario = document.createElement("option");
    opcaoDoFormulario.value = nomeDoCurso;
    opcaoDoFormulario.textContent = nomeDoCurso === "Outro" ? "Outro (especificar)" : nomeDoCurso;
    campoDeCursoDoAluno.appendChild(opcaoDoFormulario);

    const opcaoDoFiltro = document.createElement("option");
    opcaoDoFiltro.value = nomeDoCurso;
    opcaoDoFiltro.textContent = nomeDoCurso;
    campoDeFiltroPorCurso.appendChild(opcaoDoFiltro);
  });
}

// ============================================================
// Função: atualizarVisibilidadeDoCampoCursoOutro
// O que faz: mostra o campo de texto do curso "Outro" só
// quando o curso escolhido no formulário é "Outro".
// Recebe: nada.
// Devolve: nada.
// ============================================================
function atualizarVisibilidadeDoCampoCursoOutro() {
  grupoDoCampoDeCursoOutro.hidden = campoDeCursoDoAluno.value !== "Outro";
}

// ============================================================
// Função: obterTextoDoCursoParaExibicao
// O que faz: monta o texto do curso como ele aparece na
// tabela: "Outro: [texto]" quando o curso é "Outro".
// Recebe: alunoParaExibir — o aluno.
// Devolve: o texto do curso para exibição.
// ============================================================
function obterTextoDoCursoParaExibicao(alunoParaExibir) {
  if (alunoParaExibir.curso === "Outro") {
    return alunoParaExibir.cursoOutro ? "Outro: " + alunoParaExibir.cursoOutro : "Outro";
  }
  return alunoParaExibir.curso;
}

// ============================================================
// Função: criarLinhaDaTabelaDoAluno
// O que faz: cria uma linha da tabela para um aluno, com nome,
// curso, turno, status e e-mail. Os botões Editar e Excluir só
// são criados no modo administrador.
// Recebe: alunoParaExibir — o aluno cujos dados vão na linha.
// Devolve: a linha da tabela (elemento <tr>) já montada.
// ============================================================
function criarLinhaDaTabelaDoAluno(alunoParaExibir) {
  // Linha da tabela que vai receber os dados deste aluno.
  const linhaDaTabelaDoAluno = document.createElement("tr");

  // Coluna com o nome do aluno.
  const colunaComNomeDoAluno = document.createElement("td");
  colunaComNomeDoAluno.textContent = alunoParaExibir.nome;

  // Coluna com o curso do aluno.
  const colunaComCursoDoAluno = document.createElement("td");
  colunaComCursoDoAluno.textContent = obterTextoDoCursoParaExibicao(alunoParaExibir);

  // Coluna com o turno do aluno.
  const colunaComTurnoDoAluno = document.createElement("td");
  colunaComTurnoDoAluno.textContent = alunoParaExibir.turno;

  // Coluna com o status do aluno.
  const colunaComStatusDoAluno = document.createElement("td");
  colunaComStatusDoAluno.textContent = alunoParaExibir.status;

  // Coluna com o e-mail do aluno. O visitante não recebe o
  // e-mail do servidor (dado pessoal, só do administrador):
  // nesse caso a coluna mostra um traço.
  const colunaComEmailDoAluno = document.createElement("td");
  colunaComEmailDoAluno.textContent = alunoParaExibir.email || "—";

  // Coluna com os botões de ação (só no modo administrador).
  const colunaComBotoesDeAcao = document.createElement("td");
  if (administradorEstaLogado) {
    // Botão que abre este aluno no formulário para edição.
    const botaoDeEditarAluno = document.createElement("button");
    botaoDeEditarAluno.textContent = "Editar";
    botaoDeEditarAluno.addEventListener("click", function () {
      preencherFormularioParaEdicaoDoAluno(alunoParaExibir.id);
    });

    // Botão que exclui este aluno da lista.
    const botaoDeExcluirAluno = document.createElement("button");
    botaoDeExcluirAluno.textContent = "Excluir";
    botaoDeExcluirAluno.classList.add("botao-perigo");
    botaoDeExcluirAluno.addEventListener("click", function () {
      excluirAlunoDaLista(alunoParaExibir.id);
    });

    colunaComBotoesDeAcao.append(botaoDeEditarAluno, " ", botaoDeExcluirAluno);
  } else {
    colunaComBotoesDeAcao.textContent = "—";
  }

  linhaDaTabelaDoAluno.append(colunaComNomeDoAluno, colunaComCursoDoAluno, colunaComTurnoDoAluno, colunaComStatusDoAluno, colunaComEmailDoAluno, colunaComBotoesDeAcao);
  return linhaDaTabelaDoAluno;
}

// ============================================================
// Função: obterListaDeAlunosFiltrados
// O que faz: aplica a busca por nome, o filtro por curso, o
// filtro por status e a ordenação por nome sobre a lista.
// Recebe: nada (lê os campos de busca, filtros e ordenação).
// Devolve: a lista de alunos que deve aparecer na tabela.
// ============================================================
function obterListaDeAlunosFiltrados() {
  // Texto digitado na busca, em minúsculas.
  const textoDigitadoNaBusca = campoDeBuscaPorNome.value.toLowerCase();
  // Curso escolhido no filtro ("" = todos).
  const cursoEscolhidoNoFiltro = campoDeFiltroPorCurso.value;
  // Status escolhido no filtro ("" = todos).
  const statusEscolhidoNoFiltro = campoDeFiltroPorStatus.value;

  const listaFiltrada = listaDeAlunos.filter(function (alunoDaLista) {
    const nomeCombinaComABusca = alunoDaLista.nome.toLowerCase().includes(textoDigitadoNaBusca);
    const cursoCombinaComOFiltro = !cursoEscolhidoNoFiltro || alunoDaLista.curso === cursoEscolhidoNoFiltro;
    const statusCombinaComOFiltro = !statusEscolhidoNoFiltro || alunoDaLista.status === statusEscolhidoNoFiltro;
    return nomeCombinaComABusca && cursoCombinaComOFiltro && statusCombinaComOFiltro;
  });

  // Ordenação por nome: A–Z ou Z–A, conforme a seleção.
  const ordemCrescente = campoDeOrdenacaoPorNome.value !== "za";
  listaFiltrada.sort(function (alunoA, alunoB) {
    const comparacao = alunoA.nome.localeCompare(alunoB.nome, "pt-BR");
    return ordemCrescente ? comparacao : -comparacao;
  });

  return listaFiltrada;
}

// ============================================================
// Função: exibirAlunosNaTabela
// O que faz: desenha na tabela os alunos filtrados e mostra o
// texto certo quando não há nada para exibir: "Nenhum aluno
// cadastrado ainda." (lista vazia) ou "Nenhum aluno
// encontrado para esta busca." (filtros sem resultado).
// Recebe: nada.
// Devolve: nada.
// ============================================================
function exibirAlunosNaTabela() {
  const listaParaExibir = obterListaDeAlunosFiltrados();

  corpoDaTabelaDeAlunos.innerHTML = "";
  listaParaExibir.forEach(function (alunoDaLista) {
    corpoDaTabelaDeAlunos.appendChild(criarLinhaDaTabelaDoAluno(alunoDaLista));
  });

  if (listaParaExibir.length === 0) {
    textoDeListaVazia.textContent = listaDeAlunos.length === 0
      ? "Nenhum aluno cadastrado ainda."
      : "Nenhum aluno encontrado para esta busca.";
    textoDeListaVazia.style.display = "block";
  } else {
    textoDeListaVazia.style.display = "none";
  }
}

// ============================================================
// Função: preencherFormularioParaEdicaoDoAluno
// O que faz: coloca os dados do aluno no formulário para
// edição e muda o botão para "Salvar alterações". Só funciona
// no modo administrador.
// Recebe: idDoAlunoParaEditar — o id do aluno a ser editado.
// Devolve: nada.
// ============================================================
function preencherFormularioParaEdicaoDoAluno(idDoAlunoParaEditar) {
  if (!administradorEstaLogado) {
    exibirMensagemNaTela("Entre no modo administrador para editar alunos.");
    return;
  }

  // Aluno procurado na lista pelo seu id.
  const alunoEncontradoParaEditar = listaDeAlunos.find(function (alunoDaLista) {
    return alunoDaLista.id === idDoAlunoParaEditar;
  });
  if (!alunoEncontradoParaEditar) return;

  campoDeIdDoAlunoEmEdicao.value = String(alunoEncontradoParaEditar.id);
  campoDeNomeDoAluno.value = alunoEncontradoParaEditar.nome;
  campoDeEmailDoAluno.value = alunoEncontradoParaEditar.email;
  campoDeTelefoneDoAluno.value = alunoEncontradoParaEditar.telefone;
  campoDeDataDeNascimentoDoAluno.value = alunoEncontradoParaEditar.dataNascimento;
  campoDeCursoDoAluno.value = alunoEncontradoParaEditar.curso;
  campoDeCursoOutroDoAluno.value = alunoEncontradoParaEditar.cursoOutro;
  atualizarVisibilidadeDoCampoCursoOutro();
  campoDeTurnoDoAluno.value = alunoEncontradoParaEditar.turno;
  campoDeStatusDoAluno.value = alunoEncontradoParaEditar.status;
  campoDeObservacoesDoAluno.value = alunoEncontradoParaEditar.observacoes;
  botaoDeSalvarAluno.textContent = "Salvar alterações";
  campoDeNomeDoAluno.focus();
}

// ============================================================
// Função: excluirAlunoDaLista
// O que faz: pede a exclusão ao servidor (DELETE
// /api/alunos/:id) depois da confirmação do usuário, recarrega
// a lista e as estatísticas e mostra a confirmação. Só no
// modo administrador — e o servidor confere a sessão de novo.
// Recebe: idDoAlunoParaExcluir — o id do aluno a ser excluído.
// Devolve: nada.
// ============================================================
async function excluirAlunoDaLista(idDoAlunoParaExcluir) {
  if (!administradorEstaLogado) {
    exibirMensagemNaTela("Entre no modo administrador para excluir alunos.");
    return;
  }
  if (!confirm("Deseja excluir este aluno?")) return;

  try {
    await chamarApiDoServidor("/api/alunos/" + idDoAlunoParaExcluir, { method: "DELETE" });
    await carregarAlunosDoServidor();
    await carregarEstatisticasDoServidor();
    exibirMensagemNaTela("Aluno excluído com sucesso.");
  } catch (erroDeExclusao) {
    if (erroDeExclusao.codigoDeStatus === 401) {
      await verificarSessaoDoAdministrador().catch(function () { });
    }
    exibirMensagemNaTela(erroDeExclusao.message);
  }
}

// ============================================================
// Função: limparFormularioDeCadastro
// O que faz: limpa o formulário e volta para o modo "novo
// cadastro": esvazia o id em edição, esconde o campo do curso
// "Outro" e devolve ao botão o texto "Salvar aluno".
// Recebe: nada.
// Devolve: nada.
// ============================================================
function limparFormularioDeCadastro() {
  formularioDeCadastroDoAluno.reset();
  campoDeIdDoAlunoEmEdicao.value = "";
  atualizarVisibilidadeDoCampoCursoOutro();
  botaoDeSalvarAluno.textContent = "Salvar aluno";
}

// ============================================================
// 7. EVENTOS E INÍCIO
// ============================================================

// Salva um aluno novo (POST) ou as alterações de um aluno
// existente (PUT), sempre pelo servidor.
formularioDeCadastroDoAluno.addEventListener("submit", async function (eventoDeEnvioDoFormulario) {
  eventoDeEnvioDoFormulario.preventDefault();

  // Id de quem está em edição ("" quando é um cadastro novo).
  const idDoAlunoEmEdicao = campoDeIdDoAlunoEmEdicao.value;

  // Conferência rápida na página (a que vale é a do servidor).
  // Espelha as regras principais do servidor — nome, e-mail,
  // telefone, data real e curso "Outro" — e marca o campo com
  // erro, para a correção ser imediata em vez de esperar a
  // resposta de erro da API.
  limparMarcacoesDeErro();
  if (campoDeNomeDoAluno.value.trim().length < 2) {
    marcarCampoComErro(campoDeNomeDoAluno, true);
    exibirMensagemNaTela("Digite o nome completo do aluno (mínimo 2 caracteres).");
    return;
  }
  if (!verificarSeEmailEValido(campoDeEmailDoAluno.value.trim())) {
    marcarCampoComErro(campoDeEmailDoAluno, true);
    exibirMensagemNaTela("Digite um e-mail válido.");
    return;
  }
  if (campoDeTelefoneDoAluno.value.trim()) {
    const telefoneDigitado = campoDeTelefoneDoAluno.value.trim();
    const somenteDigitosDoTelefone = telefoneDigitado.replace(/\D/g, "");
    if (!/^[\d\s()+-]+$/.test(telefoneDigitado)
      || (somenteDigitosDoTelefone.length !== 10 && somenteDigitosDoTelefone.length !== 11)) {
      marcarCampoComErro(campoDeTelefoneDoAluno, true);
      exibirMensagemNaTela("Digite um telefone válido com DDD (10 ou 11 números).");
      return;
    }
  }
  if (campoDeDataDeNascimentoDoAluno.value) {
    const partesDaData = campoDeDataDeNascimentoDoAluno.value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dataDeNascimento = partesDaData
      ? new Date(Number(partesDaData[1]), Number(partesDaData[2]) - 1, Number(partesDaData[3]))
      : null;
    const dataEhReal = dataDeNascimento
      && dataDeNascimento.getFullYear() === Number(partesDaData[1])
      && dataDeNascimento.getMonth() === Number(partesDaData[2]) - 1
      && dataDeNascimento.getDate() === Number(partesDaData[3]);
    const dataDeHoje = new Date();
    dataDeHoje.setHours(0, 0, 0, 0);
    if (!dataEhReal) {
      marcarCampoComErro(campoDeDataDeNascimentoDoAluno, true);
      exibirMensagemNaTela("Essa data não existe no calendário. Confira o dia e o mês.");
      return;
    }
    if (dataDeNascimento > dataDeHoje) {
      marcarCampoComErro(campoDeDataDeNascimentoDoAluno, true);
      exibirMensagemNaTela("A data de nascimento não pode estar no futuro.");
      return;
    }
  }
  if (campoDeCursoDoAluno.value === "Outro" && !campoDeCursoOutroDoAluno.value.trim()) {
    marcarCampoComErro(campoDeCursoOutroDoAluno, true);
    exibirMensagemNaTela("Digite o nome do curso no campo 'Qual curso?'.");
    return;
  }

  // Valores lidos do formulário, sem espaços no início e no fim.
  const dadosDoAluno = {
    nome: campoDeNomeDoAluno.value.trim(),
    email: campoDeEmailDoAluno.value.trim(),
    telefone: campoDeTelefoneDoAluno.value.trim(),
    dataNascimento: campoDeDataDeNascimentoDoAluno.value,
    curso: campoDeCursoDoAluno.value,
    cursoOutro: campoDeCursoOutroDoAluno.value.trim(),
    turno: campoDeTurnoDoAluno.value,
    status: campoDeStatusDoAluno.value,
    observacoes: campoDeObservacoesDoAluno.value.trim()
  };

  try {
    if (idDoAlunoEmEdicao) {
      await chamarApiDoServidor("/api/alunos/" + idDoAlunoEmEdicao, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dadosDoAluno)
      });
      exibirMensagemNaTela("Aluno atualizado com sucesso.");
    } else {
      await chamarApiDoServidor("/api/alunos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dadosDoAluno)
      });
      exibirMensagemNaTela("Aluno salvo com sucesso.");
    }
    await carregarAlunosDoServidor();
    if (administradorEstaLogado) {
      await carregarEstatisticasDoServidor();
    }
    limparFormularioDeCadastro();
  } catch (erroDeSalvamento) {
    // 401 aqui quase sempre significa que a sessão expirou (ou
    // o servidor reiniciou): ressincroniza a página com o
    // estado real do servidor em vez de só mostrar o erro.
    if (erroDeSalvamento.codigoDeStatus === 401) {
      await verificarSessaoDoAdministrador().catch(function () { });
    }
    exibirMensagemNaTela(erroDeSalvamento.message);
  }
});

// Mostra/esconde o campo do curso "Outro" conforme a seleção.
campoDeCursoDoAluno.addEventListener("change", atualizarVisibilidadeDoCampoCursoOutro);

// Atualiza a lista enquanto o usuário digita a busca.
campoDeBuscaPorNome.addEventListener("input", exibirAlunosNaTabela);

// Atualiza a lista quando os filtros ou a ordenação mudam.
campoDeFiltroPorCurso.addEventListener("change", exibirAlunosNaTabela);
campoDeFiltroPorStatus.addEventListener("change", exibirAlunosNaTabela);
campoDeOrdenacaoPorNome.addEventListener("change", exibirAlunosNaTabela);

// Limpa o formulário e a mensagem ao clicar em "Limpar".
botaoDeLimparFormulario.addEventListener("click", function () {
  limparFormularioDeCadastro();
  exibirMensagemNaTela("");
});

// Criar o primeiro administrador (primeiro acesso).
botaoDeCriarAdministrador.addEventListener("click", criarPrimeiroAdministrador);
// Entrar e sair do modo administrador.
botaoDeEntrarComoAdministrador.addEventListener("click", entrarComoAdministrador);
botaoDeSairDoModoAdministrador.addEventListener("click", sairDoModoAdministrador);

// Início: monta os cursos, confere a sessão e carrega os
// alunos do servidor.
preencherOpcoesDeCurso();
verificarSessaoDoAdministrador().catch(function () { });
carregarAlunosDoServidor().catch(function (erroDeCarga) {
  exibirMensagemNaTela("Não foi possível carregar os alunos do servidor.");
});
