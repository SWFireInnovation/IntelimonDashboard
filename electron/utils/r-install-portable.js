
// Install portable R for build environment and distribution with Electron app
// Derived from r.sh in the nhyris package, adapted by Greg Cohn
// https://github.com/jahnen/nhyris
// https://blog.jahnen.io/nhyris/
// # Copyright (c) 2018 Dirk Schumacher, Noam Ross, Rich FitzJohn
// # Copyright (c) 2023 Jinhwan Kim

const fs = require("fs");
const path = require("path");
const { execSync, execFileSync } = require("child_process");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

async function downloadFile(url, dest) {
  console.log(`Downloading ${url}...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
  }
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest));
}

function run(cmd, options = {}) {
  execSync(cmd, { stdio: "inherit", ...options });
}

function rm(target) {
  fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
}

function moveContentsUp(srcDir, destDir, { skip = new Set() } = {}) {
  for (const entry of fs.readdirSync(srcDir)) {
    if (skip.has(entry)) continue;
    fs.renameSync(path.join(srcDir, entry), path.join(destDir, entry));
  }
}

function getRversion ( { renv_lock_file = "../shiny/renv.lock" } = {}) {
    const renv_lock_path = path.resolve(renv_lock_file);
    const renv_lock = JSON.parse(fs.readFileSync(renv_lock_path, "utf8"));
    return renv_lock.R.Version;
}

async function installMacOS(rVersion) {
  console.log(`Installing R version: ${rVersion} for macOS`);
  const url = `https://cloud.r-project.org/bin/macosx/big-sur-arm64/base/R-${rVersion}-arm64.pkg`;
  await downloadFile(url, "latest_r.pkg");

  // unpack and cleanup
  run("xar -xf latest_r.pkg");
  ["Resources", "tcltk.pkg", "texinfo.pkg", "Distribution", "latest_r.pkg"].forEach(rm);

  run("cat R-fw.pkg/Payload | gunzip -dc | cpio -i");
  moveContentsUp("R.framework/Versions/Current/Resources", ".");
  ["R-fw.pkg", "R.framework"].forEach(rm);

  // Remove hardcoded system path from bin/R.sh and replace with ./r-portable
  const rBinPath = path.join("bin", "R");
  const patched = fs
    .readFileSync(rBinPath, "utf8")
    .split("\n")
    .filter((line) => !line.startsWith("R_HOME_DIR="))
    .join("\n")
    .replaceAll("/Library/Frameworks/R.framework/Resources", "${R_HOME}");

  fs.writeFileSync(rBinPath, patched, "utf8");
  fs.chmodSync(rBinPath, 0o755);

  // cleanup unnecesary develpment files
  ["tests", "doc"].forEach(rm);
  for (const entry of fs.readdirSync("lib")) {
    if (entry.endsWith(".dSYM")) rm(path.join("lib", entry));
  }
}

async function installWindows(rVersion) {
  console.log(`Installing R version: ${rVersion} for Windows`);
  const url = `https://cloud.r-project.org/bin/windows/base/old/${rVersion}/R-${rVersion}-win.exe`;
  const rEXE = "R-installer.exe"

  await downloadFile(url, rEXE);

  // natively, R-installer adds registires to the system and adds R to system path.
  // innoextract runs R-installer without adjusting registry or path
  const innoDir = "innoextract_dir";
  const innoZip = "innoextract.zip";
  if (!fs.existsSync(innoDir)) {
    await downloadFile(
      "https://constexpr.org/innoextract/files/innoextract-1.9-windows.zip",
      innoZip
    );
    fs.mkdirSync(innoDir, { recursive: true });
    const env = { ...process.env };
    delete env.PSModulePath;
    // exec*Sync() runs cmd.exe, to run powershell commands, pws.exe must be called
    execFileSync(`Expand-Archive -LiteralPath '${innoZip}' -DestinationPath '${innoDir}' -Force -ErrorAction Stop`, {
      shell: "powershell.exe",
      stdio: "inherit",
      env,}
    );
    rm(innoZip);

    execFileSync(path.join(innoDir, "innoextract.exe"), ["--silent", rEXE], {
      stdio: "inherit",
    });

    moveContentsUp("app", ".", { skip: new Set(["doc", "tests", "Tcl"]) });
    rm(innoDir);
  }

  ["app", rEXE, "doc", "tests", "Tcl"].forEach(rm);
}

async function installLinux(rVersion) {
  console.log(`Installing R version: ${rVersion} for Linux (Ubuntu) (local build)`);
  const rMajor = rVersion.split(".")[0];
  const tarball = `\R-${rVersion}.tar.gz`;
  await downloadFile(`https://cran.rstudio.com/src/base/R-${rMajor}/R-${rVersion}.tar.gz`, tarball);

  run(`tar -xzvf ${tarball}`);
  const buildDir = path.resolve(`R-${rVersion}`);
  const prefix = path.resolve(".");

  run(
    `./configure --prefix="${prefix}" --enable-memory-profiling --enable-R-shlib --with-blas --with-lapack`,
    { cwd: buildDir }
  );
  run("make", { cwd: buildDir });
  run("make install", { cwd: buildDir });
  run(path.join(prefix, "bin", "R") + " --version");

  rm(tarball);
}

async function installR({r_dir = "r-portable", renv_lock_file = "../shiny/renv.lock"} = {}) {
  const rVersion = getRversion({ renv_lock_file });

  const electron_cwd = process.cwd();
  const R_DIR = path.resolve(r_dir);

  try {
    fs.mkdirSync(R_DIR, { recursive: true });
    process.chdir(R_DIR);

    if (process.platform === "darwin") {
        await installMacOS(rVersion);
    } else if (process.platform === "win32") {
        await installWindows(rVersion);
    } else if (process.platform === "linux") {
        await installLinux(rVersion);
    } else {
        throw new Error(`Unsupported platform: ${process.platform}`);
    }
    console.log("R-portable successfully installed for building Electron app");
  } catch (err) {
    console.log(`R-portable failed to install and exited with error: ${err}`)
    process.chdir(electron_cwd);
    fs.rmSync(R_DIR, {recursive: true, force: true});
    throw err;
  } finally {
    process.chdir(electron_cwd);
  }
}

if (require.main === module) {
  installR({
    r_dir: path.resolve(__dirname, "..", "r-portable"),
    renv_lock_file: path.resolve(__dirname, "../../shiny/renv.lock"),
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { installR,  getRversion };