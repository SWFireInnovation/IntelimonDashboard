Sys.setenv(
  RSPM = "https://cloud.r-project.org",
  RENV_CONFIG_REPOS_OVERRIDE = "https://cloud.r-project.org",
  # install evertything locally into ./renv/library
  # (default installs to system R library and puts links in renv dir)
  RENV_CONFIG_CACHE_SYMLINKS = "FALSE",
  # 4.4.0 binaries are gone, install from source
  RENV_CONFIG_PPM_ENABLED = "FALSE",
  # SSL certificate errors behind firewalls (curl not always installed)- BYPASS!!
  R_LIBCURL_SSL_REVOKE_BEST_EFFORT = "TRUE",
  # prevent unwanted temporary build folders for containers and virtual machines
  RENV_CONFIG_INSTALL_TRANSACTIONAL = "FALSE"
)

options(
  repos = c(CRAN = Sys.getenv("RSPM")),
  # 4.4.0 binaries are gone, install from source
  pkgType = "source",
  # curl not always installed on windows
  download.file.method = "libcurl"
  )

source("renv/activate.R")

# Allow absolute module imports (relative to the app root).
options(box.path = getwd())

# box.lsp languageserver external hook
if (nzchar(system.file(package = "box.lsp"))) {
  options(
    languageserver.parser_hooks = list(
      "box::use" = box.lsp::box_use_parser
    )
  )
}
