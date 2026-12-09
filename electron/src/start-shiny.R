.libPaths(c(Sys.getenv("R_LIBS"), Sys.getenv("RENV_PATHS_LIBRARY_ROOT")))

# change working directory to the base shiny app
shiny_dir <- Sys.getenv("RE_SHINY_PATH")
if (!nzchar(shiny_dir) || !dir.exists(shiny_dir)) {
  stop("RE_SHINY_PATH is not set or does not exist: '", shiny_dir, "'")
}
setwd(shiny_dir)

# activate renv, but do not update
options(renv.config.synchronized.check = FALSE)
source(".Rprofile")

Sys.setenv(APP_ENV = "electron")

# set url
options(
  shiny.host = Sys.getenv("RE_SHINY_HOST", unset = "127.0.0.1"),
  shiny.port = as.integer(Sys.getenv("RE_SHINY_PORT", unset = "1124"))
)

source("app.R", echo = TRUE)