const { spawn, execSync } = require("child_process");
const { findFreePort } = require("./server-utils");

// this class manages the execution and termination of the R shiny app using Rscript
class ShinyManager {
  constructor(config) {
    this.config = config;
    this.port = null;
    this.url = null;
    this.proc = null;
    this.stopping = false;
  }

  get isRunning() {
    return Boolean(this.proc && this.proc.exitCode === null && this.proc.signalCode === null);
  }
  
  async start({ onUnexpectedExit } = {}) {
    if (this.isRunning) {
      throw new Error("Shiny process is already running");
    }
    
    this.stopping = false;
    const { paths, server } = this.config;

    const port = await findFreePort(server.host);
    const url = `http://${server.host}:${port}`;
    this.port = port;
    this.url = url;

    console.log("Starting Shiny:", {
      url: url,
      libPath: paths.libPath,
      renvLibPath: paths.renvLibPath,
    });


    return new Promise((resolve, reject) => {
      let settled = false;

      const proc = spawn(
        paths.rscript,
        [
          "--vanilla",
          paths.startScript,
        ],
        {
          cwd: paths.shinyAppPath,
          env: {
            ...process.env,
            WITHIN_ELECTRON: "1",
            RE_SHINY_PORT: port,
            RE_SHINY_HOST: server.host,
            RE_SHINY_PATH: paths.shinyAppPath,
            R_HOME_DIR: paths.rpath,
            R_HOME: paths.rpath,
            R_LIBS:paths.libPath,
            RENV_PATHS_LIBRARY_ROOT: paths.renvLibPath,
          },
          stdio: ["ignore", "pipe", "pipe"],
        }
      );

      proc.stdout.on("data", (data) => {
        console.log("[R stdout]", data.toString());
      });

      proc.stderr.on("data", (data) => {
        console.error("[R stderr]", data.toString());
      });

      proc.on("error", (err) => {
        if (this.proc === proc) this.proc = null;

        if (!settled) {
          settled = true;
          reject(err);
        } else if (!this.stopping) {
          onUnexpectedExit?.(err);
        }
      });

      proc.on("exit", (code, signal) => {        
        if (this.proc === proc) this.proc = null;

        const err = new Error(
          `Shiny exited unexpectedly (code=${code}, signal=${signal})`
        );

        if (!settled) {
          settled = true;
          if (code === 0) {
            console.log("Shiny process exited normally");
            resolve();
          } else {
            reject(err);
          }
        } else if (!this.stopping) {
          onUnexpectedExit?.(err)
        }
      });      

      // error or exit can occur before this.proc is assigned
      this.proc = proc

      // Resolve after successful start (but only if not already settled)
      setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 100);
    });
  }

  stop() {
    this.stopping = true;

    if (!this.isRunning) {
      return;
    }

    try {
      if (process.platform === "win32") {
        // Kill Rscript.exe and its child Rterm.exe tree by PID
        execSync(`taskkill /PID ${this.proc.pid} /T /F`, { stdio: "ignore" });
      } else {
        this.proc.kill("SIGTERM");
      }
    } catch (err) {
      console.error("[ShinyManager.stop]", err);
    } finally {
      console.log(`Shiny process (PID ${this.proc.pid}) killed successfully`)
      this.proc = null;
    }
  }
}

module.exports = ShinyManager;
