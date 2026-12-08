# Leitura Invisível (Teleprompter)

Teleprompter com câmera que roda direto no navegador do celular ou do computador.
Cole o roteiro, abra a câmera, grave lendo e salve o vídeo. Nada é enviado para servidor:
o texto fica salvo no próprio aparelho e o vídeo é gravado localmente.

## O que ele faz

- Tela de entrada: WhatsApp com DDD + senha do Clube (uma vez por aparelho); cada acesso vai para a planilha do Google

- Vários roteiros salvos (abas), com contagem de palavras e tempo estimado de fala
- Texto rolando por cima da câmera, logo abaixo da lente, começando na 2ª linha do topo (o espaço inicial pode ser mudado nos Ajustes)
- **Texto que acompanha a voz:** o app ouve a pessoa e o texto sobe no ritmo da fala (a linha lida fica na 1ª linha do topo, colada na câmera, e ao terminar um parágrafo o próximo já sobe, parando 1 linha abaixo do topo); as palavras já ditas ficam apagadas. Precisa de internet. Botão "Voz" na tela da câmera. No Android com a câmera ligada o Chrome não consegue reconhecer a fala e gravar ao mesmo tempo, então ali o texto anda enquanto a pessoa fala e para quando ela para (ritmo ajustável em − Vel +; a linha lida fica na 2ª linha do topo)
- Toque no texto para pausar/continuar; arraste para voltar ou avançar
- Botões rápidos de velocidade e tamanho de letra durante a leitura
- Ajustes: velocidade, letra, espaço entre linhas, escurecimento do fundo, altura da área do texto,
  alinhamento, espelhar texto (para usar com vidro de teleprompter), contagem regressiva,
  imagem preencher/inteira, formato 9:16 (recortado do sensor inteiro, o mais aberto possível) ou 3:4, câmera da frente/trás
- Modo "Só texto" (sem câmera), para ensaiar ou usar com outra câmera
- Gravação com contagem regressiva, cronômetro e tela de revisão
- Salvar (download) ou compartilhar o vídeo (no iPhone vai para o app Fotos)
- Funciona como app instalado (PWA) e abre sem internet depois do primeiro acesso

### Atalhos de teclado (PC ou controle Bluetooth)

| Tecla | Ação |
|---|---|
| Espaço / Enter | Rolar / pausar |
| ↑ ↓ / PageUp PageDown | Voltar / avançar |
| ← → / − + | Velocidade |
| Home | Voltar ao início |
| R | Gravar / parar |
| Esc | Fechar ajustes / voltar ao texto |

## Publicar no GitHub Pages

1. Crie um repositório novo no GitHub (ex.: `teleprompter-2`).
2. Envie todos os arquivos desta pasta para a raiz do repositório.
3. No repositório: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   branch `main`, pasta `/ (root)`, e salve.
4. Em 1–2 minutos o app fica em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

A câmera só funciona em `https://` — o GitHub Pages já entrega assim.

Ao publicar mudanças, aumente a versão em `sw.js` (`teleprompter-v38` → `v39`, e assim por diante) para os
celulares pegarem a versão nova.

## Arquivos

| Arquivo | Para quê |
|---|---|
| `index.html` | O app inteiro (HTML, CSS e JavaScript) |
| `manifest.webmanifest` | Nome, cores e ícones para instalar como app |
| `sw.js` | Cache para abrir sem internet |
| `mp4fix.js` | Converte o vídeo gravado em MP4 padrão, com os quadros em ritmo regular (roda liso na galeria e no CapCut) |
| `icon.svg`, `icon-*.png` | Ícones |
| `logo.png` | Logo do Clube Digital Flix na tela inicial |
