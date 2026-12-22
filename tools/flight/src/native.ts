// Builds the three small helpers with Xcode's compilers, once, into out/flight/bin.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const OUT = join(import.meta.dirname, "..", "..", "..", "out", "flight");

export function helper(name: "ru" | "slow" | "glass"): string {
  const source = join(import.meta.dirname, "..", "native", name === "glass" ? "glass.swift" : `${name}.c`);
  const binary = join(OUT, "bin", name);
  if (existsSync(binary) && statSync(binary).mtimeMs > statSync(source).mtimeMs) return binary;
  mkdirSync(join(OUT, "bin"), { recursive: true });
  if (name !== "glass") execFileSync("cc", ["-O1", source, "-o", binary], { timeout: 180_000 });
  else execFileSync("swiftc", ["-O", "-swift-version", "5", source, "-o", binary], { timeout: 180_000 });
  return binary;
}
