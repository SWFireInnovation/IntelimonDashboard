# change working directory to the base shiny app
shiny_dir <- Sys.getenv("RE_SHINY_PATH")
if (!nzchar(shiny_dir) || !dir.exists(shiny_dir)) {
  stop("RE_SHINY_PATH is not set or does not exist: '", shiny_dir, "'")
}
setwd(shiny_dir)

# check for renv in portable library
user_lib <- Sys.getenv("R_LIBS_USER")
is_installed_renv <-"renv" %in% rownames(installed.packages(lib.loc = user_lib))
if (!is_installed_renv) {
  install.packages(
    "renv",
    lib = user_lib,
    repos = c(CRAN = "https://cloud.r-project.org")
  )
}

# activate renv and ensure it is up to date.
source(".Rprofile")
renv::restore()

#shiny::runApp(
#  appDir = shiny_dir,
#  host = "127.0.0.1",
#  launch.browser = FALSE,
#  port = as.integer(Sys.getenv("RE_SHINY_PORT", unset = "1124"))
#)
Sys.setenv(APP_ENV = "electron")
options(
  shiny.host = Sys.getenv("RE_SHINY_HOST", unset = "127.0.0.1"),
  shiny.port = as.integer(Sys.getenv("RE_SHINY_PORT", unset = "1124"))
)
print(Sys.getenv("RE_SHINY_HOST"))
print(Sys.getenv("RE_SHINY_PORT"))

source("app.R", echo = TRUE)