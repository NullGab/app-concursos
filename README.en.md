# Concursos

[Português](README.md) | **English**

A personal question bank for people studying for Brazilian public service exams (*concursos públicos*). It runs only on your computer: no account, no cloud, no internet needed.

**The app's interface is in Brazilian Portuguese only.** This page gives the Portuguese labels with a translation.

- True/false and multiple-choice questions, timed mock exams, flashcards and summaries.
- Spaced repetition, with review dates adjusted to your exam date.
- Net score with a penalty for wrong answers and minimum scores per section, as in exams run by Cebraspe, a major Brazilian exam board.
- Performance dashboard with progress over time, weak topics and a projected score.
- Ready-made prompt for generating questions with the AI you already use. The app itself doesn't use AI.

![Performance dashboard with fictional data](docs/desempenho.png)

## Installation

You need [Node.js](https://nodejs.org) 24 or newer. There are no other dependencies to install.

```sh
git clone https://github.com/NullGab/app-concursos.git
cd app-concursos
npm start
```

Open http://localhost:4321 in your browser. The app was built and tested on Linux. The shortcut in step 1 below works only there and uses `curl`; on other systems, use `npm start`.

## How to use

1. On Linux, run `./instalar-atalho.sh` once if you want a shortcut. "Concursos" will appear in your applications menu.
2. Open the app and import `exemplos/pacote-exemplo.jsonc`, a fictional exam with a few questions. Adapt the file to your own exam.
3. In **Gerar com IA** (Generate with AI), choose a topic, copy the prompt and paste it into your AI. Attach the law or study material for that topic.
4. In **Importar** (Import), paste the reply, check the preview and import it.
5. In **Estudar** (Study), start a session, then come back over the following days for your reviews.

## Keyboard shortcuts in a session

| Key | Action |
|---|---|
| C, E | True (*certo*), false (*errado*) |
| A to E | Multiple-choice options |
| Enter | Confirm and continue |
| 0 | Leave blank |
| O | Copy the question for Obsidian |
| F | Add to favorites |
| S | Flag as suspicious |
| X | Mark as a guess, before confirming |

In mock exams, the arrow keys move between questions, a letter selects or clears an answer, 0 leaves it blank and X marks a guess. In flashcards, Space shows the answer and 1, 2 and 3 rate it as wrong, hard or right.

## Performance

The **Desempenho** (Performance) page has three tabs:

- **Visão geral** (Overview): progress, projected score, volume, weak topics, guesses and mock exams.
- **Por matéria** (By subject): subjects and topics, with question bank coverage and a button to practice.
- **Ritmo e memória** (Pace and memory): streak, calendar, upcoming reviews and best times of day.

On the charts, hover or use Tab and the arrow keys to read the values.

## Data

Everything is stored in `dados/concursos.db`, with daily copies in `dados/backups/`. Download a backup now and then from **Dados** (Data) and keep it somewhere other than your PC.

When an app update changes the database format, a copy of the previous database is saved in the backups folder.

## Development

- `npm start` starts the server at http://localhost:4321.
- `npm test` runs the tests.
- `CONCURSOS_DADOS` and `CONCURSOS_PORTA` change the data folder and the port.
- The requirements are in [docs/requisitos.md](docs/requisitos.md), in Portuguese.

## License

[MIT](LICENSE)
