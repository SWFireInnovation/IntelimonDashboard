# change working directory to the base shiny app
shiny_dir <- Sys.getenv("RE_SHINY_PATH")
if (!nzchar(shiny_dir) || !dir.exists(shiny_dir)) {
  stop("RE_SHINY_PATH is not set or does not exist: '", shiny_dir, "'")
}
setwd(shiny_dir)

# Disable dev-only runtime overhead before loading renv
Sys.setenv(
  RENV_CONFIG_SANDBOX_ENABLED = "FALSE",
  RENV_CONFIG_SYNCHRONIZED_CHECK = "FALSE",
  RENV_CONFIG_SHIMS_ENABLED = "FALSE"
)

# Natively resolves shiny/renv/library/<os>/R-X.Y/<arch> and sets .libPaths()
renv::load(project = shiny_dir)

options(
  # setup box
  box.path = shiny_dir,
  # set url
  shiny.host = Sys.getenv("RE_SHINY_HOST", unset = "127.0.0.1"),
  shiny.port = as.integer(Sys.getenv("RE_SHINY_PORT", unset = "1124"))
)

source("app.R", echo = TRUE)
