const { execSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const makerNsisPkg = require("@felixrieseberg/electron-forge-maker-nsis");
const MakerNSIS = makerNsisPkg.MakerNSIS || makerNsisPkg.default || makerNsisPkg;

// Build environment definitions
// necessary to build inside a firewall
process.env.NODE_USE_SYSTEM_CA = "1";

// Icons used for binaries
const ICON_DIR = path.resolve(__dirname, "../shiny/app/static/images");
const ICON_FILE = path.join(ICON_DIR, "icon");

// Paths to shiny, R, and renv
const SHINY_app_dir_part = "../shiny";
const SHINY_APP_DIR = path.resolve(__dirname, SHINY_app_dir_part);
const R_dir_part = "r-portable";
const R_DIR = path.resolve(__dirname, R_dir_part);
const Rscript = path.join(
  R_DIR, 
  'bin', 
  process.platform === "win32"
    ? "Rscript.exe"
    : "Rscript");
const renvlock = path.join(SHINY_APP_DIR, "./renv.lock");
const RENV_part_path_lib = path.join("renv", "library");
const RENV_PATHS_LIBRARY = path.join(SHINY_APP_DIR, RENV_part_path_lib);

// development folders to exclude from build
const find_dirs =(parent_dir, sub_dir_list) => sub_dir_list.map(
  (d) => new RegExp(`^/${parent_dir}.+/${d}(/|$)`)
);
const R_DEV_DIRS = ["tests", "testthat", "doc", "demo", "demo_apps", "examples", "vignettes", "html"];
const rlibIgnores = find_dirs(`${R_dir_part}/library`, R_DEV_DIRS);

// Recursively remove R_DEV_DIRS from extraResources
function getResourcesDir(outputPath, platform) {
  if (platform === "darwin") {
    const appBundle = fs.readdirSync(outputPath).find((f) => f.endsWith(".app"));
    return appBundle
      ? path.join(outputPath, appBundle, "Contents", "Resources")
      : null;
  }
  return path.join(outputPath, "resources");
}

function pruneDevDirs(dir, exclude) {
  if (!fs.existsSync(dir)) return 0;
  let removed = 0;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(dir, entry.name);

    if (exclude.has(entry.name)) {
      fs.rmSync(fullPath, { recursive: true, force: true });
      removed++;
    } else {
      removed += pruneDevDirs(fullPath, exclude);
    }
  }
  return removed;
}


module.exports = {
  packagerConfig: {
    icon: ICON_FILE,
    extraResource: [
      SHINY_APP_DIR,
      "../version.yml",
    ],
    ignore: [
        /^\/out/,
        /^\/utils/,
        /^\/node_modules\/\.cache/,
        ...rlibIgnores,
      ],
  },
  makers: [
    {
      name: "@electron-forge/maker-zip",
    },
    new MakerNSIS(
    {
      getAppBuilderConfig: async () => ({
        nsis: {
          oneClick: false,
          perMachine: false,
          installerIcon: `${ICON_FILE}.ico`,
          uninstallerIcon: `${ICON_FILE}.ico`,
          allowToChangeInstallationDirectory: true,
        },
      }),
    },
    ["win32"]
  ),
  {
      name: '@electron-forge/maker-dmg',
      config: (arch) => ({
        // it can also be a function taking the currently built arch
        // as a parameter and returning a config object, e.g.
      })
    }
  ],

  hooks: {
    generateAssets: async () => {
      //Make icons
      console.log("Generating Electron icons...");

      execSync(
        `npx png2icons "${path.join(ICON_DIR, "intelimon_logo.png")}" "${ICON_FILE}" -allp`,
        { stdio: "inherit" }
      );

      // install R and R libraries for packaging in build
      if (!fs.existsSync(R_DIR)) {
        console.log("Installing portable R...");
        execSync("bash utils/r-install-portable.sh", { stdio: "inherit", cwd: __dirname });
      }

      const renvlast = path.join(SHINY_APP_DIR, "./.renv-last-build");
      let renvlastText = "";
      try { renvlastText = fs.readFileSync(renvlast, "utf8"); } catch {}
      const renvlockText = fs.readFileSync(renvlock, "utf8");
      if (!fs.existsSync(RENV_PATHS_LIBRARY) || renvlastText !== renvlockText) {
        console.log("Restoring renv library...");
        execSync(`"${Rscript}" --vanilla ./utils/r-build-library.R "${SHINY_APP_DIR}" "${RENV_PATHS_LIBRARY}"`, {
          stdio: "inherit", cwd: __dirname,
        });
        fs.writeFileSync(renvlast, renvlockText);
      }
    },
    prePackage: async () => {
      execSync("powershell -File utils/taskkill.ps1", { stdio: "inherit", cwd: __dirname });
    },
    postPackage: async (forgeConfig, options) => {
      const R_DEV_DIRS_SET = new Set(R_DEV_DIRS);
      for (const outputPath of options.outputPaths) {
        console.log(`${outputPath}`);
        const resourcesDir = getResourcesDir(outputPath, options.platform);
        if (!resourcesDir) continue;

        const packagedShiny = path.join(resourcesDir, "shiny");
        const removed = pruneDevDirs(packagedShiny, R_DEV_DIRS_SET);
        console.log(`Pruned ${removed} dev directories from ${packagedShiny}`);
      }
    },
  },
};
