
args <- commandArgs(trailingOnly = TRUE)
print(commandArgs())
proj <- normalizePath(args[1])
renv_lib <- normalizePath(args[2])

# bootstrap renv into a base r
rlibs <- file.path(Sys.getenv("R_HOME"), "library")
.libPaths(c(rlibs, .libPaths()))
install.packages("renv", lib = rlibs, repos = "https://cloud.r-project.org")

# install evertything locally into ./renv/library
# (default installs to system R library and puts links in renv dir)
options(renv.config.cache.symlinks = FALSE)
# install from source so the build does not rely on binaries staying online
options(renv.config.ppm.enabled = FALSE)
options(pkgType = "source")
# SSL certificate errors behind firewalls (curl not always installed)- BYPASS!!
Sys.setenv(R_LIBCURL_SSL_REVOKE_BEST_EFFORT = "TRUE")
options(download.file.method = "libcurl")

renv::restore(project = proj, library = renv_lib, prompt = FALSE, clean = FALSE)
