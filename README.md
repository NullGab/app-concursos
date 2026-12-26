# Concursos

**Português** | [English](README.en.md)

Banco de questões pessoal para quem estuda para concursos públicos. Roda só no seu computador: sem conta, sem nuvem e sem internet.

- Questões de certo ou errado e de múltipla escolha, simulados com cronômetro, flashcards e resumos.
- Revisão espaçada, com prazo ajustado à data da prova.
- Nota líquida com desconto por erro e mínimos por parte, como nas provas do Cebraspe.
- Painel de desempenho com evolução, pontos fracos e projeção da nota.
- Pedido pronto para gerar questões na IA que você já usa. O app em si não usa IA.

![Painel de desempenho com dados fictícios](docs/desempenho.png)

## Instalação

Você precisa do [Node.js](https://nodejs.org) 24 ou mais novo. Não há outras dependências para instalar.

```sh
git clone https://github.com/NullGab/app-concursos.git
cd app-concursos
npm start
```

Abra http://localhost:4321 no navegador. O app foi feito e testado no Linux. O atalho do passo 1 abaixo só funciona nele e usa o `curl`; em outros sistemas, use `npm start`.

## Como usar

1. No Linux, execute `./instalar-atalho.sh` uma vez, se quiser um atalho. O app "Concursos" aparece no menu de aplicativos.
2. Abra o app e importe `exemplos/pacote-exemplo.jsonc`, um concurso fictício com algumas questões. Adapte o arquivo para o seu concurso.
3. Em **Gerar com IA**, escolha um tópico, copie o pedido e cole na sua IA. Anexe a lei ou o material do tópico.
4. Em **Importar**, cole a resposta, confira a prévia e importe.
5. Em **Estudar**, comece uma sessão e volte nos dias seguintes para as revisões.

## Teclado na sessão

| Tecla | Ação |
|---|---|
| C, E | Certo, errado |
| A a E | Alternativas de múltipla escolha |
| Enter | Confirmar e avançar |
| 0 | Deixar em branco |
| O | Copiar a questão para o Obsidian |
| F | Favoritar |
| S | Sinalizar suspeita |
| X | Marcar como chute, antes de confirmar |

No simulado, as setas mudam de questão, a letra marca ou desmarca a resposta, 0 deixa em branco e X marca chute. Nos flashcards, Espaço mostra a resposta e 1, 2 e 3 avaliam.

## Desempenho

- **Visão geral:** evolução, projeção da nota, volume, pontos fracos, chutes e simulados.
- **Por matéria:** disciplinas e tópicos, com cobertura do banco e um botão para treinar.
- **Ritmo e memória:** sequência, calendário, revisões previstas e melhores horários.

Nos gráficos, passe o mouse ou use Tab e as setas para ler os valores.

## Dados

Tudo fica em `dados/concursos.db`, com cópias diárias em `dados/backups/`. Baixe um backup de vez em quando, em **Dados**, e guarde fora do PC.

Ao atualizar o app, uma cópia do banco anterior é guardada na pasta de backups.

## Desenvolvimento

- `npm start` inicia o servidor em http://localhost:4321.
- `npm test` executa os testes.
- `CONCURSOS_DADOS` e `CONCURSOS_PORTA` mudam a pasta de dados e a porta.
- Os requisitos estão em [docs/requisitos.md](docs/requisitos.md).

## Licença

[MIT](LICENSE)
