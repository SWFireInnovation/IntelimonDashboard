const fs = require("fs");
const path = require("path");

function getYmlVersion (version_yml = "../../version.yml") {
  const yamlPath = path.resolve(__dirname, version_yml);

  const yamlContent = fs.readFileSync(yamlPath, "utf8");
  const match = yamlContent.match(/^version:\s*["']?([^\s"']+)["']?/m);

  if (!match) {
    throw new Error(`Could not find a 'version:' field in ${yamlPath}`);
  }

  const version =  match[1];
  return version;
}

function getPkgJSON (pkgjson = "../package.json") {
  const pkgPath = path.resolve(__dirname, pkgjson);
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));

  return {path: pkgPath, contents: pkg};
}

function syncVersion (version_yml = "../../version.yml", pkg_json = "../package.json") {
  const ymlversion = getYmlVersion(version_yml);
  const pkgjson = getPkgJSON(pkg_json);
  const pkg = pkgjson.contents;
  const pkgPath = pkgjson.path;

  if (pkg.version !== ymlversion) {
    pkg.version = ymlversion;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
    console.log(`Synced package.json version -> ${ymlversion}`);
  }
}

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

const commands = { getResourcesDir, pruneDevDirs, syncVersion };

if (require.main === module) {
  const [fnName, ...args] = process.argv.slice(2);
  if (!commands[fnName]) {
    console.error(`Unknown function "${fnName}". Available: ${Object.keys(commands).join(", ")}`);
    process.exit(1);
  }
  Promise.resolve(commands[fnName](...args)).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = commands;