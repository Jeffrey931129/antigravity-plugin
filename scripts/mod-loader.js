"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { app } = require("electron");

const STATUS = path.join(os.homedir(), ".antigravity-mods", "status.log");

function report(lines) {
  try {
    fs.mkdirSync(path.dirname(STATUS), { recursive: true });
    fs.writeFileSync(STATUS, `${[new Date().toISOString(), ...lines].join("\n")}\n`);
  } catch {}
}

function isLocalHub(contents) {
  const utils = require("./dist/utils");
  if (!utils.getLocalHubWindows().some((win) => utils.getHubWebContents(win) === contents)) {
    return false;
  }
  const { protocol, hostname } = new URL(contents.getURL());
  return /^https?:$/.test(protocol) && ["127.0.0.1", "localhost"].includes(hostname);
}

function start() {
  const folder = path.join(__dirname, "mods");
  const mods = fs
    .readdirSync(folder)
    .sort()
    .map((name) => ({ name, source: fs.readFileSync(path.join(folder, name), "utf8") }));
  app.on("web-contents-created", (_event, contents) => {
    contents.on("dom-ready", async () => {
      try {
        if (contents.isDestroyed() || !isLocalHub(contents)) return;
      } catch {
        return;
      }
      const run = ({ name, source }) =>
        contents.executeJavaScript(source).then(
          (result) => `${name} ${result}`,
          (error) => `${name} error ${error}`,
        );
      report(await Promise.all(mods.map(run)));
    });
  });
}

try {
  start();
} catch (error) {
  report([`error ${error}`]);
}

require("./dist/main.js");
