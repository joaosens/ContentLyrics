from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

import numpy as np
from moviepy import AudioArrayClip, AudioFileClip, VideoClip

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"

WIDTH = 1080
HEIGHT = 1920
BG_FPS = 30
BG_DURATION = 4.0


def generate_dreamcore_bg(output_path: Path) -> None:
    """Generate a 4s 1080x1920 dreamcore atmospheric loop background video."""
    # Precompute normalized coordinate grid once for fast vectorized rendering
    y_lin = np.linspace(-1.0, 1.0, HEIGHT, dtype=np.float32)[:, None]
    x_lin = np.linspace(-1.0, 1.0, WIDTH, dtype=np.float32)[None, :]
    radius = np.sqrt((x_lin * 0.85) ** 2 + (y_lin * 1.15) ** 2)

    def make_frame(t: float) -> np.ndarray:
        phase = (t / BG_DURATION) * 2.0 * np.pi
        wave_a = np.sin(x_lin * 2.4 + phase) * np.cos(y_lin * 2.1 - phase * 0.5)
        wave_b = np.sin((x_lin + y_lin) * 3.0 - phase)

        nebula = 0.5 + 0.25 * wave_a + 0.25 * wave_b
        vignette = np.clip(1.15 - radius * 0.72, 0.15, 1.0)

        r = np.clip((18.0 + 48.0 * nebula + 22.0 * np.sin(phase) * (1.0 - radius * 0.5)) * vignette, 0, 255)
        g = np.clip((12.0 + 28.0 * nebula + 14.0 * np.cos(phase + 0.8)) * vignette, 0, 255)
        b = np.clip((36.0 + 78.0 * nebula + 28.0 * np.sin(phase * 0.5 + 1.2)) * vignette, 0, 255)

        frame = np.stack([r, g, b], axis=-1).astype(np.uint8)
        return frame

    clip = VideoClip(make_frame, duration=BG_DURATION)
    try:
        clip.write_videofile(
            str(output_path),
            fps=BG_FPS,
            codec="libx264",
            audio=False,
            preset="ultrafast",
            ffmpeg_params=["-pix_fmt", "yuv420p", "-g", "15", "-movflags", "+faststart"],
            logger=None,
        )
    finally:
        clip.close()


def apply_slowed_reverb_effect(audio_clip: AudioFileClip) -> AudioArrayClip:
    """Apply subtle atmospheric echo/reverb tail for a slowed+reverb demo vibe."""
    sr = 44100
    samples = audio_clip.to_soundarray(fps=sr)
    if samples.ndim == 1:
        samples = np.stack([samples, samples], axis=-1)

    pad_len = int(sr * 1.2)
    padded = np.vstack([samples, np.zeros((pad_len, samples.shape[1]), dtype=np.float32)])
    wet = padded.copy()
    for delay_sec, decay in ((0.18, 0.35), (0.36, 0.20), (0.58, 0.12)):
        shift = int(sr * delay_sec)
        wet[shift:] += padded[:-shift] * decay

    peak = float(np.max(np.abs(wet)))
    if peak > 0.95:
        wet = wet * (0.92 / peak)

    return AudioArrayClip(wet.astype(np.float32), fps=sr)


def generate_demo_audio(output_path: Path) -> None:
    """Generate spoken poetic demo audio via Windows SAPI, with synth fallback."""
    text = "I wanna be yours in the midnight glow"
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        wav_path = Path(tmp.name)

    ps_script = (
        "Add-Type -AssemblyName System.Speech; "
        "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$synth.Rate = -2; "
        f"$synth.SetOutputToWaveFile('{str(wav_path)}'); "
        f"$synth.Speak('{text}'); "
        "$synth.Dispose()"
    )

    sapi_ok = False
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            capture_output=True,
            text=True,
            check=False,
        )
        sapi_ok = proc.returncode == 0 and wav_path.is_file() and wav_path.stat().st_size > 1000
    except Exception:
        sapi_ok = False

    if sapi_ok:
        try:
            with AudioFileClip(str(wav_path)) as raw_clip:
                reverb_clip = apply_slowed_reverb_effect(raw_clip)
                try:
                    reverb_clip.write_audiofile(str(output_path), logger=None)
                finally:
                    reverb_clip.close()
            return
        finally:
            wav_path.unlink(missing_ok=True)
    else:
        wav_path.unlink(missing_ok=True)

    # Fallback: ambient harmonic chord if Windows SAPI is unavailable
    sr = 44100
    dur = 6.0
    t = np.linspace(0.0, dur, int(sr * dur), endpoint=False, dtype=np.float32)
    env = np.minimum(1.0, t / 0.5) * np.minimum(1.0, (dur - t) / 0.8)
    wave = (
        0.35 * np.sin(2 * np.pi * 220.0 * t)
        + 0.25 * np.sin(2 * np.pi * 277.18 * t)
        + 0.20 * np.sin(2 * np.pi * 329.63 * t)
    ) * env
    stereo = np.stack([wave, wave], axis=-1).astype(np.float32)
    fallback_clip = AudioArrayClip(stereo, fps=sr)
    try:
        fallback_clip.write_audiofile(str(output_path), logger=None)
    finally:
        fallback_clip.close()


def main() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    bg_path = ASSETS_DIR / "bg.mp4"
    audio_path = ASSETS_DIR / "audio.mp3"

    print(f"Gerando vídeo base dreamcore em {bg_path}...")
    generate_dreamcore_bg(bg_path)
    print(f"Gerando áudio demo em {audio_path}...")
    generate_demo_audio(audio_path)
    print("Assets demo gerados com sucesso!")


if __name__ == "__main__":
    main()
