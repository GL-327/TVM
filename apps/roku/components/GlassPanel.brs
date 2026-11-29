' Shared rounded glass, including its fill. Every layer uses the same SDF
' silhouette and 9-patch guides. No Rectangle.cornerRadius dependency.
sub init()
  m.shadow = m.top.findNode("shadow")
  m.glow = m.top.findNode("glow")
  m.tint = m.top.findNode("tint")
  m.blurMask = m.top.findNode("blurMask")
  m.blurArt = m.top.findNode("blurArt")
  m.bodyGradient = m.top.findNode("bodyGradient")
  m.rim = m.top.findNode("rim")
  m.sheen = m.top.findNode("sheen")
  if m.global <> invalid
    if m.global.hasField("reduceTransparency") then m.global.observeField("reduceTransparency", "paint")
  end if
  layout()
end sub

sub layout()
  if m.tint = invalid then return
  w = m.top.width
  h = m.top.height
  shape = m.top.shape
  if shape <> "pill" and shape <> "card" and shape <> "tab" and shape <> "chip" then shape = "panel"
  m.shape = shape
  prefix = "pkg:/images/glass/" + shape
  m.tint.uri = prefix + "-fill.9.png"
  m.bodyGradient.uri = prefix + "-body.9.png"
  m.sheen.uri = prefix + "-gloss.9.png"
  m.shadow.uri = prefix + "-shadow.9.png"
  ' Focus is a thin ring hugging the shape, as on Windows. The old 48 px halo made the focus look bigger than the button.
  m.glow.uri = "pkg:/images/glass/focus-ring.9.png"
  ringOut = 16
  if shape = "pill"
    m.glow.uri = "pkg:/images/glass/pill-ring.9.png"
    ringOut = 10
  end if
  for each layer in [m.tint, m.bodyGradient, m.sheen, m.rim]
    layer.width = w
    layer.height = h
  end for
  m.blurMask.translation = [12, 12]
  m.blurMask.maskSize = [w - 24, h - 24]
  m.blurArt.width = w - 24 : m.blurArt.height = h - 24
  m.blurArt.opacity = 0.22
  m.blurArt.uri = m.top.backdropUri
  m.shadow.translation = [-72, -72]
  m.shadow.width = w + 144
  m.shadow.height = h + 144
  m.glow.translation = [-ringOut, -ringOut]
  m.glow.width = w + ringOut * 2
  m.glow.height = h + ringOut * 2
  paint()
end sub

sub paint()
  if m.tint = invalid then return
  reduceT = tvmReduceTransparency()
  tint = tvmGlassTint()
  if m.top.focused then tint = tvmGlassTintFocused()
  if m.top.active then tint = "0xFFFFFF40"
  if m.top.tintColor <> "" then tint = m.top.tintColor
  if m.top.accent then tint = m.top.accentColor
  if tvmReduceTransparency() then tint = Left(tint, 8) + "FF"
  m.tint.blendColor = tint
  m.blurMask.visible = m.top.backdropUri <> "" and not reduceT
  m.tint.opacity = 1.0
  if m.blurMask.visible then m.tint.opacity = 0.78
  m.rim.uri = "pkg:/images/glass/" + m.shape + ".9.png"
  m.rim.blendColor = "0xF2F9FFFF"
  if m.top.focused
    m.rim.uri = "pkg:/images/glass/" + m.shape + "-focus.9.png"
    m.rim.blendColor = "0xE6F4FFFF"
  end if
  if m.shape = "pill" and m.top.accent
    m.rim.uri = "pkg:/images/glass/pill-accent.9.png"
    m.rim.blendColor = "0xFFFFFFFF"
  else if m.shape = "pill" and (m.top.selected or m.top.active)
    m.rim.uri = "pkg:/images/glass/pill-thumb.9.png"
  end if
  if m.top.selected then m.rim.blendColor = "0xFFFFFFFF"
  m.rim.opacity = tvmGlassRimOpacity()
  if not reduceT
    if m.top.accent
      m.rim.opacity = 0.26
    else if m.top.focused
      m.rim.opacity = 0.36
    else if (m.shape = "pill" or m.shape = "tab") and not m.top.selected and not m.top.active
      m.rim.opacity = 0.30
    end if
  end if
  m.glow.visible = m.top.focused
  if m.top.focused
    m.glow.opacity = 1.0
    m.glow.blendColor = tvmFocus()
  end if
  m.shadow.opacity = 0.55
  if m.top.active and not m.top.focused then m.shadow.opacity = 0.30
  if m.top.focused then m.shadow.opacity = 0.78
  m.bodyGradient.visible = not reduceT
  m.bodyGradient.opacity = 0.55
  if m.top.focused then m.bodyGradient.opacity = 0.85
  m.sheen.visible = not reduceT
  m.sheen.opacity = 0.45
  if m.top.focused then m.sheen.opacity = 0.75
end sub
