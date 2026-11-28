' Main navigation: TVM wordmark, a centred glass pill with Home / Movies /
' Series / Live TV / Library / Search and one sliding highlight, and the
' profile orb on the right. The strip never owns keys: the screen that hosts it
' moves focusCol (0..5 tabs, 6 the orb) and reads the spec through tvmNavSpec().
' Active tab = filled pill without a rim. Focused = rim + scale (orb scales).
sub init()
  m.pillGlass = m.top.findNode("pillGlass")
  m.hl = m.top.findNode("hl")
  m.activePill = m.top.findNode("activePill")
  m.hlRing = m.top.findNode("hlRing")
  m.tabs = m.top.findNode("tabs")
  m.orbGroup = m.top.findNode("orbGroup")
  m.orbRing = m.top.findNode("orbRing")
  m.orbInitial = m.top.findNode("orbInitial")
  m.hlAnim = m.top.findNode("hlAnim")
  m.hlMove = m.top.findNode("hlMove")
  m.hlRingMove = m.top.findNode("hlRingMove")
  m.hlStretch = m.top.findNode("hlStretch")
  m.spec = tvmNavSpec()
  m.labels = []
  m.pillX = 1470
  m.tabSlots = [
    { x: 12, w: 136 }
    { x: 156, w: 156 }
    { x: 320, w: 144 }
    { x: 472, w: 158 }
    { x: 638, w: 152 }
    { x: 798, w: 88 }
  ]
  m.orbInitial.font = tvmFont("semibold", tvmTypeSize(38))
  size = tvmTypeSize(30)
  i = 0
  while i < m.spec.Count()
    slot = m.tabSlots[i]
    if m.spec[i].id = "search"
      icon = CreateObject("roSGNode", "Poster")
      icon.id = "Search"
      icon.uri = "pkg:/images/icons/search.png"
      icon.width = 40 : icon.height = 40
      icon.translation = [slot.x + Int((slot.w - 40) / 2), 36]
      m.tabs.appendChild(icon)
      m.labels.Push(icon)
    else
      label = CreateObject("roSGNode", "Label")
      label.text = m.spec[i].label
      label.font = tvmFont("semibold", size)
      label.width = slot.w
      label.height = 112
      label.horizAlign = "center"
      label.vertAlign = "center"
      label.translation = [slot.x, 0]
      m.tabs.appendChild(label)
      m.labels.Push(label)
    end if
    i = i + 1
  end while
  m.orbGroup.scaleRotateCenter = [52, 52]
  m.hlX = -1.0
  if m.global <> invalid
    if m.global.hasField("reduceTransparency") then m.global.observeField("reduceTransparency", "paint")
    if m.global.hasField("trendingHeroUri") then m.global.observeField("trendingHeroUri", "onBackdropChange")
    if m.global.hasField("profileName") then m.global.observeField("profileName", "onProfile")
  end if
  onProfile()
  onBackdropChange()
  paint()
end sub

sub onBackdropChange()
  if m.pillGlass = invalid or m.global = invalid then return
  if m.top.activeId = "home" and m.global.hasField("trendingHeroUri")
    m.pillGlass.backdropUri = asText(m.global.trendingHeroUri)
  else
    m.pillGlass.backdropUri = ""
  end if
end sub

sub onProfile()
  if m.orbInitial = invalid then return
  name = asText(m.top.profileName).Trim()
  if name = "" and m.global <> invalid and m.global.hasField("profileName")
    name = asText(m.global.profileName).Trim()
  end if
  if name = "" then name = "T"
  m.orbInitial.text = UCase(Left(name, 1))
end sub

function shownCol() as Integer
  active = tvmNavIndex(m.top.activeId)
  if m.top.hasBarFocus = true and m.top.focusCol >= 0 and m.top.focusCol < m.spec.Count()
    return m.top.focusCol
  end if
  return active
end function

sub paint()
  if m.hl = invalid then return
  barFocus = (m.top.hasBarFocus = true)
  onOrb = (barFocus and m.top.focusCol >= m.spec.Count())
  onTab = (barFocus and not onOrb)
  active = tvmNavIndex(m.top.activeId)
  col = shownCol()
  activeSlot = m.tabSlots[active]
  focusSlot = m.tabSlots[col]

  m.activePill.visible = (col <> active)
  m.activePill.translation = [m.pillX + activeSlot.x, 76]
  m.activePill.width = activeSlot.w
  m.activePill.active = true
  m.hl.width = focusSlot.w
  m.hl.tintColor = "0xFFFFFF2E"
  if col = active then m.hl.tintColor = "0xF5F7FAFF"
  m.hl.scaleRotateCenter = [m.hl.width / 2, 44]
  m.hl.scale = [1.0, 1.0]
  m.hl.focused = onTab
  m.hl.active = (col = active)
  m.hlRing.visible = false
  onBackdropChange()

  i = 0
  while i < m.labels.Count()
    ink = "0xA9B0BCFF"
    if i = col and onTab then ink = "0xFFFFFFFF"
    if i = active then ink = "0x111318FF"
    if m.spec[i].id = "search"
      m.labels[i].blendColor = ink
    else
      m.labels[i].color = ink
    end if
    i = i + 1
  end while

  moveHighlight(m.pillX + focusSlot.x)

  m.orbRing.visible = onOrb
  if onOrb and not tvmReduceMotion()
    m.orbGroup.scale = [tvmPillFocusScale(), tvmPillFocusScale()]
  else
    m.orbGroup.scale = [1.0, 1.0]
  end if
end sub

sub moveHighlight(x as Float)
  y = 76
  if m.hlX = x and m.hlY = y then return
  m.hlY = y
  fromX = m.hlX
  m.hlX = x
  if fromX < 0 or tvmReduceMotion() or m.hlAnim = invalid
    m.hl.translation = [x, y]
    m.hlRing.translation = [x - 16, 60]
    return
  end if
  m.hlAnim.control = "stop"
  current = m.hl.translation
  startX = fromX
  if current <> invalid then startX = current[0]
  m.hlAnim.duration = tvmMotionTab()
  overshoot = (x - startX) * 0.025
  if overshoot > 20 then overshoot = 20
  if overshoot < -20 then overshoot = -20
  m.hlMove.keyValue = [current, [x + overshoot, y], [x, y]]
  m.hlRingMove.keyValue = [[startX - 16, 60], [x - 16, 60]]
  scale = 1.0
  m.hlStretch.keyValue = [[scale, scale], [1.14, scale], [scale, scale]]
  m.hlAnim.control = "start"
end sub

function navThumbWidth(col as Integer) as Integer
  if col >= 0 and col < m.tabSlots.Count() then return m.tabSlots[col].w
  return 160
end function
