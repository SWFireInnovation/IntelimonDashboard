# ---------------------------------------------------------------------------
# Save and load the session's work (issue #94): the Project section in the
# Selection Map sidebar, plus an automatic copy kept in the user's browser that
# is offered again when a session ended early, e.g. because the server timed out.
# The file format is in app/logic/project_file.R and the browser side in
# app/static/js/project_autosave.js.
#
# Loading a project needs session$userData$download_scans (set by
# app/view/tab_selectionMap.R) and saving one needs
# session$userData$report_snapshot (set by app/view/tab_report.R).
# ---------------------------------------------------------------------------

box::use(
  data.table[data.table],
  shiny,
  utils[head],
)

box::use(
  app/logic/manage_data[downloaded_keys],
  app/logic/project_file[
    PROJECT_EXT, match_project_scans, project_filename, read_project, saved_input_ids,
    write_project
  ],
  app/logic/report_cover[p2p_tile_url],
  app/view/report_store[file_thumbnail],
)

# Wait this long after the last change before saving a copy in the browser.
AUTOSAVE_DELAY_MS <- 3000

#' @export
ui <- function(id, autosave = TRUE) {
  ns <- shiny$NS(id)
  shiny$div(
    class = "imn-project",
    shiny$tags$hr(style = "margin:6px 0;"),
    shiny$tags$strong("Project"),
    shiny$downloadButton(ns("save"), "Save project", icon = NULL, style = "width:100%;"),
    shiny$fileInput(ns("load"), NULL, buttonLabel = "Load project",
                    placeholder = paste0(".", PROJECT_EXT), accept = paste0(".", PROJECT_EXT),
                    width = "100%"),
    shiny$div(
      class = "imn-fnote",
      paste(
        "Saves your scans, unit names, treatment dates, card settings and report to a file on",
        "your computer. Load it to pick up where you left off."
      )
    ),
    if (autosave) {
      shiny$tagList(
        shiny$div(class = "imn-fnote imn-autosaved", `aria-live` = "polite"),
        shiny$tags$script(src = "static/js/project_autosave.js")
      )
    }
  )
}

count <- function(n, noun) paste0(n, " ", noun, if (n == 1) "" else "s")

# Figures, tables and pictures: what a user adds to the report.
is_data_item <- function(item) item$kind %in% c("figure", "table", "image")

count_data <- function(items) {
  n <- sum(vapply(items, is_data_item, logical(1)))
  paste(n, if (n == 1) "report figure or table" else "report figures and tables")
}

# Preview shown on the Report builder for an item read from a project.
with_thumb <- function(item) {
  if (!is.null(item$image)) {
    item$thumb <- file_thumbnail(item$image)
  } else if (!is.null(item$photo)) {
    p <- item$photo
    item$thumb <- p2p_tile_url(p$site, p$plot, p$date, p$scanner)
  }
  item
}

# What the user is told after a project is loaded.
load_message <- function(n_scans, missing, skipped) {
  paste0(
    "Project loaded: ", count(n_scans, "scan"), ".",
    if (nrow(missing) > 0) {
      paste0(
        " ", count(nrow(missing), "saved scan"), " could not be found (",
        paste(head(unique(paste(missing$site, missing$plot))), collapse = ", "),
        "). Scans from your own computer need the desktop app, with their folder already added ",
        "on the Load My Data tab."
      )
    },
    if (skipped > 0) {
      paste0(" ", skipped, if (skipped == 1) " report entry" else " report entries",
             " could not be read.")
    }
  )
}

#' @param app_session Session of the app module, which the tabs' inputs belong to.
#' @param version App version, stored in the file.
#' @param autosave Keep a copy in the browser. Off for the desktop app, which
#'   doesn't time out and whose address (and so its browser storage) changes
#'   every time it starts.
#' @export
server <- function(id, app_session, version = "", autosave = TRUE) {
  shiny$moduleServer(id, function(input, output, session) {
    data <- session$userData
    # encoded report figures, kept so each one is drawn only once
    pictures <- new.env()

    card_settings <- function() {
      ids <- saved_input_ids()
      values <- lapply(ids, function(i) app_session$input[[i]])
      names(values) <- ids
      Filter(function(v) length(v) == 1 && !is.na(v), values)
    }

    # Everything a project holds. Read inside a reactive, it changes with any of it.
    state <- function() {
      list(
        selection = data$scan_selection(), downloaded = downloaded_keys(data$metrics()),
        treatments = data$trtmt_dates(), inputs = card_settings(), items = data$report_snapshot()
      )
    }
    project_json <- function(s) {
      write_project(s$selection, s$downloaded, s$treatments, s$inputs, s$items,
                    version = version, cache = pictures)
    }
    has_work <- function(s) {
      nrow(s$selection) > 0 || nrow(s$treatments) > 0 ||
        any(vapply(s$items, is_data_item, logical(1)))
    }

    #----Save to a file--------------------------
    output$save <- shiny$downloadHandler(
      filename = function() project_filename(data$scan_selection()$site),
      content = function(file) {
        writeLines(project_json(shiny$isolate(state())), file, useBytes = TRUE)
      },
      contentType = "application/json"
    )

    #----Load------------------------------------
    # Replace the session's work with a project. Returns TRUE when all its scan
    # data came with it.
    apply_project <- function(project) {
      if (nrow(project$scans) > 0 && nrow(data$all_scans()) == 0) {
        shiny$showNotification(
          paste("The project was not loaded because the list of scans is unavailable. Wait a few",
                "minutes, reload the page and try again."),
          type = "error", duration = NULL
        )
        return(FALSE)
      }
      found <- match_project_scans(project$scans, data$all_scans(), data$scan_selection()[0])

      # tree_inv is not reactive: clear it before metrics(), as in remove_scans()
      data$tree_inv <- data.table()
      data$extra_models(data.table())
      data$metrics(data.table())
      data$trtmt_dates(project$treatments)
      data$scan_selection(found$selection)
      data$report_items(lapply(project$items, with_thumb))

      # the saved unit names and scan groupings are kept: only Get Data renumbers
      ok <- nrow(found$download) == 0 || data$download_scans(found$download)

      inputs <- project$inputs
      models <- grep("ui_select_model[A-C]$", names(inputs), value = TRUE)
      gone <- models[!unlist(inputs[models]) %in% data$extra_models()$model_name]
      inputs <- inputs[setdiff(names(inputs), gone)]
      # after the tabs have refilled their own menus for the new data
      session$onFlushed(function() {
        for (i in names(inputs)) app_session$sendInputMessage(i, list(value = inputs[[i]]))
      })

      problems <- nrow(found$missing) > 0 || project$skipped > 0
      if (ok || problems) {
        shiny$showNotification(
          load_message(nrow(found$selection), found$missing, project$skipped),
          type = if (problems) "warning" else "message", duration = if (problems) NULL else 6
        )
      }
      ok
    }

    load_json <- function(json) {
      project <- tryCatch(read_project(json), error = function(e) {
        shiny$showNotification(conditionMessage(e), type = "error", duration = 10)
        NULL
      })
      if (is.null(project)) return(FALSE)
      if (!has_work(state())) return(apply_project(project))
      pending(project)
      shiny$showModal(shiny$modalDialog(
        title = "Replace your current work?",
        paste0(
          "The project holds ", count(nrow(project$scans), "scan"), ", ",
          count(nrow(project$treatments), "treatment date"), " and ",
          count_data(project$items),
          ". Loading it replaces the scans, treatment dates and report in this session."
        ),
        footer = shiny$tagList(
          shiny$modalButton("Cancel"),
          shiny$actionButton(session$ns("load_ok"), "Load project", class = "btn-danger")
        ),
        easyClose = TRUE
      ))
      TRUE
    }
    pending <- shiny$reactiveVal(NULL)

    shiny$observeEvent(input$load, {
      path <- input$load$datapath
      json <- tryCatch(
        rawToChar(readBin(path, "raw", file.size(path))),
        error = function(e) "" # not text, so not a project
      )
      Encoding(json) <- "UTF-8"
      load_json(json)
    })
    shiny$observeEvent(input$load_ok, {
      shiny$removeModal()
      project <- shiny$req(pending())
      pending(NULL)
      apply_project(project)
    })

    #----Copy in the browser---------------------
    if (!autosave) return(invisible())

    # Nothing is saved until the user has said what to do with an earlier copy,
    # so a new session can't overwrite it.
    ready <- shiny$reactiveVal(FALSE)
    session$sendCustomMessage("imn-autosave-start", list(found = session$ns("found")))

    shiny$observeEvent(input$found, {
      if (isTRUE(input$found$none)) return(ready(TRUE))
      shiny$showModal(shiny$modalDialog(
        title = "Pick up where you left off?",
        shiny$p(paste0(
          "This browser holds work from an earlier session: ", input$found$about, "."
        )),
        shiny$p("Picking it up downloads its scan data again."),
        footer = shiny$tagList(
          shiny$actionButton(session$ns("fresh"), "Start new"),
          shiny$actionButton(session$ns("resume"), "Pick up", class = "btn-primary")
        ),
        easyClose = FALSE
      ))
    })
    shiny$observeEvent(input$fresh, {
      shiny$removeModal()
      session$sendCustomMessage("imn-autosave-forget", list())
      ready(TRUE)
    })
    shiny$observeEvent(input$resume, {
      shiny$removeModal()
      session$sendCustomMessage("imn-autosave-send", list(json = session$ns("autosaved")))
    })
    shiny$observeEvent(input$autosaved, {
      if (load_json(input$autosaved)) return(ready(TRUE))
      # Keep the earlier copy until there are data again, so that a failed
      # download can't replace it.
      shiny$showNotification(
        "Your earlier work is still saved in this browser. Reload the page to try again.",
        type = "message", duration = NULL
      )
    })
    shiny$observeEvent(data$metrics(), {
      if (nrow(data$metrics()) > 0) ready(TRUE)
    }, ignoreInit = TRUE)

    changed <- shiny$debounce(shiny$reactive({
      shiny$req(ready())
      state()
    }), AUTOSAVE_DELAY_MS)
    shiny$observeEvent(changed(), {
      s <- changed()
      if (!has_work(s)) return()
      session$sendCustomMessage("imn-autosave-save", list(
        json = project_json(s),
        about = paste0(
          count(nrow(s$selection), "scan"), " and ",
          count_data(s$items), ", saved ", format(Sys.time(), "%Y-%m-%d")
        )
      ))
    })
  })
}
