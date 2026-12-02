from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import imageio_ffmpeg
import numpy as np
import stable_whisper
from dotenv import load_dotenv
from rich.console import Console
from rich.panel import Panel
from rich.prompt import Prompt
from rich.table import Table

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"
DATA_DIR = ROOT_DIR / "data"
INDEX_LYRICS_PATH = ROOT_DIR / "INDEX_LYRICS.md"

FPS = 30
DEFAULT_FOCUS_DURATION_FRAMES = 150
INTRO_OUTRO_FOCUS_MARGIN_PX = 80
LYRIC_FADE_IN_BUFFER_FRAMES = 8
LYRIC_FADE_OUT_BUFFER_FRAMES = 14
MAX_STACK_SIZE = 2
STACK_GAP_PX = 24
BOX_PROFILES: dict[str, tuple[int, int]] = {
    "SMALL": (150, 75),
    "MEDIUM": (300, 150),
    "LARGE": (500, 200),
}
HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
VFX_NAME_RE = re.compile(r"^[a-zA-Z0-9_-]+$")

console = Console()


class AlignmentError(RuntimeError):
    """Raised when audio decoding or forced alignment fails."""


class CollisionError(RuntimeError):
    """Raised when no collision-free subtitle box position exists on canvas."""


@dataclass(frozen=True)
class Rect:
    x: int
    y: int
    w: int
    h: int

    def intersects(self, other: Rect) -> bool:
        """Return True if two axis-aligned rectangles overlap with positive area."""
        return (
            self.x < other.x + other.w
            and self.x + self.w > other.x
            and self.y < other.y + other.h
            and self.y + self.h > other.y
        )

    @property
    def center(self) -> tuple[float, float]:
        """Return geometric center (x, y) of the rectangle."""
        return (self.x + self.w / 2.0, self.y + self.h / 2.0)

    def expanded(self, margin: int, max_width: int, max_height: int) -> Rect:
        """Return a new Rect expanded by `margin` pixels clamped to canvas bounds."""
        x1 = max(0, self.x - margin)
        y1 = max(0, self.y - margin)
        x2 = min(max_width, self.x + self.w + margin)
        y2 = min(max_height, self.y + self.h + margin)
        return Rect(x=x1, y=y1, w=max(0, x2 - x1), h=max(0, y2 - y1))

    def to_list(self) -> list[int]:
        return [self.x, self.y, self.w, self.h]


@dataclass(frozen=True)
class HighlightSpec:
    type: str
    value: str


@dataclass(frozen=True)
class BoxProfile:
    name: str
    width: int
    height: int
    weight: float
    min_distance: float


@dataclass(frozen=True)
class LayoutConfig:
    bg_width: int
    bg_height: int
    box_profiles: tuple[BoxProfile, ...]
    forbidden_zones: tuple[Rect, ...]
    intro_outro_focus: Rect
    max_retries: int
    intro_focus_duration_frames: int = DEFAULT_FOCUS_DURATION_FRAMES
    outro_focus_duration_frames: int = DEFAULT_FOCUS_DURATION_FRAMES


def parse_env_int(name: str, default: int, min_value: int = 0) -> int:
    """Parse an integer env variable (stripping quotes and inline comments) with safe fallback."""
    raw = os.getenv(name)
    if raw is None:
        return default
    cleaned = raw.strip()
    quote_match = re.match(r'^([\'"])(.*)\1(?:\s+#.*)?$', cleaned)
    if quote_match:
        cleaned = quote_match.group(2).strip()
    else:
        cleaned = re.split(r"\s+#", cleaned, maxsplit=1)[0].strip().strip("'\"")
    if not cleaned:
        return default
    try:
        parsed = int(cleaned)
    except ValueError:
        return default
    return parsed if parsed >= min_value else default


def parse_rect(raw: str, label: str) -> Rect:
    """Parse 'X,Y,W,H' string into a validated Rect."""
    parts = [part.strip() for part in raw.split(",")]
    if len(parts) != 4:
        raise ValueError(f"{label} deve estar no formato 'X,Y,W,H'. Recebido: '{raw}'")
    try:
        x, y, w, h = (int(part) for part in parts)
    except ValueError as exc:
        raise ValueError(f"{label} contém valores não inteiros: '{raw}'") from exc
    if w <= 0 or h <= 0:
        raise ValueError(f"{label} precisa de largura e altura > 0: '{raw}'")
    return Rect(x=x, y=y, w=w, h=h)


def parse_forbidden_zones(raw: str) -> tuple[Rect, ...]:
    """Parse semicolon-separated 'X,Y,W,H; X,Y,W,H' zones."""
    if not raw.strip():
        return ()
    zones: list[Rect] = []
    for chunk in raw.split(";"):
        item = chunk.strip()
        if item:
            zones.append(parse_rect(item, "FORBIDDEN_ZONES"))
    return tuple(zones)


def parse_box_size(raw: str, label: str) -> tuple[int, int]:
    """Parse 'WxH' or 'W,H' string into positive integer dimensions."""
    cleaned = raw.strip().lower().replace(",", "x")
    parts = [part.strip() for part in cleaned.split("x")]
    if len(parts) != 2:
        raise ValueError(f"{label} deve estar no formato 'LxA' (ex: '150x75'). Recebido: '{raw}'")
    w, h = int(parts[0]), int(parts[1])
    if w <= 0 or h <= 0:
        raise ValueError(f"{label} precisa de dimensões > 0: '{raw}'")
    return w, h


def load_layout_config() -> LayoutConfig:
    """Load canvas geometry, weighted box profiles, forbidden zones, and focus area from .env."""
    bg_width = int(os.getenv("BG_WIDTH", "1920"))
    bg_height = int(os.getenv("BG_HEIGHT", "1080"))
    max_retries = int(os.getenv("MAX_COLLISION_RETRIES", "5000"))

    small_w, small_h = parse_box_size(os.getenv("BOX_SMALL_SIZE", "150x75"), "BOX_SMALL_SIZE")
    medium_w, medium_h = parse_box_size(os.getenv("BOX_MEDIUM_SIZE", "300x150"), "BOX_MEDIUM_SIZE")
    large_w, large_h = parse_box_size(os.getenv("BOX_LARGE_SIZE", "500x200"), "BOX_LARGE_SIZE")

    box_profiles = (
        BoxProfile(
            name="SMALL",
            width=small_w,
            height=small_h,
            weight=float(os.getenv("BOX_SMALL_WEIGHT", "35")),
            min_distance=float(os.getenv("BOX_SMALL_MIN_DISTANCE", "200")),
        ),
        BoxProfile(
            name="MEDIUM",
            width=medium_w,
            height=medium_h,
            weight=float(os.getenv("BOX_MEDIUM_WEIGHT", "35")),
            min_distance=float(os.getenv("BOX_MEDIUM_MIN_DISTANCE", "300")),
        ),
        BoxProfile(
            name="LARGE",
            width=large_w,
            height=large_h,
            weight=float(os.getenv("BOX_LARGE_WEIGHT", "30")),
            min_distance=float(os.getenv("BOX_LARGE_MIN_DISTANCE", "400")),
        ),
    )

    forbidden_raw = os.getenv("FORBIDDEN_ZONES", "")
    focus_raw = os.getenv("INTRO_OUTRO_FOCUS_ZONE", "660,240,600,600")
    intro_focus_frames = parse_env_int(
        "INTRO_FOCUS_DURATION_FRAMES",
        DEFAULT_FOCUS_DURATION_FRAMES,
        min_value=0,
    )
    outro_focus_frames = parse_env_int(
        "OUTRO_FOCUS_DURATION_FRAMES",
        DEFAULT_FOCUS_DURATION_FRAMES,
        min_value=0,
    )

    return LayoutConfig(
        bg_width=bg_width,
        bg_height=bg_height,
        box_profiles=box_profiles,
        forbidden_zones=parse_forbidden_zones(forbidden_raw),
        intro_outro_focus=parse_rect(focus_raw, "INTRO_OUTRO_FOCUS_ZONE"),
        max_retries=max(1, max_retries),
        intro_focus_duration_frames=intro_focus_frames,
        outro_focus_duration_frames=outro_focus_frames,
    )


def is_sentence_in_intro_or_outro(
    start_frame: int,
    end_frame: int,
    total_frames: int,
    intro_focus_frames: int = DEFAULT_FOCUS_DURATION_FRAMES,
    outro_focus_frames: int = DEFAULT_FOCUS_DURATION_FRAMES,
    fade_out_frames: int = 0,
) -> bool:
    """Return True if the sentence's visual lifetime overlaps the Intro or Outro focus window."""
    intro_end_frame = max(0, intro_focus_frames)
    outro_window_frames = max(max(0, outro_focus_frames), max(0, fade_out_frames))
    outro_start_frame = max(0, total_frames - outro_window_frames)

    vis_start = max(0, start_frame - LYRIC_FADE_IN_BUFFER_FRAMES)
    vis_end = end_frame + LYRIC_FADE_OUT_BUFFER_FRAMES
    in_intro = intro_end_frame > 0 and vis_start < intro_end_frame
    in_outro = outro_window_frames > 0 and vis_end > outro_start_frame
    return in_intro or in_outro


def _is_valid_box_placement(
    candidate: Rect,
    config: LayoutConfig,
    prev_center: tuple[float, float] | None,
    min_distance: float,
    extra_forbidden_zones: tuple[Rect, ...] = (),
) -> bool:
    """Check AABB non-collision against static/dynamic forbidden zones and Euclidean distance."""
    all_forbidden = (*config.forbidden_zones, *extra_forbidden_zones)
    if any(candidate.intersects(zone) for zone in all_forbidden):
        return False
    if prev_center is not None and min_distance > 0:
        if math.dist(candidate.center, prev_center) < min_distance:
            return False
    return True


def _collect_grid_candidates(
    profile: BoxProfile,
    config: LayoutConfig,
    prev_center: tuple[float, float] | None,
    extra_forbidden_zones: tuple[Rect, ...],
    enforce_min_distance: bool = True,
    step: int = 10,
) -> list[tuple[int, int]]:
    """Scan canvas on a grid and return valid (x, y) placements for a BoxProfile."""
    max_x = config.bg_width - profile.width
    max_y = config.bg_height - profile.height
    min_dist = profile.min_distance if enforce_min_distance else 0.0
    candidates: list[tuple[int, int]] = []
    for y in range(0, max_y + 1, step):
        for x in range(0, max_x + 1, step):
            candidate = Rect(x=x, y=y, w=profile.width, h=profile.height)
            if _is_valid_box_placement(
                candidate,
                config,
                prev_center,
                min_dist,
                extra_forbidden_zones=extra_forbidden_zones,
            ):
                candidates.append((x, y))
    return candidates


def _pick_repulsed_candidate(
    candidates: list[tuple[int, int]],
    profile: BoxProfile,
    avoid_center: tuple[float, float],
    rng: random.Random,
) -> tuple[int, int]:
    """Pick from the farthest 15% of candidates relative to `avoid_center`."""
    ranked = sorted(
        candidates,
        key=lambda pos: math.dist(
            (pos[0] + profile.width / 2.0, pos[1] + profile.height / 2.0),
            avoid_center,
        ),
        reverse=True,
    )
    top_count = max(1, math.ceil(len(ranked) * 0.15))
    return rng.choice(ranked[:top_count])


def find_free_box_position(
    config: LayoutConfig,
    rng: random.Random,
    prev_center: tuple[float, float] | None = None,
    extra_forbidden_zones: tuple[Rect, ...] = (),
    avoid_zone: Rect | None = None,
    focus_margin_px: int = INTRO_OUTRO_FOCUS_MARGIN_PX,
) -> tuple[int, int, int, int]:
    """Select weighted box profile and place safely, repelling from `avoid_zone` when set."""
    fitting_profiles = [
        profile
        for profile in config.box_profiles
        if profile.width <= config.bg_width and profile.height <= config.bg_height
    ]
    if not fitting_profiles:
        raise CollisionError(
            f"Nenhum perfil de box cabe no tamanho do BG ({config.bg_width}x{config.bg_height})."
        )

    weights = [max(0.01, p.weight) for p in fitting_profiles]
    primary = rng.choices(fitting_profiles, weights=weights, k=1)[0]
    remaining = [p for p in fitting_profiles if p != primary]
    rng.shuffle(remaining)
    ordered_profiles = [primary, *remaining]

    if avoid_zone is None:
        for profile in ordered_profiles:
            max_x = config.bg_width - profile.width
            max_y = config.bg_height - profile.height
            for _ in range(config.max_retries):
                x = rng.randint(0, max_x)
                y = rng.randint(0, max_y)
                candidate = Rect(x=x, y=y, w=profile.width, h=profile.height)
                if _is_valid_box_placement(
                    candidate,
                    config,
                    prev_center,
                    profile.min_distance,
                    extra_forbidden_zones=extra_forbidden_zones,
                ):
                    return x, y, profile.width, profile.height

        for profile in ordered_profiles:
            candidates = _collect_grid_candidates(
                profile,
                config,
                prev_center,
                extra_forbidden_zones=extra_forbidden_zones,
                enforce_min_distance=True,
            )
            if candidates:
                x, y = rng.choice(candidates)
                return x, y, profile.width, profile.height
    else:
        avoid_center = avoid_zone.center
        expanded_avoid = avoid_zone.expanded(
            focus_margin_px,
            config.bg_width,
            config.bg_height,
        )
        strict_extra_zones = (*extra_forbidden_zones, expanded_avoid)

        for profile in ordered_profiles:
            max_x = config.bg_width - profile.width
            max_y = config.bg_height - profile.height
            rng_candidates: list[tuple[int, int]] = []
            for _ in range(config.max_retries):
                x = rng.randint(0, max_x)
                y = rng.randint(0, max_y)
                candidate = Rect(x=x, y=y, w=profile.width, h=profile.height)
                if _is_valid_box_placement(
                    candidate,
                    config,
                    prev_center,
                    profile.min_distance,
                    extra_forbidden_zones=strict_extra_zones,
                ):
                    rng_candidates.append((x, y))
                    if len(rng_candidates) >= 24:
                        break
            if rng_candidates:
                best_x, best_y = max(
                    rng_candidates,
                    key=lambda pos: math.dist(
                        (pos[0] + profile.width / 2.0, pos[1] + profile.height / 2.0),
                        avoid_center,
                    ),
                )
                return best_x, best_y, profile.width, profile.height

        fallback_tiers = (
            (strict_extra_zones, True),
            (strict_extra_zones, False),
            ((*extra_forbidden_zones, avoid_zone), False),
        )
        for tier_zones, enforce_dist in fallback_tiers:
            for profile in ordered_profiles:
                candidates = _collect_grid_candidates(
                    profile,
                    config,
                    prev_center,
                    extra_forbidden_zones=tier_zones,
                    enforce_min_distance=enforce_dist,
                )
                if candidates:
                    x, y = _pick_repulsed_candidate(candidates, profile, avoid_center, rng)
                    return x, y, profile.width, profile.height

    raise CollisionError(
        "Impossível posicionar box da legenda sem colisão e respeitando a distância "
        f"condicional no BG ({config.bg_width}x{config.bg_height})."
    )


def parse_highlight_command(raw: str, max_index: int) -> tuple[int, HighlightSpec]:
    """Parse '<idx> color #FF0055' or '<idx> vfx glow' (also accepts ':' separators)."""
    normalized = raw.strip().replace(":", " ")
    tokens = normalized.split()
    if len(tokens) != 3:
        raise ValueError(
            "Formato inválido. Use '<índice> color <#HEX>' ou '<índice> vfx <efeito>'."
        )

    try:
        idx = int(tokens[0])
    except ValueError as exc:
        raise ValueError(f"Índice inválido: '{tokens[0]}'") from exc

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
    """Parse comma-separated highlight commands for batch/non-interactive runs."""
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

    duration_sec = float(samples.size) / 16000.0
    return samples, duration_sec


def prompt_fade_out_frames(
    cli_fade_out: float | None,
    non_interactive: bool,
    fps: int = FPS,
) -> int:
    """Ask the user (or use CLI flag) for global fade-out duration and return frames."""
    if cli_fade_out is not None:
        if cli_fade_out < 0:
            raise ValueError("--fade-out não pode ser negativo.")
        return int(round(cli_fade_out * fps))

    if non_interactive:
        return 0

    answer = Prompt.ask(
        "Deseja adicionar Fade Out no final do vídeo? (S/N)",
        choices=["S", "N", "s", "n"],
        default="N",
    ).upper()

    if answer != "S":
        return 0

    while True:
        raw_seconds = Prompt.ask(
            "Qual a duração em segundos? (Ex: 2)",
            default="2",
        ).strip()
        try:
            seconds = float(raw_seconds.replace(",", "."))
            if seconds < 0:
                console.print("[red]Informe um número maior ou igual a 0.[/red]")
                continue
            return int(round(seconds * fps))
        except ValueError:
            console.print("[red]Valor inválido. Digite um número em segundos (ex: 2).[/red]")


def resolve_public_asset_name(asset_path: Path) -> str:
    """Ensure media asset resides in assets/ and return its relative path."""
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    resolved = asset_path.resolve()
    assets_resolved = ASSETS_DIR.resolve()
    try:
        return resolved.relative_to(assets_resolved).as_posix()
    except ValueError:
        target = ASSETS_DIR / resolved.name
        shutil.copy2(resolved, target)
        return target.name


def prompt_existing_file(
    cli_value: str | None,
    default_value: str,
    prompt_label: str,
    missing_label: str,
    non_interactive: bool,
) -> Path:
    """Resolve an input file from CLI argument, default, or interactive prompt."""
    if cli_value:
        raw_input = cli_value
    elif non_interactive:
        raw_input = default_value
    else:
        while True:
            raw_input = Prompt.ask(prompt_label, default=default_value)
            if resolve_input_path(raw_input).is_file():
                break
            console.print(f"[red]{missing_label} não encontrado: {raw_input}[/red]")

    resolved = resolve_input_path(raw_input)
    if not resolved.is_file():
        raise AlignmentError(f"{missing_label} não encontrado: {resolved}")
    return resolved


def read_lyric_lines(lyrics_path: Path) -> list[str]:
    """Read official lyrics file and split into non-empty sentence lines."""
    if not lyrics_path.is_file():
        raise AlignmentError(f"Arquivo de letra não encontrado: {lyrics_path}")
    raw_text = lyrics_path.read_text(encoding="utf-8")
    lines = [re.sub(r"\s+", " ", line).strip() for line in raw_text.splitlines()]
    non_empty = [line for line in lines if line]
    if not non_empty:
        raise AlignmentError(f"Arquivo de letra está vazio: {lyrics_path}")
    return non_empty


def _compact_token(text: str) -> str:
    return re.sub(r"\s+", "", text).lower()


def reconcile_words_to_lines(
    lines: list[str],
    raw_words: list[Any],
    audio_duration: float,
) -> list[list[tuple[str, float, float]]]:
    """Map aligned word tokens back onto exact lines and words from the official .txt."""
    expected_per_line = [line.split() for line in lines]
    total_expected = sum(len(words) for words in expected_per_line)

    extracted: list[tuple[str, float, float]] = []
    prev_end = 0.0
    fallback_step = max(0.12, audio_duration / max(1, len(raw_words)))

    for word_obj in raw_words:
        token = str(getattr(word_obj, "word", "")).strip()
        if not token:
            continue
        raw_start = getattr(word_obj, "start", None)
        raw_end = getattr(word_obj, "end", None)

        start_sec = (
            prev_end
            if raw_start is None or math.isnan(float(raw_start))
            else max(0.0, float(raw_start))
        )
        if raw_end is None or math.isnan(float(raw_end)) or float(raw_end) <= start_sec:
            end_sec = min(audio_duration, start_sec + fallback_step)
        else:
            end_sec = float(raw_end)

        extracted.append((token, start_sec, end_sec))
        prev_end = max(prev_end, end_sec)

    if not extracted:
        raise AlignmentError("Alinhamento forçado não retornou palavras válidas.")

    if len(extracted) == total_expected:
        grouped: list[list[tuple[str, float, float]]] = []
        cursor = 0
        for line_words in expected_per_line:
            line_items: list[tuple[str, float, float]] = []
            for expected_word in line_words:
                _, start_sec, end_sec = extracted[cursor]
                line_items.append((expected_word, start_sec, end_sec))
                cursor += 1
            grouped.append(line_items)
        return grouped

    # Character-stream reconciliation when tokenizer splits punctuation/contractions
    grouped = []
    token_idx = 0
    num_tokens = len(extracted)
    last_known_end = 0.0

    for line_words in expected_per_line:
        line_items: list[tuple[str, float, float]] = []
        for expected_word in line_words:
            target = _compact_token(expected_word)
            acc = ""
            starts: list[float] = []
            ends: list[float] = []

            while token_idx < num_tokens and len(acc) < len(target):
                tok_text, t_start, t_end = extracted[token_idx]
                acc += _compact_token(tok_text)
                starts.append(t_start)
                ends.append(t_end)
                token_idx += 1

            if starts and ends:
                w_start = min(starts)
                w_end = max(ends)
                last_known_end = max(last_known_end, w_end)
            else:
                w_start = last_known_end
                w_end = min(audio_duration, w_start + fallback_step)
                last_known_end = w_end

            line_items.append((expected_word, w_start, w_end))
        grouped.append(line_items)

    return grouped


def group_colliding_sentences(
    pending_sentences: list[dict[str, Any]],
    max_stack_size: int = MAX_STACK_SIZE,
) -> list[list[dict[str, Any]]]:
    """Group strictly overlapping sentences (startFrame < group_end) capped at `max_stack_size`."""
    if not pending_sentences:
        return []

    ordered = sorted(
        pending_sentences,
        key=lambda item: (item["startFrame"], item["sentence_index"]),
    )
    groups: list[list[dict[str, Any]]] = []
    group_end = -1

    for item in ordered:
        if groups and len(groups[-1]) < max_stack_size and item["startFrame"] < group_end:
            groups[-1].append(item)
            group_end = max(group_end, item["endFrame"])
        else:
            groups.append([item])
            group_end = item["endFrame"]

    return groups


def align_and_build_sentences(
    audio_path: Path,
    lines: list[str],
    model_name: str,
    language: str,
    config: LayoutConfig,
    rng: random.Random,
    fade_out_frames: int = 0,
) -> tuple[list[dict[str, Any]], int, int]:
    """Run forced alignment with stable-ts, group by sentence lines, and place non-colliding boxes."""
    audio_np, audio_duration = load_audio_mono_16k(audio_path)
    full_text = " ".join(lines)

    try:
        model = stable_whisper.load_model(model_name, device="cpu")
        result = model.align(
            audio_np,
            full_text,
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

    grouped_lines = reconcile_words_to_lines(lines, raw_words, audio_duration)

    # Pass 1: compute word/sentence frame boundaries and total video duration
    pending_sentences: list[dict[str, Any]] = []
    global_word_idx = 0
    max_end_frame = 0

    for sentence_idx, (line_text, line_words) in enumerate(zip(lines, grouped_lines)):
        sentence_words: list[dict[str, Any]] = []
        for word_text, start_sec, end_sec in line_words:
            start_frame = max(0, round(start_sec * FPS))
            end_frame = max(start_frame + 1, round(end_sec * FPS))
            max_end_frame = max(max_end_frame, end_frame)

            sentence_words.append(
                {
                    "index": global_word_idx,
                    "word": word_text,
                    "start": round(start_sec, 3),
                    "end": round(end_sec, 3),
                    "startFrame": start_frame,
                    "endFrame": end_frame,
                    "highlight": None,
                }
            )
            global_word_idx += 1

        pending_sentences.append(
            {
                "sentence_index": sentence_idx,
                "text": line_text,
                "startFrame": sentence_words[0]["startFrame"],
                "endFrame": sentence_words[-1]["endFrame"],
                "words": sentence_words,
            }
        )

    total_duration_ms = round(audio_duration * 1000)
    total_frames = max(math.ceil(audio_duration * FPS), max_end_frame)

    # Pass 2: group colliding sentences and compute stacked Y-axis coordinates
    sentences: list[dict[str, Any]] = []
    prev_center: tuple[float, float] | None = None

    for group in group_colliding_sentences(pending_sentences):
        group_start = min(item["startFrame"] for item in group)
        group_end = max(item["endFrame"] for item in group)
        is_protected_window = is_sentence_in_intro_or_outro(
            start_frame=group_start,
            end_frame=group_end,
            total_frames=int(total_frames),
            intro_focus_frames=config.intro_focus_duration_frames,
            outro_focus_frames=config.outro_focus_duration_frames,
            fade_out_frames=fade_out_frames,
        )
        avoid_zone = config.intro_outro_focus if is_protected_window else None

        if len(group) == 1:
            item = group[0]
            box_x, box_y, box_w, box_h = find_free_box_position(
                config,
                rng,
                prev_center,
                avoid_zone=avoid_zone,
            )
            prev_center = (box_x + box_w / 2.0, box_y + box_h / 2.0)
            sentences.append(
                {
                    "sentence_index": item["sentence_index"],
                    "text": item["text"],
                    "startFrame": item["startFrame"],
                    "endFrame": item["endFrame"],
                    "box_x": box_x,
                    "box_y": box_y,
                    "box_w": box_w,
                    "box_h": box_h,
                    "words": item["words"],
                }
            )
        else:
            stack_count = len(group)
            total_gap = STACK_GAP_PX * (stack_count - 1)
            stacked_profiles = tuple(
                BoxProfile(
                    name=profile.name,
                    width=profile.width,
                    height=profile.height * stack_count + total_gap,
                    weight=profile.weight,
                    min_distance=profile.min_distance,
                )
                for profile in config.box_profiles
            )
            stacked_config = replace(config, box_profiles=stacked_profiles)
            group_x, group_y, group_w, group_total_h = find_free_box_position(
                stacked_config,
                rng,
                prev_center,
                avoid_zone=avoid_zone,
            )
            item_h = (group_total_h - total_gap) // stack_count
            prev_center = (group_x + group_w / 2.0, group_y + group_total_h / 2.0)

            for offset_idx, item in enumerate(group):
                sentences.append(
                    {
                        "sentence_index": item["sentence_index"],
                        "text": item["text"],
                        "startFrame": item["startFrame"],
                        "endFrame": item["endFrame"],
                        "box_x": group_x,
                        "box_y": group_y + offset_idx * (item_h + STACK_GAP_PX),
                        "box_w": group_w,
                        "box_h": item_h,
                        "words": item["words"],
                    }
                )

    sentences.sort(key=lambda s: s["sentence_index"])
    return sentences, int(total_duration_ms), int(total_frames)


def flatten_words(sentences: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return flat references to all word dicts across sentences."""
    return [word for sentence in sentences for word in sentence["words"]]


def write_index_lyrics_md(sentences: list[dict[str, Any]], audio_file: str) -> None:
    """Write sentence and word index reference to INDEX_LYRICS.md."""
    lines = [
        "# INDEX_LYRICS - Frases e Palavras Alinhadas (30 FPS)",
        "",
        f"- **Áudio:** `{audio_file}`",
        f"- **FPS:** `{FPS}`",
        f"- **Total de frases:** `{len(sentences)}`",
        "",
        "| Index | Frase | Palavra | Start Frame | End Frame | Box (X, Y) |",
        "| :---: | :--- | :--- | :---: | :---: | :---: |",
    ]
    for sentence in sentences:
        coords = f"({sentence['box_x']}, {sentence['box_y']})"
        for word in sentence["words"]:
            lines.append(
                f"| `[{word['index']}]` | {sentence['text']} | {word['word']} | "
                f"{word['startFrame']} | {word['endFrame']} | {coords} |"
            )
    INDEX_LYRICS_PATH.write_text("\n".join(lines) + "\n", encoding="utf-8")


def print_indexed_words(sentences: list[dict[str, Any]]) -> None:
    """Display indexed words and sentence layout boxes in terminal."""
    all_words = flatten_words(sentences)
    indexed_preview = "  ".join(f"[cyan][{w['index']}][/cyan] {w['word']}" for w in all_words)
    console.print(Panel(indexed_preview, title="Palavras Alinhadas (0% Alucinação)", border_style="cyan"))

    table = Table(title="Frases Agrupadas & Boxes Livres de Colisão", show_lines=False)
    table.add_column("Frase #", style="magenta", justify="right")
    table.add_column("Texto", style="white bold")
    table.add_column("Frames", style="green")
    table.add_column("Box (X, Y)", style="cyan")

    for sentence in sentences:
        table.add_row(
            f"[{sentence['sentence_index']}]",
            sentence["text"],
            f"{sentence['startFrame']} -> {sentence['endFrame']}",
            f"({sentence['box_x']}, {sentence['box_y']}) [{sentence['box_w']}x{sentence['box_h']}]",
        )
    console.print(table)
    console.print(f"[dim]Índice completo salvo em {INDEX_LYRICS_PATH.name}[/dim]\n")


def prompt_highlights_interactive(words: list[dict[str, Any]]) -> dict[int, HighlightSpec]:
    """Loop interactively accepting '<idx> color #FF0055' or '<idx> vfx glow' until 'done'."""
    max_index = len(words) - 1
    specs: dict[int, HighlightSpec] = {}

    while True:
        raw = Prompt.ask(
            "Digite o índice e o efeito (ex: '3 color #FF0055' ou '4 vfx glow') "
            "ou 'done' para finalizar",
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
        description="Meow Vibes Transcriber: Forced Alignment + Frases + Colisão AABB."
    )
    parser.add_argument("--audio", type=str, default=None, help="Caminho do áudio (.mp3).")
    parser.add_argument("--lyrics", type=str, default=None, help="Caminho da letra oficial (.txt).")
    parser.add_argument("--bg-video", type=str, default=None, help="Caminho do vídeo de fundo (.mp4).")
    parser.add_argument("--mute", type=str, choices=["s", "n", "S", "N"], default=None, help="Mutar vídeo de fundo (S/N).")
    parser.add_argument("--model", type=str, default=None, help="Modelo Whisper (tiny, base, small, medium).")
    parser.add_argument("--language", type=str, default=None, help="Idioma da música (ex: en, pt).")
    parser.add_argument("--output", type=str, default="data/lyrics_payload.json", help="Caminho do JSON de saída.")
    parser.add_argument("--highlights", type=str, default=None, help="Highlights em lote: '3 color #FF0055, 4 vfx glow'.")
    parser.add_argument("--seed", type=int, default=None, help="Seed opcional do RNG para posicionamento reproduzível.")
    parser.add_argument("--fade-out", type=float, default=None, help="Duração do Fade Out final em segundos (0 para desativar).")
    parser.add_argument("--non-interactive", action="store_true", help="Executa sem prompts interativos.")
    return parser


def main() -> None:
    load_dotenv(ROOT_DIR / ".env")
    args = build_arg_parser().parse_args()

    whisper_model = args.model or os.getenv("WHISPER_MODEL", "base")
    language = args.language or os.getenv("ALIGN_LANGUAGE", "en")
    default_audio = os.getenv("DEFAULT_AUDIO_PATH", "assets/audio.mp3")
    default_lyrics = os.getenv("DEFAULT_LYRICS_PATH", "assets/lyrics.txt")
    env_bg_video = os.getenv("DEFAULT_BG_VIDEO", "bg.mp4")
    default_bg_video = (
        env_bg_video
        if resolve_input_path(env_bg_video).is_file() or "/" in env_bg_video or "\\" in env_bg_video
        else f"assets/{env_bg_video}"
    )

    console.print(
        Panel.fit(
            "[bold magenta]Meow Vibes — Transcriber (Forced Alignment)[/bold magenta]\n"
            "Alinhamento 30 FPS + Agrupamento por Frases + Sistema Anti-Colisão AABB",
            border_style="magenta",
        )
    )

    try:
        layout_config = load_layout_config()
        rng = random.Random(args.seed)

        # 1. Input de áudio, letra oficial (.txt), vídeo de fundo e mute
        audio_path = prompt_existing_file(
            args.audio,
            default_audio,
            "Caminho do arquivo de áudio",
            "Arquivo de áudio",
            args.non_interactive,
        )
        lyrics_path = prompt_existing_file(
            args.lyrics,
            default_lyrics,
            "Caminho do arquivo .txt (letra oficial)",
            "Arquivo de letra",
            args.non_interactive,
        )
        lines = read_lyric_lines(lyrics_path)

        bg_video_path = prompt_existing_file(
            args.bg_video,
            default_bg_video,
            "Caminho do vídeo de fundo (.mp4)",
            "Vídeo de fundo",
            args.non_interactive,
        )

        if args.mute is not None:
            mute_answer = args.mute.strip().upper()
        elif args.non_interactive:
            mute_answer = "S"
        else:
            mute_answer = Prompt.ask(
                "Deseja que o vídeo de fundo seja mutado? (S/N) [Padrão: S]",
                choices=["S", "N", "s", "n"],
                default="S",
            ).upper()
        is_muted = mute_answer == "S"

        public_audio_file = resolve_public_asset_name(audio_path)
        public_bg_video_file = resolve_public_asset_name(bg_video_path)

        fade_out_frames = prompt_fade_out_frames(
            args.fade_out,
            args.non_interactive,
            fps=FPS,
        )

        # 2, 3 & 4. Forced Alignment + Frases + Posicionamento sem colisão
        console.print(
            f"[cyan]Alinhando {len(lines)} frase(s) de '{lyrics_path.name}' contra "
            f"'{public_audio_file}' (modelo={whisper_model}, idioma={language}, {FPS} FPS)...[/cyan]"
        )
        sentences, total_duration_ms, total_frames = align_and_build_sentences(
            audio_path=audio_path,
            lines=lines,
            model_name=whisper_model,
            language=language,
            config=layout_config,
            rng=rng,
            fade_out_frames=fade_out_frames,
        )
        protected_count = sum(
            1
            for s in sentences
            if is_sentence_in_intro_or_outro(
                s["startFrame"],
                s["endFrame"],
                total_frames,
                intro_focus_frames=layout_config.intro_focus_duration_frames,
                outro_focus_frames=layout_config.outro_focus_duration_frames,
                fade_out_frames=fade_out_frames,
            )
        )
        console.print(
            f"[green]Zonas temporais Intro/Outro:[/green] {protected_count}/{len(sentences)} frase(s) "
            f"afastada(s) de INTRO_OUTRO_FOCUS_ZONE {layout_config.intro_outro_focus.to_list()} "
            f"(intro={layout_config.intro_focus_duration_frames}f, outro={layout_config.outro_focus_duration_frames}f)."
        )

        # 5. Exibição e injeção de highlights
        write_index_lyrics_md(sentences, public_audio_file)
        print_indexed_words(sentences)

        all_words = flatten_words(sentences)
        if args.highlights is not None:
            highlights = parse_highlights_cli(args.highlights, len(all_words) - 1)
        elif args.non_interactive:
            highlights = {}
        else:
            highlights = prompt_highlights_interactive(all_words)

        for idx, spec in highlights.items():
            all_words[idx]["highlight"] = {"type": spec.type, "value": spec.value}

        # 6. Output final (lyrics_payload.json)
        output_path = resolve_input_path(args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "audio_file": public_audio_file,
            "bg_video_file": public_bg_video_file,
            "is_muted": is_muted,
            "total_duration_ms": total_duration_ms,
            "total_frames": total_frames,
            "intro_outro_focus": layout_config.intro_outro_focus.to_list(),
            "fade_out_frames": fade_out_frames,
            "sentences": sentences,
        }
        output_path.write_text(
            json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )

        console.print(
            Panel.fit(
                f"[bold green]Payload salvo com sucesso![/bold green]\n"
                f"Arquivo: [white]{output_path.relative_to(ROOT_DIR)}[/white]\n"
                f"BG Video: [cyan]{public_bg_video_file}[/cyan] | BG Muted: [cyan]{is_muted}[/cyan]\n"
                f"Frases: [cyan]{len(sentences)}[/cyan] | Palavras: [cyan]{len(all_words)}[/cyan] | "
                f"Duração: [cyan]{total_frames} frames ({total_duration_ms} ms)[/cyan] | "
                f"Fade Out: [cyan]{fade_out_frames} frames[/cyan]",
                border_style="green",
            )
        )
    except (AlignmentError, CollisionError, ValueError) as exc:
        console.print(f"[bold red]Erro:[/bold red] {exc}")
        sys.exit(1)


if __name__ == "__main__":
    main()
