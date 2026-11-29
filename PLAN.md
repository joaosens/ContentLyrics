# PLAN.md - Motor de Retenção Meowvibesia (V1)

## Objetivo Atual

Construir o MVP do pipeline de geração de vídeos. O objetivo é pegar um vídeo base curto (gerado no Veo Lite), um áudio (slowed + reverb) e renderizar um vídeo final no formato TikTok (1080x1920) com tipografia cinética, destaques visuais (glow) e câmera dinâmica exata por frame.

## Fase 1: CLI e Motor de Dados (Python)

**Objetivo:** Criar um assistente de terminal (CLI) interativo para processar o áudio e montar o JSON estruturado de injeção de efeitos.

* [ ] Criar ambiente Python (ex: `venv`) e instalar dependências (`openai-whisper` ou SDK do `deepgram`, `moviepy`, `rich` ou `inquirer` para a UI do terminal).
* [ ] Criar script interativo `scripts/generate_timestamps.py` que opera com o seguinte fluxo no terminal:
  1. **Input de Áudio:** Solicita o caminho do arquivo de áudio (ex: `assets/audio.mp3`).
  2. **Corte (Opcional):** Solicita timestamps de início e fim. Se fornecidos, o script corta a música usando `moviepy` antes de processar.
  3. **Transcrição:** Roda a IA para obter timestamps a nível de palavra (word-level) e converte de segundos para frames exatos (assumindo 30 FPS).
  4. **Listagem e Seleção:** Imprime no terminal a lista de palavras geradas acompanhadas do seu `index`, ao mesmo tempo adicione no `INDEX_LYRICS.md` se o usuário quiser ver completo fora do terminal (ex: `[0] I`, `[1] wanna`, `[2] be`, `[3] yours`). 
  5. **Injeção de Highlights:** Solicita ao usuário quais índices devem receber highlight.
  6. **Setup do Highlight:** Para cada índice escolhido, o terminal pergunta qual o tipo de highlight desejado:
      * Opção A: Cor do texto (exige o input da cor, ex: `#FF0000`).
      * Opção B: VFX (exige o input do nome do efeito, ex: `glow`, `glitch`, `blur`).
  7. **Saída:** Salva o payload completo, incluindo as flags customizadas, em `data/lyrics.json`.

## Fase 2: O Motor Visual (TypeScript / Remotion)

**Objetivo:** Construir os componentes visuais e a lógica de câmera sem depender de bibliotecas de tempo real.

* [ ] Inicializar projeto Remotion na pasta raiz (ou `src/`).
* [ ] **Componente de Background (`src/components/BackgroundLoop.tsx`):**
  * Importar o vídeo base de 4s (`assets/bg.mp4`).
  * Aplicar lógica de "Ping-Pong" (Boomerang) mapeando os frames usando `useCurrentFrame` e módulo/matemática para criar um loop infinito.
* [ ] **Componente de Letras (`src/components/KineticLyrics.tsx`):**
  * Ler o `data/lyrics.json`.
  * Renderizar o texto usando fonte serifada clássica (Playfair Display) e efeito de fade (blur) no `startFrame` e `endFrame` de cada palavra via `interpolate`.
  * Ler os campos customizados gerados pela CLI: se houver cor definida, aplicar no texto; se houver VFX, invocar o componente do efeito correspondente.
* [ ] **Componente de Câmera (`src/components/DynamicCamera.tsx`):**
  * Envolver o componente de letras.
  * Aplicar `spring` (zoom in) e `interpolate` (pan XY) baseado na posição espacial da palavra ativa, gerando efeito de paralaxe (o fundo não se move junto).

## Fase 3: Orquestração e Render (Integração)

**Objetivo:** Juntar os módulos e automatizar a saída.

* [ ] Criar composição principal (`src/Root.tsx`) que junta Background, Câmera e Letras.
* [ ] Parametrizar a composição (`defaultProps`) para aceitar diferentes arquivos JSON e áudios.
* [ ] Configurar script no `package.json` para renderizar o vídeo final em lote via CLI do Remotion (`npm run build`).

## Regras de Execução (Lembrete)

* Não perca tempo com UI de painel de controle (Admin Dashboard). Tudo deve rodar via CLI/Scripts.
* Foque na matemática de frames (`frame / fps`) e evite ao máximo pacotes desnecessários.
* A cada checkbox concluído, faça um commit protegendo o estado da aplicação.