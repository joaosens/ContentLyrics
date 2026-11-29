from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import imageio_ffmpeg
import numpy as np
import whisper
from dotenv import load_dotenv
from moviepy import AudioFileClip
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt
from rich.table import Table

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"
DATA_DIR = ROOT_DIR / "data"
INDEX_LYRICS_PATH = ROOT_DIR / "INDEX_LYRICS.md"
VALID_VFX = ("glow", "glitch", "blur")
HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")

console = Console()


@dataclass(frozen=True)
class HighlightSpec:
    type: str
    value: str


def parse_timestamp(raw: str) -> float:
    """Parse seconds (e.g. '12.5') or MM:SS / HH:MM:SS into float seconds."""
    text = raw.strip()
    if not text:
        raise ValueError("Timestamp vazio.")
    if ":" not in text:
        value = float(text)
        if value < 0:
            raise ValueError("Timestamp não pode ser negativo.")
        return value

    parts = [float(part) for part in text.split(":")]
    if len(parts) == 2:
        minutes, seconds = parts
        return minutes * 60.0 + seconds
    if len(parts) == 3:
        hours, minutes, seconds = parts
        return hours * 3600.0 + minutes * 60.0 + seconds
    raise ValueError(f"Formato de timestamp inválido: {raw}")


def parse_index_selection(raw: str, max_index: int) -> list[int]:
    """Parse comma-separated indices and ranges like '0, 2, 4-6'."""
    text = raw.strip()
    if not text:
        return []

    selected: list[int] = []
    seen: set[int] = set()
    for token in text.split(","):
        item = token.strip()
        if not item:
            continue
        if "-" in item:
            bounds = item.split("-", maxsplit=1)
            start_idx = int(bounds[0].strip())
            end_idx = int(bounds[1].strip())
            step = 1 if end_idx >= start_idx else -1
            for idx in range(start_idx, end_idx + step, step):
                if idx < 0 or idx > max_index:
                    raise ValueError(f"Índice fora do intervalo [0..{max_index}]: {idx}")
                if idx not in seen:
                    seen.add(idx)
                    selected.append(idx)
        else:
            idx = int(item)
            if idx < 0 or idx > max_index:
                raise ValueError(f"Índice fora do intervalo [0..{max_index}]: {idx}")
            if idx not in seen:
                seen.add(idx)
                selected.append(idx)
    return selected


def parse_highlights_cli(raw: str | None, max_index: int) -> dict[int, HighlightSpec]:
    """Parse CLI highlights string like '1:color:#E8B4B8,3:vfx:glow'."""
    if not raw or not raw.strip():
        return {}

    parsed: dict[int, HighlightSpec] = {}
    for entry in raw.split(","):
        chunk = entry.strip()
        if not chunk:
            continue
        parts = chunk.split(":", maxsplit=2)
        if len(parts) != 3:
            raise ValueError(
                f"Formato inválido em --highlights: '{chunk}'. Use 'idx:color:#HEX' ou 'idx:vfx:efeito'."
            )
        idx = int(parts[0].strip())
        if idx < 0 or idx > max_index:
            raise ValueError(f"Índice fora do intervalo [0..{max_index}]: {idx}")
        h_type = parts[1].strip().lower()
        h_val = parts[2].strip()
        if h_type == "color":
            if not HEX_COLOR_RE.match(h_val):
                raise ValueError(f"Cor hex inválida para índice {idx}: {h_val}")
            parsed[idx] = HighlightSpec(type="color", value=h_val.upper())
        elif h_type == "vfx":
            effect = h_val.lower()
            if effect not in VALID_VFX:
                raise ValueError(f"VFX inválido '{effect}' para índice {idx}. Opções: {VALID_VFX}")
            parsed[idx] = HighlightSpec(type="vfx", value=effect)
        else:
            raise ValueError(f"Tipo de highlight inválido '{h_type}'. Use 'color' ou 'vfx'.")
    return parsed


def load_audio_mono_16k(audio_path: Path) -> tuple[np.ndarray, float]:
    """Decode audio to 16kHz float32 mono via imageio-ffmpeg without relying on global ffmpeg."""
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    cmd = [
        ffmpeg_exe,
        "-nostdin",
        "-threads",
        "0",
        "-i",
        str(audio_path),
        "-f",
        "f32le",
        "-ac",
        "1",
        "-acodec",
        "pcm_f32le",
        "-ar",
        "16000",
        "-",
    ]
    result = subprocess.run(cmd, capture_output=True, check=True)
    samples = np.frombuffer(result.stdout, dtype=np.float32).copy()
    duration = float(len(samples)) / 16000.0 if len(samples) > 0 else 0.0
    return samples, duration


def cut_audio_if_requested(
    audio_path: Path, start_raw: str | None, end_raw: str | None
) -> Path:
    """Cut audio using MoviePy 2 if start or end timestamps are provided."""
    if not start_raw and not end_raw:
        return audio_path

    with AudioFileClip(str(audio_path)) as clip:
        total_dur = float(clip.duration or 0.0)
        start_sec = parse_timestamp(start_raw) if start_raw else 0.0
        end_sec = parse_timestamp(end_raw) if end_raw else total_dur
        if end_sec <= start_sec:
            raise ValueError(f"Fim ({end_sec}s) deve ser maior que início ({start_sec}s).")
        end_sec = min(end_sec, total_dur)

        ASSETS_DIR.mkdir(parents=True, exist_ok=True)
        cut_path = ASSETS_DIR / f"{audio_path.stem}_cut.mp3"
        subclip = clip.subclipped(start_sec, end_sec)
        try:
            subclip.write_audiofile(str(cut_path), logger=None)
        finally:
            subclip.close()
        return cut_path


def resolve_public_audio_name(audio_path: Path) -> str:
    """Ensure audio file resides in assets/ and return relative path for Remotion staticFile()."""
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    resolved = audio_path.resolve()
    assets_resolved = ASSETS_DIR.resolve()
    try:
        rel = resolved.relative_to(assets_resolved)
        return rel.as_posix()
    except ValueError:
        target = ASSETS_DIR / resolved.name
        shutil.copy2(resolved, target)
        return target.name


def compute_word_position(index: int) -> tuple[float, float]:
    """Generate smooth deterministic spatial coordinates (x, y) for DynamicCamera."""
    x = 0.50 + 0.17 * math.sin(index * 1.15 + 0.4)
    y = 0.50 + 0.09 * math.cos(index * 0.85 - 0.3)
    x_clamped = round(max(0.28, min(0.72, x)), 3)
    y_clamped = round(max(0.38, min(0.62, y)), 3)
    return x_clamped, y_clamped


def transcribe_words(
    audio_path: Path, model_name: str, fps: int
) -> tuple[list[dict[str, Any]], int]:
    """Run Whisper word-level transcription and convert timestamps to exact frame numbers."""
    audio_np, audio_duration = load_audio_mono_16k(audio_path)
    if len(audio_np) == 0:
        raise RuntimeError(f"Áudio decodificado está vazio: {audio_path}")

    model = whisper.load_model(model_name)
    result = model.transcribe(audio_np, word_timestamps=True, fp16=False)

    words_payload: list[dict[str, Any]] = []
    idx = 0
    for segment in result.get("segments", []):
        for word_info in segment.get("words", []):
            text = str(word_info.get("word", "")).strip()
            if not text:
                continue
            start_sec = float(word_info.get("start", 0.0))
            end_sec = float(word_info.get("end", start_sec + 0.3))
            start_frame = max(0, round(start_sec * fps))
            end_frame = max(start_frame + 1, round(end_sec * fps))
            x, y = compute_word_position(idx)
            words_payload.append(
                {
                    "index": idx,
                    "word": text,
                    "start": round(start_sec, 3),
                    "end": round(end_sec, 3),
                    "startFrame": start_frame,
                    "endFrame": end_frame,
                    "x": x,
                    "y": y,
                    "highlight": None,
                }
            )
            idx += 1

    if not words_payload:
        raise RuntimeError("Whisper não retornou nenhuma palavra na transcrição.")

    last_end_frame = words_payload[-1]["endFrame"]
    duration_in_frames = max(math.ceil(audio_duration * fps), last_end_frame + fps)
    return words_payload, int(duration_in_frames)


def write_index_lyrics_md(words: list[dict[str, Any]], audio_file: str, fps: int) -> None:
    """Write full indexed word list to INDEX_LYRICS.md for easy reference."""
    lines = [
        "# INDEX_LYRICS - Índice de Palavras Transcritas",
        "",
        f"- **Áudio:** `{audio_file}`",
        f"- **FPS:** `{fps}`",
        f"- **Total de palavras:** `{len(words)}`",
        "",
        "| Index | Palavra | Início (s) | Fim (s) | Start Frame | End Frame |",
        "| :---: | :--- | :---: | :---: | :---: | :---: |",
    ]
    for item in words:
        lines.append(
            f"| `[{item['index']}]` | {item['word']} | {item['start']:.2f}s | {item['end']:.2f}s | {item['startFrame']} | {item['endFrame']} |"
        )
    INDEX_LYRICS_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def print_words_table(words: list[dict[str, Any]]) -> None:
    """Display indexed words in terminal using Rich Table."""
    table = Table(title="Palavras Transcritas (Indexadas)", show_lines=False)
    table.add_column("Index", style="cyan bold", justify="right")
    table.add_column("Palavra", style="white bold")
    table.add_column("Tempo (s)", style="magenta")
    table.add_column("Frames", style="green")

    for item in words:
        table.add_row(
            f"[{item['index']}]",
            item["word"],
            f"{item['start']:.2f}s -> {item['end']:.2f}s",
            f"{item['startFrame']} -> {item['endFrame']}",
        )
    console.print(table)
    console.print(f"[dim]Lista completa salva em {INDEX_LYRICS_PATH.name}[/dim]")


def prompt_highlights_interactive(words: list[dict[str, Any]]) -> dict[int, HighlightSpec]:
    """Ask user which word indices should receive color or VFX highlights."""
    max_index = len(words) - 1
    while True:
        raw_indices = Prompt.ask(
            "Quais índices devem receber highlight? (ex: 0, 2, 4-6; vazio para nenhum)",
            default="",
        )
        try:
            indices = parse_index_selection(raw_indices, max_index)
            break
        except ValueError as exc:
            console.print(f"[red]{exc}[/red]")

    specs: dict[int, HighlightSpec] = {}
    for idx in indices:
        word_text = words[idx]["word"]
        console.print(f"\nConfigurando highlight para [bold cyan][{idx}] {word_text}[/bold cyan]:")
        choice = Prompt.ask(
            "Tipo de highlight ([A] Cor do texto / [B] VFX)",
            choices=["A", "B", "a", "b"],
            default="B",
        ).upper()

        if choice == "A":
            while True:
                color = Prompt.ask("Cor hexadecimal (ex: #FF0000 ou #E8B4B8)", default="#E8B4B8").strip()
                if HEX_COLOR_RE.match(color):
                    specs[idx] = HighlightSpec(type="color", value=color.upper())
                    break
                console.print("[red]Cor inválida. Informe formato #RGB ou #RRGGBB.[/red]")
        else:
            effect = Prompt.ask(
                "Nome do efeito VFX",
                choices=list(VALID_VFX),
                default="glow",
            ).lower()
            specs[idx] = HighlightSpec(type="vfx", value=effect)

    return specs


def resolve_input_path(raw_path: str) -> Path:
    path = Path(raw_path)
    if not path.is_absolute():
        path = ROOT_DIR / path
    return path


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="CLI Meowvibesia: corte de áudio, transcrição word-level e highlights."
    )
    parser.add_argument("--audio", type=str, default=None, help="Caminho do arquivo de áudio.")
    parser.add_argument("--start", type=str, default=None, help="Timestamp inicial do corte (s ou MM:SS).")
    parser.add_argument("--end", type=str, default=None, help="Timestamp final do corte (s ou MM:SS).")
    parser.add_argument("--model", type=str, default=None, help="Modelo Whisper (tiny, base, small, medium).")
    parser.add_argument("--output", type=str, default="data/lyrics.json", help="Caminho do JSON de saída.")
    parser.add_argument(
        "--highlights",
        type=str,
        default=None,
        help="Highlights em lote: '0:vfx:glow,2:color:#E8B4B8'.",
    )
    parser.add_argument(
        "--non-interactive",
        action="store_true",
        help="Executa sem prompts interativos usando argumentos/defaults.",
    )
    return parser


def main() -> None:
    load_dotenv(ROOT_DIR / ".env")
    args = build_arg_parser().parse_args()

    fps = int(os.getenv("VIDEO_FPS", "30"))
    whisper_model = args.model or os.getenv("WHISPER_MODEL", "base")
    default_audio = os.getenv("DEFAULT_AUDIO_PATH", "assets/audio.mp3")
    bg_video_file = os.getenv("DEFAULT_BG_VIDEO", "bg.mp4")
    bg_duration_seconds = float(os.getenv("DEFAULT_BG_DURATION_SECONDS", "4"))

    console.print(
        Panel.fit(
            "[bold magenta]Meowvibesia CLI[/bold magenta]\n"
            "Corte de Áudio + Transcrição Word-Level + Injeção de Highlights",
            border_style="magenta",
        )
    )

    # 1. Input de Áudio
    if args.audio:
        audio_input = args.audio
    elif args.non_interactive:
        audio_input = default_audio
    else:
        while True:
            audio_input = Prompt.ask("Caminho do arquivo de áudio", default=default_audio)
            if resolve_input_path(audio_input).is_file():
                break
            console.print(f"[red]Arquivo não encontrado: {audio_input}[/red]")

    audio_path = resolve_input_path(audio_input)
    if not audio_path.is_file():
        raise FileNotFoundError(f"Arquivo de áudio não encontrado: {audio_path}")

    # 2. Corte Opcional
    if args.non_interactive:
        start_raw, end_raw = args.start, args.end
    else:
        start_raw = args.start if args.start is not None else Prompt.ask(
            "Timestamp de início do corte (ex: 12.5 ou 0:15; vazio para pular)", default=""
        ).strip()
        end_raw = args.end if args.end is not None else Prompt.ask(
            "Timestamp de fim do corte (ex: 25.0 ou 0:25; vazio para pular)", default=""
        ).strip()

    processed_audio = cut_audio_if_requested(audio_path, start_raw or None, end_raw or None)
    public_audio_file = resolve_public_audio_name(processed_audio)

    # 3. Transcrição Word-Level -> Frames
    console.print(f"[cyan]Transcrevendo '{public_audio_file}' com Whisper ({whisper_model}) a {fps} FPS...[/cyan]")
    words, duration_in_frames = transcribe_words(processed_audio, whisper_model, fps)

    # 4. Listagem e INDEX_LYRICS.md
    write_index_lyrics_md(words, public_audio_file, fps)
    print_words_table(words)

    # 5 & 6. Seleção e Setup de Highlights
    if args.highlights is not None:
        highlights = parse_highlights_cli(args.highlights, len(words) - 1)
    elif args.non_interactive:
        highlights = {}
    else:
        highlights = prompt_highlights_interactive(words)

    for idx, spec in highlights.items():
        words[idx]["highlight"] = {"type": spec.type, "value": spec.value}

    # 7. Saída JSON
    output_path = resolve_input_path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "fps": fps,
        "durationInFrames": duration_in_frames,
        "audioFile": public_audio_file,
        "bgVideoFile": bg_video_file,
        "bgDurationInSeconds": bg_duration_seconds,
        "words": words,
    }
    output_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    console.print(
        Panel.fit(
            f"[bold green]Payload salvo com sucesso![/bold green]\n"
            f"JSON: [white]{output_path.relative_to(ROOT_DIR)}[/white]\n"
            f"Índice: [white]{INDEX_LYRICS_PATH.name}[/white]\n"
            f"Palavras: [cyan]{len(words)}[/cyan] | Duração: [cyan]{duration_in_frames} frames ({duration_in_frames / fps:.2f}s)[/cyan]",
            border_style="green",
        )
    )


if __name__ == "__main__":
    main()
