# Processo do time

Este documento é para quem acabou de chegar. Ele descreve o caminho completo de
uma alteração: de onde vem o trabalho, como ele é nomeado, o que precisa passar
antes de entrar, como o código chega ao ar e quem valida depois.

Nomes de branch, commit e pull request estão em
[Guia de contribuição](guia-de-contribuicao.md). O que os testes fazem e onde
rodam está em [Testes e integração contínua](testes-e-integracao-continua.md).
Este documento é o fluxo em volta dos dois.

---

## O caminho inteiro, de uma vez

```mermaid
flowchart TD
    A["Requisito<br/>RF ou RNF"] --> B["User Story<br/>no Jira"]
    B --> C["Sub-tasks<br/>com estimativa"]
    C --> D["Branch da US<br/>aberta da dev"]
    D --> E["Um commit<br/>por sub-task"]
    E --> F["Testes na<br/>própria máquina"]
    F --> G["Pull request<br/>para a dev"]
    G --> H["CI: três frentes<br/>em paralelo"]
    H --> I{Verde?}
    I -->|Não| E
    I -->|Sim| J["Quem abriu<br/>dá o merge"]
    J --> K["Deploy automático<br/>na dev"]
    K --> L["Quem implementou<br/>valida a funcionalidade"]
    L --> M["Fim da sprint:<br/>o time valida tudo"]
    M --> N["PR da dev<br/>para a producao"]
    N --> O["Deploy automático<br/>em producao"]
```

---

## 1. De onde vem o trabalho

A cadeia é **requisito → US → sub-task → branch → commits → PR → testes →
versão entregue**.

| Onde | O que está lá |
|---|---|
| [`requirements.md`](requirements.md) | O catálogo. Cada requisito tem um ID (`RF18`, `RNF04`) e um critério de verificação |
| Jira | As User Stories, com os links dos requisitos e os critérios de aceitação `CA01`, `CA02`… |
| [`sprints/`](sprints/) | O backlog de cada sprint e os [DoR e DoD](sprints/Artefatos.md) do time |

Duas regras ao pegar trabalho:

- **Confira o responsável no Jira antes de começar.** Cada US é designada a uma
  pessoa.
- **Uma US por pessoa, uma branch por US.** A branch leva o código da história
  inteira, não de uma sub-task.

Uma US só entra na sprint depois de cumprir o **Definition of Ready**: requisito
ligado, critérios de aceitação testáveis, sub-tasks estimadas e fonte de dados
verificada de fato. A lista está em [Artefatos](sprints/Artefatos.md).

---

## 2. Antes de criar a branch

Leia o [Guia de contribuição](guia-de-contribuicao.md). É ele que define os
nomes, e o nome errado não é só estética: os IDs `RF`/`RNF` escritos em commit,
issue e PR viram link direto para a seção certa do catálogo.

| O que | Formato | Exemplo |
|---|---|---|
| Branch | `tipo/TASK-REQUISITO-descricao` | `feat/SCRUM-244-RF18-concentration-endpoint` |
| Commit | `tipo(TASK): descrição [REQUISITO]` | `feat(SCRUM-244): add concentration endpoint [RF18]` |
| Pull request | `[TASK][REQUISITO] Descrição` | `[SCRUM-244][RF18] Add concentration endpoint` |

Branch, commit e o corpo inteiro do pull request vão **em inglês**, inclusive os
rótulos dos campos. A documentação em `documentation/` segue a língua do
documento ao lado.

---

## 3. Implementar

- A branch nasce da `dev` e volta para a `dev` por pull request.
- **Um commit por sub-task.** Cada commit reúne uma alteração coerente e
  identifica o requisito que ela afeta de fato.
- Nunca empurrar direto para `dev`, `producao` ou `main`.

---

## 4. Testar na própria máquina

Esta é a **primeira passagem**: rápida e parcial, de propósito. Você roda o
arquivo de teste da parte que mexeu, vê o resultado em segundos e corrige na
hora. Ela não garante nada — usa o seu banco, as suas dependências e só o pedaço
que você tocou.

Teste que depende de banco real, de API externa ou de vários módulos conectados é
**teste de integração**, não de unidade. A classificação segue o limite real do
teste, e um mesmo arquivo pode conter os dois tipos.

Banco de teste é dedicado, **nunca** o de desenvolvimento ou o de produção:

| Variável | Banco |
|---|---|
| `TEST_DATABASE_URL` | `caselaw_test` |
| `PIPELINE_TEST_DATABASE_URL` | `pipeline_test` |

Cenário obrigatório não pode ficar pulado. Se o teste aparece como `skipped`,
descubra por quê antes de abrir o PR.

O detalhe de cada frente está em
[Testes e integração contínua](testes-e-integracao-continua.md).

---

## 5. Abrir o pull request

O PR da sua branch vai para a `dev`, e o corpo registra a evidência:

- Link da task no Jira, da US e dos requisitos afetados.
- Unidades escolhidas, classificação e os critérios de aceitação ligados aos
  cenários e aos testes.
- Caminhos da implementação e dos testes, e como a unidade foi isolada.
- Comandos exatos, diretório, commit testado e o **resultado real** — inclusive
  falhas e casos pulados.
- Links da execução do CI para as mudanças atuais.

Resultado local e resultado do CI ficam identificados separadamente. Se você
enviar mais código depois, a evidência é atualizada.

---

## 6. O portão do merge

O CI roda **em toda abertura de PR, em todo envio novo para um PR aberto** e
também nos merges em `dev`, `producao` e `main`. Enviar um commit novo cancela a
execução anterior da mesma branch.

São três frentes em paralelo e nove etapas:

| Frente | Etapas |
|---|---|
| Backend | lint, formatação, tipos, testes — sobe um PostgreSQL novo e instala o renderizador de PDF |
| Pipeline | testes — sobe um banco próprio, separado do backend |
| Frontend | lint, formatação, tipos, testes |

**O CI verde é a condição do merge.** Com as três frentes verdes, quem abriu o
pull request confere a evidência e **dá o merge**. Não há aprovação de outro
desenvolvedor: a responsabilidade pelos critérios e pela evidência é de quem
abriu.

Check faltando, pendente, falho ou cancelado bloqueia o merge. Falha ou conflito
introduzido pelo PR é corrigido no próprio PR, com os testes e o CI rodando de
novo. Falha de infraestrutura ou que já existia antes é identificada e
escalada — mas os checks obrigatórios ainda precisam passar.

---

## 7. Por onde o código anda

| Branch | O que é |
|---|---|
| `dev` | o que está integrado e publicado no ambiente de desenvolvimento |
| `producao` | o que está publicado em produção |
| `main` | o projeto como ele é apresentado: documentação publicada e o código entregue |

Um workflow guarda as duas branches protegidas: **pull request para `main` ou
`producao` só é aceito vindo da `dev`**. A única exceção é uma branch `docs/`,
que pode abrir PR na `main` — nunca na `producao`, que é o que está no ar.

Por isso a documentação nasce de uma branch própria e entra pela `main`. E
**depois desse merge, traga a `main` de volta para a `dev` na mesma ocasião** —
sem isso as duas divergem e a próxima alteração no mesmo arquivo nasce
conflitada.

---

## 8. O deploy automático

Ninguém digita nada para publicar. Os workflows de deploy **não escutam o
push**: eles escutam o CI terminar com sucesso na branch certa.

```
merge na dev  ──► CI passa ──► Deploy — dev        ──► Raspberry
merge na producao ──► CI passa ──► Deploy — producao ──► VPS
```

O que o deploy faz, em ordem:

1. Faz checkout do commit **em que os testes passaram**, não do topo da branch.
2. Constrói as imagens do backend e do frontend e publica no `ghcr.io`.
3. Entra no tailnet do projeto — os servidores não têm porta aberta para a
   internet.
4. Envia o `docker-compose.yml`, o `release.sh` e os scripts SQL por `scp`.
5. Roda o `release.sh` no servidor: `docker compose pull`, `up -d`, e então
   pergunta ao `/health` e à interface se responderam.
6. O health check tenta **30 vezes a cada 2 segundos — 60 segundos no total**. Se
   não responder, o job falha e imprime o status e as últimas 50 linhas de log
   dos containers.

Se o CI falhar, **nada é publicado** e a versão anterior continua no ar. O
release de produção roda num job separado, no environment `producao` do GitHub —
é ali que se exige aprovação manual, se o time quiser.

| Ambiente | Onde roda | Endereço |
|---|---|---|
| Desenvolvimento | Raspberry Pi, atrás do tailnet | `dev.jurisfonte.pedrohenribeiro.com`, protegido por senha |
| Produção | VPS | `jurisfonte.pedrohenribeiro.com` |

Só o nginx da VPS fica exposto à internet; ele é quem alcança a Raspberry pelo
Tailscale. O detalhe está em [`infra/nginx/`](../infra/nginx/README.md).

---

## 9. A validação funcional

Teste passando prova que o código funciona. Não prova que ele faz a coisa certa.
Por isso existem dois portões depois do deploy, e **nenhum deles é substituído
pelo CI verde**:

**1. Depois do deploy na `dev` — quem implementou.** Valida a própria
funcionalidade contra os critérios de aceitação, no ambiente publicado. Antes
disso a funcionalidade não é considerada pronta para a entrega da sprint.

**2. No fim da sprint — todos os desenvolvedores.** O time valida tudo o que foi
entregue na sprint, na `dev`. É obrigatório antes de subir para `producao`, e não
substitui a validação de quem implementou.

Cada validação registra participantes, ambiente, revisão publicada, cenários,
resultado esperado e observado, e a evidência. O registro fica ligado ao PR, à
task do Jira ou ao registro da versão.

Validação falha ou incompleta impede a promoção para produção.

---

## 10. Quando quebra depois do merge

O commit já integrado não é reescrito. O ciclo é:

1. Abrir um **PR novo de correção**, ligado à task ou à entrega afetada.
2. Corrigir e incluir ou ajustar o teste de regressão correspondente.
3. Rodar os testes, atualizar a evidência e passar pelo CI e pelo portão de
   merge.
4. Dar o merge, passar pelo CI de novo e deixar o deploy republicar.
5. Quem implementou revalida a funcionalidade corrigida no ambiente publicado.
6. Se a falha afeta uma entrega que o time já tinha validado, aquela validação
   coletiva é repetida.

---

## 11. Quando a sub-task está pronta

O **Definition of Done** completo está em [Artefatos](sprints/Artefatos.md). Em
resumo: implementada e entregue por pull request com o CI verde, com testes
automatizados cobrindo os critérios de aceitação, o teste provado quebrando o
código de propósito, e sem bug crítico conhecido em aberto. Defeito encontrado
fora do escopo vira card próprio do tipo Bug, ligado à sub-task que o causou.

---

## 12. O que não roda no GitHub

A carga do acervo — as APIs dos tribunais, o `dlt` e as transformações do
SQLMesh — **não** faz parte do CI nem do deploy. Ela roda em lote, à mão, a
partir da máquina de um desenvolvedor, e publica no banco.

```
APIs dos tribunais ──dlt──► raw ──SQLMesh──► treated ──► core
```

O CI testa o código dessa pipeline; não executa a carga. Transformar isso em
serviço que roda sozinho é trabalho em aberto, registrado no Jira.

---

## 13. Quem faz o quê

| Atividade | Responsável |
|---|---|
| Definir unidades, critérios de aceitação e cenários | Time de desenvolvimento |
| Implementar, rodar os testes locais e registrar a evidência no PR | Quem abriu o PR |
| Conferir critérios, isolamento e se está pronto para merge | Quem abriu o PR |
| Dar o merge | Quem abriu o PR |
| Rodar os checks automatizados | CI |
| Validar a funcionalidade depois do deploy na `dev` | Quem implementou |
| Validar tudo da sprint antes de produção | Todos os desenvolvedores |
| Resolver falha encontrada depois do merge, por PR novo | Quem implementou |

---

## No primeiro dia, o caminho curto

1. Abra o Jira e confira qual US está designada a você.
2. Leia os requisitos dela em [`requirements.md`](requirements.md) e os
   critérios de aceitação na própria história.
3. Leia o [Guia de contribuição](guia-de-contribuicao.md) **antes** de criar a
   branch.
4. Crie a branch da `dev`, implemente, um commit por sub-task.
5. Rode os testes da parte que você mexeu.
6. Abra o PR para a `dev` com a evidência.
7. Espere o CI. Verde, você mesmo dá o merge.
8. O deploy sai sozinho. Abra o ambiente de desenvolvimento e valide a sua
   funcionalidade.
