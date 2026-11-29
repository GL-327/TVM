' Franchise intro drawn over playback loading using procedural geometric shapes:
' - mockingjay: sparks spiral inward, golden ring + spread-wing pin ignite, burst spokes & gold title
' - doom: brushed riveted steel wall, rotating rune rings, lightning arcs, closing armor halves + glowing eyes & metallic title
' Any key skips with a 220 ms fade; Reduce motion / <720p shows a clean 1.5 s static card.
sub init()
  m.top.focusable = true
  m.bg = m.top.findNode("bg")
  m.doomWall = m.top.findNode("doomWall")
  m.glow = m.top.findNode("glow")
  m.centerGroup = m.top.findNode("centerGroup")
  m.spokes = m.top.findNode("spokes")
  m.runeOuter = m.top.findNode("runeOuter")
  m.runeInner = m.top.findNode("runeInner")
  m.ring1 = m.top.findNode("ring1")
  m.ring2 = m.top.findNode("ring2")
  m.ring3 = m.top.findNode("ring3")
  m.bird = m.top.findNode("bird")
  m.maskLeft = m.top.findNode("maskLeft")
  m.maskRight = m.top.findNode("maskRight")
  m.seam = m.top.findNode("seam")
  m.eyes = m.top.findNode("eyes")
  m.embers = m.top.findNode("embers")
  m.flashRect = m.top.findNode("flashRect")
  m.beam = m.top.findNode("beam")
  m.card = m.top.findNode("card")
  m.kickerTitle = m.top.findNode("kickerTitle")
  m.shadowTitle = m.top.findNode("shadowTitle")
  m.mainTitle = m.top.findNode("mainTitle")
  m.rule = m.top.findNode("rule")
  m.diamond = m.top.findNode("diamond")
  m.subTitle = m.top.findNode("subTitle")
  m.topBar = m.top.findNode("topBar")
  m.botBar = m.top.findNode("botBar")
  m.introCover = m.top.findNode("introCover")
  m.skipHint = m.top.findNode("skipHint")
  m.endTimer = m.top.findNode("endTimer")
  m.fadeOut = m.top.findNode("fadeOut")

  m.kickerTitle.font = tvmFont("bold", 48)
  m.mainTitle.font = tvmFont("bold", 156)
  m.shadowTitle.font = tvmFont("bold", 156)
  m.subTitle.font = tvmFont("semibold", 64)
  m.skipHint.font = tvmFontMeta()
  m.endTimer.observeField("fire", "onEnd")
  m.leaving = false
  m.finished = false
  m.skipped = false
end sub

sub onPick()
  pick = m.top.pick
  if pick = invalid or not pick.DoesExist("intro") then return
  def = pick.intro
  isDoom = (def.style = "doom")
  accent = introColor(def.accent)
  glow = introColor(def.glow)

  m.doomWall.visible = isDoom
  m.bird.visible = not isDoom
  m.spokes.visible = not isDoom
  m.maskLeft.visible = isDoom
  m.maskRight.visible = isDoom
  m.runeOuter.visible = isDoom
  m.runeInner.visible = isDoom
  m.seam.visible = isDoom
  m.eyes.visible = isDoom

  if isDoom
    setupDoomTitle(pick.title)
    m.bg.color = "0x040B07FF"
    m.glow.blendColor = introColor(def.glow, "B8")
    m.ring1.blendColor = introColor(def.accent, "AA")
    m.ring2.blendColor = "0x80FFA0FF"
    m.ring3.blendColor = accent
    m.runeOuter.blendColor = "0x72FFA0FF"
    m.runeInner.blendColor = accent
    m.seam.blendColor = "0xB8FFD0FF"
    m.eyes.blendColor = "0x9EFFBAFF"
    m.flashRect.color = "0x9EFFBAFF"
    m.beam.blendColor = "0x9EFFBAFF"
    m.beam.translation = [120, 1340]
    m.rule.visible = false
    m.diamond.visible = false
    cardScale = m.top.findNode("cardScaleInterp")
    if cardScale <> invalid then cardScale.keyValue = [[1.36, 1.36], [1.0, 1.0]]
    liftPos = m.top.findNode("centerLiftPos")
    liftScale = m.top.findNode("centerLiftScale")
    if liftPos <> invalid then liftPos.keyValue = [[1920.0, 1060.0], [1920.0, 730.0]]
    if liftScale <> invalid then liftScale.keyValue = [[1.0, 1.0], [0.68, 0.68]]
  else
    m.bg.color = "0x0A0302FF"
    m.kickerTitle.visible = false
    m.mainTitle.text = "THE HUNGER GAMES"
    m.mainTitle.color = "0xFFF0C2FF"
    m.shadowTitle.text = "THE HUNGER GAMES"
    m.shadowTitle.color = "0x9E4409DD"
    m.subTitle.text = UCase(pick.title)
    m.subTitle.color = "0xF6D99FFF"
    m.rule.visible = true
    m.rule.color = accent
    m.diamond.visible = true
    m.diamond.color = "0xFFF2CCFF"
    m.glow.blendColor = introColor(def.glow, "CC")
    m.ring1.blendColor = "0xFFD88CFF"
    m.ring2.blendColor = glow
    m.ring3.blendColor = accent
    m.spokes.blendColor = "0xFFE3A8FF"
    m.flashRect.color = "0xFFEBC2FF"
    m.beam.blendColor = "0xFFEBC2FF"
    m.beam.translation = [120, 1360]
    liftPos = m.top.findNode("centerLiftPos")
    liftScale = m.top.findNode("centerLiftScale")
    if liftPos <> invalid then liftPos.keyValue = [[1920.0, 1080.0], [1920.0, 780.0]]
    if liftScale <> invalid then liftScale.keyValue = [[1.0, 1.0], [0.76, 0.76]]
  end if

  hold = introHoldMs(m.top.staticCard, def.durationMs)
  m.endTimer.duration = hold / 1000.0
  m.fadeOut.delay = (hold / 1000.0) - 0.45

  if m.top.staticCard
    m.introCover.opacity = 0
    m.topBar.translation = [0, 0]
    m.botBar.translation = [0, 2042]
    m.centerGroup.translation = [1920, 760]
    m.centerGroup.scale = [0.76, 0.76]
    m.glow.opacity = 0.55
    m.glow.scale = [0.95, 0.95]
    if isDoom
      m.maskLeft.opacity = 1
      m.maskRight.opacity = 1
      m.eyes.opacity = 1
      m.runeOuter.opacity = 0.6
    else
      m.ring1.opacity = 1
      m.bird.opacity = 1
      m.rule.opacity = 1
      m.diamond.opacity = 1
    end if
    m.card.opacity = 1
    m.skipHint.opacity = 1
  else
    buildGatherParticles(def, isDoom)
    buildBurstParticles(def, isDoom)
    if isDoom then buildLightningArcs()
    anims = ["coverFade", "barsIn", "glowIn", "centerLift", "shockWave", "beamGo", "cardIn", "hintIn"]
    if isDoom
      anims.Append(["doomMaskClose", "doomRunesGo", "doomEyesGo"])
    else
      anims.Append(["ringReveal", "spokesGo", "ruleIn"])
    end if
    for each name in anims
      node = m.top.findNode(name)
      if node <> invalid then node.control = "start"
    end for
  end if
  m.fadeOut.control = "start"
  m.endTimer.control = "start"
end sub

sub setupDoomTitle(rawTitle as String)
  clean = UCase(rawTitle.Trim())
  colon = Instr(1, clean, ": ")
  if colon > 0
    kicker = Left(clean, colon - 1)
    main = Mid(clean, colon + 2)
  else
    kicker = ""
    main = clean
  end if
  m.kickerTitle.visible = (kicker <> "")
  m.kickerTitle.text = kicker
  m.mainTitle.text = main
  m.mainTitle.color = "0xE8F5ECFF"
  m.shadowTitle.text = main
  m.shadowTitle.color = "0x030806EE"
  m.subTitle.text = ""
end sub

' Sparks (Mockingjay) or mystic motes (Doom) gathering inward toward center ring before burst.
sub buildGatherParticles(def as Object, isDoom as Boolean)
  i = 0
  while i < 16
    p = CreateObject("roSGNode", "Poster")
    p.id = "gspark" + i.toStr()
    p.uri = "pkg:/images/intro/ember.png"
    sz = 30 + ((i * 5) mod 3) * 10
    p.width = sz : p.height = sz
    if isDoom
      p.blendColor = "0x80FFA4FF"
    else if (i mod 2) = 0
      p.blendColor = introColor(def.accent)
    else
      p.blendColor = introColor(def.glow)
    end if
    ang = (i * 0.3927)
    r0 = 960 + ((i * 137) mod 480)
    r1 = 360 + ((i * 83) mod 140)
    x0 = 1920 + Int(Cos(ang) * r0)
    y0 = 1080 + Int(Sin(ang) * r0 * 0.62)
    x1 = 1920 + Int(Cos(ang + 0.45) * r1)
    y1 = 1080 + Int(Sin(ang + 0.45) * r1)
    p.translation = [x0, y0]
    p.opacity = 0
    m.embers.appendChild(p)

    anim = CreateObject("roSGNode", "Animation")
    anim.delay = 0.25 + ((i mod 6) * 0.14)
    anim.duration = 0.95 + ((i mod 3) * 0.18)
    anim.easeFunction = "inOutCubic"
    move = CreateObject("roSGNode", "Vector2DFieldInterpolator")
    move.key = [0.0, 1.0]
    move.keyValue = [[x0, y0], [x1, y1]]
    move.fieldToInterp = p.id + ".translation"
    anim.appendChild(move)
    fade = CreateObject("roSGNode", "FloatFieldInterpolator")
    fade.key = [0.0, 0.25, 0.82, 1.0]
    fade.keyValue = [0.0, 0.95, 0.85, 0.0]
    fade.fieldToInterp = p.id + ".opacity"
    anim.appendChild(fade)
    m.top.appendChild(anim)
    anim.control = "start"
    i = i + 1
  end while
end sub

' Outward burst embers / sparks exploding from the pin or armor slam.
sub buildBurstParticles(def as Object, isDoom as Boolean)
  i = 0
  while i < 12
    p = CreateObject("roSGNode", "Poster")
    p.id = "bspark" + i.toStr()
    p.uri = "pkg:/images/intro/ember.png"
    sz = 34 + ((i * 7) mod 4) * 10
    p.width = sz : p.height = sz
    if isDoom
      p.blendColor = "0x9EFFBAFF"
    else if (i mod 2) = 0
      p.blendColor = introColor(def.accent)
    else
      p.blendColor = introColor(def.glow)
    end if
    ang = (i * 0.5236) + 0.18
    x0 = 1920 + Int(Cos(ang) * 420)
    y0 = 1040 + Int(Sin(ang) * 420)
    dist = 520 + ((i * 193) mod 460)
    x1 = 1920 + Int(Cos(ang) * (420 + dist))
    y1 = 1040 + Int(Sin(ang) * (420 + dist)) - 140
    p.translation = [x0, y0]
    p.opacity = 0
    m.embers.appendChild(p)

    anim = CreateObject("roSGNode", "Animation")
    anim.delay = 2.0 + ((i mod 3) * 0.05)
    anim.duration = 1.05 + ((i mod 4) * 0.15)
    anim.easeFunction = "outCubic"
    move = CreateObject("roSGNode", "Vector2DFieldInterpolator")
    move.key = [0.0, 1.0]
    move.keyValue = [[x0, y0], [x1, y1]]
    move.fieldToInterp = p.id + ".translation"
    anim.appendChild(move)
    fade = CreateObject("roSGNode", "FloatFieldInterpolator")
    fade.key = [0.0, 0.12, 1.0]
    fade.keyValue = [0.0, 0.95, 0.0]
    fade.fieldToInterp = p.id + ".opacity"
    anim.appendChild(fade)
    m.top.appendChild(anim)
    anim.control = "start"
    i = i + 1
  end while
end sub

' Radial crackling green mystic arcs around the mask before and during impact.
sub buildLightningArcs()
  specs = [
    { x: 1120, y: 780, rot: -0.35, delay: 0.65, dur: 0.42 }
    { x: 2240, y: 760, rot: 2.75, delay: 0.95, dur: 0.42 }
    { x: 1180, y: 1160, rot: 0.42, delay: 1.28, dur: 0.42 }
    { x: 2220, y: 1140, rot: -2.65, delay: 1.55, dur: 0.42 }
    { x: 1080, y: 860, rot: -0.2, delay: 2.0, dur: 0.55 }
    { x: 2280, y: 860, rot: 2.95, delay: 2.02, dur: 0.55 }
  ]
  for i = 0 to specs.Count() - 1
    sp = specs[i]
    a = CreateObject("roSGNode", "Poster")
    a.id = "darc" + i.toStr()
    a.uri = "pkg:/images/intro/arc.png"
    a.width = 480 : a.height = 160
    a.scaleRotateCenter = [240, 80]
    a.rotation = sp.rot
    a.translation = [sp.x, sp.y]
    a.opacity = 0
    m.embers.appendChild(a)
    anim = CreateObject("roSGNode", "Animation")
    anim.delay = sp.delay
    anim.duration = sp.dur
    fade = CreateObject("roSGNode", "FloatFieldInterpolator")
    fade.key = [0.0, 0.18, 0.45, 0.72, 1.0]
    fade.keyValue = [0.0, 0.95, 0.25, 0.85, 0.0]
    fade.fieldToInterp = a.id + ".opacity"
    anim.appendChild(fade)
    m.top.appendChild(anim)
    anim.control = "start"
  end for
end sub

sub onEnd()
  if m.finished then return
  m.finished = true
  m.top.action = { type: "done", skipped: m.skipped }
end sub

' Any key skips: a quick fade, then the same done action.
function onKeyEvent(key as String, press as Boolean) as Boolean
  tvmKeySound(key, press)
  if not press then return true
  if m.leaving or m.finished then return true
  m.leaving = true
  m.skipped = true
  m.endTimer.control = "stop"
  m.fadeOut.control = "stop"
  m.fadeOut.delay = 0
  m.fadeOut.duration = 0.22
  m.fadeOut.control = "start"
  m.endTimer.duration = 0.22
  m.endTimer.control = "start"
  return true
end function
