# ---------------------------------------------------------------------------
# Project files: a session's work as plain JSON, so it can be downloaded and
# loaded again later, or kept in the browser when a session times out (issue
# #94). Pure functions, no Shiny; the buttons are in app/view/project_file.R.
#
# A project holds the selected scans with their unit names, remeasurement
# numbers and scan groupings, the treatment dates, the card settings and the
# report. Scan data are not stored: they are downloaded again on loading.
# Report figures are stored as pictures, so they look the same as when they
# were added.
#
# Files come from users, so nothing in one is trusted: they are never read with
# readRDS() or similar, which can run code, and every field is checked and
# rebuilt here.
# ---------------------------------------------------------------------------

box::use(
  data.table[as.data.table, data.table, rbindlist],
  ggplot2[ggsave],
  jsonlite[base64_dec, base64_enc, parse_json, toJSON],
)

box::use(
  app/logic/manage_data[SCAN_KEY],
  app/logic/report[REPORT_STYLE, SECTIONS, note_item, report_item, section_item],
  app/logic/report_cover[read_image],
)

#' File extension of a project file.
#' @export
PROJECT_EXT <- "intelimon"

FORMAT <- "intelimon-project"
FORMAT_VERSION <- 1L
MAX_SCANS <- 20000L

#' Card settings kept in a project: input ids by the module id they belong to
#' in app/main.R. Only these are read from a file.
#' @export
SAVED_INPUTS <- local({
  plot_controls <- c("ui_select_plot_type", "ui_select_data_type", "ui_btn_show_treatments",
                     "ui_btn_show_errorbars")
  list(
    `Standard-outputs` = c(plot_controls, "ui_select_treeStat", "ui_select_volumeStat",
                           "ui_select_canopyStat"),
    `Predictive-models` = c(plot_controls, "ui_select_modelA", "ui_select_modelB",
                            "ui_select_modelC"),
    rothrmel = c(plot_controls, "fuel_src", "ui_select_metric_1", "ui_select_metric_2",
                 "ui_select_metric_3", "wind_mph", "waf", "slope_pct", "m1", "m10", "m100",
                 "mx_dead", "m_herb", "m_woody", "live_herb_load", "live_woody_load", "fmc"),
    report_builder = c("title", "subtitle", "author", "organization", "date", "summary", "format")
  )
})

#' Full input ids of SAVED_INPUTS, relative to the app module.
#' @export
saved_input_ids <- function() {
  unlist(lapply(names(SAVED_INPUTS), function(m) paste(m, SAVED_INPUTS[[m]], sep = "-")))
}

# ---- Writing ---------------------------------------------------------------

# A report figure as a PNG file, at the size the report prints it.
figure_file <- function(plot) {
  path <- tempfile("figure_", fileext = ".png")
  ggsave(path, plot, width = REPORT_STYLE$fig_width, height = REPORT_STYLE$fig_height,
         dpi = 200, bg = "white")
  path
}

encode_image <- function(path) {
  if (is.null(path) || !file.exists(path)) return(NULL)
  base64_enc(readBin(path, "raw", file.size(path)))
}

# Named list of single values, with empty ones dropped.
plain_settings <- function(x) {
  x <- Filter(function(v) is.atomic(v) && length(v) == 1 && !is.na(v), as.list(x))
  lapply(x, function(v) if (is.numeric(v) || is.logical(v)) v else as.character(v))
}

encode_table <- function(tbl) {
  tbl <- as.data.frame(tbl)
  list(
    names = as.list(names(tbl)),
    columns = unname(lapply(tbl, function(v) {
      if (!is.numeric(v)) v <- as.character(v)
      lapply(v, function(x) if (is.na(x)) NULL else x)
    }))
  )
}

encode_analysis <- function(a) {
  if (is.null(a)) return(NULL)
  list(summary = a$summary, cautions = as.list(a$cautions), implication = a$implication)
}

#' A report item in the form it is stored in a project. Figures become
#' pictures, which is slow enough to be worth doing once per item: `cache` is an
#' environment that keeps the encoded pictures by item id between calls.
#' @export
encode_item <- function(item, cache = new.env()) {
  if (item$kind == "note") {
    return(list(kind = "note", heading = item$heading, text = item$text,
                optional = isTRUE(item$optional)))
  }
  if (item$kind == "section") return(list(kind = "section", key = item$key))

  picture <- cache[[item$id]]
  if (is.null(picture)) {
    picture <- switch(item$kind,
      figure = encode_image(figure_file(item$plot)),
      image = encode_image(item$image)
    )
    if (!is.null(picture)) cache[[item$id]] <- picture
  }
  list(
    kind = if (item$kind == "figure") "image" else item$kind,
    title = item$title, source = item$source, settings = plain_settings(item$settings),
    note = item$note, group = item$group, subheading = item$subheading,
    methods = as.list(item$methods), comment = item$comment,
    include_analysis = !isFALSE(item$include_analysis),
    analysis = encode_analysis(item$analysis),
    table = if (item$kind == "table") encode_table(item$table),
    photo = if (!is.null(item$photo)) lapply(item$photo, as.character),
    picture = picture
  )
}

#' The session's work as one JSON string.
#' @param selection session$userData$scan_selection().
#' @param downloaded Scan keys of the downloaded scans (`downloaded_keys()`).
#' @param treatments session$userData$trtmt_dates().
#' @param inputs Named list of card settings, by `saved_input_ids()`.
#' @param items Report items, with the text typed into them.
#' @param version App version, stored for reference.
#' @param cache See `encode_item()`.
#' @export
write_project <- function(selection, downloaded, treatments, inputs = list(), items = list(),
                          version = "", cache = new.env()) {
  scans <- as.data.table(selection)
  got <- logical() # an empty selection has nothing to look up
  if (nrow(scans) > 0) {
    got <- !is.na(downloaded[scans, on = SCAN_KEY, which = TRUE, mult = "first"])
  }
  project <- list(
    format = FORMAT, format_version = FORMAT_VERSION, app_version = version,
    saved = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
    scans = lapply(seq_len(nrow(scans)), function(i) {
      list(
        site = scans$site[i], plot = scans$plot[i], date = format(scans$date[i]),
        scanner_id = scans$scanner_id[i], unit = scans$Unit[i],
        remeasurement = scans$Remeasurement[i], scan_group = scans$ScanGroup[i],
        downloaded = got[i]
      )
    }),
    treatments = lapply(seq_len(nrow(treatments)), function(i) {
      list(date = format(treatments$TreatmentDate[i]), type = treatments$TreatmentType[i])
    }),
    inputs = lapply(inputs, function(v) if (inherits(v, "Date")) format(v) else v),
    report = lapply(items, encode_item, cache = cache)
  )
  as.character(toJSON(project, auto_unbox = TRUE, null = "null", na = "null", digits = NA))
}

# ---- Reading ---------------------------------------------------------------

# One string, number or TRUE/FALSE from a parsed file; `default` for anything
# else (missing, null, a list, the wrong type).
text_or <- function(x, default = NULL) {
  if (is.character(x) && length(x) == 1 && !is.na(x)) x else default
}
int_or_na <- function(x) {
  if (is.numeric(x) && length(x) == 1) suppressWarnings(as.integer(x)) else NA_integer_
}
date_or_na <- function(x) {
  x <- text_or(x, "")
  if (!grepl("^\\d{4}-\\d{2}-\\d{2}$", x)) return(as.Date(NA))
  as.Date(x, format = "%Y-%m-%d")
}
list_or_empty <- function(x) if (is.list(x)) x else list()
texts <- function(x) {
  as.character(unlist(Filter(Negate(is.null), lapply(list_or_empty(x), text_or))))
}

read_scans <- function(x) {
  x <- list_or_empty(x)
  if (length(x) > MAX_SCANS) stop("The project lists too many scans.", call. = FALSE)
  rows <- lapply(x, function(s) {
    s <- list_or_empty(s)
    list(
      site = text_or(s$site, NA_character_), plot = text_or(s$plot, NA_character_),
      date = date_or_na(s$date), scanner_id = int_or_na(s$scanner_id),
      Unit = text_or(s$unit, NA_character_), Remeasurement = int_or_na(s$remeasurement),
      ScanGroup = int_or_na(s$scan_group), downloaded = isTRUE(s$downloaded)
    )
  })
  empty <- data.table(
    site = character(), plot = character(), date = as.Date(character()), scanner_id = integer(),
    Unit = character(), Remeasurement = integer(), ScanGroup = integer(), downloaded = logical()
  )
  scans <- rbindlist(c(list(empty), rows))
  scans <- scans[!is.na(site) & !is.na(plot) & !is.na(date)]
  unique(scans, by = SCAN_KEY)
}

read_treatments <- function(x) {
  rows <- lapply(list_or_empty(x), function(t) {
    t <- list_or_empty(t)
    list(TreatmentDate = date_or_na(t$date), TreatmentType = text_or(t$type, NA_character_))
  })
  empty <- data.table(TreatmentDate = as.Date(character()), TreatmentType = character())
  out <- rbindlist(c(list(empty), rows))
  unique(out[!is.na(TreatmentDate)], by = "TreatmentDate")[order(TreatmentDate)]
}

read_inputs <- function(x) {
  x <- list_or_empty(x)
  x <- x[intersect(names(x), saved_input_ids())]
  Filter(function(v) length(v) == 1 && (is.character(v) || is.numeric(v)) && !is.na(v), x)
}

# A stored picture written back to a file, or NULL when it isn't a readable
# PNG or JPEG.
decode_image <- function(x) {
  x <- text_or(x)
  if (is.null(x)) return(NULL)
  bytes <- tryCatch(base64_dec(x), error = function(e) raw())
  if (length(bytes) < 4) return(NULL)
  ext <- if (identical(bytes[1:4], as.raw(c(0x89, 0x50, 0x4e, 0x47)))) ".png" else ".jpg"
  path <- tempfile("picture_", fileext = ext)
  writeBin(bytes, path)
  if (is.null(read_image(path))) {
    unlink(path)
    return(NULL)
  }
  path
}

decode_table <- function(x) {
  cols <- lapply(list_or_empty(x$columns), function(col) {
    col <- lapply(list_or_empty(col), function(v) if (length(v) == 1 && !is.list(v)) v else NA)
    unlist(col)
  })
  labels <- texts(x$names)
  if (length(cols) == 0 || length(cols) != length(labels) ||
        length(unique(lengths(cols))) != 1 || length(cols[[1]]) == 0) {
    return(NULL)
  }
  # a column with no values at all reads as logical; the report prints text
  cols <- lapply(cols, function(v) if (is.logical(v)) as.character(v) else v)
  names(cols) <- labels
  as.data.frame(cols, check.names = FALSE, stringsAsFactors = FALSE)
}

# The scan behind a Points2Pano picture. Its parts go into a web address, so
# only plain names are accepted.
decode_photo <- function(x) {
  x <- list_or_empty(x)
  site <- text_or(x$site, "")
  plot <- text_or(x$plot, "")
  date <- date_or_na(x$date)
  if (!all(grepl("^[A-Za-z0-9_-]+$", c(site, plot))) || is.na(date)) return(NULL)
  scanner <- suppressWarnings(as.integer(text_or(x$scanner, "1")))
  list(site = site, plot = plot, date = date, scanner = if (is.na(scanner)) 1L else scanner)
}

decode_analysis <- function(x) {
  summary <- text_or(list_or_empty(x)$summary)
  if (is.null(summary)) return(NULL)
  list(summary = summary, cautions = texts(x$cautions), implication = text_or(x$implication))
}

# A stored report entry as a report item; NULL when it can't be used.
decode_item <- function(x) {
  x <- list_or_empty(x)
  kind <- text_or(x$kind, "")
  if (kind == "note") {
    return(note_item(text_or(x$heading, ""), text_or(x$text, ""), optional = isTRUE(x$optional)))
  }
  if (kind == "section") {
    key <- text_or(x$key, "")
    return(if (key %in% names(SECTIONS)) section_item(key))
  }
  if (!kind %in% c("image", "table")) return(NULL)

  tbl <- if (kind == "table") decode_table(list_or_empty(x$table))
  picture <- if (kind == "image") decode_image(x$picture)
  photo <- if (kind == "image" && is.null(picture)) decode_photo(x$photo)
  if (is.null(tbl) && is.null(picture) && is.null(photo)) return(NULL)

  title <- text_or(x$title, "Untitled")
  item <- report_item(
    kind, title, text_or(x$source, ""), settings = plain_settings(list_or_empty(x$settings)),
    table = tbl, note = text_or(x$note), analysis = decode_analysis(x$analysis),
    group = text_or(x$group, title), subheading = text_or(x$subheading), image = picture,
    photo = photo, methods = texts(x$methods)
  )
  item$comment <- text_or(x$comment, "")
  item$include_analysis <- !isFALSE(x$include_analysis)
  item
}

#' Read a project from its JSON text.
#' @return list(saved, scans, treatments, inputs, items, skipped): `items` are
#'   report items and `skipped` counts report entries that couldn't be read.
#'   Stops with a message fit to show the user when `json` isn't a project.
#' @export
read_project <- function(json) {
  # parse_json() only ever reads text; fromJSON() would also open a web address
  x <- tryCatch(parse_json(json), error = function(e) NULL)
  if (!is.list(x) || !identical(x$format, FORMAT)) {
    stop("This is not an IntELiMon project file.", call. = FALSE)
  }
  if (!isTRUE(x$format_version <= FORMAT_VERSION)) {
    stop("This project was saved by a newer version of the app.", call. = FALSE)
  }
  stored <- list_or_empty(x$report)
  items <- Filter(Negate(is.null), lapply(stored, decode_item))
  list(
    saved = as.POSIXct(text_or(x$saved, ""), format = "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
    scans = read_scans(x$scans), treatments = read_treatments(x$treatments),
    inputs = read_inputs(x$inputs), items = items, skipped = length(stored) - length(items)
  )
}

#' Match a project's scans to the scans available now.
#' @param scans `read_project()$scans`.
#' @param all_scans session$userData$all_scans().
#' @param template An empty scan selection, for its columns.
#' @return list(selection, download, missing): the scan selection to set, the
#'   rows of it whose data were downloaded when the project was saved, and the
#'   saved scans that are no longer available.
#' @export
match_project_scans <- function(scans, all_scans, template) {
  available <- unique(as.data.table(all_scans), by = SCAN_KEY)
  found <- available[scans, on = SCAN_KEY, nomatch = NULL]
  downloaded <- found$downloaded
  found[, "id" := paste(site, plot, sep = "-")]
  columns <- intersect(names(template), names(found))
  selection <- rbindlist(list(template[0], found[, columns, with = FALSE]),
                         use.names = TRUE, fill = TRUE)
  list(selection = selection, download = selection[downloaded],
       missing = scans[!available, on = SCAN_KEY])
}

#' File name for a project: the sites it covers and the date, e.g.
#' "GACH8_2026-10-31.intelimon".
#' @export
project_filename <- function(sites, date = Sys.Date()) {
  sites <- unique(gsub("[^A-Za-z0-9_-]+", "_", sites))
  stem <- if (length(sites) == 0) {
    "IntELiMon_project"
  } else if (length(sites) <= 3) {
    paste(sites, collapse = "_")
  } else {
    paste0(paste(sites[1:3], collapse = "_"), "_and_", length(sites) - 3, "_more")
  }
  paste0(stem, "_", format(date), ".", PROJECT_EXT)
}
