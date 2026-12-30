import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Capacitor serves bundled assets from root, NOT the GitHub Pages subpath.
// Force these so an Android build can never silently ship /partner/ asset
// URLs or an empty API base (the Partner 1.0.1 blank-logo/boot failure).
const env = { ...process.env, VITE_BASE_PATH: "/", VITE_API_BASE: "https://yobou-server.onrender.com" };
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const run = (cmd, args, cwd=root) => {
  const r = spawnSync(cmd, args, { cwd, env, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run(process.platform === "win32" ? "npx.cmd" : "npx", ["vite", "build", "--mode", "production"]);
run(process.platform === "win32" ? "npx.cmd" : "npx", ["cap", "sync", "android"]);
const gradlew = process.env.GRADLE_BIN || path.join(root, "android", process.platform === "win32" ? "gradlew.bat" : "gradlew");
if (process.platform === "win32" || process.env.GRADLE_BIN) run(gradlew, ["assembleDebug", "--no-daemon"], path.join(root, "android"));
else run("sh", [gradlew, "assembleDebug", "--no-daemon"], path.join(root, "android"));
console.log("Android APK built with VITE_BASE_PATH=/ and VITE_API_BASE=https://yobou-server.onrender.com");
