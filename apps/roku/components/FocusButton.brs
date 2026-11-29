sub init()
  m.top.focusable = true
  m.ring = m.top.findNode("ring")
  m.bg = m.top.findNode("bg")
  m.glyph = m.top.findNode("glyph")
  m.text = m.top.findNode("text")
  m.sub = m.top.findNode("sub")
  m.pill = m.top.findNode("pill")
  m.pillGlass = m.top.findNode("pillGlass")
  m.pillGlyph = m.top.findNode("pillGlyph")
  m.pillText = m.top.findNode("pillText")
  m.pillAnim = m.top.findNode("pillAnim")
  m.pillScale = m.top.findNode("pillScale")
  m.pillLift = m.top.findNode("pillLift")
  m.pillTarget = invalid
  m.pillLiftTarget = invalid
  if m.pillAnim <> invalid then m.pillAnim.observeField("state", "onPillAnimState")
  m.pressTimer = invalid
  m.text.font = tvmFont("bold", 42)
  m.sub.font = tvmFont("regular", 32)
  layout()
end sub

sub layout()
  if m.ring = invalid then return
  variant = m.top.variant
  if variant = invalid or variant = "" then variant = "glass"

  m.bg.visible = true
  m.ring.visible = true
  m.bg.shape = "card"
  m.text.horizAlign = "left"
  m.text.visible = true
  m.glyph.visible = false
  m.pill.visible = false

  if variant = "glassPill"
    layoutGlassPill()
    return
  end if

  if variant = "primary"
    setBox(496, 160, 480, 144)
    m.bg.shape = "tab"
    m.bg.tintColor = "0x2F6BFFFF"
    m.text.color = tvmText()
    m.text.translation = [48, 44]
    m.sub.visible = false
  else if variant = "pill"
    setBox(496, 160, 480, 144)
    m.bg.shape = "pill"
    m.bg.tintColor = tvmGlassTint()
    m.text.color = tvmText()
    m.text.horizAlign = "center"
    m.text.width = 480
    m.text.translation = [8, 44]
    m.sub.visible = false
  else if variant = "watchnow"
    setBox(428, 88, 428, 88)
    m.bg.visible = false
    m.ring.visible = false
    m.text.color = tvmFocus()
    m.text.font = tvmFont("bold", 40)
    m.text.translation = [0, 16]
    m.sub.visible = false
  else if variant = "chromelink"
    setBox(280, 80, 264, 64)
    m.bg.tintColor = "0x00000000"
    m.bg.shape = "card"
    m.text.color = "0xB3B3B3FF"
    m.text.font = tvmFont("bold", 44)
    m.text.translation = [24, 12]
    m.sub.visible = false
  else if variant = "row"
    setBox(3456, 192, 3440, 176)
    m.text.font = tvmFont("semibold", tvmTypeSize(tvmTypeSecondary()))
    m.sub.font = tvmFontMeta()
    m.bg.tintColor = tvmSurface()
    m.text.color = tvmText()
    m.text.translation = [56, 36]
    m.sub.visible = true
    m.sub.translation = [56, 104]
    m.sub.width = 3300
  else if variant = "season"
    setBox(3456, 144, 3440, 128)
    m.bg.tintColor = tvmSurface()
    m.text.color = tvmText()
    m.text.translation = [56, 36]
    m.sub.visible = false
  else if variant = "key"
    setBox(176, 128, 160, 112)
    m.bg.shape = "tab"
    m.bg.tintColor = tvmSurface()
    m.text.color = tvmText()
    m.text.horizAlign = "center"
    m.text.width = 160
    m.text.translation = [8, 32]
    m.sub.visible = false
  else if variant = "keywide"
    setBox(400, 128, 384, 112)
    m.bg.shape = "tab"
    m.bg.tintColor = tvmSurface()
    m.text.color = tvmText()
    m.text.horizAlign = "center"
    m.text.width = 384
    m.text.translation = [8, 32]
    m.sub.visible = false
  else if variant = "icon"
    setBox(160, 160, 144, 144)
    m.bg.tintColor = "0x00000000"
    m.bg.visible = false
    m.glyph.visible = true
    m.glyph.width = 112
    m.glyph.height = 112
    m.glyph.translation = [24, 24]
    m.text.visible = false
    m.sub.visible = false
  else if variant = "transport"
    setBox(144, 144, 128, 128)
    m.bg.visible = false
    m.bg.tintColor = "0x00000000"
    m.bg.shape = "tab"
    m.glyph.visible = true
    m.glyph.width = 88
    m.glyph.height = 88
    m.glyph.translation = [28, 28]
    m.text.visible = false
    m.sub.visible = false
  else if variant = "transportPlay"
    setBox(160, 160, 144, 144)
    m.bg.visible = false
    m.bg.tintColor = "0x00000000"
    m.bg.shape = "tab"
    m.glyph.visible = true
    m.glyph.width = 96
    m.glyph.height = 96
    m.glyph.translation = [32, 32]
    m.text.visible = false
    m.sub.visible = false
  else if variant = "ribbon"
    ' 160 unit tile (80 px at 1080p), 96 unit glyph (drawn from the 128 px art), 44 unit label.
    setBox(272, 224, 160, 160)
    m.bg.tintColor = "0x2A2A2AFF"
    m.bg.shape = "card"
    m.bg.translation = [56, 4]
    m.ring.width = 184
    m.ring.height = 184
    m.ring.translation = [44, -8]
    m.glyph.visible = true
    m.glyph.width = 96
    m.glyph.height = 96
    m.glyph.translation = [88, 36]
    m.text.color = tvmText()
    m.text.horizAlign = "center"
    m.text.width = 272
    m.text.translation = [0, 172]
    m.text.font = tvmFont("semibold", 44)
    m.sub.visible = false
  else
    setBox(496, 160, 480, 144)
    m.bg.tintColor = tvmSurfaceHover()
    m.text.color = tvmText()
    m.text.translation = [48, 44]
    m.sub.visible = false
  end if

  onIcon()
  onFocusStyle()
end sub

sub setBox(outerW as Integer, outerH as Integer, innerW as Integer, innerH as Integer)
  m.top.width = outerW
  m.top.height = outerH
  m.ring.width = outerW
  m.ring.height = outerH
  m.ring.translation = [0, 0]
  m.bg.width = innerW
  m.bg.height = innerH
  m.bg.translation = [(outerW - innerW) / 2, (outerH - innerH) / 2]
  m.top.scaleRotateCenter = [outerW / 2, outerH / 2]
end sub

sub onLabel()
  if m.text = invalid then return
  m.text.text = m.top.label
  if m.top.variant = "glassPill"
    m.pillText.text = m.top.label
    if m.top.pillWidth <= 0 then layoutGlassPill()
  end if
end sub

sub onDetail()
  if m.sub = invalid then return
  m.sub.text = m.top.detail
end sub

sub onIcon()
  if m.glyph = invalid then return
  uri = m.top.iconUri
  if uri <> invalid and uri <> ""
    m.glyph.uri = uri
    variant = m.top.variant
    if variant = "glassPill" then paintGlassPill()
    if variant = "ribbon" or variant = "icon" or variant = "transport" or variant = "transportPlay"
      m.glyph.visible = true
    end if
  end if
end sub

sub onFocusStyle()
  if m.ring = invalid then return
  focused = m.top.hasFocusStyle = true
  variant = m.top.variant
  if variant = invalid then variant = "glass"
  scale = tvmFocusScale()
  m.bg.focused = focused

  if variant = "glassPill"
    paintGlassPill()
    return
  end if
  if variant = "row" or variant = "season" or variant = "primary" or variant = "pill" or variant = "key" or variant = "keywide" or variant = "transport" or variant = "transportPlay" then m.ring.visible = false

  if variant = "watchnow"
    m.top.scale = [1.0, 1.0]
    if focused
      m.text.color = tvmFocus()
    else
      m.text.color = tvmText()
    end if
    return
  end if

  if variant = "chromelink"
    m.top.scale = [1.0, 1.0]
    if focused
      m.ring.blendColor = tvmFocus()
      m.bg.tintColor = "0xFFFFFF1F"
      m.text.color = tvmText()
    else if m.top.active = true
      m.ring.blendColor = "0x00000000"
      m.bg.tintColor = "0x00000000"
      m.text.color = tvmText()
    else
      m.ring.blendColor = "0x00000000"
      m.bg.tintColor = "0x00000000"
      m.text.color = "0xB3B3B3FF"
    end if
    return
  end if

  if variant = "ribbon"
    m.top.scale = [1.0, 1.0]
    showLabel = focused or m.top.active = true
    m.text.visible = showLabel
    if focused
      m.ring.blendColor = tvmFocus()
      m.bg.tintColor = "0xF5F7FAFF"
      m.glyph.blendColor = "0x111318FF"
      m.text.color = tvmFocus()
    else
      m.ring.blendColor = "0x00000000"
      m.bg.tintColor = "0x2A2A2AFF"
      m.glyph.blendColor = "0xF5F5F5FF"
      m.text.color = tvmText()
    end if
    return
  end if

  if focused
    m.ring.blendColor = tvmFocus()
    m.top.scale = [scale, scale]
  else
    m.ring.blendColor = "0x00000000"
    m.top.scale = [1.0, 1.0]
  end if

  if variant = "primary"
    m.bg.visible = true
    if focused
      m.bg.tintColor = "0x427BFFFF"
    else
      m.bg.tintColor = "0x2F6BFFFF"
    end if
  else if variant = "row" or variant = "season"
    m.bg.visible = true
    if focused
      m.bg.tintColor = tvmSurfaceHover()
    else
      m.bg.tintColor = tvmSurface()
    end if
  else if variant = "pill" or variant = "key" or variant = "keywide"
    m.bg.visible = true
    if focused
      m.bg.tintColor = "0x2E3444FF"
    else
      m.bg.tintColor = "0x12141AD8"
    end if
  else if variant = "transport" or variant = "transportPlay"
    m.bg.visible = focused
    if focused
      m.bg.tintColor = "0xFFFFFF26"
    else
      m.bg.tintColor = "0x00000000"
    end if
  end if
end sub

' ---------------------------------------------------------------------------
' glassPill: tint + pre-rendered rim/specular PNGs, Inter label. States:
'   rest      18% white tint, rim, specular sheen
'   focused   brighter tint, focus ring, scale 1.06 and a 6 px lift (150 ms)
'   pressed   scale 0.98 for 80 ms, darker tint (set pressed = true)
'   disabled  40% opacity plus a "Not available" line under the pill
'   accent    solid light fill with ink text (the primary Play pill)
' Reduce Motion keeps the ring and tint but drops scale, lift and animation.
' ---------------------------------------------------------------------------
' The width of the label in canvas units, measured with the font it is drawn in.
function pillLabelWidth(size as Integer) as Integer
  if m.measure = invalid then m.measure = CreateObject("roSGNode", "Label")
  m.measure.font = tvmFont("semibold", size)
  m.measure.text = m.top.label
  rect = m.measure.boundingRect()
  w = 0
  if rect <> invalid then w = Int(rect.width)
  if w <= 0 then w = Int(Len(m.top.label) * size * 0.56)
  return w
end function

' Sofa-legible floors: 48 units (24 px at 1080p) on buttons, 40 on quiet text links.
function pillFontSize() as Integer
  size = m.top.fontSize
  floorSize = 48
  if m.top.quiet = true then floorSize = 40
  if size < floorSize then size = floorSize
  return size
end function

function pillBoxHeight() as Integer
  h = m.top.pillHeight
  if h <= 0 then h = 112
  if m.top.quiet <> true and h < 96 then h = 96
  return h
end function

function glassPillWidth() as Integer
  size = pillFontSize()
  if m.top.pillWidth > 0
    need = pillLabelWidth(size) + 64
    if m.top.iconUri <> invalid and m.top.iconUri <> "" then need = need + 96
    if need > m.top.pillWidth then return need
    return m.top.pillWidth
  end if
  ' Windows: 22 px of padding either side of a bare label; 29 px either side of a glyph, 9 px glyph, 11 px gap.
  textW = pillLabelWidth(size)
  if m.top.iconUri <> invalid and m.top.iconUri <> "" then return textW + 220
  w = textW + 120
  if w < 240 then w = 240
  return w
end function

sub layoutGlassPill()
  w = glassPillWidth()
  h = pillBoxHeight()
  shape = m.top.pillShape
  if shape <> "pill" and shape <> "tab" then shape = "tab"
  m.bg.visible = false
  m.ring.visible = false
  m.text.visible = false
  m.sub.visible = false
  m.glyph.visible = false
  m.top.width = w
  m.top.height = h
  m.top.scaleRotateCenter = [w / 2, h / 2]
  m.pill.visible = true
  m.pill.scaleRotateCenter = [w / 2, h / 2]
  m.pillGlass.shape = shape
  m.pillGlass.width = w
  m.pillGlass.height = h
  size = pillFontSize()
  glyphBox = Int(size * 1.4)
  m.pillGlyph.width = glyphBox
  m.pillGlyph.height = glyphBox
  m.pillText.font = tvmFont("semibold", size)
  m.pillText.width = w
  m.pillText.height = h
  m.pillText.translation = [0, 0]
  m.pillText.text = m.top.label
  m.sub.font = tvmFontMeta()
  m.sub.translation = [0, h + 10]
  m.sub.width = w
  m.sub.horizAlign = "center"
  paintGlassPill()
end sub

sub paintGlassPill()
  if m.pill = invalid then return
  if m.top.variant <> "glassPill" then return
  focused = m.top.hasFocusStyle = true
  pressed = m.top.pressed = true
  disabled = m.top.disabled = true
  accent = m.top.accent = true
  w = glassPillWidth()
  h = pillBoxHeight()

  m.pillGlass.focused = focused
  m.pillGlass.active = m.top.active
  m.pillGlass.selected = m.top.active and not focused
  m.pillGlass.tintColor = ""
  if m.top.plateTint <> "" and not focused then m.pillGlass.tintColor = m.top.plateTint
  if m.top.active = true and not accent then m.pillGlass.tintColor = "0xF5F7FAFF"
  if pressed then m.pillGlass.tintColor = tvmGlassTintPressed()
  m.pillText.color = tvmText()
  m.pillGlass.accent = accent
  ' The standard blue brightens on focus; an event colour (the gold saga button) keeps its colour and gets the ring.
  if accent and focused and UCase(m.top.accentColor) = "0X2F6BFFF2"
    m.pillGlass.accentColor = "0x427BFFFF"
  else
    m.pillGlass.accentColor = m.top.accentColor
  end if
  if accent
    m.pillText.color = "0xFFFFFFFF"
  else if focused and not pressed
    m.pillGlass.tintColor = "0xF5F7FAFF"
    m.pillText.color = "0x111318FF"
  else if m.top.active = true
    m.pillText.color = "0x111318FF"
  end if
  if m.top.quiet = true and not focused and not accent and not m.top.active
    m.pillGlass.visible = false
    if m.top.linkColor <> ""
      m.pillText.color = m.top.linkColor
    else
      m.pillText.color = tvmMuted()
    end if
  else
    ' Standalone secondary buttons show resting dark glass; quiet capsule tabs show plain text until focused/active.
    m.pillGlass.visible = (m.top.quiet <> true) or focused or pressed or accent or (m.top.active = true)
  end if
  m.pill.opacity = 1.0
  if disabled then m.pill.opacity = 0.4
  uri = m.top.iconUri
  m.pillGlyph.visible = (uri <> "")
  if uri <> "" then m.pillGlyph.uri = uri
  m.pillGlyph.blendColor = m.pillText.color
  if uri <> ""
    size = pillFontSize()
    glyphBox = Int(size * 1.4)
    k = glyphBox / 44.0
    textW = pillLabelWidth(size)
    ' The triangle is 20 units wide inside its 44 unit glyphBox, starting 12 units in (scaled by k).
    gap = Int(22 * k)
    startX = Int((w - (20 * k + gap + textW)) / 2)
    m.pillGlyph.translation = [startX - Int(12 * k), Int((h - glyphBox) / 2)]
    m.pillText.horizAlign = "left"
    m.pillText.width = w - startX - Int(20 * k) - gap
    m.pillText.translation = [startX + Int(20 * k) + gap, 0]
  else
    m.pillText.horizAlign = "center"
    m.pillText.width = w
    m.pillText.translation = [0, 0]
  end if

  showDisabledHint = disabled and not (m.top.hideDisabledHint = true)
  m.sub.visible = showDisabledHint
  if showDisabledHint
    m.sub.text = "Not available"
    m.sub.color = tvmFaint()
  end if

  toScale = [1.0, 1.0]
  toLift = [0.0, 0.0]
  if pressed
    toScale = [tvmPressScale(), tvmPressScale()]
  else if focused
    toScale = [tvmPillFocusScale(), tvmPillFocusScale()]
  end if
  if tvmReduceMotion()
    toScale = [1.0, 1.0]
    toLift = [0.0, 0.0]
  end if
  animatePill(toScale, toLift)
end sub

' Compares against the size last asked for, not the pill's current size: two style changes in one key press
' (off then on again at the end of a list) used to start a shrink and then skip the grow, leaving the focused
' button flat. A button that is hidden, or whose animation stops early, is put straight at its target size.
sub animatePill(toScale as Object, toLift as Object)
  if m.pillTarget <> invalid and m.pillLiftTarget <> invalid
    if Abs(m.pillTarget[0] - toScale[0]) < 0.002 and Abs(m.pillLiftTarget[1] - toLift[1]) < 0.5 then return
  end if
  m.pillTarget = toScale
  m.pillLiftTarget = toLift
  fromScale = m.pill.scale
  fromLift = m.pill.translation
  if fromScale = invalid then fromScale = [1.0, 1.0]
  if fromLift = invalid then fromLift = [0.0, 0.0]
  if tvmReduceMotion() or m.pillAnim = invalid or not pillOnScreen() or (Abs(fromScale[0] - toScale[0]) < 0.002 and Abs(fromLift[1] - toLift[1]) < 0.5)
    snapPill()
    return
  end if
  m.pillAnim.control = "stop"
  m.pillAnim.duration = tvmMotionFocus()
  if m.top.pressed = true then m.pillAnim.duration = tvmMotionPress()
  m.pillScale.keyValue = [fromScale, toScale]
  m.pillLift.keyValue = [fromLift, toLift]
  m.pillAnim.control = "start"
end sub

sub snapPill()
  if m.pillAnim <> invalid then m.pillAnim.control = "stop"
  if m.pillTarget <> invalid then m.pill.scale = m.pillTarget
  if m.pillLiftTarget <> invalid then m.pill.translation = m.pillLiftTarget
end sub

function pillOnScreen() as Boolean
  node = m.top
  while node <> invalid
    if node.visible = false then return false
    node = node.getParent()
  end while
  return true
end function

sub onPillAnimState()
  if m.pillAnim.state = "stopped" and m.pillTarget <> invalid
    m.pill.scale = m.pillTarget
    m.pill.translation = m.pillLiftTarget
  end if
end sub

sub onSettle()
  if m.pill = invalid or m.top.variant <> "glassPill" then return
  m.pillTarget = invalid
  m.pillLiftTarget = invalid
  paintGlassPill()
  snapPill()
end sub

' Setting pressed = true plays the 80 ms press (scale 0.98), then releases.
sub onPressed()
  if m.pill = invalid then return
  if m.top.variant <> "glassPill" then return
  paintGlassPill()
  if m.top.pressed = true
    if m.pressTimer = invalid
      m.pressTimer = CreateObject("roSGNode", "Timer")
      m.pressTimer.repeat = false
      m.pressTimer.observeField("fire", "onPressDone")
      ' A Timer that is not in the tree can stay silent on a real TV, which left the button stuck in its pressed look.
      m.top.appendChild(m.pressTimer)
    end if
    m.pressTimer.duration = tvmMotionPress()
    m.pressTimer.control = "stop"
    m.pressTimer.control = "start"
  end if
end sub

sub onPressDone()
  m.top.pressed = false
end sub
