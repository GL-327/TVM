sub init()
  m.top.focusable = true
  m.top.findNode("background").color = tvmBg()
  m.controls = m.top.findNode("controls")
  m.timeline = m.top.findNode("timeline")
  m.grid = m.top.findNode("grid")
  m.marker = m.top.findNode("nowMarker")
  m.info = m.top.findNode("info")
    m.zone = "grid"
  m.tool = 0
  m.row = 0 : m.first = 0 : m.day = 0 : m.group = 0
  m.digits = ""
  m.seq = 0
  m.window = 10800
  m.x = 512 : m.width = 3256 : m.height = 128
  m.now = CreateObject("roDateTime").AsSeconds()
  m.start = m.now - (m.now mod 1800) - 10800
  m.end = m.start + 86400
  m.left = m.start + 10800
  m.anchor = m.now
  m.rows = [] : m.groups = [] : m.data = []
  m.clock = m.top.findNode("clock")
  m.clock.observeField("fire", "onClock")
  m.tune = m.top.findNode("tune")
  m.tune.observeField("fire", "tuneChannel")
  m.top.observeField("visible", "onVisibility")
  onVisibility()
  paintGuide()
end sub

sub onVisibility()
  if m.top.visible then m.clock.control = "start" else m.clock.control = "stop"
  if not m.top.visible then m.tune.control = "stop" : m.digits = ""
end sub

sub onClock()
  if m.top.visible then paintGuide()
end sub

function epoch(value as String) as Integer
  date = CreateObject("roDateTime")
  if Len(value) < 19 then return 0
  date.FromSeconds(0)
  date.FromISO8601String(Left(value, 19))
  return date.AsSeconds()
end function

function iso(value as Integer) as String
  dt = CreateObject("roDateTime")
  dt.FromSeconds(value)
  return Left(dt.ToISOString(), 19) + "Z"
end function

function clockText(value as Integer) as String
  dt = CreateObject("roDateTime")
  dt.FromSeconds(value) : dt.ToLocalTime()
  return Mid(dt.ToISOString(), 12, 5)
end function

sub onChannels()
  if m.grid = invalid then return
  if m.top.guide = invalid or not m.top.guide.DoesExist("channels") then onFilter()
end sub

sub onGuide()
  doc = m.top.guide
  if m.grid = invalid or doc = invalid then return
  start = epoch(asText(aaGet(doc, "start", "")))
  finish = epoch(asText(aaGet(doc, "end", "")))
  if start > 0 and finish > start
    m.start = start : m.end = finish
    m.left = guideClamp(m.left, m.start, m.end - m.window)
    m.anchor = guideClamp(m.anchor, m.left, m.left + m.window - 1)
  end if
  m.groups = aaArray(doc, "groups")
  if m.group >= m.groups.Count() + 2 then m.group = 0
  onFilter()
end sub

sub onFilter()
  if m.grid = invalid then return
  oldId = ""
  if m.row < m.rows.Count() then oldId = asText(aaGet(m.rows[m.row], "id", ""))
  m.rows = []
  m.data = aaArray(m.top.guide, "channels")
  if m.data.Count() = 0 then m.data = m.top.channels
  if m.data = invalid then m.data = []
  search = LCase(m.top.query.Trim())
  m.row = 0
  for each channel in m.data
    name = asText(aaGet(channel, "name", aaGet(channel, "title", "")))
    group = asText(aaGet(channel, "group", ""))
    shown = m.group = 0
    if m.group = 1 then shown = aaGet(channel, "favourite", false) = true
    if m.group > 1 then shown = group = m.groups[m.group - 2]
    if shown and (search = "" or Instr(1, LCase(name), search) > 0)
      if channel.id = oldId then m.row = m.rows.Count()
      m.rows.Push(channel)
    end if
  end for
  m.first = guideClamp(m.first, 0, m.row)
  paintGuide()
end sub

function guideClamp(value as Integer, low as Integer, high as Integer) as Integer
  if high < low then return low
  if value < low then return low
  if value > high then return high
  return value
end function

function guideChannelName(channel as Object) as String
  return asText(aaGet(channel, "name", aaGet(channel, "title", "Channel")))
end function

' A Windows guide button: a flat 1A1D25 plate, white when it has focus or is the primary one, 15px bold ink.
function guideButton(parent as Object, x as Integer, y as Integer, w as Integer, label as String, focused as Boolean, isPrimary = false as Boolean) as Object
  node = CreateObject("roSGNode", "Poster")
  node.uri = "pkg:/images/glass/tab-fill.9.png"
  node.translation = [x, y] : node.width = w : node.height = 88
  node.blendColor = "0x1A1D25FF"
  if focused or isPrimary then node.blendColor = "0xF5F7FAFF"
  parent.appendChild(node)
  ink = tvmText()
  if focused or isPrimary then ink = "0x07080BFF"
  text = guideLabel(parent, label, x, y, w, 88, tvmFont("bold", tvmExactSize(30)), ink)
  text.horizAlign = "center"
  return node
end function

function guideLabel(parent as Object, value as String, x as Integer, y as Integer, w as Integer, h as Integer, font as Object, ink as String) as Object
  node = CreateObject("roSGNode", "Label")
  node.text = value : node.translation = [x, y] : node.width = w : node.height = h
  node.font = font : node.color = ink : node.vertAlign = "center"
  parent.appendChild(node)
  return node
end function

sub guideRect(parent as Object, x as Integer, y as Integer, w as Integer, h as Integer, color as String)
  rect = CreateObject("roSGNode", "Rectangle")
  rect.translation = [x, y] : rect.width = w : rect.height = h : rect.color = color
  parent.appendChild(rect)
end sub

sub guideLogo(parent as Object, uri as String, x as Integer, y as Integer, w as Integer, h as Integer)
  if uri = "" then return
  logo = CreateObject("roSGNode", "Poster")
  logo.uri = uri : logo.translation = [x, y] : logo.width = w : logo.height = h
  logo.loadWidth = 160 : logo.loadHeight = 90 : logo.loadDisplayMode = "scaleToFit"
  parent.appendChild(logo)
end sub

function guideProgrammes(channel as Object) as Object
  blocks = aaArray(channel, "programmes")
  if blocks.Count() = 0 then return [{ title: "No guide information", from: m.start, until: m.end }]
  out = []
  for each block in blocks
    start = epoch(asText(aaGet(block, "start", "")))
    finish = epoch(asText(aaGet(block, "end", "")))
    if finish > start then out.Push({ title: asText(aaGet(block, "title", "")), from: start, until: finish, meta: block })
  end for
  return out
end function

function guideFocused(blocks as Object) as Object
  for each block in blocks
    if m.anchor >= block.from and m.anchor < block.until then return block
  end for
  start = m.left
  finish = m.left + m.window
  for each block in blocks
    if block.until <= m.anchor and block.until > start then start = block.until
    if block.from > m.anchor and block.from < finish then finish = block.from
  end for
  return { title: "No guide information", from: start, until: finish }
end function

function positionX(value as Integer) as Integer
  return Int((value - m.left) * m.width / m.window)
end function

' One programme cell, as guide_view.cpp paints it: a 1A1D25 plate (white when selected), a red bar and a faint red
' wash on what is on now, and 15px text, bold for a programme and muted for a gap or something already over.
sub drawBlock(block as Object, y as Integer, selected as Boolean)
  x = positionX(guideClamp(block.from, m.left, m.left + m.window))
  w = positionX(guideClamp(block.until, m.left, m.left + m.window)) - x - 4
  if w < 5 then return
  color = "0x1A1D25FF"
  ink = tvmText()
  isProgramme = block.DoesExist("meta")
  if isProgramme then isProgramme = (block.meta <> invalid)
  airing = m.now >= block.from and m.now < block.until and isProgramme
  if block.until <= m.now or not isProgramme then ink = tvmMuted()
  if selected and m.zone = "grid" then color = "0xF5F7FAFF" : ink = "0x07080BFF"
  plate = CreateObject("roSGNode", "Poster")
  plate.uri = "pkg:/images/glass/tab-fill.9.png"
  plate.blendColor = color : plate.width = w : plate.height = m.height - 4
  plate.translation = [m.x + x + 2, y + 2]
  m.grid.appendChild(plate)
  if airing and not (selected and m.zone = "grid")
    progress = guideClamp(positionX(m.now) - x - 12, 0, w - 12)
    if progress > 8
      wash = CreateObject("roSGNode", "Poster")
      wash.uri = "pkg:/images/glass/tab-fill.9.png"
      wash.blendColor = "0xE5484D1A" : wash.width = progress : wash.height = m.height - 8
      wash.translation = [m.x + x + 12, y + 4]
      m.grid.appendChild(wash)
    end if
    guideRect(m.grid, m.x + x + 4, y + 16, 6, m.height - 32, "0xE5484DFF")
  end if
  if w > 44
    label = guideLabel(m.grid, block.title, m.x + x + 22, y, w - 40, m.height - 4, tvmFont("bold", tvmExactSize(30)), ink)
    if not isProgramme then label.font = tvmFont("regular", tvmExactSize(30))
    label.maxLines = 1
  end if
end sub

sub paintGuide()
  m.now = CreateObject("roDateTime").AsSeconds()
  for each layer in [m.controls, m.timeline, m.grid, m.marker, m.info]
    layer.removeChildren(layer.getChildren(-1, 0))
  end for
  ' Windows draws a bare back arrow, then "Guide" (34px bold), then the toolbar.
  if m.zone = "back"
    ring = CreateObject("roSGNode", "Poster")
    ring.uri = "pkg:/images/glass/orb-halo.png"
    ring.translation = [20, 4] : ring.width = 112 : ring.height = 112
    m.controls.appendChild(ring)
  end if
  arrow = CreateObject("roSGNode", "Poster")
  arrow.uri = "pkg:/images/icons/back.png"
  arrow.translation = [50, 34] : arrow.width = 52 : arrow.height = 52
  arrow.blendColor = tvmText()
  m.controls.appendChild(arrow)
  guideLabel(m.controls, "Guide", 150, 16, 240, 88, tvmFont("bold", tvmExactSize(68)), tvmText())
  group = "All channels"
  if m.group = 1 then group = "Favourites"
  if m.group > 1 then group = m.groups[m.group - 2]
  search = "Search"
  if m.top.query <> "" then search = m.top.query
  labels = ["‹", guideDayLabel(), "›", group + "  ›", search, "Channels"]
  widths = [88, 212, 88, 416, 308, 200]
  x = 384
  for i = 0 to labels.Count() - 1
    guideButton(m.controls, x, 16, widths[i], labels[i], m.zone = "tools" and m.tool = i)
    if i < 2 then x = x + widths[i] + 4 else x = x + widths[i] + 24
  end for
  clock = clockText(m.now)
  if m.digits <> "" then clock = "Channel " + m.digits
  clockLabel = guideLabel(m.controls, clock, 2900, 16, 868, 88, tvmFont("bold", tvmExactSize(42)), tvmText())
  clockLabel.horizAlign = "right"
  ' The header strip and the half-hour ticks.
  strip = CreateObject("roSGNode", "Poster")
  strip.uri = "pkg:/images/glass/tab-fill.9.png"
  strip.blendColor = "0x12141AFF"
  strip.translation = [72, 182] : strip.width = 3696 : strip.height = 68
  m.timeline.appendChild(strip)
  guideLabel(m.timeline, "Channel", 96, 182, 380, 68, tvmFont("bold", tvmExactSize(28)), tvmMuted())
  listBottom = 1788
  for i = 0 to 5
    tx = m.x + positionX(m.left + i * 1800)
    guideLabel(m.timeline, clockText(m.left + i * 1800), tx + 16, 182, 400, 68, tvmFont("bold", tvmExactSize(28)), tvmMuted())
    if i > 0 then guideRect(m.timeline, tx, 244, 2, listBottom - 244, "0xFFFFFF12")
  end for
  if m.rows.Count() = 0
    guideLabel(m.grid, "No channels to show", m.x + 32, 252 + 40, 2400, 110, tvmFont("bold", tvmExactSize(38)), tvmMuted())
    return
  end if
  shown = 12
  if m.row < m.first then m.first = m.row
  if m.row > m.first + shown - 1 then m.first = m.row - shown + 1
  last = guideClamp(m.first + shown - 1, m.first, m.rows.Count() - 1)
  for i = m.first to last
    channel = m.rows[i]
    y = 252 + (i - m.first) * m.height
    rawNum = aaGet(channel, "number", 0)
    if rawNum = invalid or rawNum <= 0 then rawNum = i + 1
    plate = CreateObject("roSGNode", "Poster")
    plate.uri = "pkg:/images/glass/tab-fill.9.png"
    plate.blendColor = "0x12141AFF"
    plate.translation = [72, y + 2] : plate.width = 436 : plate.height = m.height - 4
    m.grid.appendChild(plate)
    guideLabel(m.grid, asText(rawNum), 96, y, 66, m.height, tvmFont("regular", tvmExactSize(28)), tvmMuted())
    guideLogo(m.grid, asText(aaGet(channel, "logo", "")), 160, y + 28, 86, 72)
    name = guideLabel(m.grid, guideChannelName(channel), 266, y, 232, m.height, tvmFont("bold", tvmExactSize(30)), tvmText())
    name.wrap = true : name.maxLines = 2
    blocks = guideProgrammes(channel)
    selected = invalid
    if i = m.row then selected = guideFocused(blocks)
    found = false
    previous = m.left
    for each block in blocks
      if block.until > m.left and block.from < m.left + m.window
        active = (selected <> invalid and selected.from = block.from and selected.until = block.until)
        if active then found = true
        if block.from > previous then drawBlock({ title: "", from: previous, until: block.from }, y, false)
        drawBlock(block, y, active)
        if block.until > previous then previous = block.until
      end if
    end for
    if previous < m.left + m.window then drawBlock({ title: "", from: previous, until: m.left + m.window }, y, false)
    if selected <> invalid
      if not found then drawBlock(selected, y, true)
      drawGuideInfo(channel, selected)
    end if
  end for
  if m.now >= m.left and m.now < m.left + m.window
    mx = m.x + positionX(m.now)
    bottom = 252 + (last - m.first + 1) * m.height
    guideRect(m.marker, mx - 2, 240, 4, bottom - 240, "0xE5484DFF")
    dot = CreateObject("roSGNode", "Poster")
    dot.uri = "pkg:/images/glass/dot.png" : dot.blendColor = "0xE5484DFF"
    dot.width = 16 : dot.height = 16 : dot.translation = [mx - 8, 232]
    m.marker.appendChild(dot)
  end if
end sub

' "Today", or the weekday and date of the day being shown, as the Windows toolbar words it.
function guideDayLabel() as String
  if m.day = 0 then return "Today"
  dt = CreateObject("roDateTime")
  dt.FromSeconds(m.left)
  dt.ToLocalTime()
  days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
  months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  return days[dt.GetDayOfWeek()] + " " + dt.GetDayOfMonth().ToStr() + " " + months[dt.GetMonth() - 1]
end function

sub drawGuideInfo(channel as Object, block as Object)
  panel = CreateObject("roSGNode", "Poster")
  panel.uri = "pkg:/images/glass/panel-fill.9.png"
  panel.blendColor = "0x12141AFF"
  panel.translation = [72, 1860] : panel.width = 3696 : panel.height = 252
  m.info.appendChild(panel)
  logoUri = asText(aaGet(channel, "logo", ""))
  textX = 104
  if logoUri <> ""
    guideLogo(m.info, logoUri, 104, 1896, 208, 180)
    textX = 344
  end if
  title = block.title
  if title = "" then title = guideChannelName(channel)
  guideLabel(m.info, title, textX, 1870, 2800, 68, tvmFont("bold", tvmExactSize(48)), tvmText())
  airingNow = (m.now >= block.from and m.now < block.until and block.DoesExist("meta"))
  rangeX = textX
  if airingNow
    nowBg = CreateObject("roSGNode", "Poster")
    nowBg.uri = "pkg:/images/glass/chip-fill.9.png" : nowBg.blendColor = "0xE5484DFF"
    nowBg.width = 80 : nowBg.height = 40 : nowBg.translation = [textX, 1956]
    m.info.appendChild(nowBg)
    nowLbl = guideLabel(m.info, "NOW", textX, 1956, 80, 40, tvmFont("bold", tvmExactSize(22)), "0xFFFFFFFF")
    nowLbl.horizAlign = "center"
    rangeX = textX + 104
  end if
  range = clockText(block.from) + " – " + clockText(block.until)
  category = asText(aaGet(block.meta, "category", ""))
  if category <> "" then range = range + "  ·  " + category
  if not block.DoesExist("meta") then range = "No guide information"
  guideLabel(m.info, range, rangeX, 1952, 2600, 48, tvmFont("bold", tvmExactSize(28)), tvmMuted())
  if block.DoesExist("meta")
    desc = asText(aaGet(block.meta, "description", ""))
    description = guideLabel(m.info, desc, textX, 2014, 3000, 84, tvmFont("regular", tvmExactSize(30)), tvmText())
    description.vertAlign = "top"
    description.wrap = true : description.maxLines = 2
  end if
  guideButton(m.info, 3510, 2016, 258, "Watch", m.zone = "info", true)
end sub

sub guideEmit(kind as String, data = {} as Object)
  m.seq = m.seq + 1
  data.type = kind : data.seq = m.seq
  m.top.action = data
end sub

sub watchChannel(channel as Object)
  item = { id: channel.id, title: guideChannelName(channel), kind: "live", playable: true, source: aaGet(channel, "source", "") }
  guideEmit("play", { item: item })
end sub

sub guideDay(delta as Integer)
  guideDayTo(m.day + delta)
end sub

sub guideDayTo(day as Integer)
  m.day = guideClamp(day, -1, 1)
  m.start = m.now - (m.now mod 1800) + m.day * 86400 - 10800
  m.end = m.start + 86400 : m.left = m.start + 10800 : m.anchor = m.left
  guideEmit("guideWindow", { start: iso(m.start) })
end sub

sub guideHorizontal(direction as Integer)
  if m.rows.Count() = 0 then return
  selected = guideFocused(guideProgrammes(m.rows[m.row]))
  if direction < 0
    if selected.from <= m.left
      if m.left - 1800 < m.start
        m.start = m.start - 1800 : m.end = m.start + 86400
        guideEmit("guideWindow", { start: iso(m.start) })
      end if
      m.left = guideClamp(m.left - 1800, m.start, m.end - m.window)
      m.anchor = m.left
    else
      m.anchor = selected.from - 1
    end if
  else
    if selected.until >= m.left + m.window
      if m.left + m.window + 1800 > m.end
        m.end = m.end + 1800 : m.start = m.end - 86400
        guideEmit("guideWindow", { start: iso(m.start) })
      end if
      m.left = guideClamp(m.left + 1800, m.start, m.end - m.window)
      m.anchor = m.left + m.window - 1
    else
      m.anchor = selected.until
    end if
  end if
end sub

sub tuneChannel()
  number = Int(Val(m.digits))
  m.digits = ""
  for i = 0 to m.data.Count() - 1
    if aaGet(m.data[i], "number", i + 1) = number then watchChannel(m.data[i]) : exit for
  end for
  paintGuide()
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
  tvmKeySound(key, press)
  if not press then return false
  char = typedCharFromKey(key)
  if Len(char) = 1 and Instr(1, "0123456789", char) > 0
    m.digits = Right(m.digits + char, 4)
    m.tune.control = "stop" : m.tune.control = "start"
    paintGuide()
    return true
  end if
  intent = intentFromKey(key)
  if intent = "back" then return false
  if m.zone = "back"
    if intent = "right" then m.zone = "tools"
    if intent = "down" then m.zone = "grid"
    if intent = "select" then guideEmit("channels")
  else if m.zone = "tools"
    if intent = "up" then m.zone = "back"
    if intent = "down" then m.zone = "grid"
    delta = 0
    if intent = "left" then delta = -1
    if intent = "right" then delta = 1
    if intent = "left" and m.tool = 0
      m.zone = "back"
    else
      m.tool = guideClamp(m.tool + delta, 0, 5)
    end if
    if intent = "select"
      if m.tool = 0 then guideDay(-1)
      if m.tool = 1 then guideDayTo(0)
      if m.tool = 2 then guideDay(1)
      if m.tool = 3 then m.group = (m.group + 1) mod (m.groups.Count() + 2) : onFilter()
      if m.tool = 4 then guideEmit("guideSearch")
      if m.tool = 5 then guideEmit("channels")
    end if
  else if m.zone = "info" and m.rows.Count() > 0
    if intent = "up" then m.zone = "grid"
    if intent = "select" or intent = "play" then watchChannel(m.rows[m.row])
  else
    if m.rows.Count() = 0
      m.row = 0 : m.zone = "tools"
      paintGuide()
      return true
    end if
    if intent = "up" and m.row = 0 then m.zone = "tools"
    if intent = "up" and m.row > 0 then m.row = m.row - 1
    if intent = "down"
      if m.row < m.rows.Count() - 1 then m.row = m.row + 1 else m.zone = "info"
    end if
    if intent = "info" then m.zone = "info"
    if intent = "rewind" or key = "channelup" or LCase(key) = "pageup" then m.row = guideClamp(m.row - 8, 0, m.rows.Count() - 1)
    if intent = "fastForward" or key = "channeldown" or LCase(key) = "pagedown" then m.row = guideClamp(m.row + 8, 0, m.rows.Count() - 1)
    if intent = "left" then guideHorizontal(-1)
    if intent = "right" then guideHorizontal(1)
    if (intent = "select" or intent = "play") and m.row < m.rows.Count() then watchChannel(m.rows[m.row])
    if intent = "previous" then guideDayTo(0)
  end if
  paintGuide()
  return true
end function

sub onRemoteIntent()
  key = keyFromIntent(m.top.remoteIntent)
  if key <> "" then onKeyEvent(key, true)
end sub
