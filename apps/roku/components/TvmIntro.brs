' Native 4K (3840x2160) LogoReveal shooting-star startup animation matching
' Windows native/src/ui/logo_reveal.cpp & logo_geometry.h.
' Uses GPU SceneGraph Animations (all optional="true", non-repeating).
sub init()
  m.top.focusable = true
  m.root = m.top.findNode("root")
  m.bgArt = m.top.findNode("bgArt")
  m.trailLower1 = m.top.findNode("trailLower1")
  m.trailLower2 = m.top.findNode("trailLower2")
  m.trailLower3 = m.top.findNode("trailLower3")
  m.trailLower4 = m.top.findNode("trailLower4")
  m.trailRight1 = m.top.findNode("trailRight1")
  m.trailRight2 = m.top.findNode("trailRight2")
  m.trailUpper1 = m.top.findNode("trailUpper1")
  m.trailUpper2 = m.top.findNode("trailUpper2")
  m.cometWrap = m.top.findNode("cometWrap")
  m.tWrap = m.top.findNode("tWrap")
  m.vWrap = m.top.findNode("vWrap")
  m.mWrap = m.top.findNode("mWrap")
  m.outlineT = m.top.findNode("outlineT")
  m.outlineV = m.top.findNode("outlineV")
  m.outlineM = m.top.findNode("outlineM")
  m.letterT = m.top.findNode("letterT")
  m.letterV = m.top.findNode("letterV")
  m.letterM = m.top.findNode("letterM")
  m.flareWrap = m.top.findNode("flareWrap")
  m.starWrap = m.top.findNode("starWrap")

  m.bgIn = m.top.findNode("bgIn")
  m.letterTIn = m.top.findNode("letterTIn")
  m.letterVIn = m.top.findNode("letterVIn")
  m.letterMIn = m.top.findNode("letterMIn")
  m.cometIn = m.top.findNode("cometIn")
  m.starIn = m.top.findNode("starIn")
  m.upperIn = m.top.findNode("upperIn")
  m.fadeOut = m.top.findNode("fadeOut")
  m.animTimer = m.top.findNode("animTimer")
  m.holdMaxTimer = m.top.findNode("holdMaxTimer")
  m.fadeTimer = m.top.findNode("fadeTimer")

  m.animTimer.observeField("fire", "onAnimDone")
  m.holdMaxTimer.observeField("fire", "beginFadeOut")
  m.fadeTimer.observeField("fire", "finish")

  m.animFinished = false
  m.fading = false
  m.finished = false
end sub

sub start(arg = invalid as Dynamic)
  if arg <> invalid then m.animFinished = false
  m.animFinished = false
  m.fading = false
  m.finished = false
  m.root.opacity = 1.0
  m.top.visible = true

  if tvmReduceMotion()
    m.bgArt.opacity = 1.0
    m.trailLower1.opacity = 1.0
    m.trailLower2.opacity = 1.0
    m.trailLower3.opacity = 1.0
    m.trailLower4.opacity = 1.0
    m.trailRight1.opacity = 1.0
    m.trailRight2.opacity = 1.0
    m.trailUpper1.opacity = 1.0
    m.trailUpper2.opacity = 1.0
    m.cometWrap.opacity = 0.0
    m.tWrap.translation = [0, 0]
    m.vWrap.translation = [0, 0]
    m.mWrap.translation = [0, 0]
    m.outlineT.opacity = 0.0
    m.outlineV.opacity = 0.0
    m.outlineM.opacity = 0.0
    m.letterT.opacity = 1.0
    m.letterV.opacity = 1.0
    m.letterM.opacity = 1.0
    m.flareWrap.opacity = 0.0
    m.starWrap.scale = [1.0, 1.0]
    m.starWrap.opacity = 1.0
    m.animTimer.duration = 0.35
    m.animTimer.control = "start"
    m.holdMaxTimer.control = "start"
    return
  end if

  m.bgIn.control = "start"
  m.letterTIn.control = "start"
  m.letterVIn.control = "start"
  m.letterMIn.control = "start"
  m.cometIn.control = "start"
  m.starIn.control = "start"
  m.upperIn.control = "start"
  m.animTimer.duration = 3.5
  m.animTimer.control = "start"
  m.holdMaxTimer.control = "start"
end sub

sub onAnimDone()
  m.animFinished = true
  if m.top.ready then beginFadeOut()
end sub

sub onReadyChange()
  if m.top.ready and m.animFinished then beginFadeOut()
end sub

sub beginFadeOut()
  if m.fading or m.finished then return
  m.fading = true
  m.animTimer.control = "stop"
  m.holdMaxTimer.control = "stop"
  if tvmReduceMotion()
    finish()
    return
  end if
  m.fadeOut.control = "start"
  m.fadeTimer.control = "start"
end sub

sub finish()
  if m.finished then return
  m.finished = true
  m.animTimer.control = "stop"
  m.holdMaxTimer.control = "stop"
  m.fadeTimer.control = "stop"
  m.bgIn.control = "stop"
  m.letterTIn.control = "stop"
  m.letterVIn.control = "stop"
  m.letterMIn.control = "stop"
  m.cometIn.control = "stop"
  m.starIn.control = "stop"
  m.upperIn.control = "stop"
  m.fadeOut.control = "stop"
  m.top.visible = false
  m.top.done = true
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
  if not press then return true
  if key = "OK" or key = "back" or key = "play"
    beginFadeOut()
    return true
  end if
  return true
end function
