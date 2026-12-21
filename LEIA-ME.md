# Perfil Festa

Jogo de adivinhação no estilo Perfil para festas. A TV é o tabuleiro e o celular de cada jogador é a carta.
Funciona igual ao Karaokê Festa: o app roda sozinho na TV (Fire TV / Android TV), e os jogadores entram lendo o QR Code com o celular, no mesmo Wi-Fi.

## Como se joga
1. Abra o **Perfil Festa** na TV. Aparece o QR Code.
2. Cada pessoa lê o QR Code, digita o nome e marca as **áreas de interesse** (Geografia, História, Esportes, Música, Cinema & TV, Ciência & Natureza, Brasil & Cultura, Comida & Bebida, Tecnologia). Quem não marcar nenhuma joga com todas.
3. Quem entrou primeiro vira o **anfitrião** (👑) e escolhe as regras no celular:
   - **Modo:** Individual, Duplas ou Grupos (de 2 a 8 grupos).
   - **Meta de pontos** (30 a 150), **tempo por vez** (ou sem limite), **dicas especiais** e se as dicas aparecem no telão.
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

## Adicionar cartas
As cartas ficam em `src/cartas/`, um arquivo por área. Para criar outra área, copie um arquivo e mude o `area`:
```json
{
  "area": { "id": "novelas", "name": "Novelas", "emoji": "📺" },
  "cards": [
    {
      "id": "nov-exemplo",
      "type": "pessoa",
      "answer": "Nome que aparece como resposta",
      "aliases": ["outros jeitos de escrever", "apelido"],
      "clues": ["Dica 1", "Dica 2", "... até 20 dicas"]
    }
  ]
}
```
- `type`: `pessoa`, `lugar`, `coisa` ou `ano`.
- `aliases`: respostas que também valem no palpite digitado (o jogo já ignora acentos, maiúsculas e um errinho de digitação).
- Use 20 dicas por carta, escritas na primeira pessoa ("Sou…", "Nasci em…").

Envie para o GitHub e instale o APK novo na TV. As cartas já jogadas não se repetem até o baralho daquelas áreas acabar.

No computador, também dá para pôr arquivos extras na pasta `.devdata/cartas-extras/` sem mexer no código.

## Arquivos
- `src/server.js`: regras do jogo, times, rodízio do leitor, pontuação e envio do estado para as telas (socket.io).
- `src/cards.js`: carrega as cartas e confere o palpite digitado.
- `src/store.js`: guarda as regras escolhidas, as cartas já usadas e o histórico de partidas (`perfil-data.json`).
- `public/screen.html` + `js/screen.js`: telão.
- `public/player.html` + `js/player.js`: celular (entrada, sala de espera, carta do leitor e jogada).
- `android/`: app da TV (Node embutido com nodejs-mobile + WebView), igual ao do Karaokê.
- `.github/workflows/android-tv.yml`: gera e publica o APK.
