# Meowvibesia — AutomateLyrics

Pipeline de automação para geração de vídeos verticais (`1080x1920`, `30 FPS`) com estética **Aesthetic / Dreamcore** voltada para retenção no TikTok. O projeto combina **Forced Alignment** (`stable-ts` + `openai-whisper`), análise espectral de batidas (`librosa`) e renderização determinística frame-a-frame em **React / TypeScript** com **Remotion 4.0.290**.

---

## Visão Geral do Pipeline

1. **Processamento e Análise (`scripts/transcriber.py`):**
   - Alinha a letra oficial (`.txt`) palavra a palavra contra o áudio (`.mp3`) sem alucinações, convertendo timestamps para frames exatos a `30 FPS`.
   - Agrupa as palavras por frases respeitando as quebras de linha do `.txt` e posiciona cada caixa de texto no canvas `1920x1080` evitando colisões AABB com `FORBIDDEN_ZONES`.
   - Sorteia perfis ponderados de box (`SMALL`, `MEDIUM`, `LARGE`) aplicando distância euclidiana mínima condicional em relação à frase anterior.
   - Detecta picos de energia/batidas com `librosa` (`energy_peaks`) e configura o Fade Out global (`fade_out_frames`) e destaques de palavras (`color` ou `vfx`).
   - Gera o payload completo em `data/lyrics_payload.json` e a referência indexada em `INDEX_LYRICS.md`.

2. **Motor Visual (`src/` via Remotion):**
   - **`WhipPan` (composição principal ativa — `src/compositions/WhipPan/`):**
     - Renderiza um Mundo `1920x1080` dentro de uma Viewport `1080x1920` com loop Ping-Pong (Boomerang) determinístico via `Freeze` + `OffthreadVideo`.
     - `CameraDynamics`: *establishing shot* inicial e final focado em `intro_outro_focus`, transições com `spring`, zoom dinâmico no eixo Z por tamanho de box, *Cinematic Drift*, *Velocity-Based Motion Blur* e blindagem matemática anti-bordas pretas.
     - `StaticLyrics`: tipografia serifada (*Playfair Display*) com transições de opacidade e efeitos visuais (`glow`, `glitch`, `blur`, `light_leak`, `lens_flare`).
     - **Strobe Rítmico + Heartbeat (`src/utils/rhythmEffects.ts`):** nos frames de `energy_peaks`, aplica pulso suave de opacidade com curva `Easing.out(Easing.exp)` ao longo de 20 frames (chão seguro mínimo de `0.3` para nunca escurecer 100%) e micro-escala `1.05 -> 1.0` **isolados exclusivamente no background (`zIndex: 1`)**, mantendo as legendas sempre com `opacity: 1` em camada superior (`zIndex: 10`).
     - **Fade Out Global:** reduz suavemente opacidade da composição e `volume` do `<Audio>` nos últimos `fade_out_frames` frames.
   - **`CaptionsDynamics` (backup — `src/compositions/CaptionsDynamics/`):** composição alternativa com câmera/legendas cinéticas e suporte aos mesmos efeitos de Strobe, Heartbeat e Fade Out global.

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
│   ├── transcriber.py          # CLI principal (Forced Alignment, AABB, Librosa, Fade Out)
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
│   └── utils/rhythmEffects.ts  # Matemática frame-accurate de Strobe, Heartbeat e Fade Out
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
| **Canvas e Colisão** | `BG_WIDTH`, `BG_HEIGHT`, `FORBIDDEN_ZONES`, `INTRO_OUTRO_FOCUS_ZONE`, `MAX_COLLISION_RETRIES` | Dimensões do Mundo (`1920x1080`), retângulos proibidos (`X,Y,W,H;` separados por `;`) e área de foco inicial/final. |
| **Perfis de Box** | `BOX_SMALL_SIZE/WEIGHT/MIN_DISTANCE`, `BOX_MEDIUM_*`, `BOX_LARGE_*` | Tamanhos (`150x75`, `300x150`, `500x200`), pesos de sorteio (`35/35/30`) e distância mínima condicional em pixels. |
| **Strobe & Librosa** | `ENABLE_STROBE`, `STROBE_INTENSITY`, `PEAK_SENSITIVITY` | Ativa/desativa o pulso rítmico, define a opacidade mínima no pico (o Remotion impõe piso seguro mínimo de `0.3`) e ajusta a sensibilidade do `onset_detect`. |

---

## Como Usar

### 1. Gerar timestamps, destaques e picos de energia

Modo interativo (pergunta caminhos de áudio, `.txt`, vídeo de fundo, mute, highlights e Fade Out final):

```powershell
.\.venv\Scripts\python.exe scripts/transcriber.py
```

Exemplo não interativo via flags CLI:

```powershell
.\.venv\Scripts\python.exe scripts/transcriber.py `
  --audio assets/ultraviolence.mp3 `
  --lyrics assets/lyrics.txt `
  --bg-video assets/ultraviolence_cat.mp4 `
  --mute S `
  --highlights "3 color #FF0055, 7 vfx glow" `
  --fade-out 2 `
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
```

---

## Estrutura do Payload (`data/lyrics_payload.json`)

```json
{
  "audio_file": "ultraviolence.mp3",
  "bg_video_file": "ultraviolence_cat.mp4",
  "is_muted": true,
  "total_duration_ms": 60212,
  "total_frames": 1807,
  "intro_outro_focus": [56, 305, 652, 775],
  "enable_strobe": true,
  "strobe_intensity": 0.1,
  "energy_peaks": [3, 72, 427],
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
