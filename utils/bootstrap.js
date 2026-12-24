const fs = require("node:fs");
const path = require("node:path");
const { execSync, execFileSync } = require("node:child_process");
const { getRversion } = require('../electron/utils/r-install-portable');


const REPO_ROOT = path.resolve(__dirname, "..");

const LINUX_PACKAGES = [
  "libgdal-dev", "libgeos-dev", "libproj-dev", "libsqlite3-dev",
  "gdal-bin", "pandoc", "libudunits2-dev",
  // textshaping (needed by svglite)
  "libharfbuzz-dev", "libfribidi-dev", "libfreetype6-dev",
  "libpng-dev", "libarchive-dev",
];

// https://github.com/SWFireInnovation/IntelimonDashboard/issues/84
const MAC_PACKAGES = [
  "gdal", "geos", "proj", "sqlite", "udunits",
  "harfbuzz", "fribidi", "freetype", "libpng", "libarchive",
  "cairo", "libjpeg", "tbb", "pandoc", "pkg-config", "jpeg", "svglite",
];

function commandExists(cmd) {
  try {
    const check = process.platform === "win32" ? "where" : "command -v";
    execSync(`${check} ${cmd}`, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function commandHasVersion(command) {
  try {
    execSync(`"${command}" --version`, { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

async function installLinuxDependencies() {
  // In GitHub Actions, bypass the flaky Azure Ubuntu mirror and set timeouts
  if (process.env.GITHUB_ACTIONS === "true" && fs.existsSync("/etc/apt/apt-mirrors.txt")) {
    execFileSync("sudo", [
      "sed", "-i",
      "s|http://azure.archive.ubuntu.com/ubuntu|https://archive.ubuntu.com/ubuntu|g",
      "/etc/apt/apt-mirrors.txt",
    ], { stdio: "inherit" });
  }

  execFileSync("sudo", [
    "apt-get",
    "-o", "Acquire::ForceIPv4=true",
    "-o", "Acquire::http::Timeout=10",
    "-o", "Acquire::ftp::Timeout=10",
    "update",
  ], { stdio: "inherit" });

  const aptArgs = ["apt-get", "install", "--yes", "--no-install-recommends"];
  if (process.env.APT_ARCHIVES) {
    fs.mkdirSync(path.join(process.env.APT_ARCHIVES, "partial"), { recursive: true });
    aptArgs.push("-o", `Dir::Cache::Archives=${process.env.APT_ARCHIVES}`);
  }

  execFileSync("sudo", [...aptArgs, ...LINUX_PACKAGES], { stdio: "inherit" });
}

function isXCodeInstalled() {
  try {
    execFileSync("xcode-select", ["--print-path"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

async function installXCode () {
  console.log("Installing Xcode Command Line Tools...");
  execFileSync("xcode-select", ["--install"], { stdio: "inherit" });
  throw new Error("Finish the Xcode CLT prompt, then re-run bootstrap.js.");
}

async function installBrew () {
  console.log("Installing Homebrew...");
  execSync(
    '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
    { stdio: "inherit" }
  );
}

async function installMacDependencies() {
  if (!isXCodeInstalled()) {
    await installXCode();
  }

  if (!commandExists("brew")) {
    await installBrew();
  }

  execFileSync("brew", ["install", ...MAC_PACKAGES], { stdio: "inherit" });
}

function getRToolsHome ({ renv_lock_file = "./shiny/renv.lock"} = {}) {
  const rversion = getRversion({ renv_lock_file})
  const [r_vMajor, r_vMinor] = rversion.split(".").slice(0, 2)
  return `RTOOLS${r_vMajor}${r_vMinor}_HOME`
}

async function checkWindowsBuildTools({ renv_lock_file = "./shiny/renv.lock"} = {}) {
  const rtools_home = getRToolsHome({renv_lock_file})
  // Check for Rtools. As CRAN updates versions, old package binaries are removed and must be built from source using RTools
  if (process.env[rtools_home]) {
    console.log(`Windows build tools (${rtools_home}) detected.`);
    return true;
  }
  throw new Error(
    `Rtools not found on PATH. Install Rtools matching R version in shiny/renv.lock from https://cran.r-project.org/bin/windows/Rtools/`
  );
}

async function installSysDependencies({ renv_lock_file = "./shiny/renv.lock"} = {}) {
  if (process.platform === "darwin") {
    await installMacDependencies();
  } else if (process.platform === "win32") {
    await checkWindowsBuildTools({ renv_lock_file });
  } else if (process.platform === "linux") {
    await installLinuxDependencies();
  } else {
    throw new Error(`Unsupported platform: ${process.platform}`);
  }
  console.log("System dependencies ready.");
}

function installNodeDependencies(electronDir = path.join(REPO_ROOT, "electron")) {
  console.log("Installing Node.JS dependencies from ./electron/package-lock.json...");
  execSync("npm ci --allow-git=all", { stdio: "inherit", cwd: electronDir });
}

// rscript str allows a file path to a particular binary/exe/pkg/app. By default it is an Rscript int the system path
function installRLibrary(
  { shinyDir = path.join(REPO_ROOT, "shiny"),
  rscript = process.env.RSCRIPT_BIN || "Rscript"
  } = {}
) {
  console.log("Installing R libraries from ./shiny/renv.lock");

  const rscript_full = (rscript.includes("/") || rscript.includes("\\"))
    ? path.resolve(rscript)
    : rscript;

  if (commandHasVersion(rscript_full)) {
    execSync(`"${rscript_full}" -e "renv::restore(prompt = FALSE, clean = FALSE)"`, {
      stdio: "inherit",
      cwd: shinyDir,
    });
  } else {
    throw new Error(`Rscript is not a valid executable in this environment: "${rscript_full}"`);
  }
}

function bootstrap() {
  installSysDependencies();
  installNodeDependencies();
  installRLibrary();
}

const commands = {
  bootstrap,
  installSysDependencies,
  installNodeDependencies,
  installRLibrary,
};

if (require.main === module) {
  // convert keyword arguments to cunftions with positional arguments
  const cliCommands = {
    bootstrap: () => bootstrap(),
    installSysDependencies: (renv_lock_file) => installSysDependencies({ renv_lock_file }),
    installNodeDependencies: (electronDir) => installNodeDependencies(electronDir),
    installRLibrary: (rscript, shinyDir) => installRLibrary({ rscript, shinyDir }),
  };

  const [fnName = "bootstrap", ...args] = process.argv.slice(2);
  if (!cliCommands[fnName]) {
    console.error(`Unknown command "${fnName}". Available: ${Object.keys(cliCommands).join(", ")}`);
    process.exit(1);
  }
  Promise.resolve(cliCommands[fnName](...args)).catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

module.exports = commands;