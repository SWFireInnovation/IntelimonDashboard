const fs = require("fs");
const path = require("path");

const yamlPath = path.resolve(__dirname, "../../version.yml");
const pkgPath = path.resolve(__dirname, "../package.json");

const yamlContent = fs.readFileSync(yamlPath, "utf8");
const match = yamlContent.match(/^version:\s*["']?([^\s"']+)["']?/m);

if (!match) {
  throw new Error(`Could not find a 'version:' field in ${yamlPath}`);
}

const version = match[1];
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));

if (pkg.version !== version) {
  pkg.version = version;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  console.log(`Synced package.json version -> ${version}`);
}