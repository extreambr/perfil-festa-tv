# Game App TV

Central de jogos de festa para a TV (Fire TV / Android TV). Os jogadores entram lendo o QR Code com o celular, no mesmo Wi-Fi. Quem entra primeiro vira o **anfitrião** (👑) e escolhe o jogo; o controle remoto também escolhe (setas e OK).

Jogos disponíveis:
- **Perfil**: adivinhação com até 20 dicas (detalhes abaixo).
- **UNO**: Clássico, Flip e Sem Piedade (detalhes no fim).

Para trocar de jogo: botão **🎮 Trocar de jogo** no celular do anfitrião, ou **OK/Menu > Trocar de jogo** no controle.

## Perfil: como se joga
1. Abra o **Perfil Festa** na TV. Aparece o QR Code.
2. Cada pessoa lê o QR Code, escolhe um bichinho e digita o nome. Na sala do Perfil, cada um marca as **áreas de interesse** (Geografia, História, Esportes, Música, Cinema & TV, Ciência & Natureza, Brasil & Cultura, Comida & Bebida, Tecnologia, mais as da pasta online).
3. Quem entrou primeiro vira o **anfitrião** (👑) e escolhe as regras no celular:
   - **Modo:** Individual, Duplas ou Grupos (de 2 a 8 grupos).
   - **Duração:** Curta (80 pontos), Média (150) ou Longa (250).
   - **Dificuldade:** 🟢 Fácil (só cartas fáceis), 🟡 Médio (fáceis e médias), 🔴 Difícil (médias e difíceis) ou 🌈 Todas.
   - **Tempo por vez** (ou sem limite), **dicas especiais** e se as dicas aparecem no telão.
4. O anfitrião toca em **Sortear times e começar**. O sistema embaralha os jogadores, monta os times e mostra no telão. Dá para sortear de novo antes de começar.
5. A cada carta, o sistema escolhe sozinho uma carta das áreas escolhidas pelo grupo (as áreas mais marcadas saem mais vezes) e um **leitor**, em rodízio entre os times.
   - O celular do leitor vira a **carta**: mostra o tipo (pessoa, lugar, coisa ou ano), a resposta (escondida até tocar nela) e as 20 dicas numeradas.
   - O time da vez escolhe um número de 1 a 20 no próprio celular. A dica aparece no telão (ou o leitor lê em voz alta, se as dicas no telão estiverem desligadas).
   - O time fala o palpite para o leitor ou digita no celular. Se o palpite digitado bater com a resposta, o acerto conta sozinho. Se não, o leitor toca em **Acertou** ou **Errou**.
   - Errou ou passou, a vez vai para o próximo time. O time do leitor não palpita naquela carta.
6. **Pontos:** quanto menos dicas, mais vale. Acertar com 1 dica vale 20 pontos; com 2 dicas, 19; e assim por diante. Se ninguém acertar depois das 20, ninguém pontua.
7. Vence quem chegar primeiro à meta. No fim, o telão mostra o pódio, e o anfitrião pode jogar de novo com os mesmos times ou voltar às regras.

### Dicas especiais (podem ser desligadas)
- 🚫 **Perca a vez:** o time que escolheu esse número passa a vez sem palpitar.
- ⚡ **Palpite a qualquer hora:** o time ganha um palpite extra. Aparece um botão no celular dele para usar quando quiser, mesmo fora da vez.

### Se alguém cair
- O celular volta sozinho para o jogo quando reconecta (o nome fica salvo no aparelho).
- Se a pessoa abrir em outro navegador, basta entrar com o **mesmo nome**: ela recupera o lugar, o time e os pontos.
- Se o leitor sair, o anfitrião passa a poder confirmar os palpites (sem ver a resposta) ou pular a carta.
- Quem entra no meio do jogo vai para o time com menos gente (no modo individual, entra jogando sozinho).

### Controle remoto da TV
- **OK** ou **Menu** abre o menu: pular carta, próxima carta, encerrar o jogo e voltar às regras.
- **Voltar** duas vezes fecha o app.

## Instalar na TV
Igual ao Karaokê: o GitHub Actions gera o APK a cada envio para a branch `main` e publica no link fixo
`https://github.com/<sua-conta>/perfil-festa-tv/releases/download/tv-latest/PerfilFestaTV.apk`.
Na TV, abra o app **Downloader**, digite o link e instale.

O app usa a porta 3457 (o Karaokê usa a 3456), então os dois podem ficar instalados na mesma TV.

### Configurar o repositório (uma vez)
1. Crie o repositório `perfil-festa-tv` no GitHub e envie todos os arquivos desta pasta.
2. Em **Settings > Secrets and variables > Actions**, cadastre os segredos `KEYSTORE_BASE64` e `KEYSTORE_PASSWORD` com os valores do arquivo `segredos-perfil-festa.txt` (chave própria do Perfil Festa, alias `perfil`). Guarde esse arquivo fora do repositório.
3. Em **Settings > Actions > General > Workflow permissions**, marque **Read and write permissions** (para publicar o APK).
4. Vá em **Actions > App Android TV (Perfil Festa) > Run workflow**, ou envie qualquer alteração para a `main`.

## Testar no computador (sem a TV)
Com o Node.js 18 ou mais novo:
```
npm install
npm start
```
Aparecem dois endereços: abra o do **telão** no navegador do PC e leia o QR Code com o celular (no mesmo Wi-Fi). Se o celular não abrir, libere a porta 3457 no firewall do Windows, como no Karaokê.

## Adicionar cartas (pasta pública no Google Drive)
A TV busca cartas extras numa pasta pública. Não precisa atualizar o app.

**Montar a pasta (uma vez)**
1. No Google Drive, crie uma pasta, por exemplo "Cartas Perfil Festa".
2. Clique com o botão direito na pasta > **Compartilhar** > em "Acesso geral", escolha **Qualquer pessoa com o link** (Leitor) > **Copiar link**.
3. No celular do anfitrião, na sala de espera, vá em **🃏 Baralho > Pasta de cartas online**, cole o link e toque em **💾 Salvar e buscar**. A TV guarda o link.

**Colocar cartas novas**
1. Peça as cartas a uma IA com o texto de `modelos/PROMPT-para-IA.md` e o arquivo `modelos/modelo-cartas.json`.
2. Salve a resposta como `.json` (por exemplo `novelas.json`) e envie para a pasta do Drive. Pode ter quantos arquivos quiser, um por tema.
3. A TV baixa tudo sozinha quando o app abre. Para buscar na hora, toque em **🔄 Atualizar** no celular do anfitrião. A tela mostra quantas cartas vieram de cada arquivo e os erros, se houver.
4. Para tirar cartas, apague o arquivo da pasta e toque em 🔄 Atualizar.

A TV guarda uma cópia: sem internet, o jogo usa as cartas da última busca. Também funciona com um link de pasta do GitHub (`github.com/<conta>/<repositório>/tree/main/<pasta>`) ou com o link direto de um único arquivo `.json`.

Se a área do arquivo tiver o mesmo nome de uma que já existe (por exemplo, "Música"), as cartas entram nela.

Formato de cada carta: `tipo` (pessoa, lugar, coisa ou ano), `dificuldade` (facil, medio ou dificil), `resposta`, `outras_respostas` (outros jeitos de escrever que valem no palpite digitado) e 20 `dicas` em primeira pessoa. Cartas com menos de 10 dicas são ignoradas.

Para cartas que devem vir em toda instalação, coloque o arquivo em `src/cartas/` e envie para o GitHub.

## Arquivos
- `src/server.js`: regras do jogo, times, rodízio do leitor, pontuação e envio do estado para as telas (socket.io).
- `src/cards.js`: carrega as cartas e confere o palpite digitado.
- `src/store.js`: guarda as regras escolhidas, as cartas já usadas e o histórico de partidas (`perfil-data.json`).
- `public/screen.html` + `js/screen.js`: telão.
- `public/player.html` + `js/player.js`: celular (entrada, sala de espera, carta do leitor e jogada).
- `android/`: app da TV (Node embutido com nodejs-mobile + WebView), igual ao do Karaokê.
- `.github/workflows/android-tv.yml`: gera e publica o APK.

## UNO
O anfitrião escolhe no celular:
- **UNO Clássico** (regras oficiais): 108 cartas, 7 para cada um. Vale a mesma cor ou o mesmo número/símbolo. +2, Pular, Inverter (com 2 jogadores funciona como Pular), Coringa e Coringa +4 (só pode ser jogado se você não tiver a cor da mesa). Sem carta, compra 1; se ela servir, pode jogar ou passar.
- **UNO Flip**: cartas de dois lados. No lado claro: +1, Pular, Inverter, Virar, Coringa e Coringa +2. O **Virar** vira a mesa, o monte e as mãos para o lado escuro: +5, Pular todos, Inverter, Virar, Coringa e Coringa que compra até sair a cor.
- **UNO Sem Piedade** ("No Mercy"): 168 cartas com +2, +4, Pular, Pular todos, Inverter, Descartar tudo (sai junto tudo da mesma cor), Coringa inverte +4, Coringa +6, Coringa +10 e Roleta de cor (o próximo escolhe uma cor e compra até sair ela). Empilhar e 7-0 valem sempre, quem não tem jogada compra até achar uma, e quem junta **25 cartas está fora** da rodada.

**Regras da casa** (opcionais no Clássico e no Flip): empilhar cartas de compra (devolve com uma igual ou maior), 7-0 (7 troca a mão com quem você escolher, 0 faz todo mundo passar a mão no sentido do jogo) e cortar a vez (carta idêntica à da mesa entra fora da vez).

**UNO!**: com 2 cartas, toque em **📣 UNO!** antes de jogar (ou logo depois, com 1). Se esquecer, os outros veem o botão **🚨 Pegar no flagra!** e você compra 2.

**Pontos**: quem zera a mão ganha os pontos das cartas que sobraram com os outros (números pelo valor, ações 20, coringas 50). Vence quem chegar primeiro à meta (200, 500 ou 1000). Se alguém cair ou demorar com o tempo ligado, o jogo joga por ele no automático.
