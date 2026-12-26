# Documento de Requisitos: App de Estudos para Concursos

| | |
|---|---|
| **Versão** | 0.5 (fases 1 e 2 e painel de desempenho implementados) |
| **Data** | 26/12/2026 |
| **Uso** | Local, um usuário por instalação, somente no PC |

## 1. Visão geral

### 1.1 Problema
Quem estuda para mais de um concurso acaba com questões, resumos e desempenho espalhados e misturados. Materiais gerados por IA também se perdem em conversas, sem histórico de acertos nem revisão programada.

### 1.2 Solução proposta
Um banco de questões pessoal, alimentado por arquivos JSONC. Cada arquivo traz o contexto de um concurso e suas questões, flashcards e resumos. O app aplica as questões, registra o desempenho, agenda revisões e mantém cada concurso isolado.

### 1.3 Objetivos
1. Ir da geração do arquivo ao início dos estudos em menos de 2 minutos.
2. Mostrar o que estudar a seguir, com base em erros e revisões vencidas.
3. Funcionar sem nenhum custo recorrente.

### 1.4 Restrições
| ID | Restrição |
|---|---|
| RES-01 | Custo zero: sem VM, nuvem paga, API paga, domínio ou taxa de loja de aplicativos. |
| RES-02 | O app não chama IA. O conteúdo é gerado fora dele, na ferramenta que o usuário já usa, e entra por arquivo. |
| RES-03 | Interface, documentação e conteúdo em português do Brasil. |
| RES-04 | Um único usuário, sem cadastro ou login. |
| RES-05 | Uso somente no PC (Linux), lado a lado com o Obsidian, onde ficam as anotações. |

### 1.5 Decisão de plataforma
**Recomendação: aplicação web local.** Um pequeno servidor roda no próprio PC, a interface abre no navegador e os dados ficam em um arquivo SQLite no disco.

## 2. Escopo

**Dentro:** múltiplos concursos, importação JSONC, resolução de questões, simulados, flashcards, resumos, revisão espaçada, estatísticas, cópia para o Obsidian e backup.

**Fora:** contas de usuário, pagamentos, recursos sociais, geração por IA dentro do app, coleta automática de provas ou editais, videoaulas, discursivas, anotações dentro do app, uso no celular e sincronização. Imagens ficam para uma versão futura.

## 3. Requisitos funcionais

Prioridade: **M** = obrigatório no MVP, **S** = importante, logo após o MVP, **C** = desejável.

### 3.1 Concursos
| ID | Requisito | Prior. |
|---|---|---|
| RF-01 | Listar os concursos com nome, banca, dias até a prova e revisões pendentes. | M |
| RF-02 | Selecionar um concurso ativo; todas as telas mostram apenas os dados dele. | M |
| RF-03 | Exibir o contexto do concurso: órgão, banca, cargo, data, regras da prova e observações. | M |
| RF-04 | Excluir um concurso e todos os seus dados, após confirmação que ofereça backup. | M |
| RF-05 | Editar os dados do concurso no app, como a data da prova. | S |
| RF-06 | Arquivar e desarquivar um concurso, preservando o histórico. | C |

### 3.2 Importação
| ID | Requisito | Prior. |
|---|---|---|
| RF-07 | Importar arquivos `.jsonc` ou `.json`, aceitando comentários e vírgulas finais. | M |
| RF-08 | Validar o arquivo inteiro antes de gravar e listar cada erro com sua localização e o motivo. | M |
| RF-09 | Mostrar uma prévia com concurso de destino e quantidades de itens novos, alterados e iguais. | M |
| RF-10 | Criar o concurso se o `id` não existir; caso exista, acrescentar e atualizar itens nele. | M |
| RF-11 | Importar colando o texto, sem precisar criar um arquivo. | M |
| RF-12 | Oferecer um prompt copiável, com o formato do arquivo e os dados do concurso, para usar em uma IA. | M |
| RF-13 | Alertar sobre enunciados idênticos com `id` diferente no mesmo concurso. | S |

### 3.3 Questões
| ID | Requisito | Prior. |
|---|---|---|
| RF-14 | Suportar múltipla escolha (2 a 5 alternativas, uma correta) e certo/errado. | M |
| RF-15 | Montar uma sessão filtrando por parte da prova, disciplina, tópico, dificuldade, situação (inéditas, erradas, favoritas) e quantidade. | M |
| RF-16 | Após a resposta, mostrar gabarito, explicação, comentário de cada alternativa e fonte. | M |
| RF-17 | Registrar cada tentativa com data, resposta, resultado e tempo gasto. | M |
| RF-18 | Sinalizar uma questão como suspeita, com motivo, e retirá-la das sessões e estatísticas até ser corrigida ou liberada. | M |
| RF-19 | Embaralhar as alternativas, salvo quando a questão proibir. | M |
| RF-20 | Editar uma questão no app para corrigir erros. | S |
| RF-21 | Favoritar questões. | S |
| RF-22 | Marcar a resposta como chute, para que a questão volte à revisão e o app mostre o saldo líquido dos chutes. | S |
| RF-36 | Deixar uma questão em branco e ver o gabarito em seguida. | M |
| RF-37 | Exibir o texto de apoio junto de cada questão que o utiliza. | M |
| RF-38 | Copiar questão, gabarito, explicação e fonte em Markdown, por botão ou atalho, para colar no Obsidian. | M |

### 3.4 Simulados
| ID | Requisito | Prior. |
|---|---|---|
| RF-23 | Gerar simulado com a quantidade de itens por parte e a duração definidas no concurso, avisando se faltarem questões. | S |
| RF-24 | Mostrar o cronômetro, permitir questões em branco e exibir o gabarito somente ao final. | S |
| RF-25 | Calcular a nota por parte e total, com detalhe por disciplina, indicando se cada mínimo foi atingido. | S |

### 3.5 Revisão, flashcards e resumos
| ID | Requisito | Prior. |
|---|---|---|
| RF-26 | Agendar automaticamente a revisão das questões respondidas (RN-05). | M |
| RF-27 | Mostrar a fila de revisões do dia do concurso ativo. | M |
| RF-28 | Estudar flashcards com autoavaliação "Errei", "Difícil" ou "Acertei". | S |
| RF-29 | Ler resumos em Markdown, organizados por disciplina e tópico. | S |

### 3.6 Desempenho e dados
| ID | Requisito | Prior. |
|---|---|---|
| RF-30 | Mostrar, por parte, disciplina e tópico: acertos, erros, em branco e aproveitamento líquido, destacando os pontos fracos. | M |
| RF-31 | Exportar um backup completo em um único arquivo. | M |
| RF-32 | Restaurar um backup, informando que os dados atuais serão substituídos e pedindo confirmação. | M |
| RF-33 | Criar um backup automático no primeiro uso de cada dia, mantendo os 7 mais recentes. | M |
| RF-34 | Mostrar a evolução dos acertos e a sequência de dias estudados. | S |
| RF-35 | Exportar um concurso, sem o histórico, no formato de importação. | C |
| RF-39 | Copiar um resumo em Markdown para o Obsidian. | S |
| RF-40 | Filtrar o desempenho por 7, 30 ou 90 dias, ou todo o histórico, e comparar com o período anterior. | S |
| RF-41 | Projetar a nota de cada parte e do total e compará-la com os mínimos. | S |
| RF-42 | Mostrar cobertura do banco, revisões previstas, força da memória e resultados por dificuldade, horário e dia da semana. | S |
| RF-43 | Começar um treino a partir de um tópico na tela de desempenho. | S |

## 4. Regras de negócio

| ID | Regra |
|---|---|
| RN-01 | **Isolamento:** todo item pertence a exatamente um concurso. Questões, histórico, revisões e estatísticas nunca são combinados entre concursos. |
| RN-02 | **Identidade:** um item é identificado por concurso, tipo e `id`. O mesmo `id` pode existir em concursos diferentes. |
| RN-03 | **Reimportação:** o mesmo `id` atualiza o conteúdo e preserva histórico e favoritos. Itens ausentes do arquivo não são apagados. |
| RN-04 | **Importação atômica:** se houver qualquer erro, nada é gravado. |
| RN-05 | **Revisão espaçada:** intervalos de 1, 3, 7, 15, 30 e 60 dias. A primeira resposta certa agenda a revisão para 1 dia. Depois, acertar avança um nível; "Difícil" ou chute certo mantém o nível; errar ou deixar em branco volta ao primeiro. Acertar antes do vencimento não avança. |
| RN-06 | **Limite pela prova:** a revisão que cairia no dia da prova ou depois é antecipada para a véspera. Quem já respondeu na véspera, ou depois dela, não recebe nova revisão. Se a data da prova mudar, o limite acompanha. |
| RN-07 | **Nota do simulado:** em cada disciplina, `peso x (acertos x pontosPorAcerto - erros x descontoPorErro)`. Em branco vale zero. A nota da parte soma suas disciplinas e pode ser negativa. |
| RN-08 | **Mudança de gabarito:** se uma reimportação ou edição alterar o gabarito, o app avisa e recalcula o resultado das tentativas anteriores. |
| RN-09 | **Ponto fraco:** tópico com pelo menos 10 questões apresentadas e menos de 70% de acertos sobre o total, contando as em branco. |
| RN-10 | **Origem:** todo item gerado por IA é identificado como tal na interface. |
| RN-11 | **Aproveitamento líquido:** `(acertos x pontosPorAcerto - erros x descontoPorErro) / (total x pontosPorAcerto)`, incluindo as em branco no total. |
| RN-12 | **Mínimos:** o simulado só atinge o mínimo quando cumpre o de cada parte e o total. O app deixa claro que isso não garante classificação. |
| RN-13 | **Simulado parcial:** se uma parte tiver menos questões que a prova, o mínimo dela e o total não são comparados. |
| RN-14 | **Sorteio do simulado:** segue `questoesNaProva` quando informado e divide o restante por igual entre as disciplinas, com preferência por questões inéditas. |
| RN-15 | **Tempo do simulado:** corre mesmo com o app fechado. Ao acabar, o simulado é corrigido com as respostas já marcadas. |
| RN-16 | **Histórico do simulado:** as respostas só entram nas estatísticas e revisões ao finalizar. Um simulado descartado não deixa histórico. |
| RN-17 | **Suspeitas no simulado:** questões suspeitas ficam fora da nota. |
| RN-18 | **Edições no app:** a prévia da importação avisa quando o arquivo vai substituir uma questão editada. |
| RN-19 | **Projeção da nota:** multiplica a média de pontos por resposta do período, com o peso da disciplina, pelos itens da parte. Exige 30 respostas na parte. O total só aparece quando todas as partes têm projeção. |
| RN-20 | **Tempo nas estatísticas:** cada resposta conta no máximo 10 minutos. |
| RN-21 | **Sequência:** conta dias seguidos com ao menos uma questão respondida. Hoje ainda sem estudo não a interrompe. Flashcards não contam, pois o app não guarda o histórico deles. |

## 5. Requisitos não funcionais

| ID | Categoria | Requisito |
|---|---|---|
| RNF-01 | Custo | Nenhum serviço pago ou servidor próprio é necessário para usar o app. |
| RNF-02 | Offline | Todas as funções operam sem internet. |
| RNF-03 | Desempenho | Com 10.000 questões, a troca de tela leva até 1 s e a importação de 1.000 questões, até 5 s, no PC do usuário. |
| RNF-04 | Durabilidade | Cada resposta é salva imediatamente; fechar o app não perde respostas já dadas. |
| RNF-05 | Implantação | O app abre por um atalho do sistema, sem comandos no terminal. |
| RNF-06 | Usabilidade | Uso confortável em meia tela (a partir de 700 px de largura), ao lado do Obsidian, com temas claro e escuro. |
| RNF-07 | Usabilidade | Uma sessão de questões pode ser feita só com o teclado. |
| RNF-08 | Privacidade | Nenhum dado de estudo sai do PC, e o servidor local só aceita conexões da própria máquina. |
| RNF-09 | Segurança | Textos importados são higienizados e nunca executam código. |
| RNF-10 | Evolução | Arquivos e banco local têm versão; atualizações migram os dados existentes sem perda. |
| RNF-11 | Qualidade | Importação, nota, revisão e backup têm testes automatizados. |
| RNF-12 | Compatibilidade | Linux, com versões atuais de Firefox ou Chromium. |

## 6. Formato do arquivo de importação

Exemplo completo: [`pacote-exemplo.jsonc`](../exemplos/pacote-exemplo.jsonc). Um arquivo contém **um** concurso; um concurso pode receber **vários** arquivos.

| Bloco | Obrigatório | Campos obrigatórios | Campos opcionais |
|---|---|---|---|
| `versaoFormato` | Sim | valor `1` | |
| `concurso` | Sim | `id`; `nome`, ao criar | `orgao`, `banca`, `cargo`, `dataProva`, `contexto`, `prova` |
| `concurso.prova` | Não | | `duracaoMinutos`, `pontosPorAcerto`, `descontoPorErro`, `notaMinimaTotal`, `partes` (`id`, `nome`, `itens`, `notaMinima`) |
| `disciplinas` | Ao criar o concurso | `id`, `nome`, `topicos` (`id`, `nome`) | `parteId`, `peso` (padrão 1), `questoesNaProva` |
| `textosApoio` | Não | `id`, `texto` | `fonte` |
| `questoes` | Não | `id`, `topicoId`, `tipo`, `enunciado`, `gabarito`, `explicacao` | `textoApoioId`, `alternativas`, `dificuldade`, `fonte`, `origem`, `embaralhar` |
| `flashcards` | Não | `id`, `topicoId`, `frente`, `verso` | `fonte`, `origem` |
| `resumos` | Não | `id`, `topicoId`, `titulo`, `conteudo` | `fonte`, `origem` |

**Validações**
- `tipo` é `multipla_escolha` ou `certo_errado`; `dificuldade` é `facil`, `media` ou `dificil`; `origem` é `ia`, `prova` ou `propria`.
- Em múltipla escolha, `alternativas` é obrigatório (`id` e `texto`; `comentario` é opcional) e `gabarito` é o `id` de uma delas.
- Em certo/errado, `gabarito` é `certo` ou `errado`.
- Um arquivo que atualiza um concurso existente pode trazer só `concurso.id` e os itens novos. Campos opcionais ausentes em concurso e disciplinas mantêm o valor atual.
- `topicoId` deve existir em `disciplinas` ou no concurso já gravado. O `id` do tópico é único em todo o concurso.
- Se `partes` existir, toda disciplina deve ter um `parteId` válido.
- `textoApoioId` deve existir em `textosApoio` ou no concurso já gravado.
- Não pode haver `id` repetido no mesmo bloco do arquivo.
- Campos desconhecidos geram um aviso e são ignorados.
- Em `prova`, os padrões são `pontosPorAcerto: 1` e `descontoPorErro: 0`.

**Cuidado ao gerar com IA:** como as alternativas são embaralhadas, a explicação não deve citar letras ("a alternativa B..."). Use o `comentario` de cada alternativa. Em questões com "todas as anteriores", use `"embaralhar": false`.

## 7. Modelo de dados conceitual

```mermaid
erDiagram
    CONCURSO ||--o{ PARTE : divide
    PARTE |o--|{ DISCIPLINA : agrupa
    CONCURSO ||--|{ DISCIPLINA : possui
    CONCURSO ||--o{ TEXTO_APOIO : possui
    TEXTO_APOIO |o--o{ QUESTAO : contextualiza
    DISCIPLINA ||--|{ TOPICO : contem
    TOPICO ||--o{ QUESTAO : classifica
    TOPICO ||--o{ FLASHCARD : classifica
    TOPICO ||--o{ RESUMO : classifica
    QUESTAO ||--o{ ALTERNATIVA : oferece
    QUESTAO ||--o{ TENTATIVA : recebe
    CONCURSO ||--o{ SIMULADO : possui
    SIMULADO |o--o{ TENTATIVA : agrupa
    QUESTAO ||--o| REVISAO : agenda
    FLASHCARD ||--o| REVISAO : agenda
```

## 8. Critérios de aceitação principais

**CA-01: Importar um novo concurso (RF-07 a RF-10)**
- **Dado** um arquivo válido de um concurso inexistente, **quando** confirmo a prévia, **então** o concurso é criado com as quantidades exibidas.

**CA-02: Arquivo com erro (RF-08, RN-04)**
- **Dado** um arquivo com 50 questões, uma delas com `gabarito` inexistente, **quando** tento importar, **então** vejo qual questão falhou e por quê, e nada é gravado.

**CA-03: Reimportar (RN-03)**
- **Dado** que já respondi à questão `dc-0001`, **quando** importo uma versão com a explicação corrigida, **então** vejo a nova explicação e meu histórico permanece.

**CA-04: Isolamento (RN-01)**
- **Dado** dois concursos com uma questão de mesmo `id`, **quando** respondo à questão no primeiro, **então** nada muda no segundo.

**CA-05: Revisão (RN-05)**
- **Dado** uma questão no nível de 7 dias, **quando** acerto, **então** ela volta em 15 dias; **quando** erro, **então** volta em 1 dia.

**CA-06: Nota e mínimos por parte (RF-25, RN-07, RN-12)**
- **Dado** uma prova com mínimos de 10 na P1, 21 na P2 e 36 no total, e um simulado com P1 de 35 acertos, 10 erros e 5 em branco, e P2 de 40 acertos, 20 erros e 10 em branco, **quando** termino, **então** vejo P1 = 25, P2 = 20 e total = 45, com o mínimo da P2 (21) **não atingido**, apesar de o total passar de 36.

**CA-07: Backup (RF-31, RF-32)**
- **Dado** um backup, **quando** o restauro em uma instalação vazia, **então** encontro os mesmos concursos, histórico e revisões.

**CA-08: Cópia para o Obsidian (RF-38)**
- **Dado** uma questão respondida, **quando** uso o atalho de cópia e colo no Obsidian, **então** a nota mostra enunciado, gabarito, explicação e fonte formatados.
