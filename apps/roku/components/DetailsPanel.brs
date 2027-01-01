' Details: full-bleed hero art with glass Play/Resume, IMDb, My List and Back
' pills, then synopsis, and for series a season picker and episode rail.
' The panel is a singleton, so onItem resets zone and columns whenever the item
' id changes. focusKey/restoreKey use ids so Back from the player (or from an
' episode list) lands on the same control:
'   actions:<actionId>, seasons:<n>, seasonsBack:<n>, episodes:<n>:<episodeId>
sub init()
  m.top.focusable = true
  m.backdrop = m.top.findNode("backdrop")
  m.backdropFill = m.top.findNode("backdropFill")
  m.backRing = m.top.findNode("backRing")
  m.backArrow = m.top.findNode("backArrow")
  m.posterCard = m.top.findNode("posterCard")
  m.posterMask = m.top.findNode("posterMask")
  m.posterArt = m.top.findNode("posterArt")
  m.kickerBg = m.top.findNode("kickerBg")
  m.kickerRim = m.top.findNode("kickerRim")
  m.kicker = m.top.findNode("kicker")
  m.title = m.top.findNode("title")
  m.imdb = m.top.findNode("imdb")
  m.imdbTag = m.top.findNode("imdbTag")
  m.imdbOverlay = m.top.findNode("imdbPillOverlay")
  m.meta = m.top.findNode("meta")
  m.synopsis = m.top.findNode("synopsis")
  m.play = m.top.findNode("play")
  m.versionsBtn = m.top.findNode("versions")
  m.imdbBtn = m.top.findNode("imdbBtn")
  m.save = m.top.findNode("save")
  m.picker = m.top.findNode("picker")
  m.seasonMenu = m.top.findNode("seasonMenu")
  m.kicker.font = tvmFont("bold", tvmExactSize(23))
  m.title.font = tvmFont("bold", tvmExactSize(96))
  if m.imdbTag <> invalid then m.imdbTag.font = tvmFont("bold", tvmExactSize(32))
  m.imdb.font = tvmFont("bold", tvmExactSize(37))
  m.imdbOf = m.top.findNode("imdbOf")
  if m.imdbOf <> invalid then m.imdbOf.font = tvmFont("regular", tvmExactSize(26))
  m.meta.font = tvmFont("medium", tvmExactSize(36))
  qBadge = m.top.findNode("qualityBadge")
  if qBadge <> invalid then qBadge.font = tvmFont("bold", tvmExactSize(24))
  m.synopsis.font = tvmFont("regular", tvmExactSize(32))
  if m.posterMask <> invalid then m.posterMask.maskSize = [358, 538]
  if m.global <> invalid
    if m.global.hasField("rokuPrefs") then m.global.observeField("rokuPrefs", "onPrefsChange")
    if m.global.hasField("remoteFlags") then m.global.observeField("remoteFlags", "onPrefsChange")
  end if
  m.play.variant = "glassPill"
  m.play.pillShape = "tab"
  m.play.accent = true
  m.play.accentColor = "0x2F6BFFFF"
  m.play.iconUri = "pkg:/images/icons/play.png"
  m.play.pillWidth = 269
  m.play.pillHeight = 91
  m.play.label = "Play"
  if m.versionsBtn <> invalid
    m.versionsBtn.variant = "glassPill"
    m.versionsBtn.pillShape = "tab"
    m.versionsBtn.pillWidth = 320
    m.versionsBtn.pillHeight = 91
    m.versionsBtn.label = "Versions"
  end if
  m.imdbBtn.variant = "glassPill"
  m.imdbBtn.pillShape = "tab"
  m.imdbBtn.pillWidth = 320
  m.imdbBtn.pillHeight = 91
  m.imdbBtn.label = ""
  m.save.variant = "glassPill"
  m.save.pillShape = "tab"
  m.save.pillWidth = 464
  m.save.pillHeight = 91
  m.save.label = "Add to My List"
  m.seq = 0
  m.itemId = ""
  m.imdbScore = ""
  m.zone = "actions"
  m.col = 0
  m.seasonIdx = 0
  m.seasonMenuOpen = false
  m.seasonMenuCol = 0
  m.seasonCol = 0
  m.episodeCol = 0
  m.episodeFirst = 0
  m.season = 0
  m.seasons = []
  m.episodes = []
  m.seasonDropBtn = invalid
  m.seasonMenuRows = []
  m.episodeRows = []
  m.episodeCards = []
  m.seriesLike = false
  m.watchOn = m.top.findNode("watchOn")
  m.watchOn.variant = "glassPill" : m.watchOn.pillShape = "tab" : m.watchOn.pillWidth = 608 : m.watchOn.pillHeight = 91 : m.watchOn.label = "Watch on"
  m.reviewDelay = m.top.findNode("reviewDelay")
  m.reviewDelay.observeField("fire", "showReviewPreview")
  m.top.findNode("reviewText").font = tvmFont("regular", 44)
  m.actions = []
  buildActions()
  paintFocus()
end sub

sub buildActions()
  m.actions = []
  if not m.seriesLike or m.episodes.Count() > 0 then m.actions.Push({ id: "play", node: m.play })
  m.actions.Push({ id: "save", node: m.save })
  if m.versionsBtn <> invalid
    showVersions = (not m.seriesLike and tvmExtraEnabled("versionPicker"))
    m.versionsBtn.visible = showVersions
    if showVersions then m.actions.Push({ id: "versions", node: m.versionsBtn })
  end if
  if m.top.connectedServices <> invalid and m.top.connectedServices.Count() > 0 then m.actions.Push({ id: "watch-on", node: m.watchOn })
  m.actions.Push({ id: "imdb", node: m.imdbBtn })
  m.play.visible = (not m.seriesLike or m.episodes.Count() > 0)
  x = 0
  shift = detailsBadgeShift()
  for each entry in m.actions
    entry.node.translation = [x, 262 + shift]
    if entry.id = "imdb" and m.imdbOverlay <> invalid
      m.imdbOverlay.translation = [x + 21, 282 + shift]
    end if
    x = x + entry.node.width + 24
  end for
  m.synopsis.translation = [0, 385 + shift]
  m.top.findNode("comingUp").translation = [0, 540 + shift]
  if m.col > m.actions.Count() - 1 then m.col = m.actions.Count() - 1
end sub

sub resetForItem()
  m.pendingCollectionId = ""
  m.zone = "actions"
  m.col = 0
  m.seasonIdx = 0
  m.seasonMenuOpen = false
  m.seasonMenuCol = 0
  m.seasonCol = 0
  m.episodeCol = 0
  m.episodeFirst = 0
  m.season = 0
  m.episodes = []
  m.seasons = []
  m.seasonDropBtn = invalid
  m.seasonMenuRows = []
  m.episodeRows = []
  m.episodeCards = []
  clearPicker()
  ' This panel is reused: without this the last show's episodes stay, and Play starts the wrong show.
  m.top.children = []
end sub

sub clearPicker()
  if m.picker <> invalid
    while m.picker.getChildCount() > 0
      m.picker.removeChildIndex(0)
    end while
    m.picker.translation = [192, 1370]
  end if
  if m.seasonMenu <> invalid
    while m.seasonMenu.getChildCount() > 0
      m.seasonMenu.removeChildIndex(0)
    end while
    m.seasonMenu.visible = false
  end if
end sub

sub onItem()
  item = m.top.item
  if not isMediaItem(item)
    m.kicker.text = ""
    m.title.text = "Title"
    m.imdb.text = ""
    m.meta.text = ""
    m.synopsis.text = ""
    if m.posterArt <> invalid then m.posterArt.uri = ""
    return
  end if

  newId = asText(aaGet(item, "id", ""))
  idChanged = (newId <> m.itemId)
  if idChanged
    m.itemId = newId
    m.collectionCol = 0
    m.top.extras = {}
    m.reviewShown = false
    m.top.reviewPreview = {}
    resetForItem()
  end if

  kind = LCase(asText(aaGet(item, "kind", "movie")))
  wasSeries = m.seriesLike
  m.seriesLike = (kind = "series")
  if m.seriesLike
    m.kicker.text = "SERIES"
    kickerW = 136
  else
    m.kicker.text = "FILM"
    kickerW = 108
  end if
  if m.kickerBg <> invalid then m.kickerBg.width = kickerW
  if m.kickerRim <> invalid then m.kickerRim.width = kickerW
  m.kicker.width = kickerW
  if hasProgress(item)
    m.play.label = "Resume"
  else
    m.play.label = "Play"
  end if

  m.title.text = aaGet(item, "title", "Title")
  posterUri = preferPosterUri(item)
  if m.posterArt <> invalid
    m.posterArt.uri = posterUri
    m.posterArt.visible = (posterUri <> "")
  end if

  rating = asText(aaGet(item, "imdbRating", aaGet(item, "rating", "")))
  score = ""
  if tvmExtraEnabled("ratings") then score = imdbScoreText(rating)
  m.imdbScore = score
  if score <> ""
    m.imdb.text = score
    if m.imdbOverlay <> invalid then m.imdbOverlay.visible = true
    m.imdbBtn.label = ""
    m.imdbBtn.pillShape = "pill"
    m.imdbBtn.pillWidth = 320
  else
    m.imdb.text = ""
    if m.imdbOverlay <> invalid then m.imdbOverlay.visible = false
    m.imdbBtn.pillShape = "tab"
    m.imdbBtn.pillWidth = 320
    if m.seriesLike then m.imdbBtn.label = "IMDb reviews" else m.imdbBtn.label = "IMDb"
  end if

  year = aaGet(item, "year", invalid)
  runtime = asText(aaGet(item, "runtime", ""))
  m.metaYear = asText(year)
  m.metaRuntime = runtime
  m.metaGenres = aaArray(item, "genres")
  refreshMeta()
  paintQualityBadge(item)
  m.synopsis.text = aaGet(item, "synopsis", "")
  buildActions()

  art = preferHeroUri(item)
  if art <> ""
    m.backdrop.uri = art
    m.backdrop.visible = true
  else
    m.backdrop.uri = ""
    m.backdrop.visible = false
  end if
  onSaved()
  if idChanged or wasSeries <> m.seriesLike then onChildren()
  paintFocus()
end sub

sub onPrefsChange()
  buildActions()
  onItem()
  paintFocus()
end sub

' Quality chips under the meta line, one per part, as the Windows page draws them.
sub paintQualityBadge(item as Object)
  row = m.top.findNode("badgeRow")
  if row = invalid then return
  while row.getChildCount() > 0
    row.removeChildIndex(0)
  end while
  m.badgeShown = false
  if not tvmExtraEnabled("qualityBadges") or item = invalid then return
  parts = []
  q = aaGet(item, "resolution", aaGet(item, "height", 0))
  if q = 2160
    parts.Push("4K")
  else if q = 1080 or q = 720
    parts.Push(StrI(q).Trim() + "p")
  else
    qs = asText(aaGet(item, "quality", ""))
    if qs <> "" then parts.Push(UCase(qs))
  end if
  hdr = LCase(asText(aaGet(item, "hdr", "")))
  if hdr = "dv" then parts.Push("Dolby Vision")
  if hdr = "hdr10+" then parts.Push("HDR10+")
  if hdr = "hdr10" or hdr = "hdr" then parts.Push("HDR10")
  if aaGet(item, "atmos", false) = true then parts.Push("Atmos")
  x = 0
  for each part in parts
    w = Len(part) * 15 + 34
    if x + w > 1472 then exit for
    bg = CreateObject("roSGNode", "Poster")
    bg.uri = "pkg:/images/glass/chip-fill.9.png"
    bg.blendColor = "0x232733D8"
    bg.width = w : bg.height = 45 : bg.translation = [x, 0]
    row.appendChild(bg)
    rim = CreateObject("roSGNode", "Poster")
    rim.uri = "pkg:/images/glass/chip.9.png"
    rim.blendColor = "0xFFFFFF44"
    rim.width = w : rim.height = 45 : rim.translation = [x, 0]
    row.appendChild(rim)
    lbl = CreateObject("roSGNode", "Label")
    lbl.font = tvmFont("bold", tvmExactSize(24))
    lbl.color = tvmText()
    lbl.text = part
    lbl.width = w : lbl.height = 45 : lbl.horizAlign = "center" : lbl.vertAlign = "center"
    lbl.translation = [x, 0]
    row.appendChild(lbl)
    x = x + w + 14
  end for
  m.badgeShown = (parts.Count() > 0)
  buildActions()
end sub

sub onSaved()
  if m.save = invalid then return
  if m.top.saved = true
    m.save.label = "In My List"
  else
    m.save.label = "Add to My List"
  end if
  buildActions()
end sub

sub onChildren()
  if m.picker = invalid then return
  clearPicker()
  m.seasonDropBtn = invalid
  m.episodeRows = []
  m.episodeCards = []
  items = m.top.children
  m.seasons = seasonNumbers(items)
  if m.seriesLike <> true or m.seasons.Count() = 0 then return
  if m.seasonIdx < 0 or m.seasonIdx >= m.seasons.Count() then m.seasonIdx = 0
  renderSeasonView(m.seasons[m.seasonIdx])
  buildActions()
  paintFocus()
end sub

sub renderSeasonView(season as Integer)
  m.season = season
  m.episodes = episodesForSeason(m.top.children, season)
  clearPicker()
  m.episodeRows = []
  m.episodeCards = []

  btn = CreateObject("roSGNode", "FocusButton")
  btn.variant = "glassPill"
  btn.pillShape = "tab"
  btn.pillWidth = 0
  btn.pillHeight = 88
  btn.label = "Season " + StrI(season).Trim() + "  ›"
  if season = 0 then btn.label = "Specials  ›"
  ' Windows sizes the tab from its longest label: 1.2rem + 0.56rem a letter + 2.4rem.
  btn.pillWidth = Int(2 * (19.2 + (Len(btn.label) - 3) * 0.56 * 16 + 38.4))
  btn.translation = [0, 0]
  m.picker.appendChild(btn)
  m.seasonDropBtn = btn

  m.episodesHost = CreateObject("roSGNode", "Group")
  m.episodesHost.translation = [0, 126]
  m.picker.appendChild(m.episodesHost)

  if m.episodeCol >= m.episodes.Count() then m.episodeCol = 0
  if m.episodeCol < m.episodeFirst then m.episodeFirst = m.episodeCol
  paintEpisodeWindow()
  buildSeasonDropdown()
end sub

sub paintEpisodeWindow()
  if m.episodesHost = invalid then return
  while m.episodesHost.getChildCount() > 0
    m.episodesHost.removeChildIndex(0)
  end while
  m.episodeCards = []
  if m.episodes.Count() = 0 then return
  ' Three rows are whole above the foot of the screen; a fourth shows its top, as the Windows page does.
  visibleMax = 3
  if m.episodeCol < m.episodeFirst then m.episodeFirst = m.episodeCol
  if m.episodeCol > m.episodeFirst + visibleMax - 1 then m.episodeFirst = m.episodeCol - visibleMax + 1
  if m.episodeFirst < 0 then m.episodeFirst = 0
  last = m.episodeFirst + visibleMax
  if last >= m.episodes.Count() then last = m.episodes.Count() - 1
  if last >= m.episodes.Count() then last = m.episodes.Count() - 1
  spoilerSetting = tvmExtraEnabled("spoilerBlur", false)
  rowW = 2048
  rowH = 158
  gap = 18
  for i = m.episodeFirst to last
    ep = m.episodes[i]
    y = (i - m.episodeFirst) * (rowH + gap)
    rowGroup = CreateObject("roSGNode", "Group")
    rowGroup.translation = [0, y]

    bg = CreateObject("roSGNode", "GlassPanel")
    bg.shape = "card"
    bg.width = rowW
    bg.height = rowH
    bg.tintColor = "0x12141ABD"
    rowGroup.appendChild(bg)

    ring = CreateObject("roSGNode", "Poster")
    ring.uri = "pkg:/images/glass/focus-ring.9.png"
    ring.translation = [-12, -12]
    ring.width = rowW + 24
    ring.height = rowH + 24
    ring.visible = false
    rowGroup.appendChild(ring)

    epProgress = cardProgressFromItem(ep)
    watched = (aaGet(ep, "watched", false) = true) or (epProgress > 0)
    spoilerHidden = spoilerSetting and not watched

    stillMask = CreateObject("roSGNode", "MaskGroup")
    stillMask.translation = [16, 16]
    stillMask.maskUri = "pkg:/images/glass/mask-wide.png"
    stillMask.maskSize = [224, 126]
    stillFill = CreateObject("roSGNode", "Rectangle")
    stillFill.width = 224
    stillFill.height = 126
    stillFill.color = "0x181E2BFF"
    stillMask.appendChild(stillFill)
    stillArt = CreateObject("roSGNode", "Poster")
    stillArt.width = 224
    stillArt.height = 126
    stillArt.loadWidth = 400
    stillArt.loadHeight = 225
    stillArt.loadDisplayMode = "scaleToZoom"
    stillUri = ""
    if not spoilerHidden then stillUri = preferCardUri(ep, true)
    stillArt.uri = stillUri
    stillMask.appendChild(stillArt)
    rowGroup.appendChild(stillMask)

    if epProgress > 0
      pTrack = CreateObject("roSGNode", "Poster")
      pTrack.uri = "pkg:/images/glass/progress.9.png"
      pTrack.translation = [26, 128]
      pTrack.width = 204
      pTrack.height = 6
      pTrack.blendColor = "0xFFFFFF44"
      rowGroup.appendChild(pTrack)
      pFill = CreateObject("roSGNode", "Poster")
      pFill.uri = "pkg:/images/glass/progress.9.png"
      pFill.translation = [26, 128]
      pFill.width = Int(204 * epProgress)
      pFill.height = 6
      pFill.blendColor = "0xF5F7FAFF"
      rowGroup.appendChild(pFill)
    end if

    seasonStr = asText(aaGet(ep, "season", m.season))
    epStr = asText(aaGet(ep, "episode", i + 1))
    if Len(seasonStr) = 1 then seasonStr = "0" + seasonStr
    if Len(epStr) = 1 then epStr = "0" + epStr
    codeLbl = CreateObject("roSGNode", "Label")
    codeLbl.text = "S" + seasonStr + "E" + epStr
    codeLbl.font = tvmFont("semibold", tvmExactSize(30))
    codeLbl.color = "0x5B92FFFF"
    codeLbl.translation = [268, 20]
    codeLbl.width = 160
    codeLbl.height = 46
    rowGroup.appendChild(codeLbl)

    titleLbl = CreateObject("roSGNode", "Label")
    epTitle = asText(aaGet(ep, "episodeName", aaGet(ep, "title", "Episode")))
    if spoilerHidden then epTitle = "Episode " + asText(aaGet(ep, "episode", i + 1))
    titleLbl.text = epTitle
    titleLbl.font = tvmFont("bold", tvmExactSize(34))
    titleLbl.color = tvmText()
    titleLbl.translation = [428, 18]
    titleLbl.width = 1380
    titleLbl.height = 48
    titleLbl.maxLines = 1
    rowGroup.appendChild(titleLbl)

    rtText = asText(aaGet(ep, "runtime", ""))
    if rtText <> ""
      rtLbl = CreateObject("roSGNode", "Label")
      rtLbl.text = rtText
      rtLbl.font = tvmFont("regular", tvmExactSize(28))
      rtLbl.color = tvmFaint()
      rtLbl.horizAlign = "right"
      rtLbl.translation = [1820, 22]
      rtLbl.width = 196
      rtLbl.height = 44
      rowGroup.appendChild(rtLbl)
    end if

    descLbl = CreateObject("roSGNode", "Label")
    descText = asText(aaGet(ep, "synopsis", aaGet(ep, "overview", "")))
    if spoilerHidden then descText = "Description hidden until watched."
    descLbl.text = descText
    descLbl.font = tvmFont("regular", tvmExactSize(28))
    descLbl.color = tvmMuted()
    descLbl.translation = [268, 72]
    descLbl.width = 1720
    descLbl.height = 76
    descLbl.wrap = true
    descLbl.maxLines = 2
    rowGroup.appendChild(descLbl)

    m.episodesHost.appendChild(rowGroup)
    m.episodeCards.Push({ index: i, bg: bg, ring: ring })
  end for
end sub

function cardProgressFromItem(ep as Object) as Float
  p = aaGet(ep, "progress", invalid)
  if p = invalid then return 0.0
  if GetInterface(p, "ifAssociativeArray") <> invalid
    r = aaGet(p, "ratio", invalid)
    if r <> invalid then return r * 1.0
    epPos = aaGet(p, "position", 0)
    dur = aaGet(p, "duration", 0)
    if dur > 0 then return (epPos * 1.0) / (dur * 1.0)
    return 0.0
  end if
  return p * 1.0
end function

sub buildSeasonDropdown()
  if m.seasonMenu = invalid then return
  while m.seasonMenu.getChildCount() > 0
    m.seasonMenu.removeChildIndex(0)
  end while
  m.seasonMenuRows = []
  if m.seasons.Count() = 0 then return
  menuW = 480
  rowH = 75
  pad = 10
  panelH = pad * 2 + m.seasons.Count() * rowH
  bg = CreateObject("roSGNode", "GlassPanel")
  bg.shape = "panel"
  bg.width = menuW
  bg.height = panelH
  bg.tintColor = "0x131722FA"
  m.seasonMenu.appendChild(bg)
  for i = 0 to m.seasons.Count() - 1
    y = pad + i * rowH
    plate = CreateObject("roSGNode", "GlassPanel")
    plate.shape = "tab"
    plate.width = menuW - 20
    plate.height = rowH - 4
    plate.translation = [10, y + 2]
    plate.visible = false
    m.seasonMenu.appendChild(plate)

    lbl = CreateObject("roSGNode", "Label")
    if m.seasons[i] = 0 then lbl.text = "Specials" else lbl.text = "Season " + StrI(m.seasons[i]).Trim()
    lbl.font = tvmFont("bold", tvmExactSize(32))
    lbl.color = tvmText()
    lbl.translation = [32, y + 2]
    lbl.width = 200
    lbl.height = rowH - 4
    lbl.vertAlign = "center"
    m.seasonMenu.appendChild(lbl)

    cnt = episodesForSeason(m.top.children, m.seasons[i]).Count()
    rightLbl = CreateObject("roSGNode", "Label")
    if cnt = 1 then rightLbl.text = "1 episode" else rightLbl.text = StrI(cnt).Trim() + " episodes"
    rightLbl.font = tvmFont("medium", tvmExactSize(24))
    rightLbl.color = tvmMuted()
    rightLbl.translation = [214, y + 2]
    rightLbl.width = 190
    rightLbl.height = rowH - 4
    rightLbl.vertAlign = "center"
    m.seasonMenu.appendChild(rightLbl)

    checkLbl = CreateObject("roSGNode", "Label")
    checkLbl.text = ""
    if i = m.seasonIdx then checkLbl.text = "•"
    checkLbl.font = tvmFont("bold", tvmExactSize(30))
    checkLbl.color = "0x6EA0FFFF"
    checkLbl.horizAlign = "right"
    checkLbl.translation = [menuW - 76, y + 2]
    checkLbl.width = 48
    checkLbl.height = rowH - 4
    checkLbl.vertAlign = "center"
    m.seasonMenu.appendChild(checkLbl)

    m.seasonMenuRows.Push({ plate: plate, lbl: lbl, rightLbl: rightLbl })
  end for
end sub

function joinBits(bits as Object) as String
  if bits.Count() = 0 then return ""
  text = bits[0]
  i = 1
  while i < bits.Count()
    text = text + " · " + bits[i]
    i = i + 1
  end while
  return text
end function

function currentActionId() as String
  if m.col < 0 or m.col >= m.actions.Count() then return ""
  return m.actions[m.col].id
end function

sub paintFocus()
  if m.reviewDelay <> invalid
    focused = (m.zone = "actions" and currentActionId() = "imdb")
    m.top.findNode("reviewPopover").visible = focused and m.reviewShown = true
    if focused and m.reviewShown <> true
      if m.reviewDelay.control <> "start" then m.reviewDelay.control = "start"
    else if not focused
      m.reviewDelay.control = "stop"
      m.reviewShown = false
    end if
  end if
  if m.backRing <> invalid then m.backRing.visible = (m.zone = "backArrow")
  i = 0
  while i < m.actions.Count()
    m.actions[i].node.hasFocusStyle = (m.zone = "actions" and m.col = i)
    i = i + 1
  end while
  if m.seasonDropBtn <> invalid then m.seasonDropBtn.hasFocusStyle = (m.zone = "seasons" and not m.seasonMenuOpen)
  if m.seasonMenu <> invalid
    m.seasonMenu.visible = (m.seasonMenuOpen = true and m.seasonMenuRows.Count() > 0)
    ' Long shows: slide the list up so the chosen season stays on the screen.
    over = 1494 + (m.seasonMenuCol + 1) * 75 - 2100
    if over < 0 then over = 0
    m.seasonMenu.translation = [192, 1474 - over]
  end if
  for i = 0 to m.seasonMenuRows.Count() - 1
    row = m.seasonMenuRows[i]
    activeRow = (m.seasonMenuOpen and i = m.seasonMenuCol)
    row.plate.visible = activeRow
    if activeRow
      row.plate.tintColor = "0x242A38F2"
      row.plate.focused = true
      row.lbl.color = tvmText()
      row.rightLbl.color = tvmText()
    else
      row.lbl.color = tvmMuted()
      row.rightLbl.color = tvmFaint()
    end if
  end for
  for each card in m.episodeCards
    epFocused = (m.zone = "episodes" and card.index = m.episodeCol)
    card.ring.visible = epFocused
    card.bg.focused = epFocused
    if epFocused
      card.bg.tintColor = tvmGlassTintFocused()
    else
      card.bg.tintColor = "0x12141ABD"
    end if
  end for
  paintCollectionFocus()
  rememberFocus()
end sub

sub rememberFocus()
  if m.zone = "actions"
    m.top.focusKey = "actions:" + currentActionId()
  else if m.zone = "seasons" and m.seasonIdx < m.seasons.Count()
    m.top.focusKey = "seasons:" + StrI(m.seasons[m.seasonIdx]).Trim()
  else if m.zone = "episodes" and m.episodeCol < m.episodes.Count()
    episodeId = asText(aaGet(m.episodes[m.episodeCol], "id", ""))
    m.top.focusKey = "episodes:" + StrI(m.season).Trim() + ":" + episodeId
  end if
end sub

sub onRestoreKey()
  key = m.top.restoreKey
  if key = invalid or key = "" then return
  parsed = parseFocusKey(key)
  if parsed.zone = "collection" then m.pendingCollectionId = parsed.a
  if parsed.zone = "collection" and m.collectionRail <> invalid
    for i = 0 to m.collectionItems.Count() - 1
      if m.collectionItems[i].id = parsed.a then m.zone = "collection" : m.collectionCol = i
    end for
  end if
  if parsed.zone = "actions"
    i = 0
    while i < m.actions.Count()
      if m.actions[i].id = parsed.a
        m.zone = "actions"
        m.col = i
      end if
      i = i + 1
    end while
  else if parsed.zone = "seasons"
    i = 0
    while i < m.seasons.Count()
      if StrI(m.seasons[i]).Trim() = parsed.a
        m.zone = "seasons"
        m.seasonIdx = i
        renderSeasonView(m.seasons[i])
      end if
      i = i + 1
    end while
  else if parsed.zone = "episodes" or parsed.zone = "seasonsBack"
    seasonNo = Int(Val(parsed.a))
    if parsed.zone = "episodes"
      second = Instr(1, parsed.a, ":")
      if second > 0 then seasonNo = Int(Val(Left(parsed.a, second - 1)))
    end if
    if m.seriesLike and m.seasons.Count() > 0
      for i = 0 to m.seasons.Count() - 1
        if m.seasons[i] = seasonNo then m.seasonIdx = i
      end for
      renderSeasonView(seasonNo)
      if parsed.zone = "episodes"
        second = Instr(1, parsed.a, ":")
        wanted = Mid(parsed.a, second + 1)
        j = 0
        while j < m.episodes.Count()
          if asText(aaGet(m.episodes[j], "id", "")) = wanted then m.episodeCol = j
          j = j + 1
        end while
        paintEpisodeWindow()
        m.zone = "episodes"
      else
        m.zone = "seasons"
      end if
    end if
  end if
  paintFocus()
end sub

sub emit(kind as String, extra as Object)
  m.seq = m.seq + 1
  action = { type: kind, seq: m.seq, item: m.top.item }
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
  if intent = "" then return true
  if m.seasonMenuOpen
    if intent = "back"
      m.seasonMenuOpen = false
      paintFocus()
      return true
    end if
    if intent = "up" and m.seasonMenuCol > 0 then m.seasonMenuCol = m.seasonMenuCol - 1
    if intent = "down" and m.seasonMenuCol < m.seasons.Count() - 1 then m.seasonMenuCol = m.seasonMenuCol + 1
    if intent = "select"
      m.seasonMenuOpen = false
      m.seasonIdx = m.seasonMenuCol
      m.episodeCol = 0
      m.episodeFirst = 0
      renderSeasonView(m.seasons[m.seasonIdx])
      m.zone = "seasons"
    end if
    paintFocus()
    return true
  end if
  if handleCollectionIntent(intent) then return true
  if intent = "back" then return false

  if m.zone = "backArrow"
    if intent = "down" then m.zone = "actions"
    if intent = "select" then emit("close", invalid)
    paintFocus()
    return true
  end if

  if m.zone = "actions"
    maxCol = m.actions.Count() - 1
    if intent = "up" then m.zone = "backArrow"
    if intent = "left" and m.col > 0 then m.col = m.col - 1
    if intent = "right" and m.col < maxCol then m.col = m.col + 1
    if intent = "down" and m.seriesLike and m.seasons.Count() > 0
      m.zone = "seasons"
    end if
    if intent = "select" then activateAction()
    paintFocus()
    return true
  end if

  if m.zone = "seasons"
    if intent = "up" then m.zone = "actions"
    if intent = "down" and m.episodes.Count() > 0 then m.zone = "episodes"
    if intent = "left" and m.seasonIdx > 0
      m.seasonIdx = m.seasonIdx - 1
      m.episodeCol = 0 : m.episodeFirst = 0
      renderSeasonView(m.seasons[m.seasonIdx])
    else if intent = "right" and m.seasonIdx < m.seasons.Count() - 1
      m.seasonIdx = m.seasonIdx + 1
      m.episodeCol = 0 : m.episodeFirst = 0
      renderSeasonView(m.seasons[m.seasonIdx])
    else if intent = "select" and m.seasons.Count() > 0
      m.seasonMenuCol = m.seasonIdx
      m.seasonMenuOpen = true
    end if
    paintFocus()
    return true
  end if

  if m.zone = "episodes"
    count = m.episodes.Count()
    if intent = "up"
      if m.episodeCol > 0
        m.episodeCol = m.episodeCol - 1
        paintEpisodeWindow()
      else
        m.zone = "seasons"
      end if
      paintFocus()
      return true
    end if
    if intent = "down" and m.episodeCol < count - 1
      m.episodeCol = m.episodeCol + 1
      paintEpisodeWindow()
      paintFocus()
      return true
    end if
    if intent = "select" and count > 0
      emit("play", { item: m.episodes[m.episodeCol] })
    end if
    paintFocus()
    return true
  end if
  return true
end function

' Play or Resume on a show: the episode in progress, else the first unwatched one, else the first shown.
function detailsPlayEpisode() as Object
  children = m.top.children
  if children <> invalid
    for each ep in children
      if cardProgressFromItem(ep) > 0 and aaGet(ep, "watched", false) <> true then return ep
    end for
    for each ep in children
      if aaGet(ep, "watched", false) <> true and aaGet(ep, "season", 1) <> 0 then return ep
    end for
  end if
  return m.episodes[0]
end function

sub activateAction()
  id = currentActionId()
  if id = "" then return
  m.actions[m.col].node.pressed = true
  if id = "play"
    if m.seriesLike and m.episodes.Count() > 0
      emit("play", { item: detailsPlayEpisode() })
    else
      emit("play", invalid)
    end if
  end if
  if id = "versions" then emit("versions", invalid)
  if id = "imdb" then emit("reviews", invalid)
  if id = "watch-on" then emit("watch-on", invalid)
  if id = "save" then emit("save", invalid)
end sub

' TVM Hub nav command: the same key a physical remote would send.
sub onRemoteIntent()
  intent = m.top.remoteIntent
  if intent = invalid or intent = "" then return
  keyName = keyFromIntent(intent)
  if keyName <> "" then onKeyEvent(keyName, true)
end sub

sub onServices()
  if m.watchOn = invalid then return
  m.watchOn.visible = (m.top.connectedServices <> invalid and m.top.connectedServices.Count() > 0)
  buildActions()
end sub

sub showReviewPreview()
  m.reviewShown = true
  emit("review-preview", invalid)
  onReviewPreview()
end sub

sub onReviewPreview()
  if m.top.findNode("reviewText") = invalid then return
  text = "Read reviews on IMDb"
  item = m.top.item
  rating = asText(aaGet(item, "imdbRating", aaGet(item, "rating", "")))
  text = "IMDb " + rating + " /10" + Chr(10) + text
  reviews = aaArray(m.top.reviewPreview, "reviews")
  for each review in reviews
    stars = ""
    value = aaGet(review, "stars", invalid)
    if value <> invalid then stars = value.ToStr() + " / 5"
    text = text + Chr(10) + asText(aaGet(review, "author", "")) + "  " + stars + Chr(10) + Left(asText(aaGet(review, "text", "")), 180)
  end for
  m.top.findNode("reviewText").text = text
  m.top.findNode("reviewPopover").visible = (m.reviewShown = true and m.zone = "actions" and currentActionId() = "imdb")
end sub

' The meta line as the Windows page lists it: year, runtime, seasons (series), then up to three genres.
sub refreshMeta()
  bits = []
  if m.metaYear <> invalid and m.metaYear <> "" and m.metaYear <> "0" then bits.Push(m.metaYear)
  if m.metaRuntime <> invalid and m.metaRuntime <> "" then bits.Push(detailsRuntimeText(m.metaRuntime))
  if m.seriesLike and m.seasons.Count() > 0
    if m.seasons.Count() = 1 then bits.Push("1 season") else bits.Push(StrI(m.seasons.Count()).Trim() + " seasons")
  end if
  if m.metaGenres <> invalid
    for i = 0 to m.metaGenres.Count() - 1
      if i >= 3 then exit for
      bits.Push(asText(m.metaGenres[i]))
    end for
  end if
  m.meta.text = joinBits(bits)
  paintQualityBadge(m.top.item)
end sub

' "126 min" reads "2h 6m", as on Windows. Other text is left as it came.
function detailsRuntimeText(text as String) as String
  digits = ""
  for i = 1 to Len(text)
    ch = Mid(text, i, 1)
    if ch >= "0" and ch <= "9" then digits = digits + ch else exit for
  end for
  rest = LCase(Mid(text, Len(digits) + 1)).Trim()
  if digits = "" or (rest <> "min" and rest <> "mins" and rest <> "m") then return text
  total = Val(digits)
  if total < 60 then return StrI(total).Trim() + "m"
  hours = Int(total / 60)
  mins = total - hours * 60
  if mins = 0 then return StrI(hours).Trim() + "h"
  return StrI(hours).Trim() + "h " + StrI(mins).Trim() + "m"
end function

' How far the chips under the meta line push the buttons and synopsis down (2rem on Windows).
function detailsBadgeShift() as Integer
  if m.badgeShown = true then return 64
  return 0
end function
