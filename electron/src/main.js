const { app, session } = require("electron");
const { loadConfig } = require("./config");
const ShinyManager = require("./shiny-manager");
const WindowManager = require("./window-manager");
const { waitFor, waitForServer, getNextDelay } = require("./server-utils");

// Run main app ///////////////////////////////////////////////////////////////////////////////////
class RunApp {
  constructor(config) {
    this.config = config;
    this.shiny = new ShinyManager(config);
    this.windows = new WindowManager(config);
    this.isShuttingDown = false;
  }

  killWin32Squirrel() {
    // Handle Windows Squirrel installer events before doing anything else
    const isSquirrelMaker = process.argv.some((arg) => arg.startsWith("--squirrel-"));
    if (!isSquirrelMaker) return;

    try {
      if (require("electron-squirrel-startup")) {
        app.quit();
        process.exit(0);
      }
    } catch (err) {
      console.error("[Squirrel]", err);
    }
  }

  applySecurityPolicies() {
    session.defaultSession.webRequest.onHeadersReceived((_, callback) => {
      callback({
        responseHeaders: `
          default-src 'none';
          script-src 'self';
          img-src 'self' data:;
          style-src 'self';
          font-src 'self';
        `,
      });
    });

    session.defaultSession.setPermissionRequestHandler((_1, _2, callback) => {
      callback(false);
    });
  }

  async shutdown({ errorMessage = null } = {}) {
    if (this.isShuttingDown) return;
    this.isShuttingDown = true;

    console.log("Shutting down...");
    await this.shiny.stop();
    this.windows.destroyAll();

    if (errorMessage) this.windows.displayError(errorMessage);

    app.quit();
  }

  async launchShiny() {
    const { server, retry } = this.config;

    await this.shiny.start({
      onUnexpectedExit: (err) => {
        console.error("[Shiny crashed after startup]", err);
        this.shutdown({ errorMessage: `The Shiny server stopped unexpectedly.\n\n${err.message}`});
      },
    });

    const server_ready = await waitForServer(this.shiny.url, {
      maxAttempts: retry.maxPollAttempts,
      baseDelayMs: retry.baseDelayMs,
      maxDelayMs: retry.maxDelayMs,
      backoffFactor: retry.backoffFactor,
      timeoutMs: server.checkTimeoutMs,
      onStatus: (msg) => this.windows.setLoadingStatus(msg),
    });

    if (!server_ready) {
      throw new Error("Shiny server did not respond to health checks");
    }
  }

  async startShinyWithRetries() {
    const { retry } = this.config;

    for (let attempt = 1; attempt <= retry.maxStartupAttempts; attempt++) {
      if (this.isShuttingDown) return;

      // 1. Try to start shiny
      this.windows.setLoadingStatus(`Starting R server (attempt ${attempt})...`);
      try {
        await this.launchShiny();
        if (this.isShuttingDown) return;
        this.windows.createMain(this.shiny.url);
        return;

      } catch (err) {
        this.shiny.stop();

        if (this.isShuttingDown) return;
        
        console.error(`[Startup attempt ${attempt}] Process failed:`, err);

        if (attempt < retry.maxStartupAttempts) {
          const retryDelay = getNextDelay(attempt, retry.baseDelayMs, retry.maxDelayMs, retry.backoffFactor);
          this.windows.setLoadingStatus(`Start failed. Retrying in ${retryDelay}ms...`);
          await waitFor(retryDelay);
        }
      }
    }

    await this.shutdown({ errorMessage:"Failed to start the Shiny server after multiple attempts."});
  }
}

///////////////////////////////////////////////////////////////////////////////////////////////////

// Signal to R that it is running in electron and NOT on a server
process.env.APP_ENV = "electron";
const config = loadConfig();

const runapp = new RunApp(config);
runapp.killWin32Squirrel();

app.whenReady().then(async () => {
  runapp.applySecurityPolicies();
  runapp.windows.createLoading();

  try {
    await runapp.startShinyWithRetries();
  } catch (err) {
    console.error("[Fatal startup error]", err);
    runapp.windows.displayError();
  }
});

app.on("window-all-closed", () => runapp.shutdown());