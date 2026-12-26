// Textos gerados para copiar: a questão para o Obsidian e o pedido para a IA.

export const LETRAS = ['A', 'B', 'C', 'D', 'E'];
export const NOMES_GABARITO = { certo: 'Certo', errado: 'Errado' };

export function questaoParaMarkdown(q, alternativas = q.alternativas) {
  const citar = (t) => t.split('\n').map((l) => `> ${l}`.trimEnd()).join('\n');
  const partes = [`**${q.disciplina} · ${q.topico}**`];
  if (q.textoApoio) partes.push(citar(q.textoApoio.texto) + (q.textoApoio.fonte ? `\n>\n> Fonte: ${q.textoApoio.fonte}` : ''));
  partes.push(q.enunciado);
  let gabarito = NOMES_GABARITO[q.gabarito];
  if (q.tipo === 'multipla_escolha') {
    partes.push(alternativas.map((a, n) => `- **${LETRAS[n]})** ${a.texto}${a.comentario ? `\n  - ${a.comentario}` : ''}`).join('\n'));
    const n = alternativas.findIndex((a) => a.id === q.gabarito);
    gabarito = `${LETRAS[n]}) ${alternativas[n].texto}`;
  }
  partes.push(`**Gabarito:** ${gabarito}`, `**Explicação:** ${q.explicacao}`);
  if (q.fonte) partes.push(`**Fonte:** ${q.fonte}`);
  return `${partes.join('\n\n')}\n`;
}

export function resumoParaMarkdown(r) {
  return [`# ${r.titulo}`, r.conteudo.trim(), r.fonte && `**Fonte:** ${r.fonte}`].filter(Boolean).join('\n\n') + '\n';
}

export function pedidoParaIA({ concurso, disciplina, topico, tipo, questoes, flashcards, resumos, prefixo }) {
  const exemplo = { versaoFormato: 1, concurso: { id: concurso.id } };
  const comum = { topicoId: topico.id };
  if (questoes) {
    exemplo.questoes = [{
      id: `${prefixo}-q001`, ...comum, tipo, dificuldade: 'media', enunciado: '...',
      ...(tipo === 'multipla_escolha' && { alternativas: ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, texto: '...', comentario: '...' })) }),
      gabarito: tipo === 'multipla_escolha' ? 'c' : 'errado', explicacao: '...', fonte: 'Lei nº ..., art. ...', origem: 'ia',
    }];
  }
  if (flashcards) exemplo.flashcards = [{ id: `${prefixo}-f001`, ...comum, frente: '...', verso: '...', fonte: '...', origem: 'ia' }];
  if (resumos) exemplo.resumos = [{ id: `${prefixo}-r001`, ...comum, titulo: '...', conteudo: 'Markdown, com \\n nas quebras de linha', fonte: '...', origem: 'ia' }];

  const pedidos = [
    questoes && `${questoes} ${questoes === 1 ? 'questão' : 'questões'} (${tipo === 'multipla_escolha' ? 'múltipla escolha' : 'certo ou errado'})`,
    flashcards && `${flashcards} ${flashcards === 1 ? 'flashcard' : 'flashcards'}`, resumos && `${resumos} ${resumos === 1 ? 'resumo' : 'resumos'}`,
  ].filter(Boolean).join(', ');

  const regras = [
    'Responda somente com um bloco de código JSON válido, no formato do exemplo, sem texto antes ou depois.',
    `Mantenha "concurso.id" e "topicoId" iguais aos do exemplo. Numere os ids em sequência a partir de "${prefixo}-".`,
    'Baseie cada item em fonte verificável e informe-a em "fonte" (lei e artigo, norma, súmula ou obra). Não invente artigos, números, datas ou julgados. Se não tiver certeza de um ponto, não crie item sobre ele, mesmo que entregue menos itens.',
    'Use a legislação vigente. Se ela puder ter mudado depois dos seus dados, prefira outro ponto.',
  ];
  if (questoes) {
    regras.push(`Imite o estilo da banca${concurso.banca ? ` ${concurso.banca}` : ''}: cobre compreensão e aplicação, inclusive com situações hipotéticas, além de memorização.`, 'Varie a dificuldade entre "facil", "media" e "dificil", e não repita o mesmo ponto.');
    if (tipo === 'certo_errado') regras.push('Cada enunciado é uma única afirmação para julgar. Equilibre os gabaritos "certo" e "errado", em ordem imprevisível. Nos errados, altere um detalhe relevante, sem pegadinhas triviais. Não use "alternativas".');
    else regras.push('As alternativas são embaralhadas no app: não cite letras ou posições na explicação e explique cada alternativa em "comentario". Só uma pode estar correta. Todas devem ser plausíveis e de tamanho parecido.');
  }

  return `Você elabora material de estudo para concursos públicos brasileiros. Crie ${pedidos} em português do Brasil.

Concurso: ${concurso.nome}
${concurso.banca ? `Banca: ${concurso.banca}\n` : ''}${concurso.cargo ? `Cargo: ${concurso.cargo}\n` : ''}${concurso.contexto ? `Contexto: ${concurso.contexto}\n` : ''}Disciplina: ${disciplina.nome}
Tópico: ${topico.nome}

Regras:
${regras.map((r, n) => `${n + 1}. ${r}`).join('\n')}

Exemplo do formato:
\`\`\`json
${JSON.stringify(exemplo, null, 2)}
\`\`\`
`;
}
