// Makes a film of pictures as they come, without keeping them: each goes straight into ffmpeg.
import { spawn } from "node:child_process";
import type { Picture } from "./picture.ts";

export interface Film { add(p: Picture): Promise<void>; /** Finishes the file and says how that went. */ end(): Promise<string>; stop(): void }

export function openFilm(file: string, width: number, height: number, perSecond: number): Film {
  // 2 threads, as this Mac is shared. Fine enough that the film doesn't add steps of its own.
  const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-r", String(perSecond), "-i", "-", "-threads", "2", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], { stdio: ["pipe", "ignore", "pipe"] });
  let said = "", pictures = 0, over = false;
  const ended = new Promise<number | null>((done) => { p.on("error", (e) => { said += e.message; over = true; done(-1); }); p.on("close", (code) => { over = true; done(code); }); });
  p.stderr.on("data", (d) => { said += d; });
  p.stdin.on("error", () => {});   // it ended early; `end` tells why
  return {
    async add(picture) {
      if (picture.width !== width || picture.height !== height) throw new Error(`a picture of ${picture.width}x${picture.height} in a film of ${width}x${height}`);
      if (over) return;
      pictures++;
      const { rgba } = picture;
      if (!p.stdin.write(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength))) await Promise.race([new Promise((r) => p.stdin.once("drain", r)), ended]);
    },
    async end() {
      p.stdin.end();
      const code = await ended;
      return code === 0 ? `film of ${pictures} pictures: ${file}` : `NO FILM: ffmpeg ended with ${code}: ${said.slice(0, 300)}`;
    },
    stop() { p.kill(); },
  };
}
