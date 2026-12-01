import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { stdin as input, stdout as output } from 'node:process';
import readline from 'node:readline/promises';

function sanitizeOutputName(rawName) {
  const cleaned = rawName
    .trim()
    .replace(/\.mp4$/i, '')
    .replace(/[<>:"/\\|?*]/g, '_');
  return cleaned || 'video_turbo';
}

async function resolveOutputName() {
  const argName = process.argv[2];
  if (argName && !argName.startsWith('-')) {
    return sanitizeOutputName(argName);
  }

  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(
      'Nome do arquivo de saída (sem .mp4) [video_turbo]: ',
    );
    return sanitizeOutputName(answer || 'video_turbo');
  } finally {
    rl.close();
  }
}

async function main() {
  const outputName = await resolveOutputName();
  const extraStartIdx =
    process.argv[2] && !process.argv[2].startsWith('-') ? 3 : 2;
  const extraFlags = process.argv.slice(extraStartIdx).join(' ');

  mkdirSync('out', { recursive: true });

  const concurrency = process.env.TURBO_CONCURRENCY || '100%';
  const outputPath = `out/${outputName}.mp4`;
  const command = [
    'npx remotion render src/index.ts WhipPan',
    `"${outputPath}"`,
    `--concurrency=${concurrency}`,
    '--image-format=jpeg',
    '--x264-preset=ultrafast',
    '--pixel-format=yuv420p',
    extraFlags,
  ]
    .filter(Boolean)
    .join(' ');

  console.log(`\n[Turbo Render] Executando:\n${command}\n`);
  const startedAt = Date.now();

  try {
    execSync(command, { stdio: 'inherit' });
    const elapsedSeconds = ((Date.now() - startedAt) / 1000).toFixed(2);
    console.log(
      `\n[Turbo Render] Concluído em ${elapsedSeconds}s -> ${outputPath}`,
    );
  } catch (err) {
    const exitCode =
      err && typeof err === 'object' && 'status' in err && err.status
        ? Number(err.status)
        : 1;
    console.error(`[Turbo Render] Falha na renderização (exit ${exitCode}).`);
    process.exit(exitCode);
  }
}

main();
