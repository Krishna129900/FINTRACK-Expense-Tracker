import { execFileSync } from "node:child_process";

const productionApiUrl =
  process.env.VITE_API_URL || "https://fintrack-expense-tracker-eta.vercel.app";

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const execOpts = {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: {
    ...process.env,
    VITE_API_URL: productionApiUrl,
  },
};

console.log(`Building FINTRACK frontend for Android (API: ${productionApiUrl})...`);
execFileSync(npmCmd, ["run", "build"], execOpts);

console.log("Syncing web assets into Android Capacitor project...");
execFileSync(npxCmd, ["cap", "sync", "android"], execOpts);
