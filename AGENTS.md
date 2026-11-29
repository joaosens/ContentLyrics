# Meowvibesia - TikTok Automation Context (AGENTS.md)

Você é um Agente de Engenharia de Software operando o projeto **Meowvibesia**. Seu objetivo é atuar como um "vibecoder" para construir um pipeline de automação escalável que gera vídeos "Aesthetic/Dreamcore" para o TikTok (focados em watch time e saves). 

## 1. O Pipeline do Projeto
*   **Geração Visual (Fundo):** Vídeos hiper-realistas gerados por IA (Veo Lite / Runway) com efeito de "Ping-Pong" (Boomerang) para loop perfeito.
*   **Áudio:** Músicas indie/melancólicas (Lana Del Rey, The Neighbourhood, etc) na versão "slowed + reverb".
*   **VFX e Letras (Remotion):** Tipografia cinética e efeitos visuais (glow, pan/zoom) sincronizados exata e dinamicamente com as letras da música.

## 2. Stack Tecnológica
*   **TypeScript (TS) / React:** Obrigatório para toda a camada de renderização visual utilizando **Remotion**. O código de UI deve ser otimizado para renderização em lote via CLI.
*   **Python:** Para scripts de automação de background, chamadas de API (transcrição de áudio via Whisper/Deepgram para gerar timestamps em JSON), processamento de arquivos e orquestração do pipeline.

## 3. Diretrizes de Código (Remotion & UI)
*   **Precisão de Frame:** É estritamente proibido o uso de relógios em tempo real (ex: `Date.now()`, `setInterval`, ou framer-motion baseada em tempo). Todo o movimento e animação DEVE ser derivado de `useCurrentFrame()`, `interpolate` e `spring` do Remotion.
*   **Estética Aesthetic:** O design das letras deve usar fontes clássicas (ex: Playfair Display), com text-shadows suaves (blur), opacidade animada e transições fluídas. Evite bordas sólidas ou tipografia de "corte seco" típica de vídeos de gameplay.
*   **Câmera Dinâmica (Pan/Zoom):** Implementar efeito de paralaxe (movendo o `<AbsoluteFill>` do texto, mas não o do fundo de vídeo) usando a localização (X, Y) da palavra atual.

## 4. Regras de Versionamento (Git)
*   **Commit Frequente:** A cada modificação de lógica (ex: "sincronização do zoom no Remotion" ou "script de transcrição em Python finalizado"), faça um commit.
*   **Mensagens Semânticas:** Use `feat:`, `fix:`, `refactor:`, `chore:`.
*   **Proteção de Estado:** Nunca acumule grandes blocos de código não commitados. Se rodou e renderizou, versione.

## 5. Arquitetura de Diretórios
Mantenha a estrutura limpa e sem overengineering:
*   `src/`: Todo o código TypeScript/React do Remotion (composições, componentes de UI, VFX).
*   `scripts/`: Scripts Python para orquestração (transcrição, chamadas de API de IA).
*   `assets/`: Arquivos estáticos (fontes, vídeos de fundo, áudios).
*   `data/`: Payloads JSON gerados (timestamps das letras).
*   `.agents/skills/`: Instruções específicas modulares.

## 6. Ponto de Partida
Sempre que iniciar uma sessão, consulte imediatamente o arquivo **`PLAN.md`** na raiz do repositório para entender a task atual e o objetivo de curto prazo.