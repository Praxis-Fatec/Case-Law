# JurisFonte • Guia de contribuição — Req Track

Padrão único para identificar alterações de código e ligá-las aos requisitos.
Aplica-se às novas branches, commits e pull requests.

O fluxo em que esses nomes são usados — de onde vem o trabalho, quem dá o merge,
o que acontece depois — está em [Processo do time](processo-do-time.md).

---

## 1. Branch

Formato: `tipo/TASK-REQUISITO-descricao`

```
feat/SCRUM-244-RF18-concentration-endpoint
```

- Usar a chave da task do Jira; sem task, usar a chave da US.
- Descrição curta em inglês, minúscula e separada por hífens.
- Se a alteração envolver vários requisitos, usar o principal no nome da branch
  e listar todos os afetados no PR.
- A branch de origem e o destino do PR seguem o fluxo de integração do
  repositório, descrito em [Processo do time](processo-do-time.md). Este padrão
  define a nomenclatura.

### Documentação

A documentação publicada vive na `main`. Uma alteração de documentação nasce,
portanto, de uma branch própria e entra por pull request na `main`.

```
Formato, quando há requisito:  docs/TASK-REQUISITO-descricao
Formato, quando não há:        docs/TASK-NOREQ-descricao

docs/SCRUM-206-RNF10-update-setup-instructions
docs/SCRUM-206-NOREQ-sprint-3-retrospective
```

**Qual chave usar.** Preferir sempre a task ou a US específica, quando existir:
a documentação de uma história é parte daquela história. Só quando não houver
nenhuma — correção de texto, instrução desatualizada, guia novo — usar
`SCRUM-206`, a história de Desenvolvimento do Projeto, onde cabem defeitos,
integrações, testes e documentação sem história própria.

Usar `SCRUM-206` não dispensa descrever o que mudou. Como a chave se repete em
muitas alterações, são a descrição da branch e o título do PR que permitem
identificar cada uma.

**Qual requisito usar.** O requisito de que o documento trata. Um texto sobre
desempenho leva `RNF04`; o catálogo de requisitos e este guia levam `RNF01`.
Documentação técnica quase sempre tem requisito: o `RNF10` — manutenibilidade —
cobre "manter o código testado, documentado e organizado", e é o destino
natural de README, instruções de execução e organização de pastas.

**Quando usar NOREQ.** Só quando o documento não trata do produto: ata de
reunião, retrospectiva, backlog de sprint, material de apresentação. `NOREQ`
declara que a ausência foi decidida, não esquecida — é o que separa um nome
incompleto de um nome deliberado.

`NOREQ` não é atalho para evitar procurar o requisito. Se o documento descreve o
sistema, ele tem requisito. A abreviação também não segue o formato `RF` ou
`RNF` de propósito: qualquer texto nesse formato vira link pelo autolink do
repositório e apontaria para uma âncora inexistente.

**O que não é branch de documentação.** Documento que é evidência de uma
história viaja com o código dessa história, no mesmo pull request: a nota que
registra uma medição, o dicionário de dados produzido pela alteração, o desenho
do que foi implementado. Separá-los faz a evidência chegar antes ou depois
daquilo que ela comprova.

**Depois do merge.** Como a alteração entrou direto na `main`, trazer a `main`
de volta para a `dev` na mesma ocasião. Sem isso as duas divergem, e a próxima
alteração no mesmo arquivo nasce conflitada.

---

## 2. Commit

Formato: `tipo(TASK): descrição [REQUISITO]`

```
feat(SCRUM-244): add concentration endpoint [RF18]
fix(SCRUM-244): preserve filters in concentration query [RF18]
test(SCRUM-244): cover concentration totals [RF18]
```

- Descrição curta em inglês, indicando o que mudou.
- Cada commit deve reunir uma alteração coerente e identificar o requisito
  efetivamente afetado.
- Para vários requisitos: `[RF18,RF12]`. Para qualidade, usar o ID `RNF`
  correspondente.
- Não inventar IDs. Se o trabalho não tiver requisito definido, registrar sua
  origem e resolver o vínculo na task antes da implementação.

---

## 3. Tipos de alteração

| Tipo | Quando usar |
|---|---|
| `feat` | Nova funcionalidade. |
| `fix` | Correção de defeito. |
| `test` | Inclusão ou ajuste de testes. |
| `docs` | Documentação. |
| `perf` | Melhoria de desempenho. |
| `refactor` | Reorganização de código sem mudar o comportamento esperado. |
| `chore` | Manutenção de ferramentas, dependências ou configuração. |

---

## 4. Pull request

Título: `[TASK][REQUISITO] Descrição`

```
[SCRUM-244][RF18] Add concentration endpoint
```

Descrição: substituir os campos abaixo por links e informações da alteração.

```
Traceability
- Task: link
- US: link
- Requirements: direct links

Change
- Summary of what was done.

Validation
- Criteria verified, tests and result.
- Evidence, environment and SHA tested.

Open items
- None, or an objective list.
```

O corpo inteiro do PR vai em inglês, incluindo os rótulos dos campos.

Antes do merge ou squash, conferir se a mensagem final mantém a task e os
requisitos. Registrar o PR e o SHA integrado no Jira.

---

## 5. Requisitos clicáveis

O catálogo fica em [`requirements.md`](requirements.md), na `main`. Cada requisito
tem uma âncora própria, e escrever `RF18` num commit, issue ou PR vira um link
que abre o catálogo já na seção certa.

### Como está configurado

Dois autolinks no repositório (**Settings → Autolink references**):

| Prefixo | URL de destino |
|---|---|
| `RF` | `https://github.com/Praxis-Fatec/Case-Law/blob/main/documentation/requirements.md#rf<num>` |
| `RNF` | `https://github.com/Praxis-Fatec/Case-Law/blob/main/documentation/requirements.md#rnf<num>` |

Marcar **"Alphanumeric"**, não "Numeric": é o que preserva o zero à esquerda,
para que `RF06` aponte para `#rf06` e não para `#rf6`.

> **O destino é minúsculo, de propósito.** O prefixo que se escreve no commit
> continua maiúsculo (`RF06`); só a URL é minúscula. A razão está abaixo, e não
> é cosmética: com `#RF06` o link abre o documento e para no topo.

### Como as âncoras são escritas no catálogo

Cada requisito é precedido de uma âncora em linha própria, em minúsculas:

```markdown
<a id="rf06"></a>

### RF06 · Ordering by relevance or date
```

Duas regras, e as duas foram aprendidas quebrando:

**1. A âncora vai em minúsculas.** O GitHub reescreve todo `id` de Markdown
para `user-content-` + o valor **em minúsculas**. Conferido na API de
renderização do próprio GitHub:

```
entrada:  <a id="RF06"></a>
saída:    <a id="user-content-rf06"></a>
```

Fragmento de URL é sensível a maiúsculas. Como nenhum `id` emitido jamais terá
letra maiúscula, `#RF06` não casa com nada e o navegador fica onde está — no
topo. `#rf06` casa, pelo mesmo mecanismo que faz funcionar o link do clipe ao
lado de cada título.

**2. A âncora fica fora do título, numa linha só dela.** Dentro do título, o
GitHub funde a âncora no slug do próprio título e a âncora independente deixa de
existir. Na página publicada, `### RF06 · ... <a id="RF06"></a>` produzia um
único `id` — `user-content-rf06--ordering-by-relevance-or-date-` — e nenhum
`rf06`. Fora do título, a âncora vira um parágrafo e sobrevive.

### Conferindo

Dois links devem abrir na seção, não no topo:

- o do índice no começo do catálogo;
- o gerado pelo autolink num commit, issue ou PR.

Para checar o documento inteiro sem publicar, renderizar pela API do GitHub e
comparar as âncoras emitidas com os destinos dos links:

```bash
python3 - <<'EOF'
import json, re, subprocess, pathlib
texto = pathlib.Path("documentation/requirements.md").read_text(encoding="utf-8")
r = subprocess.run(["curl","-sS","-X","POST","https://api.github.com/markdown",
                    "-H","Accept: application/vnd.github+json","-d","@-"],
                   input=json.dumps({"mode":"gfm","text":texto}),
                   capture_output=True, text=True)
ancoras = set(re.findall(r'id="user-content-(r?n?f\d+)"', r.stdout))
links    = set(re.findall(r'href="#(r?n?f\d+)"', r.stdout))
print(f"{len(ancoras)} âncoras, {len(links)} links")
print("todo link tem âncora:", links <= ancoras)
EOF
```

### O que não muda

- Na branch o ID continua textual: `feat/SCRUM-244-RF18-...` não vira link.
- `NOREQ` continua fora do formato `RF`/`RNF` de propósito, para que o autolink
  não o transforme num link para âncora inexistente.
- Clicar no SHA continua abrindo o commit.
- O link direto do título (o ícone de clipe) continua válido, mas é longo e muda
  se o título mudar. Em commit, issue e PR, usar o ID.

---

## 6. Rastreabilidade e conclusão

**Cadeia:** requisito → US → task → branch/commits → PR → testes → versão
entregue.

- **US:** links dos requisitos e critérios de aceitação identificados como
  `CA01`, `CA02` etc. dentro da história.
- **Task:** US pai, requisito afetado e escopo da implementação.
- **Conclusão:** PR integrado por quem o abriu, critérios verificados,
  evidências e SHA registrados no Jira; documentação afetada atualizada.
- **Entrega:** registrar versão, ambiente e data quando a funcionalidade for
  disponibilizada. Código integrado não significa versão entregue.

Teste manual registra passos, resultado e ambiente; teste automatizado vincula
sua execução. Identificar amostra ou versão dos dados quando influenciar o
resultado.

**Histórico existente:** não renomear branches ou reescrever commits
compartilhados apenas para adotar este padrão. Vincular os registros antigos
pelo PR e SHA existentes.
