import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { AnnouncementSlide } from "@gemeinde/backend/announcements";
import {
  imageMediaType,
  imageOrientation,
  minutes,
  UseCaseError,
} from "@gemeinde/foundation";
import { Logger } from "@nestjs/common";

const run = promisify(execFile);
const logger = new Logger("AnnouncementVideo");

const ffmpeg = "ffmpeg";
const videoSize = "1920:1080";
const videoFile = "video.mp4";
const slideList = "slides.ffconcat";
/** Upper bound for one video including all slides. */
const renderTimeout = minutes(3);
/** The concat demuxer times still images in steps of 1/25 second. */
const closingFrame = 0.04;
/** `-fps_mode` replaced `-vsync` in this version. */
const frameModeVersion = { major: 5, minor: 1 };

/** ffmpeg filters that turn a picture upright, by EXIF orientation. */
const uprightFilters: Partial<Record<number, string>> = {
  2: "hflip",
  3: "hflip,vflip",
  4: "vflip",
  5: "transpose=cclock_flip",
  6: "transpose=clock",
  7: "transpose=clock_flip",
  8: "transpose=cclock",
};

/** Fits the whole picture on black; transparent parts turn white. */
const slideFilter = [
  `scale=${videoSize}:force_original_aspect_ratio=decrease:flags=lanczos`,
  "format=rgba",
  "split[front][back];[back]drawbox=color=white:t=fill:replace=1[paper];[paper][front]overlay=format=rgb",
  "format=rgb24",
  `pad=${videoSize}:-1:-1:black`,
  "setsar=1",
].join(",");

/** The option that keeps one frame per slide, for the installed version. */
export function variableFrameRate(versionOutput: string) {
  const match = /^ffmpeg version n?(\d+)\.(\d+)/.exec(versionOutput);
  // Development builds carry no number and know the current option.
  if (!match) return ["-fps_mode", "vfr"];
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const current =
    major > frameModeVersion.major ||
    (major === frameModeVersion.major && minor >= frameModeVersion.minor);
  return [current ? "-fps_mode" : "-vsync", "vfr"];
}

/**
 * The slide list for the concat demuxer. The last slide appears twice: its
 * closing frame marks the end, without it players drop the last slide early.
 */
export function slideScript(files: readonly string[], seconds: number) {
  const last = files.length - 1;
  const entries = files.flatMap((file, index) =>
    index === last
      ? [
          { file, duration: seconds - closingFrame },
          { file, duration: closingFrame },
        ]
      : [{ file, duration: seconds }],
  );
  return [
    "ffconcat version 1.0",
    ...entries.map(
      ({ file, duration }) => `file ${file}\nduration ${duration.toFixed(2)}`,
    ),
    "",
  ].join("\n");
}

function isMissingProgram(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

type Workspace = { directory: string; signal: AbortSignal };

/** Runs ffmpeg without a shell inside the workspace. */
async function runFfmpeg(
  { directory, signal }: Workspace,
  args: readonly string[],
) {
  const { stdout } = await run(ffmpeg, args, { cwd: directory, signal });
  return stdout;
}

const quiet = ["-v", "error", "-nostdin", "-y"];

async function frameRateOption(workspace: Workspace) {
  try {
    return variableFrameRate(await runFfmpeg(workspace, ["-version"]));
  } catch (error) {
    if (!isMissingProgram(error)) throw error;
    logger.error("ffmpeg ist nicht installiert oder nicht im Suchpfad.");
    throw UseCaseError.conflict(
      "Auf dem Server fehlt das Programm ffmpeg. Bitte wende dich an die Administration.",
    );
  }
}

/** Writes one slide as an uncompressed 1080p picture without metadata. */
async function prepareSlide(
  workspace: Workspace,
  slide: AnnouncementSlide,
  index: number,
) {
  const content = await slide.load();
  const source = `source-${index}`;
  const target = `slide-${index}.ppm`;
  const sourcePath = join(workspace.directory, source);
  await writeFile(sourcePath, content);
  const upright = uprightFilters[imageOrientation(content)];
  const format =
    imageMediaType(content) === "image/png" ? "png_pipe" : "jpeg_pipe";
  try {
    await runFfmpeg(workspace, [
      ...quiet,
      ...["-noautorotate", "-protocol_whitelist", "file", "-f", format],
      ...["-i", source],
      ...["-vf", upright ? upright + "," + slideFilter : slideFilter],
      ...["-frames:v", "1", target],
    ]);
  } catch (error) {
    if (workspace.signal.aborted) throw error;
    throw UseCaseError.invalid(
      `Das Bild „${slide.fileName}“ konnte nicht gelesen werden. Lösche es oder wähle es ab.`,
    );
  }
  await rm(sourcePath);
  return target;
}

async function encode(
  workspace: Workspace,
  slides: readonly AnnouncementSlide[],
  secondsPerSlide: number,
) {
  const frameRate = await frameRateOption(workspace);
  const files: string[] = [];
  for (const [index, slide] of slides.entries())
    files.push(await prepareSlide(workspace, slide, index));
  await writeFile(
    join(workspace.directory, slideList),
    slideScript(files, secondsPerSlide),
  );
  await runFfmpeg(workspace, [
    ...quiet,
    ...["-protocol_whitelist", "file", "-f", "concat", "-i", slideList],
    ...["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"],
    ...frameRate,
    // Every frame is a key frame, so players can jump to any slide.
    ...["-c:v", "libx264", "-tune", "stillimage", "-g", "1", "-an"],
    ...["-colorspace", "bt709", "-color_primaries", "bt709"],
    ...["-color_trc", "bt709", "-movflags", "+faststart", videoFile],
  ]);
  return readFile(join(workspace.directory, videoFile));
}

/**
 * Renders slides as a silent 1080p MP4 with one frame per slide. It works in
 * a temporary directory that is always removed, and on one video at a time.
 */
export function createVideoRenderer() {
  let busy = false;
  return async (
    slides: readonly AnnouncementSlide[],
    secondsPerSlide: number,
  ) => {
    if (busy)
      throw UseCaseError.conflict(
        "Gerade wird schon ein Abkündigungsvideo erzeugt. Bitte versuche es gleich noch einmal.",
      );
    busy = true;
    let directory: string | undefined;
    const signal = AbortSignal.timeout(renderTimeout);
    try {
      directory = await mkdtemp(join(tmpdir(), "abkuendigungen-"));
      return await encode({ directory, signal }, slides, secondsPerSlide);
    } catch (error) {
      if (signal.aborted)
        throw UseCaseError.conflict(
          "Das Video hat zu lange gebraucht. Wähle weniger Abkündigungen aus.",
        );
      throw error;
    } finally {
      busy = false;
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  };
}
