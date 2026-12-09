const path = require("path");
const { app } = require("electron");
const ProcessManager = require("./process-manager");

class AppState {
  constructor() {
    this.shutdown = false;
    this.rShinyProcess = null;
    this.mainWindow = null;
    this.loadingSplashScreen = null;
    this.errorSplashScreen = null;

    // Configuration
    let rPath = "r-portable";
    let shinyAppPath = "../shiny"
    let renvlib = "renv/library"

    this.config = {
      backgroundColor: "#2c3e50",
      serverPort: 1124,
      serverHost: "127.0.0.1",
      maxRetryAttempts: 100,
      serverCheckTimeout: 3000,
      serverStartTimeout: 10000,
      mainWindow: {
        width: 1600,
        height: 900,
      },
    };

    // Computed paths
    this.paths = {
      rpath: path.join(app.getAppPath(), rPath),
      shinyAppPath: path.join(app.getAppPath(), shinyAppPath),  
    };
    this.paths.libPath =
      path.join(this.paths.rpath, "library").replace(/\\/g, "/");
    this.paths.rscript = 
      path.join(this.paths.rpath, "bin", "Rscript").replace(/\\/g, "/");
    this.paths.renv_libPath =  
      path.join(this.paths.shinyAppPath, renvlib).replace(/\\/g, "/");
  }

  setShinyProcess(process) {
    this.rShinyProcess = process;
  }

  setMainWindow(window) {
    this.mainWindow = window;
  }

  setLoadingSplashScreen(screen) {
    this.loadingSplashScreen = screen;
  }

  setErrorSplashScreen(screen) {
    this.errorSplashScreen = screen;
  }

  setShutdown(value) {
    this.shutdown = value;
  }

  getServerUrl() {
    return `http://${this.config.serverHost}:${this.config.serverPort}`;
  }

  async cleanup() {
    this.shutdown = true;

    if (this.rShinyProcess) {
      await ProcessManager.killProcess(this.rShinyProcess, "ShinyProcess");
      this.rShinyProcess = null;
    }

    // Clean up windows
    if (this.loadingSplashScreen && !this.loadingSplashScreen.isDestroyed()) {
      this.loadingSplashScreen.destroy();
    }

    if (this.errorSplashScreen && !this.errorSplashScreen.isDestroyed()) {
      this.errorSplashScreen.destroy();
    }
  }
}

module.exports = AppState;
