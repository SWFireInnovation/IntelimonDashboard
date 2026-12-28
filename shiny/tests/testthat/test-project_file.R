box::use(
  data.table[as.data.table, data.table],
  ggplot2[aes, geom_point, ggplot],
  jsonlite[parse_json, toJSON],
  shiny[MockShinySession, reactiveVal, testServer],
  testthat[describe, expect_equal, expect_error, expect_false, expect_null, expect_true, it],
)

box::use(
  app/logic/project_file,
  app/logic/report,
  app/logic/report_cover[read_image],
  app/view/project_file[project_server = server],
)

impl <- attr(project_file, "namespace")

selection <- data.table(
  id = c("A-1", "A-1", "B-2"), site = c("A", "A", "B"), plot = c("1", "1", "2"),
  date = as.Date(c("2024-01-01", "2025-01-01", "2024-02-01")), scanner_id = 1L,
  scanner_name = "s", Longitude = -84, Latitude = 34, Agency = "USFS",
  Unit = c("North", "North", "Upper \u201cThin\u201d"), Remeasurement = c(0L, 1L, NA),
  ScanGroup = c(1L, 3L, NA)
)
downloaded <- selection[1:2, .(site, plot, date, scanner_id)]
treatments <- data.table(
  TreatmentDate = as.Date(c("2024-06-01", "2024-09-01")), TreatmentType = c("Thinning", NA)
)

sample_items <- function() {
  p <- ggplot(data.frame(x = 1:3, y = 1:3), aes(x, y)) + geom_point()
  fig <- report$report_item(
    "figure", "Basal area", "Standard outputs", settings = list(`Plot type` = "Bar", None = NULL),
    plot = p, analysis = list(summary = "It rose.", cautions = "One plot.", implication = NULL),
    methods = "fire_model"
  )
  fig$comment <- "My comment"
  fig$include_analysis <- FALSE
  list(
    report$note_item("Results", "Line one\n\nLine two"), report$section_item("design"), fig,
    report$report_item("table", "Stats", "rothRmel",
      table = data.table(`Time step` = c("2024-01-01", "2025-01-01"), Mean = c(1.25, NA))
    ),
    report$report_item("image", "Photo", "Points2Pano",
      photo = list(site = "A", plot = "1", date = as.Date("2024-01-01"), scanner = 2L)
    )
  )
}

save <- function(...) {
  project_file$write_project(selection, downloaded, treatments, ..., version = "1.0")
}
# a project with some fields replaced, as a hand-edited or hostile file might
altered <- function(...) {
  x <- parse_json(save())
  new <- list(...)
  x[names(new)] <- new
  as.character(toJSON(x, auto_unbox = TRUE, null = "null"))
}

describe("write_project and read_project", {
  it("keeps scans, unit names, hand-entered groupings and treatment dates", {
    p <- project_file$read_project(save())
    expect_equal(p$scans$Unit, selection$Unit)
    expect_equal(p$scans$Remeasurement, selection$Remeasurement)
    expect_equal(p$scans$ScanGroup, selection$ScanGroup)
    expect_equal(p$scans$downloaded, c(TRUE, TRUE, FALSE))
    expect_equal(as.data.frame(p$treatments), as.data.frame(treatments))
    expect_true(abs(as.numeric(difftime(Sys.time(), p$saved, units = "secs"))) < 60)
  })

  it("handles a session with nothing in it", {
    p <- project_file$read_project(project_file$write_project(
      selection[0], downloaded[0], treatments[0]
    ))
    expect_equal(c(nrow(p$scans), nrow(p$treatments), length(p$items)), c(0L, 0L, 0L))
  })

  it("keeps only the known card settings", {
    p <- project_file$read_project(save(inputs = list(
      `rothrmel-wind_mph` = 12.5, `report_builder-date` = as.Date("2026-01-02"),
      `email_prompt-email` = "a@b.org"
    )))
    expect_equal(p$inputs, list(`rothrmel-wind_mph` = 12.5, `report_builder-date` = "2026-01-02"))
  })

  it("keeps the report, with figures as pictures", {
    p <- project_file$read_project(save(items = sample_items()))
    expect_equal(p$skipped, 0L)
    expect_equal(vapply(p$items, `[[`, "", "kind"), c("note", "section", "image", "table", "image"))
    expect_equal(p$items[[1]]$text, "Line one\n\nLine two")
    fig <- p$items[[3]]
    expect_equal(dim(read_image(fig$image))[1:2], c(780L, 1300L))
    expect_equal(fig$settings, list(`Plot type` = "Bar"))
    expect_equal(fig$comment, "My comment")
    expect_false(fig$include_analysis)
    expect_equal(fig$analysis, list(summary = "It rose.", cautions = "One plot.",
                                    implication = NULL))
    expect_equal(fig$methods, "fire_model")
    expect_equal(p$items[[4]]$table,
                 data.frame(`Time step` = c("2024-01-01", "2025-01-01"), Mean = c(1.25, NA),
                            check.names = FALSE))
    expect_equal(p$items[[5]]$photo$date, as.Date("2024-01-01"))
  })

  it("can save a loaded project again without losing anything", {
    first <- project_file$read_project(save(items = sample_items()))
    second <- project_file$read_project(save(items = first$items))
    drop <- function(items) lapply(items, function(i) i[setdiff(names(i), c("id", "image"))])
    expect_equal(drop(second$items), drop(first$items))
    expect_equal(read_image(second$items[[3]]$image), read_image(first$items[[3]]$image))
  })

  it("draws each figure only once", {
    cache <- new.env()
    items <- sample_items()
    a <- save(items = items, cache = cache)
    expect_equal(ls(cache), items[[3]]$id)
    items[[3]]$plot <- NULL # would fail if drawn again
    expect_equal(parse_json(save(items = items, cache = cache))$report, parse_json(a)$report)
  })
})

describe("read_project on files that aren't sound projects", {
  it("refuses other files and web addresses with a clear message", {
    for (x in c("", "not json", "{}", "[1]", "\"text\"", "https://example.org/x.json")) {
      expect_error(project_file$read_project(x), "not an IntELiMon project")
    }
    expect_error(project_file$read_project(altered(format_version = 99)), "newer version")
  })

  it("drops scans and entries it can't use and says how many", {
    p <- project_file$read_project(altered(
      scans = list(list(site = "A"), "x", list(site = "A", plot = "1", date = "2024-13-45"),
                   list(site = "A", plot = "1", date = "2024-01-01", scanner_id = "x")),
      treatments = list(list(date = "soon"), 5),
      report = list(list(kind = "image", picture = "bm90IGFuIGltYWdl"), list(kind = "section", key = "x"),
                    list(kind = "table", table = list(names = "a", columns = list())), 3)
    ))
    expect_equal(nrow(p$scans), 1L)
    expect_equal(nrow(p$treatments), 0L)
    expect_equal(c(length(p$items), p$skipped), c(0L, 4L))
  })

  it("refuses photo names that would change the web address", {
    expect_null(impl$decode_photo(list(site = "../x", plot = "1", date = "2024-01-01")))
  })
})

describe("match_project_scans", {
  all_scans <- as.data.table(selection)[, -c("id", "Unit", "Remeasurement", "ScanGroup")]
  saved <- project_file$read_project(save())$scans

  it("rebuilds the selection from the scans available now", {
    m <- project_file$match_project_scans(saved, all_scans, selection[0])
    expect_equal(as.data.frame(m$selection), as.data.frame(selection))
    expect_equal(nrow(m$download), 2L)
    expect_equal(nrow(m$missing), 0L)
  })

  it("reports saved scans that are gone", {
    m <- project_file$match_project_scans(saved, all_scans[site == "A"], selection[0])
    expect_equal(m$missing$site, "B")
    expect_equal(nrow(m$selection), 2L)
  })
})

describe("project_filename", {
  it("names the file after its sites", {
    d <- as.Date("2026-10-31")
    expect_equal(project_file$project_filename(c("A", "A", "B/x"), d), "A_B_x_2026-10-31.intelimon")
    expect_equal(project_file$project_filename(LETTERS[1:5], d),
                 "A_B_C_and_2_more_2026-10-31.intelimon")
    expect_equal(project_file$project_filename(character(), d),
                 "IntELiMon_project_2026-10-31.intelimon")
  })
})

# -- app/view/project_file.R ---------------------------------------------------

describe("picking up an earlier session", {
  all_scans <- as.data.table(selection)[, -c("id", "Unit", "Remeasurement", "ScanGroup")]

  # Resume the sample project in a new session whose server knows `available`
  # scans and whose downloads work or not; `check` runs in the module.
  resume <- function(available, download_ok, check) {
    session <- MockShinySession$new()
    data <- session$userData
    data$all_scans <- reactiveVal(available)
    data$scan_selection <- reactiveVal(selection[0])
    data$metrics <- reactiveVal(data.table())
    data$extra_models <- reactiveVal(data.table())
    data$trtmt_dates <- reactiveVal(treatments[0])
    data$report_items <- reactiveVal(list())
    data$report_snapshot <- function() data$report_items()
    data$download_scans <- function(selected) {
      if (download_ok) data$metrics(selected)
      download_ok
    }
    app <- list(input = list(), sendInputMessage = function(...) NULL)
    testServer(project_server, args = list(app_session = app), session = session, {
      session$setInputs(found = list(saved = "x", about = "y"))
      expect_false(ready()) # nothing is saved before the user has chosen
      session$setInputs(resume = 1, autosaved = save(items = sample_items()))
      check(session$userData, ready, session$flushReact)
    })
  }

  it("restores the work, then saves again", {
    resume(all_scans, TRUE, function(data, ready, flush) {
      expect_equal(data$scan_selection()$Unit, selection$Unit)
      expect_equal(data$scan_selection()$ScanGroup, selection$ScanGroup)
      expect_equal(nrow(data$metrics()), 2L)
      expect_equal(length(data$report_items()), 5L)
      expect_true(ready())
    })
  })

  it("keeps the saved copy when the list of scans is unavailable", {
    resume(data.table(), TRUE, function(data, ready, flush) {
      expect_equal(nrow(data$scan_selection()), 0L)
      expect_false(ready())
    })
  })

  it("keeps the saved copy when the download fails, until there are data again", {
    resume(all_scans, FALSE, function(data, ready, flush) {
      expect_equal(nrow(data$scan_selection()), 3L)
      expect_false(ready())
      data$metrics(selection[1:2])
      flush()
      expect_true(ready())
    })
  })
})
