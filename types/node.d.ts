/**
 * vithree from Node: make videos from a server, a queue or a script.
 *
 * ```js
 * import { render } from 'vithree/node';
 * const { file } = await render('welcome', { vars: { name: 'Ada' }, out: 'out/ada.mp4' });
 * ```
 *
 * Every call runs the command line in a process of its own (Chrome and ffmpeg live there), so several
 * renders can run at the same time and a failed one cannot take the caller down.
 */

/** Options every call takes. Any other key is passed to the command line: `{ scale: 0.5 }` is `--scale 0.5`, `{ noCache: true }` is `--no-cache`. */
export interface RunOptions {
  /** Values for the `{{name}}` places of the film. A name the film does not have is an error. */
  vars?: Record<string, unknown>;
  /** The folder that holds `films/` (default: the working directory). */
  project?: string;
  /** Every line the command prints. */
  onLog?: (line: string) => void;
  /** Stops the command; the promise rejects with an `AbortError`. A render that is stopped leaves the previous video untouched. */
  signal?: AbortSignal;
  /** Extra environment variables, such as `{ VITHREE_GL: 'software' }`. */
  env?: Record<string, string>;
  [option: string]: unknown;
}

export interface RenderOptions extends RunOptions {
  /** Where the video goes (default `out/<film>.mp4`). */
  out?: string;
  /** `0.5` for a quick half-size draft. */
  scale?: number;
  /** The kind of file (default: from the end of `out`, or mp4). */
  as?: 'mp4' | 'webm' | 'mov' | 'gif';
  /** Also write the spoken lines next to the video. */
  captions?: boolean | 'srt' | 'vtt' | 'both';
  /** `'hardware'` encodes the mp4 on the graphics card. */
  encoder?: 'hardware' | 'x264';
  /** Only this range, such as `'90-240'`. */
  frames?: string;
  /** Seconds to wait for a frame before the render stops with an error (default 180; `0` waits for ever). A tab that dies is replaced by itself; this is for a tab that hangs. */
  stall?: number;
  /** Draw only the frames that differ from the last `changed` render. */
  changed?: boolean;
  /** Called as frames are encoded. */
  onProgress?: (progress: { frame: number; frames: number; ratio: number }) => void;
}

export interface RenderResult {
  /** The video, as an absolute path. */
  file: string | null;
  /** The captions files that were written. */
  captions: string[];
  /** How long the call took. */
  seconds: number;
  /** Everything the command printed. */
  log: string;
}

export interface StillOptions extends RunOptions {
  /** One frame or several; with several, `out` needs a `%d`. */
  frame: number | readonly number[];
  out?: string;
  scale?: number;
}

/** An error of the command: `message` is what it printed after ✖, `code` its exit code, `output` everything it printed. */
export interface CommandError extends Error {
  code: number;
  output: string;
}

/** Make the video of a film (the name of a file in `films/` without `.json`, or the id of a composition). */
export function render(film: string, options?: RenderOptions): Promise<RenderResult>;
/** Draw single frames as PNG files. */
export function still(film: string, options: StillOptions): Promise<{ files: string[]; log: string }>;
/** Length, size and timeline of a film without rendering it: the data of `vithree info --json`. */
export function info(film: string, options?: RunOptions): Promise<{ id: string; width: number; height: number; fps: number; frames: number; vars: { defaults: Record<string, unknown>; values: Record<string, unknown> } | null; /** How short forms were read, and tips (docs/screenplay.md → Short forms). */ notes: { short: string[]; tips: string[] } | null; /** What the film adjusted by itself, such as a place that was taken. */ warnings: string[]; [key: string]: unknown }>;
/** Problems in picture, motion, text and timing: the data of `vithree lint --json`. Resolves when problems are found, too. */
export function lint(film: string, options?: RunOptions): Promise<{ id: string; errors: number; warnings: number; issues: unknown[]; [key: string]: unknown }>;
/** `{ scale: 0.5, captions: true }` → `['--scale', '0.5', '--captions']`. */
export function toArgs(options?: Record<string, unknown>): string[];
