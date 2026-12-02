# Meowvibesia — AutomateLyrics

Pipeline de automação para geração de vídeos verticais (`1080x1920`, `30 FPS`) com estética **Aesthetic / Dreamcore** voltada para retenção no TikTok. O projeto combina **Forced Alignment** (`stable-ts` + `openai-whisper`) e renderização determinística frame-a-frame em **React / TypeScript** com **Remotion 4.0.290**.

---

## Visão Geral do Pipeline

1. **Processamento e Alinhamento (`scripts/transcriber.py`):**
   - Alinha a letra oficial (`.txt`) palavra a palavra contra o áudio (`.mp3`) sem alucinações, convertendo timestamps para frames exatos a `30 FPS`.
   - Agrupa as palavras por frases respeitando as quebras de linha do `.txt` e posiciona cada caixa de texto no canvas `1920x1080` evitando colisões AABB com `FORBIDDEN_ZONES`.
   - Sorteia perfis ponderados de box (`SMALL`, `MEDIUM`, `LARGE`) aplicando distância euclidiana mínima condicional em relação à frase anterior.
   - Permite injetar destaques por palavra (`color` ou `vfx`) e configurar o Fade Out global (`fade_out_frames`).
   - Gera o payload completo em `data/lyrics_payload.json` e a referência indexada em `INDEX_LYRICS.md`.

2. **Motor Visual (`src/` via Remotion):**
   - **`WhipPan` (composição principal ativa — `src/compositions/WhipPan/`):**
     - Renderiza um Mundo `1920x1080` dentro de uma Viewport `1080x1920` com loop Ping-Pong (Boomerang) determinístico via `Freeze` + `OffthreadVideo`.
     - **Parallax 3D (`CameraDynamics.tsx`):** desacopla o movimento do background (`zIndex: 1`, fator de inércia `0.85`) do movimento das legendas (`zIndex: 10`, fator `1.0`), mantendo *establishing shot* inicial/final em `intro_outro_focus`, transições com `spring`, zoom no eixo Z, *Cinematic Drift*, *Velocity-Based Motion Blur* e blindagem matemática anti-bordas pretas.
     - **Word-by-Word Unblur + Film Halation (`StaticLyrics.tsx`):** cada palavra sai da névoa (`blur(12px) -> blur(0px)` nos primeiros `9` frames a partir de `startFrame`) e recebe um sangramento analógico de luz (*Film Halation*) apenas enquanto está ativa, com decaimento suave via `Easing.out(Easing.cubic)` após o término da palavra. Também suporta destaques especiais via `LyricVfx`.
     - **Fade Out Global (`src/utils/rhythmEffects.ts`):** reduz suavemente a opacidade da composição inteira e o `volume` do `<Audio>` nos últimos `fade_out_frames` frames.
   - **`CaptionsDynamics` (backup — `src/compositions/CaptionsDynamics/`):** composição alternativa com câmera/legendas cinéticas e suporte ao Fade Out global.

3. **Renderização Otimizada (`turbo-render.mjs`):**
   - Dispara o render da composição `WhipPan` com concorrência máxima (`--concurrency=100%`), `--image-format=jpeg`, `--x264-preset=ultrafast` e `--pixel-format=yuv420p`.

---

## Estrutura de Diretórios

```text
AutomateLyrics/
├── assets/                     # Áudios (.mp3), vídeos base (.mp4) e letras (.txt)
├── data/                       # Payloads JSON gerados (lyrics_payload.json)
├── out/                        # Vídeos renderizados (.mp4)
├── scripts/
│   ├── transcriber.py          # CLI principal (Forced Alignment, AABB, Highlights, Fade Out)
│   ├── generate_timestamps.py  # Script anterior da V1
│   └── generate_demo_assets.py # Gerador de assets de demonstração
├── src/
│   ├── Root.tsx                # Registro das composições WhipPan e CaptionsDynamics
│   ├── components/
│   │   ├── BackgroundLoop.tsx  # Loop Ping-Pong com Freeze + OffthreadVideo
│   │   └── vfx/LyricVfx.tsx    # Efeitos visuais por palavra
│   ├── compositions/
│   │   ├── WhipPan/            # Composição principal (CameraDynamics + StaticLyrics)
│   │   └── CaptionsDynamics/   # Composição backup (DynamicCamera + KineticLyrics)
│   ├── types/lyrics.ts         # Schemas Zod e tipos TypeScript
│   └── utils/rhythmEffects.ts  # Matemática frame-accurate de Fade Out global
├── .env.example                # Modelo de variáveis de ambiente
├── package.json                # Scripts Remotion e build:turbo
├── remotion.config.ts          # Config padrão do Remotion (publicDir ./assets, cache 256MB)
├── requirements.txt            # Dependências Python
└── turbo-render.mjs            # Automação de render rápido
```

---

## Pré-requisitos e Instalação

- **Node.js** (compatível com `@types/node` v22+)
- **Python 3.12** (não requer `ffmpeg` global no `PATH`, pois utiliza `imageio-ffmpeg`)

### 1. Instalar dependências Node / Remotion

```bash
npm install
```

### 2. Criar ambiente virtual Python e instalar dependências

```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

### 3. Configurar variáveis de ambiente

Copie `.env.example` para `.env` e ajuste conforme seu vídeo base:

```powershell
Copy-Item .env.example .env
```

---

## Variáveis de Ambiente (`.env`)

| Grupo | Variáveis | Descrição |
| :--- | :--- | :--- |
| **Pipeline** | `VIDEO_FPS`, `WHISPER_MODEL`, `ALIGN_LANGUAGE`, `DEFAULT_AUDIO_PATH`, `DEFAULT_LYRICS_PATH`, `DEFAULT_BG_VIDEO`, `DEFAULT_BG_DURATION_SECONDS` | FPS (`30`), modelo Whisper (`base`), idioma e caminhos padrão em `assets/`. |
| **Canvas e Colisão** | `BG_WIDTH`, `BG_HEIGHT`, `FORBIDDEN_ZONES`, `INTRO_OUTRO_FOCUS_ZONE`, `INTRO_FOCUS_DURATION_FRAMES`, `OUTRO_FOCUS_DURATION_FRAMES`, `MAX_COLLISION_RETRIES` | Dimensões do Mundo (`1920x1080`), retângulos proibidos (`X,Y,W,H;` separados por `;`), área de foco inicial/final e duração da janela de Intro/Outro em frames (fallback `150` frames = `5s` a `30 FPS`). |
| **Perfis de Box** | `BOX_SMALL_SIZE/WEIGHT/MIN_DISTANCE`, `BOX_MEDIUM_*`, `BOX_LARGE_*` | Tamanhos (`150x75`, `300x150`, `500x200`), pesos de sorteio (`35/35/30`) e distância mínima condicional em pixels. |
| **Tipografia (`REMOTION_FONT_*`)** | `REMOTION_FONT_FAMILY`, `REMOTION_FONT_SIZE_SMALL/MEDIUM/LARGE`, `REMOTION_FONT_HIGHLIGHT_SIZE_BOOST`, `REMOTION_FONT_WEIGHT_NORMAL/ACTIVE`, `REMOTION_FONT_COLOR_ACTIVE/INACTIVE`, `REMOTION_FONT_LETTER_SPACING`, `REMOTION_FONT_LINE_HEIGHT`, `REMOTION_FONT_HIGHLIGHT_ITALIC` | Fonte (Google Fonts pré-configuradas: `Playfair Display`, `Cormorant Garamond`, `EB Garamond`, `Cinzel`, `Lora` ou fonte customizada), tamanhos por perfil de box, pesos, cores, espaçamento e itálico de highlight lidos pelo Remotion. |
| **VFX (`VFX_*`)** | `VFX_GLOW_*`, `VFX_LIGHT_LEAK_*`, `VFX_LENS_FLARE_*`, `VFX_BLUR_*`, `VFX_GLITCH_*` | Cores hexadecimais, opacidades, espalhamento (*blur/radius*), dimensões e amplitudes dos efeitos de palavra em `LyricVfx.tsx` (veja `.env.example`). |

---

## Referência da CLI (`scripts/transcriber.py`)

### Argumentos aceitos (`args`)

| Flag / Argumento | Tipo / Valores Aceitos | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `--audio` | `str` (caminho) | `DEFAULT_AUDIO_PATH` (`assets/audio.mp3`) | Caminho do arquivo de áudio (`.mp3`, etc.). |
| `--lyrics` | `str` (caminho) | `DEFAULT_LYRICS_PATH` (`assets/lyrics.txt`) | Caminho da letra oficial (`.txt`) usada no Forced Alignment. |
| `--bg-video` | `str` (caminho) | `DEFAULT_BG_VIDEO` (`assets/bg.mp4`) | Caminho do vídeo de fundo (`.mp4`) copiado/resolvido em `assets/`. |
| `--mute` | `S`, `N`, `s`, `n` | `S` (em `--non-interactive` ou prompt) | Define se o vídeo de fundo será mutado (`is_muted`). |
| `--model` | `str` (ex: `tiny`, `base`, `small`, `medium`) | `WHISPER_MODEL` (`base`) | Modelo do Whisper carregado pelo `stable-ts`. |
| `--language` | `str` (ex: `en`, `pt`) | `ALIGN_LANGUAGE` (`en`) | Idioma esperado da música para alinhamento. |
| `--output` | `str` (caminho) | `data/lyrics_payload.json` | Caminho do JSON de saída gerado pelo pipeline. |
| `--highlights` | `str` (lista separada por `,`) | `None` (vazio em `--non-interactive`) | Highlights em lote no formato `'<idx> color <#HEX>, <idx> vfx <efeito>'`. |
| `--seed` | `int` | `None` (aleatório) | Seed opcional do RNG para reproduzir as mesmas posições/boxes. |
| `--fade-out` | `float` (`>= 0`) | `None` (`0` em `--non-interactive`) | Duração do Fade Out global em segundos (convertida para `segundos * 30` frames). |
| `--non-interactive` | flag booleana (`store_true`) | `False` | Executa sem prompts no terminal usando defaults/flags informadas. |

### Padrões aceitos para Highlights (`--highlights` e modo interativo)

Após o alinhamento, cada palavra recebe um índice numérico sequencial `[0..N-1]` exibido no terminal e salvo em `INDEX_LYRICS.md`.

- **Sintaxe por comando:**
  - Cor sólida: `<índice> color <#HEX>`
  - Efeito visual: `<índice> vfx <nome_do_efeito>`
- **Separadores aceitos:** espaços ou `:` entre os 3 tokens (ex.: `3 color #FF0055`, `3:color:#FF0055`, `4 vfx glow`, `4:vfx:glow`).
- **Múltiplos highlights via `--highlights`:** separe cada comando por vírgula `,`.
  - Exemplo: `--highlights "3 color #FF0055, 7 vfx glow, 12 vfx light_leak"`
- **Regras de validação:**
  - `<índice>`: inteiro válido dentro de `[0 .. total_palavras - 1]`.
  - `<#HEX>`: hexadecimal válido com `#` de 3 ou 6 dígitos (`#RGB` ou `#RRGGBB`, normalizado para maiúsculas).
  - `<nome_do_efeito>`: caracteres alfanuméricos, `_` ou `-` (`^[a-zA-Z0-9_-]+$`, normalizado para minúsculas).
- **Modo interativo:** digite um comando por vez e pressione `Enter`; para encerrar, digite `done` ou envie vazio (`Enter`).

---

## VFX Disponíveis (`src/components/vfx/LyricVfx.tsx`)

Todos os efeitos são determinísticos e derivados de `useCurrentFrame()` e `localFrame` (frames desde o `startFrame` da palavra), com parâmetros calibráveis no `.env` via `VFX_*` (`src/config/vfx.ts`):

| Nome (`vfx`) | Comportamento Visual | Detalhes Técnicos & Principais Vars `.env` |
| :--- | :--- | :--- |
| `glow` | **Brilho Etéreo Pulsante** | 3 camadas de `textShadow` + `drop-shadow` em onda senoidal (`VFX_GLOW_COLOR`, `VFX_GLOW_INNER_RADIUS_MIN/MAX`, `VFX_GLOW_OUTER_RADIUS_MIN/MAX`, `VFX_GLOW_OPACITY_*`, `VFX_GLOW_PULSE_SPEED`). |
| `glitch` | **Aberração Cromática & Tremor** | Duas camadas fantasma com `mixBlendMode: 'screen'` e rajadas determinísticas por frame (`VFX_GLITCH_TEXT_COLOR`, `VFX_GLITCH_CHANNEL_1/2_COLOR`, `VFX_GLITCH_JITTER_X/Y`, `VFX_GLITCH_CHANNEL_SHIFT_*`). |
| `lens_flare` | **Feixe Anamórfico de Lente** | Risco luminoso horizontal atrás da palavra (`VFX_LENS_FLARE_COLOR`, `VFX_LENS_FLARE_STREAK_COLOR`, `VFX_LENS_FLARE_HALO_COLOR`, `VFX_LENS_FLARE_STREAK_WIDTH_MIN/MAX`, `VFX_LENS_FLARE_BLUR`). |
| `light_leak` | **Vazamento de Luz Analógico** | Mancha radial dupla com varredura horizontal e `mixBlendMode: 'screen'` (`VFX_LIGHT_LEAK_TEXT_COLOR`, `VFX_LIGHT_LEAK_COLOR_1/2`, `VFX_LIGHT_LEAK_BLUR`, `VFX_LIGHT_LEAK_WIDTH/HEIGHT`, `VFX_LIGHT_LEAK_SWEEP_PX`). |
| `blur` | **Pulso Dreamcore Desfocado** | Oscila o desfoque e o `letterSpacing` com halo suave (`VFX_BLUR_COLOR`, `VFX_BLUR_MIN/MAX`, `VFX_BLUR_SPACING_MIN/MAX`, `VFX_BLUR_SHADOW_*`). |
| *Qualquer outro nome* | **Fallback Suave (`glow` simples)** | Qualquer outro identificador válido (`[a-zA-Z0-9_-]+`) cai em um fallback com `textShadow` pulsante usando `VFX_GLOW_*`. |

---

## Como Usar

### 1. Gerar timestamps, destaques e Fade Out

Modo interativo (pergunta caminhos de áudio, `.txt`, vídeo de fundo, mute, highlights e Fade Out final):

```powershell
.\.venv\Scripts\python.exe scripts/transcriber.py
```

Exemplo não interativo combinando cor e múltiplos VFX via flags CLI:

```powershell
.\.venv\Scripts\python.exe scripts/transcriber.py `
  --audio assets/ultraviolence.mp3 `
  --lyrics assets/lyrics.txt `
  --bg-video assets/cat-video.mp4 `
  --mute S `
  --highlights "3 color #FF0055, 7 vfx glow, 11 vfx light_leak, 15 vfx lens_flare, 20 vfx glitch, 25 vfx blur" `
  --fade-out 2 `
  --seed 42 `
  --non-interactive
```

### 2. Pré-visualizar no Remotion Studio

```bash
npm run studio
```

### 3. Renderizar o vídeo final

**Render Turbo (recomendado):**

```bash
npm run build:turbo
```

Ou passando o nome de saída diretamente (gera `out/<nome>.mp4`):

```bash
npm run build:turbo -- meu_video
```

> O `turbo-render.mjs` utiliza `--concurrency=100% --image-format=jpeg --x264-preset=ultrafast --pixel-format=yuv420p`. Caso queira limitar o paralelismo na sua máquina, defina `TURBO_CONCURRENCY` (ex.: `TURBO_CONCURRENCY=4`).

**Outros scripts disponíveis em `package.json`:**

```bash
npm run build           # Render padrão da composição WhipPan -> out/video.mp4
npm run build:captions  # Render da composição backup CaptionsDynamics -> out/captions.mp4
npm run typecheck       # Verificação TypeScript (tsc --noEmit)
npx remotion render src/index.ts WhipPan "out/do-i-wanna-know-edit.mp4" --concurrency=2 --image-format=jpeg --x264-preset=ultrafast --pixel-format=yuv420p 
npx remotion render src/index.ts WhipPan "out/do-i-wanna-know-edit.mp4" --concurrency=2 --image-format=png --x264-preset=slow --pixel-format=yuv420p --crf=18
```

---

## Estrutura do Payload (`data/lyrics_payload.json`)

```json
{
  "audio_file": "ultraviolence.mp3",
  "bg_video_file": "cat-video.mp4",
  "is_muted": true,
  "total_duration_ms": 60212,
  "total_frames": 1807,
  "intro_outro_focus": [56, 305, 652, 775],
  "fade_out_frames": 60,
  "sentences": [
    {
      "sentence_index": 0,
      "text": "He hit me and it felt like a kiss",
      "startFrame": 14,
      "endFrame": 82,
      "box_x": 1597,
      "box_y": 76,
      "box_w": 150,
      "box_h": 75,
      "words": [
        {
          "index": 0,
          "word": "He",
          "start": 0.48,
          "end": 1.107,
          "startFrame": 14,
          "endFrame": 33,
          "highlight": null
        }
      ]
    }
  ]
}
```
