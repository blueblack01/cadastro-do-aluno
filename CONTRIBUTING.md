# Como contribuir

Obrigado pelo interesse em contribuir com o Cadastro de Alunos v3! Este é um projeto de estudo, mantido por um estudante de Análise e Desenvolvimento de Sistemas, e ele está aberto a sugestões e melhorias — com algumas regras simples para manter a qualidade e a segurança do que já funciona.

## Antes de contribuir

- Dê uma olhada nas [melhorias futuras](README.md#melhorias-futuras) e nas issues abertas: talvez a sua ideia já esteja no roteiro ou em discussão.
- Para sugerir uma melhoria, abra uma **issue** usando o modelo "Sugestão de melhoria".
- Para relatar um problema, abra uma **issue** usando o modelo "Relato de problema", com os passos para reproduzir.
- Achou uma **falha de segurança**? Não abra uma issue pública com os detalhes. Descreva o problema de forma privada ao mantenedor, para a correção sair antes da divulgação.

## Como enviar código (pull request)

1. Faça um **fork** do repositório e crie uma branch para a sua alteração.
2. Mantenha o padrão do projeto:
   - JavaScript puro, sem dependências externas (o projeto roda só com o que já vem no Node);
   - nomes de variáveis e funções **descritivos e em português** (ex.: `listarAlunos`, `verificarCredenciaisDoAdministrador`);
   - comentários nos blocos e nas funções principais, explicando o que fazem;
   - nada de senhas, tokens ou dados pessoais no código.
3. **Rode os testes** antes de enviar e garanta que todos passam:

   ```bash
   node testes/teste-api.js
   ```

   Se a sua alteração muda um comportamento, ajuste ou adicione testes correspondentes.
4. Abra o pull request explicando **o que** mudou e **por quê**. Mudanças pequenas e focadas são revisadas mais rápido do que mudanças enormes.

## Revisão

Nenhum código entra na branch principal sem revisão do mantenedor. A revisão confere: a alteração faz o que promete, os testes passam, nenhuma regra de segurança foi enfraquecida (validação no servidor, consultas preparadas, dados pessoais protegidos) e a documentação continua correta. Se algo não ficar claro, o mantenedor pode pedir ajustes — isso faz parte do processo e não é pessoal.

## Código de conduta

Seja respeitoso. Críticas são ao código e às ideias, nunca às pessoas.
