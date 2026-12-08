const { execSync } = require("node:child_process");
const SHINY_APP_DIR = path.resolve(__dirname, "../shiny");

module.exports = {
  packagerConfig: {
    icon: "../app/static/images/icon",
    extraResource: [
      SHINY_APP_DIR,
  },
  makers: [
    {
      name: "@electron-forge/maker-zip",
    },
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        setupIcon: '../app/static/images/icon.ico',
        certificateFile: './cert.pfx',
        certificatePassword: process.env.CERTIFICATE_PASSWORD
      }
    },
    {
      name: '@electron-forge/maker-dmg',
      config: (arch) => ({
        // it can also be a function taking the currently built arch
        // as a parameter and returning a config object, e.g.
      })
    }
  ],

  hooks: {
    preMake: async () => {
      console.log("Generating Electron icons...");

      execSync(
        'npx png2icons "../app/static/images/intelimon_logo.png" "../app/static/images/icon" -allp',
        { stdio: "inherit" }
      );
    },
  },
};
