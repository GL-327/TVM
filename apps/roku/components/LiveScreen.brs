sub init()
  m.top.focusable = true
  m.guide = m.top.findNode("guideGrid")
  m.guide.observeField("action", "onGuideAction")
  m.top.observeField("visible", "onLiveVisibility")
  m.listMode = true
  m.top.observeField("focusedChild", "onLiveFocus")
  m.ribbon = m.top.findNode("ribbon")
  m.heading = m.top.findNode("heading") : m.heading.font = tvmFont("bold", tvmExactSize(72))
  m.lede = m.top.findNode("lede") : m.lede.font = tvmFont("regular", tvmExactSize(30))
  m.top.findNode("kicker").font = tvmFont("bold", tvmExactSize(26))
  m.actionCapsule = m.top.findNode("actionCapsule")
  m.actionItemsGroup = m.top.findNode("actionItems")
  m.grid = m.top.findNode("grid")
  m.top.findNode("loading").visible = false
  m.top.findNode("empty").visible = false
  m.top.findNode("error").visible = false
  m.groups = [] : m.tiles = [] : m.row = 0 : m.col = 0 : m.actionCol = 0 : m.zone = "grid" : m.navCol = 3 : m.seq = 0
  m.actionSpec = [
    { id: "picks", label: "Choose channels" }
    { id: "login", label: "Login" }
    { id: "playlist", label: "Playlist" }
    { id: "guide", label: "Guide" }
  ]
  m.actionBtns = []
  buildActionCapsule()
  paintFocus()
end sub

sub buildActionCapsule()
  if m.actionItemsGroup = invalid then return
  while m.actionItemsGroup.getChildCount() > 0
    m.actionItemsGroup.removeChildIndex(0)
  end while
  m.actionBtns = []
  x = 0
  for i = 0 to m.actionSpec.Count() - 1
    spec = m.actionSpec[i]
    ' The Windows segmented control: 3.2rem plus 0.56 of 0.95rem a letter, 2.5rem tall, drawn at 2x.
    spec.w = Int(2 * (51.2 + Len(spec.label) * 0.56 * 15.2))
    bg = CreateObject("roSGNode", "GlassPanel")
    bg.shape = "pill"
    bg.width = spec.w
    bg.height = 80
    bg.translation = [x, 0]
    bg.visible = false
    m.actionItemsGroup.appendChild(bg)

    lbl = CreateObject("roSGNode", "Label")
    lbl.text = spec.label
    lbl.font = tvmFont("bold", tvmExactSize(30))
    lbl.color = tvmText()
    lbl.width = spec.w
    lbl.height = 80
    lbl.horizAlign = "center"
    lbl.vertAlign = "center"
    lbl.translation = [x, 0]
    m.actionItemsGroup.appendChild(lbl)

    m.actionBtns.Push({ id: spec.id, bg: bg, lbl: lbl })
    x = x + spec.w
  end for
  if m.actionCapsule <> invalid then m.actionCapsule.width = x + 20
end sub

sub onMode()
  if m.top.mode = "error" then m.lede.text = "Your playlist could not load. Free channels are still available."
end sub

sub onStatus()
  channels = aaArray(m.top.status, "channels")
  m.guide.channels = channels
  groups = [] : byGroup = {}
  for each source in ["free", "playlist"]
    for each ch in channels
      free = aaGet(ch, "source", "") = "free"
      if (source = "free" and free) or (source = "playlist" and not free)
        group = asText(aaGet(ch, "group", "Other"))
        id = source + ":" + group
        if not byGroup.DoesExist(id)
          title = group
          if free and LCase(Left(group, 4)) <> "free" then title = "Free channels · " + group
          row = { id: id, title: title, items: [] }
          byGroup[id] = row : groups.Push(row)
        end if
        byGroup[id].items.Push(ch)
      end if
    end for
  end for
  ' The full list replaces the free one a moment later: stay on the channel that was selected.
  heldId = ""
  if m.groups <> invalid and m.row <> invalid and m.row < m.groups.Count()
    if m.col < m.groups[m.row].items.Count() then heldId = asText(aaGet(m.groups[m.row].items[m.col], "id", ""))
  end if
  m.groups = groups
  m.row = 0 : m.col = 0
  if heldId <> ""
    for r = 0 to groups.Count() - 1
      for c = 0 to groups[r].items.Count() - 1
        if asText(aaGet(groups[r].items[c], "id", "")) = heldId then m.row = r : m.col = c
      end for
    end for
  end if
  m.heading.text = "Live TV"
  countText = StrI(channels.Count()).Trim() + " channels."
  if channels.Count() = 1 then countText = "1 channel."
  m.lede.text = countText + " Free channels play without a login or playlist. BBC channels play in the UK only."
  rebuildPage()
end sub

sub rebuildPage()
  m.grid.removeChildren(m.grid.getChildren(-1, 0))
  m.tiles = []
  if m.groups.Count() = 0
    m.lede.text = "No channels match this profile's age limit. Switch profile to see other groups."
    m.zone = "actions"
    paintFocus()
    return
  end if
  firstRow = m.row
  if firstRow > m.groups.Count() - 3 then firstRow = m.groups.Count() - 3
  if firstRow < 0 then firstRow = 0
  visibleCols = 7
  for rowIndex = firstRow to firstRow + 2
    if rowIndex < m.groups.Count()
      row = m.groups[rowIndex]
      ry = (rowIndex - firstRow) * 530
      heading = CreateObject("roSGNode", "Label")
      heading.font = tvmFont("bold", tvmExactSize(48))
      heading.color = tvmText()
      heading.text = row.title
      heading.translation = [-32, ry]
      heading.width = 3400
      heading.height = 60
      heading.vertAlign = "center"
      m.grid.appendChild(heading)
      first = 0
      if rowIndex = m.row and m.col > visibleCols - 1 then first = m.col - (visibleCols - 1)
      for i = first to first + visibleCols - 1
        if i < row.items.Count()
          tile = CreateObject("roSGNode", "ChannelTile")
          tile.item = row.items[i]
          tile.translation = [(i - first) * 512, ry + 114]
          tile.hasFocusStyle = (m.zone = "grid" and rowIndex = m.row and i = m.col)
          m.grid.appendChild(tile)
          if rowIndex = m.row then m.tiles.Push({ node: tile, index: i })
        end if
      end for
    end if
  end for
  paintFocus()
end sub

sub paintFocus()
  m.ribbon.activeId = "live"
  m.ribbon.hasBarFocus = m.zone = "ribbon" : m.ribbon.focusCol = m.navCol
  for i = 0 to m.actionBtns.Count() - 1
    btn = m.actionBtns[i]
    activeBtn = (m.zone = "actions" and i = m.actionCol)
    btn.bg.visible = activeBtn
    if activeBtn
      btn.bg.focused = true
      btn.bg.tintColor = tvmGlassTintFocused()
      btn.lbl.color = tvmText()
    else
      btn.lbl.color = tvmMuted()
      if m.zone = "actions" then btn.lbl.color = tvmText()
    end if
  end for
  for each tile in m.tiles
    tile.node.hasFocusStyle = (m.zone = "grid" and tile.index = m.col)
  end for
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
  if not m.listMode
    if intent = "back"
      toggleChannelList()
      return true
    end if
    return false
  end if
  if intent = "back" then return false
  if m.zone = "ribbon"
    if intent = "left" or intent = "right" then m.navCol = navStep(m.navCol, intent, tvmNavSpec().Count() + 1)
    if intent = "down" then m.zone = "actions"
    if intent = "select"
      if m.navCol >= tvmNavSpec().Count() then emit("you", invalid) else emit("nav", { id: tvmNavSpec()[m.navCol].id })
    end if
  else if m.zone = "actions"
    if intent = "up" then m.zone = "ribbon"
    if intent = "down" and m.groups.Count() > 0 then m.zone = "grid" : rebuildPage()
    if intent = "left" and m.actionCol > 0 then m.actionCol = m.actionCol - 1
    if intent = "right" and m.actionCol < m.actionBtns.Count() - 1 then m.actionCol = m.actionCol + 1
    if intent = "select" and m.actionCol < m.actionBtns.Count()
      act = m.actionBtns[m.actionCol].id
      if act = "guide"
        toggleChannelList()
      else
        emit(act, invalid)
      end if
    end if
  else if m.groups.Count() > 0
    count = m.groups[m.row].items.Count()
    if intent = "left" and m.col > 0 then m.col = m.col - 1 : rebuildPage()
    if intent = "right" and m.col < count - 1 then m.col = m.col + 1 : rebuildPage()
    if intent = "up"
      if m.row > 0
        m.row = m.row - 1
        if m.col >= m.groups[m.row].items.Count() then m.col = m.groups[m.row].items.Count() - 1
        rebuildPage()
      else
        m.zone = "actions"
      end if
    end if
    if intent = "down"
      if m.row < m.groups.Count() - 1
        m.row = m.row + 1
        if m.col >= m.groups[m.row].items.Count() then m.col = m.groups[m.row].items.Count() - 1
        rebuildPage()
      end if
    end if
    if intent = "select" then emit("play", { item: m.groups[m.row].items[m.col] })
  end if
  paintFocus()
  return true
end function

sub onRemoteIntent()
  key = keyFromIntent(m.top.remoteIntent)
  if m.listMode
    if key <> "" then onKeyEvent(key, true)
  else
    m.guide.remoteIntent = m.top.remoteIntent
  end if
end sub

sub onLiveFocus()
  if m.top.hasFocus() and not m.listMode then m.guide.setFocus(true)
end sub

sub onGuideData()
  m.guide.guide = m.top.guide
end sub

sub onGuideQuery()
  m.guide.query = m.top.guideQuery
end sub

sub toggleChannelList()
  m.listMode = not m.listMode
  m.top.findNode("channelList").visible = m.listMode
  m.guide.visible = not m.listMode
  if m.listMode then m.top.setFocus(true) else m.guide.setFocus(true)
end sub

sub onGuideAction()
  action = m.guide.action
  if action.type = "channels"
    toggleChannelList()
  else
    emit(action.type, action)
  end if
end sub

sub onLiveVisibility()
  if m.guide <> invalid then m.guide.visible = m.top.visible and not m.listMode
end sub
