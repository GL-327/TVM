' Native 4K (3840x2160) startup sting for TVM. Uses GPU SceneGraph Animations
' (all optional="true", non-repeating) so the render thread stays light.
sub init()
  m.top.focusable = true
  m.root = m.top.findNode("root")
  m.bgArt = m.top.findNode("bgArt")
  m.ringWrap = m.top.findNode("ringWrap")
  m.logoWrap = m.top.findNode("logoWrap")
  m.tagLabel = m.top.findNode("tagLabel")
  m.skipHint = m.top.findNode("skipHint")
  m.bgIn = m.top.findNode("bgIn")
  m.ringIn = m.top.findNode("ringIn")
  m.logoIn = m.top.findNode("logoIn")
  m.tagIn = m.top.findNode("tagIn")
  m.hintIn = m.top.findNode("hintIn")
  m.fadeOut = m.top.findNode("fadeOut")
  m.animTimer = m.top.findNode("animTimer")
  m.holdMaxTimer = m.top.findNode("holdMaxTimer")
  m.fadeTimer = m.top.findNode("fadeTimer")

  m.tagLabel.font = tvmFont("bold", 42)
  m.skipHint.font = tvmFont("regular", 34)

  m.animTimer.observeField("fire", "onAnimDone")
  m.holdMaxTimer.observeField("fire", "beginFadeOut")
  m.fadeTimer.observeField("fire", "finish")

  m.animFinished = false
  m.fading = false
  m.finished = false
end sub

sub start(arg = invalid as Dynamic)
  m.animFinished = false
  m.fading = false
  m.finished = false
  m.root.opacity = 1.0
  m.top.visible = true

  if tvmReduceMotion()
    m.bgArt.opacity = 1.0
    m.ringWrap.opacity = 0.0
    m.logoWrap.scale = [1.0, 1.0]
    m.logoWrap.opacity = 1.0
    m.tagLabel.translation = [0, 1300]
    m.tagLabel.opacity = 0.92
    m.skipHint.opacity = 0.0
    m.animTimer.duration = 0.35
    m.animTimer.control = "start"
    m.holdMaxTimer.control = "start"
    return
  end if

  m.bgIn.control = "start"
  m.ringIn.control = "start"
  m.logoIn.control = "start"
  m.tagIn.control = "start"
  m.hintIn.control = "start"
  m.animTimer.duration = 2.4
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
  m.ringIn.control = "stop"
  m.logoIn.control = "stop"
  m.tagIn.control = "stop"
  m.hintIn.control = "stop"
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
