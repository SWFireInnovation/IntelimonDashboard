const { BrowserWindow, dialog } = require("electron");
const path = require("path");

class WindowManager {
  constructor(config) {
    this.config = config;
    this.main = null;
    this.loading = null;
  }  
  
  _destroy(win) {
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
  }

  _create(this_win, { webpref_preload = null, this_destroy_onMake = []} = {}) {
    const { width, height, backgroundColor } = this.config.window;
    const win = new BrowserWindow({
      icon: this.config.paths.icon,
      width,
      height,
      backgroundColor,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        ...(webpref_preload ? { preload: webpref_preload } : {}),
      },
    });
    
    win.once("ready-to-show", () => {
      win.show();
      // if a previous screen exists, destroy it
      for (const destroyThis of this_destroy_onMake) {
        this._destroy(this[destroyThis]);
        this[destroyThis] = null;
      };
    });
    win.on("closed", () => {
      if (this[this_win] === win) {
        this[this_win] = null;
      }
    });
    win.on("unresponsive", () => {
      console.error(`[WindowManager] ${this_win} window became unresponsive`);
    });

    this[this_win] = win;
    return win;
  }
  
  // Create the main window for the Shiny app
  createMain(url) {
    const win = this._create("main", {this_destroy_onMake: ["loading"]});
    win.loadURL(url);
    return win;
  }

  // Create window while loading shiny app
  createLoading() {
    if (this.loading && !this.loading.isDestroyed()) {
      return this.loading;
    }

    const preload = path.join(__dirname, "preload.js");
    const loading_html = path.join(__dirname, "loading.html");

    const win =  this._create("loading", { webpref_preload: preload });
    win.loadFile(loading_html);

    return win;
  }

  setLoadingStatus(message) {
    if (this.loading && !this.loading.isDestroyed()) {
      this.loading.webContents.send("server-status-message", message);
    }
  }

  // Create error window if Shiny fails or crashes
  displayError(message = "The application failed to start. Please try again.") {
    this.destroyAll();
    dialog.showErrorBox("IntELiMon Dashboard Error", message);
  }

  destroyAll() {
    this._destroy(this.loading);
    this._destroy(this.main);
    this.loading = null;
    this.error = null;
    this.main = null;
  }
}

module.exports = WindowManager;