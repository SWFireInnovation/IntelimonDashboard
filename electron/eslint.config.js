const { defineConfig, globalIgnores } = require("eslint/config");

module.exports = defineConfig([
    globalIgnores(["out/", "r-portable/", "node_modules/",]),
	{
        files: ["**/*.js",],
		rules: {
			semi: "error",
			"prefer-const": "error",
		}
	},
]);