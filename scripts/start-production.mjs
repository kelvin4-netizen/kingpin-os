import { spawn } from "node:child_process";
import { createConnection } from "node:net";

const agentPort = Number(process.env.AGENT_PORT) || 4100;
const appPort = Number(process.env.KINGPIN_PROD_PORT) || 4300;

function portIsOpen(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const timer = setTimeout(() => { socket.destroy(); resolve(false); }, 500);
    socket.once("connect", () => { clearTimeout(timer); socket.destroy(); resolve(true); });
    socket.once("error", () => { clearTimeout(timer); resolve(false); });
  });
}

const jobs = [["KINGPIN API", "server/dist/index.js", { PORT: String(appPort) }]];
if (!process.env.AGENT_TOKEN || process.env.AGENT_TOKEN.length < 16) {
  console.warn("Local system agent disabled: set a private AGENT_TOKEN (16+ characters) in .env to enable it.");
} else if (await portIsOpen(agentPort)) {
  console.log(`Reusing the system agent already running on localhost:${agentPort}.`);
} else {
  jobs.push(["KINGPIN local agent", "apps/local-agent/dist/index.js", {}]);
}

const children = [];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  setTimeout(() => process.exit(code), 2500).unref();
}

for (const [label, entry, overrides] of jobs) {
  const child = spawn(process.execPath, ["--env-file=.env", entry], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: "production", ...overrides },
    stdio: "inherit",
  });
  children.push(child);
  child.on("error", (error) => {
    console.error(`${label} could not start: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code, signal) => {
    if (!stopping) {
      console.error(`${label} stopped${signal ? ` (${signal})` : ` with code ${code}`}.`);
      stop(code || 1);
    }
  });
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));