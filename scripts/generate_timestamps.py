from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import imageio_ffmpeg
import numpy as np
import stable_whisper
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

HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
VFX_NAME_RE = re.compile(r"^[a-zA-Z0-9_-]+$")

console = Console()


class AlignmentError(RuntimeError):
    """Raised when audio decoding or forced alignment fails."""


@dataclass(frozen=True)
class HighlightSpec:
    type: str
    value: str


def parse_timestamp(raw: str) -> float:
    """Parse seconds ('12.5') or MM:SS / HH:MM:SS into float seconds."""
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
        return parts[0] * 60.0 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600.0 + parts[1] * 60.0 + parts[2]
    raise ValueError(f"Formato de timestamp inválido: {raw}")


def parse_highlight_command(raw: str, max_index: int) -> tuple[int, HighlightSpec]:
    """Parse '<idx> color #FF0055' or '<idx> vfx lens_flare' (also accepts ':' separators)."""
    normalized = raw.strip().replace(":", " ")
    tokens = normalized.split()
    if len(tokens) != 3:
        raise ValueError(
            "Formato inválido. Use '<índice> color <#HEX>' ou '<índice> vfx <efeito>'."
        )

    idx = int(tokens[0])
    if idx < 0 or idx > max_index:
        raise ValueError(f"Índice fora do intervalo [0..{max_index}]: {idx}")

    h_type = tokens[1].lower()
    h_val = tokens[2]

    if h_type == "color":
        if not HEX_COLOR_RE.match(h_val):
            raise ValueError(f"Cor hexadecimal inválida: {h_val}")
        return idx, HighlightSpec(type="color", value=h_val.upper())

    if h_type == "vfx":
        if not VFX_NAME_RE.match(h_val):
            raise ValueError(f"Nome de VFX inválido: {h_val}")
        return idx, HighlightSpec(type="vfx", value=h_val.lower())

    raise ValueError(f"Tipo inválido '{h_type}'. Use 'color' ou 'vfx'.")


def parse_highlights_cli(raw: str | None, max_index: int) -> dict[int, HighlightSpec]:
    """Parse comma-separated highlight commands for non-interactive runs."""
    if not raw or not raw.strip():
        return {}

    parsed: dict[int, HighlightSpec] = {}
    for entry in raw.split(","):
        chunk = entry.strip()
        if not chunk:
            continue
        idx, spec = parse_highlight_command(chunk, max_index)
        parsed[idx] = spec
    return parsed


def load_audio_mono_16k(audio_path: Path) -> tuple[np.ndarray, float]:
    """Decode audio to 16kHz float32 mono via imageio-ffmpeg without global ffmpeg."""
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
    try:
        result = subprocess.run(cmd, capture_output=True, check=True)
    except subprocess.CalledProcessError as exc:
        stderr = exc.stderr.decode("utf-8", errors="replace").strip()
        raise AlignmentError(f"Falha ao decodificar áudio '{audio_path}': {stderr}") from exc

    samples = np.frombuffer(result.stdout, dtype=np.float32).copy()
    if samples.size == 0 or float(np.max(np.abs(samples))) < 1e-6:
        raise AlignmentError(f"Áudio vazio ou silencioso: '{audio_path}'.")

    duration = float(samples.size) / 16000.0
    return samples, duration


def cut_audio_if_requested(
    audio_path: Path, start_raw: str | None, end_raw: str | None
) -> Path:
    """Cut audio using MoviePy 2 if start or end timestamps are provided."""
    if not start_raw and not end_raw:
        return audio_path

    try:
        with AudioFileClip(str(audio_path)) as clip:
            total_dur = float(clip.duration or 0.0)
            start_sec = parse_timestamp(start_raw) if start_raw else 0.0
            end_sec = parse_timestamp(end_raw) if end_raw else total_dur
            if end_sec <= start_sec:
                raise AlignmentError(
                    f"Fim ({end_sec:.2f}s) deve ser maior que início ({start_sec:.2f}s)."
                )
            end_sec = min(end_sec, total_dur)

            ASSETS_DIR.mkdir(parents=True, exist_ok=True)
            cut_path = ASSETS_DIR / f"{audio_path.stem}_cut.mp3"
            subclip = clip.subclipped(start_sec, end_sec)
            try:
                subclip.write_audiofile(str(cut_path), logger=None)
            finally:
                subclip.close()
            return cut_path
    except AlignmentError:
        raise
    except Exception as exc:
        raise AlignmentError(f"Falha ao cortar áudio com MoviePy: {exc}") from exc


def resolve_public_audio_name(audio_path: Path) -> str:
    """Ensure audio resides inside assets/ and return path relative to assets/."""
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    resolved = audio_path.resolve()
    assets_resolved = ASSETS_DIR.resolve()
    try:
        return resolved.relative_to(assets_resolved).as_posix()
    except ValueError:
        target = ASSETS_DIR / resolved.name
        shutil.copy2(resolved, target)
        return target.name


def read_official_lyrics(lyrics_path: Path) -> str:
    """Read official lyrics file and ensure it contains alignable words."""
    if not lyrics_path.is_file():
        raise AlignmentError(f"Arquivo de letra não encontrado: {lyrics_path}")
    text = lyrics_path.read_text(encoding="utf-8").strip()
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        raise AlignmentError(f"Arquivo de letra está vazio: {lyrics_path}")
    return cleaned


def compute_word_position(index: int) -> tuple[float, float]:
    """Generate smooth deterministic spatial coordinates (x, y) for DynamicCamera."""
    x = 0.50 + 0.17 * math.sin(index * 1.15 + 0.4)
    y = 0.50 + 0.09 * math.cos(index * 0.85 - 0.3)
    return round(max(0.28, min(0.72, x)), 3), round(max(0.38, min(0.62, y)), 3)


def align_lyrics_to_audio(
    audio_path: Path,
    lyrics_text: str,
    model_name: str,
    language: str,
    fps: int,
) -> tuple[list[dict[str, Any]], float, int]:
    """Force-align official lyrics against audio using stable-ts at exact 30 FPS frames."""
    audio_np, audio_duration = load_audio_mono_16k(audio_path)

    try:
        model = stable_whisper.load_model(model_name, device="cpu")
        result = model.align(
            audio_np,
            lyrics_text,
            language=language,
            vad=False,
            regroup=False,
            verbose=False,
        )
    except Exception as exc:
        raise AlignmentError(
            f"Erro durante forced alignment com stable-ts ({model_name}): {exc}"
        ) from exc

    if result is None or not getattr(result, "segments", None):
        raise AlignmentError("Alinhamento forçado não retornou segmentos válidos.")

    raw_words = [
        word_obj
        for segment in result.segments
        for word_obj in getattr(segment, "words", [])
        if str(getattr(word_obj, "word", "")).strip()
    ]
    if not raw_words:
        raise AlignmentError("Alinhamento forçado não retornou palavras alinhadas.")

    words_payload: list[dict[str, Any]] = []
    prev_end_sec = 0.0
    total_words = len(raw_words)
    fallback_step = max(0.15, audio_duration / max(1, total_words))

    for idx, word_obj in enumerate(raw_words):
        text = str(word_obj.word).strip()
        raw_start = getattr(word_obj, "start", None)
        raw_end = getattr(word_obj, "end", None)

        if raw_start is None or math.isnan(float(raw_start)):
            start_sec = prev_end_sec
        else:
            start_sec = max(0.0, float(raw_start))

        if raw_end is None or math.isnan(float(raw_end)) or float(raw_end) <= start_sec:
            end_sec = min(audio_duration, start_sec + fallback_step)
        else:
            end_sec = float(raw_end)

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
        prev_end_sec = max(prev_end_sec, end_sec)

    last_end_frame = words_payload[-1]["endFrame"]
    duration_in_frames = max(math.ceil(audio_duration * fps), last_end_frame + fps)
    return words_payload, round(audio_duration, 3), int(duration_in_frames)


def write_index_lyrics_md(words: list[dict[str, Any]], audio_file: str, fps: int) -> None:
    """Persist indexed alignment table to INDEX_LYRICS.md."""
    lines = [
        "# INDEX_LYRICS - Palavras Alinhadas (Forced Alignment)",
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
            f"| `[{item['index']}]` | {item['word']} | {item['start']:.2f}s | "
            f"{item['end']:.2f}s | {item['startFrame']} | {item['endFrame']} |"
        )
    INDEX_LYRICS_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def print_words_index(words: list[dict[str, Any]]) -> None:
    """Print '[index] word' list and detailed alignment table."""
    indexed_line = "  ".join(f"[cyan][{w['index']}][/cyan] {w['word']}" for w in words)
    console.print(Panel(indexed_line, title="Palavras Alinhadas (0% Alucinação)", border_style="cyan"))

    table = Table(show_lines=False)
    table.add_column("Index", style="cyan bold", justify="right")
    table.add_column("Palavra", style="white bold")
    table.add_column("Tempo (s)", style="magenta")
    table.add_column("Frames (30 FPS)", style="green")

    for item in words:
        table.add_row(
            f"[{item['index']}]",
            item["word"],
            f"{item['start']:.2f}s -> {item['end']:.2f}s",
            f"{item['startFrame']} -> {item['endFrame']}",
        )
    console.print(table)
    console.print(f"[dim]Índice completo salvo em {INDEX_LYRICS_PATH.name}[/dim]\n")


def prompt_highlights_interactive(words: list[dict[str, Any]]) -> dict[int, HighlightSpec]:
    """Loop interactively accepting '<idx> color #HEX' or '<idx> vfx <name>' until 'done'."""
    max_index = len(words) - 1
    specs: dict[int, HighlightSpec] = {}

    while True:
        raw = Prompt.ask(
            "Digite o índice da palavra para destacar e o tipo de VFX "
            "(ex: '3 color #FF0055' ou '4 vfx lens_flare') [digite 'done' para finalizar]",
            default="done",
        ).strip()

        if raw.lower() == "done" or raw == "":
            break

        try:
            idx, spec = parse_highlight_command(raw, max_index)
            specs[idx] = spec
            console.print(
                f"[green]Highlight aplicado:[/green] [{idx}] {words[idx]['word']} -> "
                f"{spec.type}={spec.value}"
            )
        except ValueError as exc:
            console.print(f"[red]{exc}[/red]")

    return specs


def resolve_input_path(raw_path: str) -> Path:
    path = Path(raw_path)
    return path if path.is_absolute() else ROOT_DIR / path


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="CLI Meowvibesia: Forced Alignment (stable-ts) + 30 FPS + Highlights."
    )
    parser.add_argument("--audio", type=str, default=None, help="Caminho do áudio (ex: assets/musica.mp3).")
    parser.add_argument("--lyrics", type=str, default=None, help="Caminho da letra oficial (ex: assets/letra.txt).")
    parser.add_argument("--start", type=str, default=None, help="Timestamp inicial do corte (s ou MM:SS).")
    parser.add_argument("--end", type=str, default=None, help="Timestamp final do corte (s ou MM:SS).")
    parser.add_argument("--model", type=str, default=None, help="Modelo Whisper (tiny, base, small, medium).")
    parser.add_argument("--language", type=str, default=None, help="Idioma da música (ex: en, pt).")
    parser.add_argument("--output", type=str, default="data/lyrics_payload.json", help="Caminho do JSON de saída.")
    parser.add_argument(
        "--highlights",
        type=str,
        default=None,
        help="Highlights em lote: '3 color #FF0055, 4 vfx lens_flare'.",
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
    language = args.language or os.getenv("ALIGN_LANGUAGE", "en")
    default_audio = os.getenv("DEFAULT_AUDIO_PATH", "assets/audio.mp3")
    default_lyrics = os.getenv("DEFAULT_LYRICS_PATH", "assets/letra.txt")
    bg_video_file = os.getenv("DEFAULT_BG_VIDEO", "bg.mp4")
    bg_duration_seconds = float(os.getenv("DEFAULT_BG_DURATION_SECONDS", "4"))

    console.print(
        Panel.fit(
            "[bold magenta]Meowvibesia CLI — Forced Alignment[/bold magenta]\n"
            "Alinhamento Fonético (0% Alucinação) + Frames 30 FPS + Highlights VFX",
            border_style="magenta",
        )
    )

    try:
        # 1. Inputs obrigatórios: áudio e letra oficial
        if args.audio:
            audio_input = args.audio
        elif args.non_interactive:
            audio_input = default_audio
        else:
            while True:
                audio_input = Prompt.ask("Caminho do arquivo de áudio", default=default_audio)
                if resolve_input_path(audio_input).is_file():
                    break
                console.print(f"[red]Áudio não encontrado: {audio_input}[/red]")

        audio_path = resolve_input_path(audio_input)
        if not audio_path.is_file():
            raise AlignmentError(f"Arquivo de áudio não encontrado: {audio_path}")

        if args.lyrics:
            lyrics_input = args.lyrics
        elif args.non_interactive:
            lyrics_input = default_lyrics
        else:
            while True:
                lyrics_input = Prompt.ask("Caminho do arquivo de letra (.txt)", default=default_lyrics)
                if resolve_input_path(lyrics_input).is_file():
                    break
                console.print(f"[red]Letra não encontrada: {lyrics_input}[/red]")

        lyrics_path = resolve_input_path(lyrics_input)
        lyrics_text = read_official_lyrics(lyrics_path)

        # 2. Corte opcional
        if args.non_interactive:
            start_raw, end_raw = args.start, args.end
        else:
            start_raw = (
                args.start
                if args.start is not None
                else Prompt.ask("Timestamp de início do corte (vazio para pular)", default="").strip()
            )
            end_raw = (
                args.end
                if args.end is not None
                else Prompt.ask("Timestamp de fim do corte (vazio para pular)", default="").strip()
            )

        processed_audio = cut_audio_if_requested(audio_path, start_raw or None, end_raw or None)
        public_audio_file = resolve_public_audio_name(processed_audio)

        # 3. Forced Alignment -> Frames (30 FPS)
        console.print(
            f"[cyan]Alinhando '{lyrics_path.name}' contra '{public_audio_file}' "
            f"(modelo={whisper_model}, idioma={language}, fps={fps})...[/cyan]"
        )
        words, duration_seconds, duration_in_frames = align_lyrics_to_audio(
            processed_audio, lyrics_text, whisper_model, language, fps
        )

        # 4. Exibição indexada e seleção de highlights
        write_index_lyrics_md(words, public_audio_file, fps)
        print_words_index(words)

        if args.highlights is not None:
            highlights = parse_highlights_cli(args.highlights, len(words) - 1)
        elif args.non_interactive:
            highlights = {}
        else:
            highlights = prompt_highlights_interactive(words)

        for idx, spec in highlights.items():
            words[idx]["highlight"] = {"type": spec.type, "value": spec.value}

        # 5. Output final (lyrics_payload.json)
        output_path = resolve_input_path(args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "fps": fps,
            "durationInSeconds": duration_seconds,
            "durationInFrames": duration_in_frames,
            "audioFile": public_audio_file,
            "bgVideoFile": bg_video_file,
            "bgDurationInSeconds": bg_duration_seconds,
            "words": words,
        }
        output_path.write_text(
            json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        console.print(
            Panel.fit(
                f"[bold green]Payload salvo com sucesso![/bold green]\n"
                f"JSON: [white]{output_path.relative_to(ROOT_DIR)}[/white]\n"
                f"Palavras alinhadas: [cyan]{len(words)}[/cyan] | "
                f"Duração: [cyan]{duration_in_frames} frames ({duration_seconds:.2f}s)[/cyan]",
                border_style="green",
            )
        )
    except (AlignmentError, ValueError) as exc:
        console.print(f"[bold red]Erro:[/bold red] {exc}")
        sys.exit(1)


if __name__ == "__main__":
    main()
