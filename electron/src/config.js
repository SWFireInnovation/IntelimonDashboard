const path = require("path");
const { app } = require("electron");

const toFwdSlash = (p) => p.replace(/\\/g, "/");

function loadConfig() {
  const appPath = toFwdSlash(app.getAppPath());
  const rpath = toFwdSlash(path.join(appPath, "r-portable"));
  const shinyAppPath = toFwdSlash(path.join(appPath, "../shiny"));
  const iconPath =  toFwdSlash(path.join(shinyAppPath, "./app/static/images/icon"));

  const host = "127.0.0.1";

  return Object.freeze({
    server: Object.freeze({
      host,
      checkTimeoutMs: 4000,
      startTimeoutMs: 10000,
    }),
    retry: Object.freeze({
      maxStartupAttempts: 100,
      maxPollAttempts: 10,
      baseDelayMs: 4000,
      maxDelayMs: 20000,
      backoffFactor: 1.5,
    }),
    window: Object.freeze({
      width: 1600,
      height: 900,
      backgroundColor: "#2c3e50",
    }),
    paths: Object.freeze({
      rpath,
      shinyAppPath,
      libPath: toFwdSlash(path.join(rpath, "library")),
      rscript: toFwdSlash(path.join(rpath, "bin", "Rscript")),
      renvLibPath: toFwdSlash(path.join(shinyAppPath, "renv/library")),
      startScript: toFwdSlash(path.join(appPath, "src", "start-shiny.R")),
      icon: iconPath,
    }),
  });
}

module.exports = { loadConfig };
