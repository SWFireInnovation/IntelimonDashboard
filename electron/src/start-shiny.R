.libPaths(c(Sys.getenv("R_LIBS"), Sys.getenv("RENV_PATHS_LIBRARY_ROOT")))

# change working directory to the base shiny app
shiny_dir <- Sys.getenv("RE_SHINY_PATH")
if (!nzchar(shiny_dir) || !dir.exists(shiny_dir)) {
  stop("RE_SHINY_PATH is not set or does not exist: '", shiny_dir, "'")
}
setwd(shiny_dir)

Sys.setenv(RENV_CONFIG_AUTOLOADER_ENABLED = "FALSE")
options(
  # setup box
  box.path = shiny_dir, 
  languageserver.parser_hooks = list("box::use" = box.lsp::box_use_parser),
  # set url
  shiny.host = Sys.getenv("RE_SHINY_HOST", unset = "127.0.0.1"),
  shiny.port = as.integer(Sys.getenv("RE_SHINY_PORT", unset = "1124"))
  )

source("app.R", echo = TRUE)