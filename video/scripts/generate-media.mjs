import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VIDEO_DIR = path.resolve(__dirname, '..');
const GEN_DIR = path.join(VIDEO_DIR, 'public', 'generated');
const UI_DIR = path.join(VIDEO_DIR, 'public', 'ui');
const TIMING_PATH = path.join(VIDEO_DIR, 'src', 'timing.json');

const FPS = 30;
const VOICE = process.env.POOLDECK_VOICE || 'Puck';

export const SCRIPT_BEATS = [
  {
    id: 'beat-1',
    title: 'The 11-Bucket Problem',
    padBeforeSec: 0.35,
    padAfterSec: 0.65,
    style:
      'warm, calm, relatable conversational product explainer, slightly empathetic, relaxed natural pace',
    script:
      "If you pay for Google AI, you don't have one usage limit. You have eleven — all resetting on different timers. It's way too easy to lose track.",
    captions: [
      { atRatio: 0.0, text: "If you pay for Google AI, you don't have one usage limit." },
      { atRatio: 0.42, text: 'You have eleven — all resetting on different timers.' },
      { atRatio: 0.76, text: "It's way too easy to lose track." },
    ],
  },
  {
    id: 'beat-2',
    title: 'One Calm Glance',
    padBeforeSec: 0.3,
    padAfterSec: 0.6,
    style: 'warm, clear, reassuring conversational explainer, calm relief in tone',
    script:
      'So I built PoolDeck — a free, local dashboard that puts your whole Google AI plan in one calm view. Every live gauge, every reset timer, at a glance.',
    captions: [
      { atRatio: 0.0, text: 'So I built PoolDeck — a free, local dashboard' },
      { atRatio: 0.38, text: 'putting your whole Google AI plan in one calm view.' },
      { atRatio: 0.74, text: 'Every live gauge, every reset timer, at a glance.' },
    ],
  },
  {
    id: 'beat-3',
    title: 'Q1: Instant Task Router',
    padBeforeSec: 0.35,
    padAfterSec: 0.75,
    style: 'friendly, practical, helpful conversational explainer, clear emphasis on generate game icons',
    script:
      "Not sure which tool to open? Just type what you're doing — like 'generate game icons.' PoolDeck checks what's actually open right now and points you to Google Flow, saving your five-hour Gemini window.",
    captions: [
      { atRatio: 0.0, text: "Not sure which tool to open? Just type what you're doing —" },
      { atRatio: 0.34, text: 'like "generate game icons."' },
      { atRatio: 0.56, text: 'PoolDeck points you to Google Flow — saving your 5-hour Gemini window.' },
    ],
  },
  {
    id: 'beat-4',
    title: 'Q2: Cold Pool Coach',
    padBeforeSec: 0.35,
    padAfterSec: 0.55,
    style: 'warm, engaging, curious conversational tone, smooth and clear',
    script:
      "Even better — click any pool you're barely using and ask Gemini: 'What can I use these credits for on my project?' It reads your real balances and gives a real answer — like using Flow to make a launch video for your project.",
    captions: [
      { atRatio: 0.0, text: "Click any pool you're barely using and ask Gemini:" },
      { atRatio: 0.32, text: '"What can I use these credits for on my project?"' },
      { atRatio: 0.64, text: 'It reads your real balances — like using Flow to make a launch video.' },
    ],
  },
  {
    id: 'beat-5',
    title: 'Meta Flow Punchline',
    padBeforeSec: 0.25,
    padAfterSec: 2.3, // Give 2.3s visual breathing room to savor the 6s Omni 1.2 cinematic clip
    style: 'warm, light amused smile in voice, playful and natural — not cheesy',
    script:
      "Wait… that's actually not a bad idea. In fact, that's how we made this shot right here.",
    captions: [
      { atRatio: 0.0, text: "Wait… that's actually not a bad idea." },
      { atRatio: 0.48, text: "In fact, that's how we made this shot right here." },
    ],
  },
  {
    id: 'beat-6',
    title: 'Phone Sync & Open Source CTA',
    padBeforeSec: 0.3,
    padAfterSec: 1.8, // Hold cleanly on the final URL card
    style: 'calm, confident, warm closing product narrator',
    script:
      'Sync it to your phone with a QR code or private Google Drive. No servers, no tracking, completely free and open source. Try PoolDeck at the link below.',
    captions: [
      { atRatio: 0.0, text: 'Sync PC to phone with a QR code or private Google Drive.' },
      { atRatio: 0.42, text: 'No servers, no tracking — free and open source.' },
      { atRatio: 0.76, text: 'Try PoolDeck at pooldeck.fulcrumstudios.dev' },
    ],
  },
];

function probeDurationSec(filePath) {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ],
    { encoding: 'utf8' }
  ).trim();
  const parsed = Number.parseFloat(out);
  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error(`Could not probe duration for ${filePath}: "${out}"`);
  }
  return parsed;
}

async function generateTtsBeats(ttsClient) {
  const results = [];
  for (const beat of SCRIPT_BEATS) {
    const outFile = path.join(GEN_DIR, `${beat.id}.wav`);
    if (!fs.existsSync(outFile) || process.env.FORCE_REGEN === '1') {
      console.log(`Generating TTS (${VOICE}) for ${beat.id}...`);
      const interaction = await ttsClient.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text: beat.script,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: beat.style,
                  },
                ],
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: VOICE }],
        },
      });

      const audioData = interaction.output_audio?.data;
      if (!audioData) {
        throw new Error(`No audio data returned for ${beat.id}`);
      }
      fs.writeFileSync(outFile, Buffer.from(audioData, 'base64'));
    } else {
      console.log(`Reusing existing ${beat.id}.wav`);
    }

    const audioSec = probeDurationSec(outFile);
    results.push({ beat, audioSec });
    console.log(`  ${beat.id}: ${audioSec.toFixed(2)}s`);
  }
  return results;
}

async function generateMusic(ai) {
  const outFile = path.join(GEN_DIR, 'bg-music.mp3');
  if (fs.existsSync(outFile) && process.env.FORCE_REGEN !== '1') {
    console.log(`Reusing existing bg-music.mp3 (${probeDurationSec(outFile).toFixed(1)}s)`);
    return outFile;
  }
  console.log('Generating calm instrumental background track via lyria-3.5...');
  const interaction = await ai.interactions.create({
    model: 'lyria-3.5',
    input:
      'Instrumental only, strictly no vocals, no singing, no spoken words, no lyrics. Calm, warm, modern minimalist ambient electronic track for a sleek software product explainer: gentle muted marimba plucks, soft airy synth pads, subtle deep warm bass pulse at 94 BPM. Clean, reassuring, studio-mixed.',
  });

  let audioB64 = interaction.output_audio?.data ?? null;
  if (!audioB64 && Array.isArray(interaction.steps)) {
    for (const step of interaction.steps) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'audio' && block.data) {
            audioB64 = block.data;
          }
        }
      }
    }
  }
  if (!audioB64) {
    throw new Error('Lyria 3.5 did not return audio data.');
  }
  fs.writeFileSync(outFile, Buffer.from(audioB64, 'base64'));
  console.log(`  bg-music.mp3 generated (${probeDurationSec(outFile).toFixed(1)}s)`);
  return outFile;
}

async function generateMetaFlowClip(ai) {
  const outFile = path.join(GEN_DIR, 'meta-flow-clip.mp4');
  if (fs.existsSync(outFile) && process.env.FORCE_REGEN !== '1') {
    console.log(`Reusing existing meta-flow-clip.mp4 (${probeDurationSec(outFile).toFixed(1)}s)`);
    return outFile;
  }

  // Use clean 01-pool-deck.png as starting frame so the dark UI cards gracefully lift into floating 3D glass layers
  const firstFramePath = path.join(UI_DIR, '01-pool-deck.png');
  if (!fs.existsSync(firstFramePath)) {
    throw new Error(`Missing starting frame ${firstFramePath} — run npm run capture first.`);
  }
  const firstFrameB64 = fs.readFileSync(firstFramePath).toString('base64');

  console.log('Generating 6s 1080p meta Flow reveal clip via gemini-omni-1.2-flash...');
  const interaction = await ai.interactions.create({
    model: 'gemini-omni-1.2-flash',
    input: [
      {
        type: 'image',
        data: firstFrameB64,
        mime_type: 'image/png',
      },
      {
        type: 'text',
        text: 'Use this image as the starting frame. In a single unbroken, ultra-smooth cinematic camera move, the dark sleek dashboard cards gently lift forward off the deep navy canvas into floating translucent 3D glass panes with subtle glowing blue, emerald green, and warm amber light ribbons drifting smoothly between them. Clean minimalist Apple-style product film aesthetic, soft studio depth of field, calm steady camera orbit. Do not invent new garbled words or random popups. No dialogue, subtle airy ambient shimmer only.',
      },
    ],
    response_format: {
      type: 'video',
      aspect_ratio: '16:9',
      resolution: '1080p',
      duration: '6s',
    },
  });

  const videoB64 = interaction.output_video?.data;
  if (!videoB64) {
    throw new Error('gemini-omni-1.2-flash did not return video data.');
  }
  fs.writeFileSync(outFile, Buffer.from(videoB64, 'base64'));
  console.log(`  meta-flow-clip.mp4 generated (${probeDurationSec(outFile).toFixed(2)}s)`);
  return outFile;
}

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable is required.');
  }
  fs.mkdirSync(GEN_DIR, { recursive: true });

  const betaClient = new GoogleGenAI({ apiVersion: 'v1beta' });

  // Run TTS beats sequentially (fast) while generating Lyria music & Omni video in parallel!
  const [beatResults, , omniPath] = await Promise.all([
    generateTtsBeats(betaClient),
    generateMusic(betaClient),
    generateMetaFlowClip(betaClient),
  ]);

  const omniDurationSec = probeDurationSec(omniPath);

  let cursorFrame = 0;
  const beats = beatResults.map(({ beat, audioSec }) => {
    // Ensure Beat 5 lasts at least the full 6s Omni clip (plus 0.3s margin) so the shot lands cleanly
    const minSec = beat.id === 'beat-5' ? Math.max(omniDurationSec + 0.2, beat.padBeforeSec + audioSec + beat.padAfterSec) : beat.padBeforeSec + audioSec + beat.padAfterSec;
    const durationFrames = Math.ceil(minSec * FPS);
    const audioStartFrame = Math.round(beat.padBeforeSec * FPS);
    const audioFrames = Math.ceil(audioSec * FPS);
    const entry = {
      id: beat.id,
      title: beat.title,
      startFrame: cursorFrame,
      durationFrames,
      audioStartFrame,
      audioFrames,
      audioSec: Math.round(audioSec * 1000) / 1000,
      audioFile: `generated/${beat.id}.wav`,
      captions: beat.captions,
    };
    cursorFrame += durationFrames;
    return entry;
  });

  const timing = {
    fps: FPS,
    width: 1920,
    height: 1080,
    voice: VOICE,
    omniDurationSec: Math.round(omniDurationSec * 1000) / 1000,
    totalFrames: cursorFrame,
    totalSeconds: Math.round((cursorFrame / FPS) * 100) / 100,
    beats,
  };

  fs.writeFileSync(TIMING_PATH, JSON.stringify(timing, null, 2) + '\n');
  console.log(`\nWrote ${TIMING_PATH}`);
  console.log(`Total timeline: ${timing.totalSeconds}s (${timing.totalFrames} frames @ ${FPS}fps)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
