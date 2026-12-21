# Texto para pedir cartas a outra IA

Copie tudo o que está entre as linhas ---- e cole na outra IA (ChatGPT, Gemini etc.). Anexe também o arquivo `modelo-cartas.json`, ou cole o conteúdo dele logo abaixo do texto.
Troque o que está entre [colchetes].

----

Crie cartas para o meu jogo de adivinhação no estilo do jogo de tabuleiro "Perfil".

**Tema (área):** [Novelas brasileiras]
**Emoji da área:** [📺]
**Quantidade:** [30] cartas, com mais ou menos 1/3 fáceis, 1/3 médias e 1/3 difíceis.
**Público:** [adultos e adolescentes brasileiros, em festa de família]

Regras de cada carta:
1. `tipo`: só pode ser `pessoa`, `lugar`, `coisa` ou `ano`. Personagens de ficção contam como `pessoa`. Animais, objetos, comidas, filmes, novelas, músicas e eventos contam como `coisa`.
2. `dificuldade`: `facil` (quase todo mundo conhece), `medio` (conhecido, mas precisa pensar) ou `dificil` (para quem entende do assunto).
3. `resposta`: o nome mais conhecido. Por exemplo, "Pelé" e não "Edson Arantes do Nascimento".
4. `outras_respostas`: outros jeitos de escrever que também devem valer, como apelido, nome sem sobrenome, nome em inglês e erros comuns de grafia. Escreva em letras minúsculas.
5. `dicas`: **exatamente 20 dicas**, escritas em primeira pessoa, como se a resposta estivesse falando ("Sou…", "Nasci em…", "Fico em…", "Fui criado por…").
   - Nenhuma dica pode conter a resposta ou uma parte óbvia dela.
   - Misture dicas difíceis, médias e fáceis. As dicas são embaralhadas no jogo, então cada uma precisa fazer sentido sozinha.
   - Use até 2 dicas "entregadoras" no fim da lista, como "Meu nome começa com a letra X" ou "Meu nome tem N letras".
   - Cada dica deve ter uma frase curta (no máximo uns 15 palavras) e ser fácil de ler em voz alta.
   - Use só fatos verdadeiros e conhecidos. Se não tiver certeza de um fato, não use.
   - Evite fatos que mudam com o tempo (cargo atual, idade, "o mais recente") e temas de política, religião ou tragédias.
6. Não repita respostas dentro do arquivo.

Formato da resposta:
- Responda **somente com o JSON**, sem texto antes ou depois, no mesmo formato do modelo em anexo: um objeto com `area` (`nome` e `emoji`) e a lista `cartas`.
- Não inclua os campos que começam com `_` (eles são só explicação).
- Confira se o JSON é válido: aspas duplas, vírgulas entre os itens e nenhuma vírgula sobrando no fim de listas.

----

## Depois que a IA responder
1. Copie o JSON, cole no Bloco de Notas e salve como `novelas.json`. Em "Tipo", escolha "Todos os arquivos" e, em "Codificação", escolha UTF-8.
   - Se a IA oferecer um arquivo para baixar, use o arquivo direto.
2. Envie o arquivo para a **pasta de cartas** no Google Drive (a mesma pasta cujo link está no jogo).
3. Na TV, as cartas novas entram sozinhas na próxima vez que o app abrir. Para puxar na hora, toque em **🔄 Atualizar** no celular do anfitrião (sala de espera > 🃏 Baralho).
4. O jogo mostra quantas cartas vieram de cada arquivo e avisa se algum arquivo ou carta foi ignorado.

Dicas:
- Peça uma área por vez. Para ter mais cartas no mesmo tema, peça "mais 30 cartas de [tema], sem repetir estas: [lista de respostas]".
- O jogo aceita o texto com as marcações ```json que algumas IAs colocam em volta. Não precisa apagar.
- Para tirar cartas do jogo, apague o arquivo da pasta do Drive e toque em 🔄 Atualizar.
- A TV guarda uma cópia das cartas: se estiver sem internet, o jogo usa a última cópia baixada.
