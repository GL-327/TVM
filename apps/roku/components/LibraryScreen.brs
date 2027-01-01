sub init()
  m.top.focusable = true
  m.nav = m.top.findNode("nav")
  m.kicker = m.top.findNode("kicker")
  m.heading = m.top.findNode("heading")
  m.filterGlass = m.top.findNode("filterGlass")
  m.filterItems = m.top.findNode("filterItems")
  m.sortGlass = m.top.findNode("sortGlass")
  m.sortLabel = m.top.findNode("sortLabel")
  m.gate = m.top.findNode("gate")
  m.gateTitle = m.top.findNode("gateTitle")
  m.gateBody = m.top.findNode("gateBody")
  m.tokenBtn = m.top.findNode("tokenBtn")
  m.railsGroup = m.top.findNode("rails")
  m.empty = m.top.findNode("empty")
  m.loading = m.top.findNode("loading")
  m.railsAnim = m.top.findNode("railsAnim")
  m.railsInterp = m.top.findNode("railsInterp")

  m.kicker.font = tvmFont("bold", tvmExactSize(26))
  m.heading.font = tvmFont("bold", tvmExactSize(72))
  m.sortLabel.font = tvmFont("bold", tvmExactSize(30))
  m.gateTitle.font = tvmFontTitle()
  m.gateBody.font = tvmFontBody()
  m.loading.font = tvmFontBody()
  m.tokenBtn.variant = "glassPill"
  m.tokenBtn.accent = true
  m.tokenBtn.label = "TVM Premium"
  m.empty.title = "Nothing in your library yet"
  m.empty.body = "Add titles from Home, Movies or Series with Add to My List."

  m.nav.activeId = "library"
  m.navCol = 4
  m.filter = "all"
  m.filterSpec = [
    { id: "all", label: "All" }
    { id: "movies", label: "Movies" }
    { id: "series", label: "Series" }
  ]
  m.filterNodes = []
  m.filterCol = 0
  m.sortModes = ["Recently saved", "Title A-Z", "Newest year"]
  m.sortIdx = 0
  m.zone = "rails"
  m.railRow = 0
  m.railCol = 0
  m.rails = []
  m.railNodes = []
  m.seq = 0
  m.allSaved = []

  buildFilterBar()
  paintFocus()
end sub

sub buildFilterBar()
  if m.filterItems = invalid then return
  while m.filterItems.getChildCount() > 0
    m.filterItems.removeChildIndex(0)
  end while
  m.filterNodes = []
  x = 0
  for i = 0 to m.filterSpec.Count() - 1
    spec = m.filterSpec[i]
    ' The Windows segmented control: 3.2rem plus 0.56 of 0.95rem a letter, 2.5rem tall, drawn at 2x.
    spec.w = Int(2 * (51.2 + Len(spec.label) * 0.56 * 15.2))
    bg = CreateObject("roSGNode", "GlassPanel")
    bg.shape = "pill"
    bg.width = spec.w
    bg.height = 80
    bg.translation = [x, 0]
    bg.visible = false
    m.filterItems.appendChild(bg)

    lbl = CreateObject("roSGNode", "Label")
    lbl.text = spec.label
    lbl.font = tvmFont("bold", tvmExactSize(30))
    lbl.width = spec.w
    lbl.height = 80
    lbl.horizAlign = "center"
    lbl.vertAlign = "center"
    lbl.translation = [x, 0]
    m.filterItems.appendChild(lbl)

    m.filterNodes.Push({ id: spec.id, bg: bg, lbl: lbl })
    x = x + spec.w
  end for
  totalW = x + 20
  if m.filterGlass <> invalid then m.filterGlass.width = totalW
  if m.sortGlass <> invalid then m.sortGlass.translation = [totalW + 24, 0]
  if m.sortLabel <> invalid then m.sortLabel.translation = [totalW + 24, 0]
end sub

sub onProfile()
  profile = m.top.profile
  if profile = invalid then return
  if m.nav <> invalid then m.nav.profileName = asText(aaGet(profile, "name", ""))
end sub

function isSeriesItem(item as Object) as Boolean
  k = LCase(asText(aaGet(item, "kind", "")))
  return (k = "series" or k = "show" or k = "tv")
end function

function sortedLibraryItems(items as Object) as Object
  out = []
  for each it in items
    out.Push(it)
  end for
  if m.sortIdx = 1 and out.Count() > 1
    i = 1
    while i < out.Count()
      keyItem = out[i]
      keyName = LCase(asText(aaGet(keyItem, "title", "")))
      j = i - 1
      while j >= 0 and LCase(asText(aaGet(out[j], "title", ""))) > keyName
        out[j + 1] = out[j]
        j = j - 1
      end while
      out[j + 1] = keyItem
      i = i + 1
    end while
  else if m.sortIdx = 2 and out.Count() > 1
    i = 1
    while i < out.Count()
      keyItem = out[i]
      keyYr = Int(Val(asText(aaGet(keyItem, "year", "0"))))
      j = i - 1
      while j >= 0 and Int(Val(asText(aaGet(out[j], "year", "0")))) < keyYr
        out[j + 1] = out[j]
        j = j - 1
      end while
      out[j + 1] = keyItem
      i = i + 1
    end while
  end if
  return out
end function

sub onPayload()
  payload = m.top.payload
  m.rails = []
  collected = []
  seen = {}
  if payload <> invalid
    sources = []
    wl = aaArray(payload, "watchlist")
    if wl.Count() > 0 then sources.Push(wl)
    cw = aaArray(payload, "continueWatching")
    if cw.Count() > 0 then sources.Push(cw)
    for each arr in sources
      for each it in arr
        id = asText(aaGet(it, "id", ""))
        if id <> "" and not seen.DoesExist(id)
          seen[id] = true
          collected.Push(it)
        end if
      end for
    end for
  end if
  m.allSaved = collected
  rebuildLibraryView()
end sub

sub rebuildLibraryView()
  movies = []
  series = []
  for each it in sortedLibraryItems(m.allSaved)
    if isSeriesItem(it)
      series.Push(it)
    else
      movies.Push(it)
    end if
  end for
  m.kicker.text = StrI(m.allSaved.Count()).Trim() + " SAVED · " + StrI(movies.Count()).Trim() + " FILMS · " + StrI(series.Count()).Trim() + " SERIES"
  m.sortLabel.text = "Sort: " + m.sortModes[m.sortIdx] + "  ›"

  m.rails = []
  if (m.filter = "all" or m.filter = "movies") and movies.Count() > 0
    m.rails.Push({ id: "lib-movies", title: "Movies", items: clipItems(movies, 32), layout: "portrait" })
  end if
  if (m.filter = "all" or m.filter = "series") and series.Count() > 0
    m.rails.Push({ id: "lib-series", title: "Series", items: clipItems(series, 32), layout: "portrait" })
  end if
  renderRails()
  if m.rails.Count() = 0 and m.zone = "rails" then m.zone = "controls"
  onMode()
end sub

sub renderRails()
  while m.railsGroup.getChildCount() > 0
    m.railsGroup.removeChildIndex(0)
  end while
  m.railNodes = []
  y = 0
  for i = 0 to m.rails.Count() - 1
    rail = CreateObject("roSGNode", "PosterRail")
    rail.title = m.rails[i].title
    rail.layout = "portrait"
    rail.loop = false
    rail.alwaysCaption = true
    rail.items = m.rails[i].items
    rail.translation = [0, y]
    y = y + 778
    m.railsGroup.appendChild(rail)
    m.railNodes.Push(rail)
  end for
  if m.railRow >= m.rails.Count() then m.railRow = 0
  ' A refresh keeps your place in the row.
  if m.rails.Count() = 0
    m.railCol = 0
  else if m.railCol >= m.rails[m.railRow].items.Count()
    m.railCol = 0
  end if
end sub

sub onMode()
  mode = m.top.mode
  if m.gate <> invalid then m.gate.visible = false
  m.loading.visible = (mode = "loading" and m.rails.Count() = 0)
  m.empty.visible = (mode <> "loading" and m.rails.Count() = 0)
  m.railsGroup.visible = (m.rails.Count() > 0)
  paintFocus()
end sub

sub paintFocus()
  m.nav.activeId = "library"
  m.nav.hasBarFocus = (m.zone = "nav")
  m.nav.focusCol = m.navCol

  for i = 0 to m.filterNodes.Count() - 1
    node = m.filterNodes[i]
    isSelected = (node.id = m.filter)
    isFocused = (m.zone = "controls" and m.filterCol = i)
    node.bg.visible = (isSelected or isFocused)
    node.bg.focused = isFocused
    if isSelected
      node.bg.tintColor = "0xF5F7FAFF"
      node.lbl.color = "0x111318FF"
    else if isFocused
      node.bg.tintColor = tvmGlassTintFocused()
      node.lbl.color = "0xFFFFFFFF"
    else
      node.lbl.color = tvmMuted()
    end if
  end for

  sortFocused = (m.zone = "controls" and m.filterCol = 3)
  if m.sortGlass <> invalid
    m.sortGlass.focused = sortFocused
    if sortFocused then m.sortGlass.tintColor = tvmGlassTintFocused() else m.sortGlass.tintColor = tvmGlassTint()
  end if
  if m.sortLabel <> invalid
    m.sortLabel.color = tvmText()
  end if

  r = 0
  while r < m.railNodes.Count()
    if m.zone = "rails" and r = m.railRow
      m.railNodes[r].focusCol = m.railCol
    else
      m.railNodes[r].focusCol = -1
    end if
    r = r + 1
  end while
  if m.zone = "rails" and m.railRow > 0
    slideRails(560 - (m.railRow * 778))
  else
    slideRails(560)
  end if
end sub

sub slideRails(y as Float)
  if m.railsGroup = invalid then return
  current = m.railsGroup.translation
  startY = 560
  if current <> invalid then startY = current[1]
  if Abs(startY - y) < 2 or m.railsAnim = invalid or m.railsInterp = invalid
    m.railsGroup.translation = [0, y]
    return
  end if
  m.railsAnim.control = "stop"
  m.railsInterp.keyValue = [[0, startY], [0, y]]
  m.railsAnim.control = "start"
end sub

sub emit(kind as String, extra as Object)
  m.seq = m.seq + 1
  action = { type: kind, seq: m.seq }
  if extra <> invalid
    for each key in extra
      action[key] = extra[key]
    end for
  end if
  m.top.action = action
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
  tvmKeySound(key, press)
  if not press then return false
  intent = intentFromKey(key)
  if intent = "" then return false
  if intent = "back" then return false
  if intent = "home"
    emit("home", invalid)
    return true
  end if
  if m.zone = "nav"
    if intent = "left" or intent = "right" then m.navCol = navStep(m.navCol, intent, tvmNavSpec().Count() + 1)
    if intent = "down" then m.zone = "controls"
    if intent = "select"
      if m.navCol >= tvmNavSpec().Count() then emit("you", invalid) else emit("nav", { id: tvmNavSpec()[m.navCol].id })
    end if
    paintFocus()
    return true
  end if
  if m.zone = "controls"
    if intent = "up" then m.zone = "nav"
    if intent = "left" and m.filterCol > 0 then m.filterCol = m.filterCol - 1
    if intent = "right" and m.filterCol < 3 then m.filterCol = m.filterCol + 1
    if intent = "down" and m.railNodes.Count() > 0
      m.zone = "rails"
      m.railRow = 0
      m.railCol = 0
    end if
    if intent = "select"
      if m.filterCol < 3
        m.filter = m.filterSpec[m.filterCol].id
        rebuildLibraryView()
      else
        m.sortIdx = (m.sortIdx + 1) mod m.sortModes.Count()
        rebuildLibraryView()
      end if
      return true
    end if
    paintFocus()
    return true
  end if
  if m.zone = "rails"
    row = m.rails[m.railRow]
    count = 0
    if row <> invalid then count = row.items.Count()
    if intent = "left" and count > 0 and m.railCol > 0 then m.railCol = m.railCol - 1
    if intent = "right" and count > 0 and m.railCol < count - 1 then m.railCol = m.railCol + 1
    if intent = "up"
      if m.railRow > 0
        m.railRow = m.railRow - 1
        if m.railCol >= m.rails[m.railRow].items.Count() then m.railCol = m.rails[m.railRow].items.Count() - 1
      else
        m.zone = "controls"
      end if
    end if
    if intent = "down" and m.railRow < m.railNodes.Count() - 1
      m.railRow = m.railRow + 1
      if m.railCol >= m.rails[m.railRow].items.Count() then m.railCol = m.rails[m.railRow].items.Count() - 1
    end if
    if intent = "select" and row <> invalid and m.railCol < row.items.Count()
      emit("details", { item: row.items[m.railCol] })
    end if
    paintFocus()
    return true
  end if
  return true
end function

sub onRemoteIntent()
  intent = m.top.remoteIntent
  if intent = invalid or intent = "" then return
  keyName = keyFromIntent(intent)
  if keyName <> "" then onKeyEvent(keyName, true)
end sub
