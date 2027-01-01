' Focus dance — Video vs overlay (do not give the Video node SceneGraph focus)
'
' Firmware will try to focus Video on play / buffer / seek. If that sticks,
' onKeyEvent never reaches this Group and recap / progress / next cannot be
' selected. SceneGraph focus therefore lives on PlayerScreen only.
'
' Rules:
' 1. video.enableUI = false and video.focusable = false.
' 2. Overlay buttons stay focusable = false. Selection is software
'    (zone + col + hasFocusStyle), never child.setFocus.
' 3. After play / seek / state changes, claimOverlayFocus() puts focus
'    back on this Group. A short watchdog does the same if firmware steals.
' 4. "video" and "skip" zones keep Left/Right seek. OK on Skip Recap
'    activates it. hideChrome must not move SceneGraph focus onto Video.
' 5. Zones: video → progress → chrome row (back, rewind, pause, forward,
'    skip recap, next) plus the "cc" zone, the Control Centre pill left of
'    rewind (Left from rewind reaches it, Left again reaches back).
'    Skip Recap auto-focuses when it first appears.
'    While the Control Centre panel is open every directional/OK/Back key
'    goes to it; Back closes the panel and focus returns to the pill.
' 6. TVMScene also reclaims PlayerScreen if a key reaches the Scene.
'
sub init()
  m.silenceChecked = false
  m.silenceTimer = invalid
  m.top.focusable = true
  m.video = m.top.findNode("video")
  m.status = m.top.findNode("status")
  m.chrome = m.top.findNode("chrome")
  m.heading = m.top.findNode("heading")
  m.kicker = m.top.findNode("kicker")
  m.time = m.top.findNode("time")
  m.barTrack = m.top.findNode("barTrack")
  m.barRing = m.top.findNode("barRing")
  m.barFill = m.top.findNode("barFill")
  m.barGlow = m.top.findNode("barGlow")
  m.barThumb = m.top.findNode("barThumb")
  m.titleRule = m.top.findNode("titleRule")
  m.lockup = m.top.findNode("lockup")
  m.buffer = m.top.findNode("buffer")
  m.back = m.top.findNode("back")
  m.rewind = m.top.findNode("rewind")
  m.pause = m.top.findNode("pause")
  m.forward = m.top.findNode("forward")
  m.skipRecap = m.top.findNode("skipRecap")
  if m.skipRecap = invalid then m.skipRecap = m.top.findNode("recap")
  m.nextUp = m.top.findNode("nextUp")
  m.ccBtn = m.top.findNode("ccBtn")
  m.cc = m.top.findNode("cc")
  m.chromeFade = m.top.findNode("chromeFade")
  m.chromeFadeInterp = m.top.findNode("chromeFadeInterp")
  m.heading.font = tvmFont("bold", tvmExactSize(34))
  m.subline = m.top.findNode("subline")
  if m.subline <> invalid then m.subline.font = tvmFont("medium", tvmExactSize(24))
  m.heading.color = tvmText()
  if m.kicker <> invalid
    m.kicker.font = tvmFont("bold", tvmExactSize(20))
    m.kicker.color = "0x6FA8FFFF"
  end if
  if m.titleRule <> invalid then m.titleRule.color = "0xFFFFFF99"
  if m.lockup <> invalid then m.lockup.kind = "wordmark"
  m.timeDur = m.top.findNode("timeDur")
  m.time.font = tvmFont("bold", tvmExactSize(26))
  m.time.color = tvmText()
  if m.timeDur <> invalid then m.timeDur.font = tvmFont("bold", tvmExactSize(26))
  m.status.font = tvmFontBody()
  if m.barTrack <> invalid then m.barTrack.blendColor = "0xFFFFFF38"
  if m.barFill <> invalid then m.barFill.blendColor = "0x4B7BFFFF"
  if m.barGlow <> invalid then m.barGlow.blendColor = "0x2F6BFF55"
  if m.barThumb <> invalid then m.barThumb.blendColor = "0xFFFFFFFF"
  if m.buffer <> invalid then m.buffer.color = "0x5B92FFCC"
  m.back.variant = "glassPill"
  m.back.pillShape = "tab"
  m.back.quiet = true
  m.back.pillWidth = 0
  m.back.pillHeight = 76
  m.back.iconUri = "pkg:/images/icons/back.png"
  m.back.label = "Back to browse"
  m.rewind.variant = "transport"
  m.rewind.iconUri = "pkg:/images/icons/rewind.png"
  m.pause.variant = "transportPlay"
  m.pause.iconUri = "pkg:/images/icons/pause.png"
  m.forward.variant = "transport"
  m.forward.iconUri = "pkg:/images/icons/forward.png"
  if m.barFill <> invalid then m.barFill.observeField("width", "paintThumb")
  if m.chrome <> invalid then m.chrome.opacity = 1
  paintThumb()
  if m.ccBtn <> invalid
    m.ccBtn.variant = "glassPill"
    m.ccBtn.pillShape = "tab"
    m.ccBtn.quiet = true
    m.ccBtn.pillWidth = 0
    m.ccBtn.pillHeight = 76
    m.ccBtn.label = "Control Centre"
    m.ccBtn.itemId = "player-control-centre"
  end if
  if m.cc <> invalid then m.cc.observeField("action", "onCCAction")
  m.ccOpen = false
  m.msgTimer = CreateObject("roSGNode", "Timer")
  m.msgTimer.duration = 6
  m.msgTimer.repeat = false
  m.msgTimer.observeField("fire", "onMsgClear")
  if m.skipRecap <> invalid
    m.skipRecap.variant = "glassPill"
    m.skipRecap.pillShape = "tab"
    m.skipRecap.active = true
    m.skipRecap.pillWidth = 0
    m.skipRecap.pillHeight = 78
    m.skipRecap.label = "Skip Recap"
    m.skipRecap.itemId = "player-skip-recap"
    m.skipRecap.visible = false
  end if
  if m.nextUp <> invalid
    m.nextUp.variant = "glassPill"
    m.nextUp.pillShape = "tab"
    m.nextUp.pillWidth = 0
    m.nextUp.pillHeight = 76
    m.nextUp.label = "Next"
    m.nextUp.itemId = "player-next"
    m.nextUp.visible = false
  end if
  lockOverlayChildFocus()
  m.seq = 0
  m.col = 2
  m.zone = "video"
  m.closing = false
  m.skipped = false
  m.skipOffered = false
  m.nextOffered = false
  m.lastSaved = 0
  m.resumeApplied = false
  m.bufferTimer = CreateObject("roSGNode", "Timer")
  m.bufferTimer.duration = 20
  m.bufferTimer.repeat = false
  m.bufferTimer.observeField("fire", "onBufferTimeout")
  m.opened = false
  m.bufferWaits = 0
  m.openClock = CreateObject("roTimespan")
  m.duration = 0
  m.position = 0
  m.hideTimer = CreateObject("roSGNode", "Timer")
  m.hideTimer.duration = 3.2
  m.hideTimer.repeat = false
  m.hideTimer.observeField("fire", "hideChrome")
  m.focusWatch = CreateObject("roSGNode", "Timer")
  m.focusWatch.duration = 0.35
  m.focusWatch.repeat = true
  m.focusWatch.observeField("fire", "claimOverlayFocus")
  m.top.observeField("streamUrl", "planStream")
  m.top.observeField("focusedChild", "onFocusedChild")
  m.top.observeField("mediaKind", "updateSkipRecap")
  m.top.observeField("recapEnd", "updateSkipRecap")
  m.video.observeField("state", "onState")
  m.video.observeField("position", "onPosition")
  m.video.observeField("duration", "onDuration")
  m.video.enableUI = false
  m.video.focusable = false
  initQuality()
  initPlayerExtras()
  paintFocus()
end sub

sub onMessage()
  if m.status = invalid then return
  m.status.text = m.top.message
end sub

sub onOverlayFlags()
  updateNextUp()
end sub

sub beginStream()
  url = m.playUrl
  if url = invalid or url = "" then return
  m.silenceChecked = false
  if m.silenceTimer <> invalid then m.silenceTimer.control = "stop"
  content = CreateObject("roSGNode", "ContentNode")
  content.url = url
  content.title = m.top.streamTitle
  fmt = m.top.streamFormat
  if fmt = invalid or fmt = "" then fmt = "mp4"
  content.streamformat = fmt
  content.subtitleTracks = m.extraTracks
  agent = CreateObject("roHttpAgent")
  agent.SetCertificatesFile("common:/certs/ca-bundle.crt")
  agent.InitClientCertificates()
  headers = m.top.streamHeaders
  httpHeaders = []
  if headers <> invalid
    for each name in headers
      value = asText(headers[name])
      agent.AddHeader(name, value)
      httpHeaders.Push(name + ": " + value)
    end for
  end if
  if httpHeaders.Count() > 0 then content.HttpHeaders = httpHeaders
  m.video.setHttpAgent(agent)
  m.orbit.active = true
  m.orbit.status = "Connecting"
  m.orbit.percentage = 0
  m.lastBufferPercent = 0
  m.opened = false
  m.bufferWaits = 0
  m.openClock.Mark()
  m.bufferClock.Mark()
  startAt = m.top.startAt
  if startAt <> invalid and startAt > 0 then content.playStart = startAt
  m.heading.text = m.top.streamTitle
  m.closing = false
  m.skipped = false
  m.skipOffered = false
  m.nextOffered = false
  m.col = 2
  m.resumeApplied = false
  m.bufferTimer.control = "start"
  m.video.content = content
  startPlayerExtras()
  m.video.control = "play"
  m.top.message = m.top.streamTitle
  startFocusWatch()
  claimOverlayFocus()
  focusVideo()
  showChrome()
  updateSkipRecap()
  updateNextUp()
end sub

sub onState()
  state = m.video.state
  ' Diagnostics for the Roku stall investigation: one line per state change on the debug console (port 8085).
  host = ""
  if m.playUrl <> invalid then host = CreateObject("roRegex", "^https?://([^/?#]+)", "i").Match(m.playUrl)[1]
  print "[TVM player] state=" + state + " host=" + asText(host) + " fmt=" + asText(m.top.streamFormat) + " err=" + asText(m.video.errorCode) + " " + asText(m.video.errorMsg) + " " + asText(m.video.errorStr)
  if m.video.errorInfo <> invalid then print "[TVM player] errorInfo=" + FormatJson(m.video.errorInfo)
  publishPlayState(state)
  if m.ccOpen = true then pushCCState()
  if state = "error"
    m.orbit.active = false
    if m.manualQuality = 0 and m.variantIndex < m.variants.Count() - 1
      m.variantIndex = m.variantIndex + 1
      restartVariant()
      return
    end if
    if playerTryFallback() then return
    if playerCanTryVersion()
      m.bufferTimer.control = "stop"
      emit("versionFailed", { versionId: m.top.versionId, position: m.position })
      return
    end if
    m.bufferTimer.control = "stop"
    if m.top.geo = "GB"
      m.top.message = "BBC channels play in the UK only. Press OK for the next channel, or Back to return."
    else if Left(m.top.mediaId, 5) = "live:"
      m.top.message = "This channel is not available right now. Press OK for the next channel, or Back to return."
    else
      m.top.message = "This stream could not play on this Roku. Press Back to choose another title."
    end if
    m.buffer.visible = false
    showChrome()
  else if state = "finished"
    if m.closing = true then return
    ' A stream that ends in its first minutes did not play: it failed, so try another version. Never the next episode.
    if not playerFinishIsReal(m.position, m.duration)
      m.bufferTimer.control = "stop"
      if playerTryFallback() then return
      if playerCanTryVersion()
        m.top.message = "This version stopped early. Trying the next one."
        emit("versionFailed", { versionId: m.top.versionId, position: 0 })
      else
        m.buffer.visible = false
        m.top.message = "This stream stopped early. Press Back and try again, or choose another version."
        showChrome()
      end if
      return
    end if
    if m.sleepMode = "end"
      m.sleepMode = "off"
      closePlayer()
    else if nextIsOffered() and not m.upCancelled and aaGet(m.extrasPrefs, "autoplayNext", true) = true
      doNext()
    else
      closePlayer()
    end if
  else if state = "playing"
    if not m.opened then print "[TVM player] opened after " + asText(m.openClock.TotalSeconds()) + "s"
    m.opened = true
    m.bufferWaits = 0
    m.orbit.active = false
    startSilenceCheck()
    m.stallTimer.control = "stop"
    if m.variantIndex > 0 and m.manualQuality = 0 then m.recoverTimer.control = "start"
    m.bufferTimer.control = "stop"
    m.top.message = ""
    m.buffer.visible = false
    m.pause.iconUri = "pkg:/images/icons/pause.png"
    startAt = m.top.startAt
    if not m.resumeApplied and startAt <> invalid and startAt > 1 and m.position < 1
      m.resumeApplied = true
      m.video.seek = startAt
    end if
    claimOverlayFocus()
  else if state = "paused"
    m.bufferTimer.control = "stop"
    m.pause.iconUri = "pkg:/images/icons/play.png"
    saveProgress(false)
  else if state = "buffering"
    m.recoverTimer.control = "stop"
    m.orbit.active = true
    m.orbit.rate = 0.35
    m.buffer.visible = true
    if m.bufferTimer.control <> "start" then m.bufferTimer.control = "start"
  end if
end sub

' Opens the original file of the film that just failed as HLS, at the same place. Only once: after that it is another version's turn.
function playerTryFallback() as Boolean
  url = asText(m.top.fallbackUrl)
  if url = "" then return false
  print "[TVM player] falling back to the original file"
  m.top.fallbackUrl = ""
  m.bufferTimer.control = "stop"
  m.video.control = "stop"
  if m.position > 1 then m.top.startAt = m.position
  m.top.streamFormat = m.top.fallbackFormat
  m.top.streamUrl = url
  return true
end function

function playerCanTryVersion() as Boolean
  if Left(m.top.mediaId, 5) = "live:" or m.position >= 5 then return false
  return m.top.versions <> invalid and m.top.versions.Count() > 1 and m.top.versionId <> ""
end function

sub onBufferTimeout()
  if m.closing then return
  if m.bufferWaits < playerMaxWaits(asText(m.top.streamFormat), m.opened)
    m.bufferWaits = m.bufferWaits + 1
    if not m.opened then m.orbit.status = "Still opening. A long film can take a minute or two."
    m.bufferTimer.control = "stop"
    m.bufferTimer.control = "start"
    return
  end if
  if playerTryFallback() then return
  if playerCanTryVersion()
    m.video.control = "stop"
    m.top.message = "This version is too slow. Trying the next one."
    emit("versionFailed", { versionId: m.top.versionId, position: m.position })
    return
  end if
  saveProgress(true)
  m.video.control = "stop"
  m.buffer.visible = false
  m.top.message = "The stream stopped responding. Press Back and try again, or choose another title."
  showChrome()
end sub

sub onDuration()
  m.duration = m.video.duration
  m.top.playDuration = m.duration
  paintBar()
  updateSkipRecap()
end sub

sub onPosition()
  measureWatchTime()
  m.position = m.video.position
  m.top.playPosition = m.position
  if m.ccOpen = true and m.cc <> invalid then m.cc.position = m.position
  paintBar()
  updateSkipRecap()
  updateNextUp()
  if Abs(m.position - m.lastSaved) >= 10 then saveProgress(false)
end sub

function recapEndKnown() as Boolean
  return m.top.recapEnd <> invalid and m.top.recapEnd > 0
end function

function skipRecapIsSeries() as Boolean
  kind = LCase(asText(m.top.mediaKind))
  return kind = "series"
end function

function skipRecapAllowed() as Boolean
  if aaGet(m.extrasPrefs, "skipSegments", "button") = "off" then return false
  if m.activeSegment = invalid then return false
  return not m.skipConsumed.DoesExist(m.activeSegment.key)
end function

function skipRecapTarget() as Float
  if m.activeSegment <> invalid then return m.activeSegment.target
  return m.position
end function

function chromeLastCol() as Integer
  last = 3
  if skipRecapShowing() then last = last + 1
  if nextShowing() then last = last + 1
  return last
end function

function recapCol() as Integer
  if skipRecapShowing() then return 4
  return -1
end function

function nextCol() as Integer
  if skipRecapShowing() and nextShowing() then return 5
  if nextShowing() then return 4
  return -1
end function

function skipRecapShowing() as Boolean
  return m.skipRecap <> invalid and m.skipRecap.visible = true
end function

function nextIsOffered() as Boolean
  if m.top.showNext = true then return true
  if asText(m.top.nextMediaId) <> "" then return true
  return false
end function

function nextShowing() as Boolean
  return m.nextUp <> invalid and m.nextUp.visible = true
end function

function skipRecapFocused() as Boolean
  if skipRecapShowing() <> true then return false
  if m.zone = "skip" then return true
  return m.zone = "chrome" and m.col = recapCol()
end function

function nextFocused() as Boolean
  if nextShowing() <> true then return false
  if m.zone = "next" then return true
  return m.zone = "chrome" and m.col = nextCol()
end function

function progressFocused() as Boolean
  return m.zone = "progress"
end function

sub updateSkipRecap()
  if m.skipRecap = invalid or m.extrasPrefs = invalid then return
  m.activeSegment = playerSegment()
  show = skipRecapAllowed()
  if show
    segment = m.activeSegment
    if not m.skipSeen.DoesExist(segment.key)
      clock = CreateObject("roTimespan") : clock.Mark()
      m.skipSeen[segment.key] = clock
    end if
    if aaGet(m.extrasPrefs, "skipSegments", "button") = "auto"
      doSkipRecap()
      return
    end if
    show = m.skipSeen[segment.key].TotalMilliseconds() < 8000
    m.skipRecap.label = "Skip " + segment.kind
    syncSkipRecapPosition()
    if show and m.activeSegmentKey <> segment.key
      m.activeSegmentKey = segment.key
      m.skipRecap.visible = true
      focusSkip()
      return
    end if
  end if
  m.skipRecap.visible = show
  syncSkipRecapPosition()
  if not show and m.zone = "skip" then focusVideo()
  paintFocus()
end sub

sub syncSkipRecapPosition()
  if m.skipRecap = invalid then return
  sx = 3760 - m.skipRecap.width
  if sx < 2400 then sx = 2400
  sy = 1500
  m.skipRecap.translation = [sx, sy]
end sub

sub updateNextUp()
  if m.nextUp = invalid or m.extrasPrefs = invalid then return
  showUpNextCard()
  ' Next episode is always one press away in a series, not only once the credits roll.
  m.nextUp.visible = nextIsOffered() and m.top.mediaKind = "series"
  m.nextUp.label = "Next episode"
  paintFocus()
end sub

sub doSkipRecap()
  if m.activeSegment = invalid then return
  m.skipConsumed[m.activeSegment.key] = true
  target = skipRecapTarget()
  if m.duration > 0 and target > m.duration then target = m.duration
  if target <= m.position then target = m.position + 1
  m.video.seek = target
  m.position = target
  m.skipped = true
  if m.skipRecap <> invalid then m.skipRecap.visible = false
  m.col = 2
  paintBar()
  focusChrome()
  showChrome()
end sub

sub paintBar()
  dur = m.duration
  if dur <= 0 then dur = 1
  ratio = m.position / dur
  if ratio < 0 then ratio = 0
  if ratio > 1 then ratio = 1
  if m.barFill <> invalid then m.barFill.width = Int(3088 * ratio)
  if m.time <> invalid then m.time.text = formatTime(m.position)
  if m.timeDur <> invalid then m.timeDur.text = formatTime(m.duration)
  paintSubline()
end sub

' The line under the title, as Windows words it: S1 · E2 · Episode title · 32:40 left.
sub paintSubline()
  if m.subline = invalid then return
  bits = []
  item = m.top.mediaItem
  if item <> invalid and GetInterface(item, "ifAssociativeArray") <> invalid
    season = aaGet(item, "season", invalid)
    episode = aaGet(item, "episode", invalid)
    if season <> invalid and episode <> invalid and season > 0 and episode > 0
      bits.Push("S" + StrI(season).Trim() + " · E" + StrI(episode).Trim())
      epName = asText(aaGet(item, "episodeName", ""))
      if epName <> "" then bits.Push(epName)
    end if
  end if
  if m.duration > 0 and m.position >= 0 and LCase(asText(m.top.mediaKind)) <> "live"
    left = m.duration - m.position
    if left < 0 then left = 0
    bits.Push(formatTime(left) + " left")
  end if
  text = ""
  for i = 0 to bits.Count() - 1
    if i > 0 then text = text + "  ·  "
    text = text + bits[i]
  end for
  m.subline.text = text
end sub

function formatTime(value as Float) as String
  total = Int(value)
  if total < 0 then total = 0
  seconds = total mod 60
  minutes = Int(total / 60) mod 60
  hours = Int(total / 3600)
  secText = StrI(seconds).Trim()
  if seconds < 10 then secText = "0" + secText
  minText = StrI(minutes).Trim()
  if minutes < 10 then minText = "0" + minText
  if hours > 0 then return StrI(hours).Trim() + ":" + minText + ":" + secText
  return StrI(minutes).Trim() + ":" + secText
end function

sub saveProgress(force as Boolean)
  id = m.top.mediaId
  if id = invalid or id = "" then return
  if m.duration <= 0 then return
  m.lastSaved = m.position
  watch = { id: id, position: m.position, duration: m.duration, watched: Int(m.watchSeconds), item: m.top.mediaItem }
  m.watchSaveTask = playerExtrasTask("/api/extras/progress", "onSubtitleRemembered", "POST", FormatJson(watch))
  emit("progress", watch)
  m.watchSeconds = m.watchSeconds - Int(m.watchSeconds)
end sub

sub showChrome()
  m.chrome.visible = true
  if m.fadeOutTimer <> invalid then m.fadeOutTimer.control = "stop"
  fadeChrome(1.0)
  m.hideTimer.control = "stop"
  if m.ccOpen <> true then m.hideTimer.control = "start"
end sub

sub hideChrome()
  if m.ccOpen = true or m.upCard.visible then return
  if m.video.state = "paused" then return
  fadeChrome(0.0)
  if m.fadeOutTimer <> invalid
    m.fadeOutTimer.control = "stop"
    m.fadeOutTimer.control = "start"
  else
    m.chrome.visible = false
  end if
  if skipRecapShowing()
    m.zone = "skip"
    m.col = recapCol()
    paintFocus()
    holdFocus()
    return
  end if
  ' Next episode is on screen for the whole episode: never leave the selection on it once the controls fade, or OK skips ahead.
  focusVideo()
end sub

sub finishHideChrome()
  if m.video.state = "paused" then return
  if m.chrome <> invalid then m.chrome.visible = false
end sub

sub fadeChrome(target as Float)
  if m.chrome = invalid then return
  if m.chromeFade = invalid or m.chromeFadeInterp = invalid
    m.chrome.opacity = target
    return
  end if
  current = m.chrome.opacity
  if current = invalid then current = 1
  m.chromeFade.control = "stop"
  m.chromeFadeInterp.keyValue = [current, target]
  m.chromeFade.control = "start"
end sub

sub paintThumb()
  if m.barFill = invalid then return
  fillW = m.barFill.width
  if fillW < 8 then fillW = 8
  if m.barGlow <> invalid then m.barGlow.width = fillW
  if m.barThumb = invalid or m.barTrack = invalid then return
  tx = m.barTrack.translation[0]
  ty = m.barTrack.translation[1]
  tw = m.barThumb.width
  th = m.barThumb.height
  x = tx + fillW - (tw / 2)
  y = ty + (m.barTrack.height - th) / 2
  if x < tx then x = tx
  m.barThumb.translation = [x, y]
end sub

function isVideoFocused() as Boolean
  return m.zone = "video"
end function

function seekKeysActive() as Boolean
  if isVideoFocused() then return true
  if progressFocused() then return true
  if m.zone = "skip" then return true
  return false
end function

sub lockOverlayChildFocus()
  nodes = [m.back, m.rewind, m.pause, m.forward, m.skipRecap, m.nextUp, m.ccBtn]
  for each node in nodes
    if node <> invalid then node.focusable = false
  end for
end sub

sub onFocusedChild()
  claimOverlayFocus()
end sub

sub startFocusWatch()
  if m.focusWatch = invalid then return
  m.focusWatch.control = "stop"
  m.focusWatch.control = "start"
end sub

sub stopFocusWatch()
  if m.focusWatch = invalid then return
  m.focusWatch.control = "stop"
end sub

sub claimOverlayFocus()
  if m.qualityOpen then return
  if m.closing = true then return
  if m.video <> invalid
    m.video.enableUI = false
    m.video.focusable = false
    if m.video.hasFocus()
      m.top.setFocus(true)
      return
    end if
  end if
  if not m.top.hasFocus() then m.top.setFocus(true)
end sub

sub holdFocus()
  claimOverlayFocus()
end sub

sub focusVideo()
  m.zone = "video"
  paintFocus()
  holdFocus()
end sub

sub focusProgress()
  m.zone = "progress"
  showChrome()
  paintFocus()
  holdFocus()
end sub

sub focusSkip()
  if skipRecapShowing() <> true then return
  m.zone = "skip"
  m.col = recapCol()
  showChrome()
  paintFocus()
  holdFocus()
end sub

sub focusNext()
  if nextShowing() <> true then return
  m.zone = "next"
  m.col = nextCol()
  showChrome()
  paintFocus()
  holdFocus()
end sub

sub focusCC()
  m.zone = "cc"
  showChrome()
  paintFocus()
  holdFocus()
end sub

sub focusChrome()
  m.zone = "chrome"
  lastCol = chromeLastCol()
  if m.col < 0 or m.col > lastCol then m.col = 2
  if skipRecapShowing() <> true and m.col = 4 and nextShowing() <> true then m.col = 2
  showChrome()
  paintFocus()
  holdFocus()
end sub

sub paintFocus()
  onSkip = skipRecapFocused()
  onNext = nextFocused()
  onProgress = progressFocused()
  onVideo = isVideoFocused()
  onCC = (m.zone = "cc")
  onChrome = (m.zone = "chrome")
  if m.upPlay <> invalid then paintUpNextFocus()
  if m.ccBtn <> invalid then m.ccBtn.hasFocusStyle = onCC
  if m.back <> invalid then m.back.hasFocusStyle = (onChrome and m.col = 0)
  if m.rewind <> invalid then m.rewind.hasFocusStyle = (onChrome and m.col = 1)
  if m.pause <> invalid then m.pause.hasFocusStyle = (onChrome and m.col = 2)
  if m.forward <> invalid then m.forward.hasFocusStyle = (onChrome and m.col = 3)
  if m.skipRecap <> invalid then m.skipRecap.hasFocusStyle = onSkip
  if m.nextUp <> invalid then m.nextUp.hasFocusStyle = onNext
  if m.barRing <> invalid
    m.barRing.visible = onProgress
  end if
  if m.barTrack <> invalid
    if onProgress
      m.barTrack.blendColor = "0xFFFFFF66"
    else
      m.barTrack.blendColor = "0xFFFFFF38"
    end if
  end if
  if m.barThumb <> invalid
    if onProgress
      m.barThumb.width = 38
      m.barThumb.height = 38
    else
      m.barThumb.width = 30
      m.barThumb.height = 30
    end if
    paintThumb()
  end if
  key = m.zone
  if onSkip then key = "recap"
  if onNext then key = "next"
  if onProgress then key = "progress"
  if onCC then key = "cc"
  m.top.overlayFocus = key
end sub

sub emit(kind as String, extra as Object)
  m.seq = m.seq + 1
  action = { type: kind, seq: m.seq }
  ' The next episode or another version opens a new player: hand it the running sleep timer.
  if m.sleepManual = true or m.sleepRemaining > 0 then action.sleep = { mode: m.sleepMode, left: m.sleepRemaining }
  if extra <> invalid
    for each key in extra
      action[key] = extra[key]
    end for
  end if
  m.top.action = action
end sub

sub seekBy(delta as Integer)
  nextPos = m.position + delta
  if nextPos < 0 then nextPos = 0
  if m.duration > 0 and nextPos > m.duration then nextPos = m.duration
  m.position = nextPos
  m.video.seek = nextPos
  paintBar()
  updateSkipRecap()
  holdFocus()
end sub

sub closePlayer()
  m.orbit.active = false
  m.stallTimer.control = "stop"
  m.recoverTimer.control = "stop"
  m.msgTimer.control = "stop"
  teardownCC()
  m.extrasTick.control = "stop"
  m.closing = true
  m.top.playState = "idle"
  m.bufferTimer.control = "stop"
  m.hideTimer.control = "stop"
  stopFocusWatch()
  saveProgress(true)
  if m.video <> invalid then m.video.control = "stop"
  emit("close", invalid)
end sub

sub doNext()
  m.orbit.active = false
  m.stallTimer.control = "stop"
  m.recoverTimer.control = "stop"
  m.msgTimer.control = "stop"
  teardownCC()
  m.extrasTick.control = "stop"
  m.closing = true
  m.top.playState = "idle"
  m.bufferTimer.control = "stop"
  m.hideTimer.control = "stop"
  stopFocusWatch()
  saveProgress(true)
  m.video.control = "stop"
  emit("next", { id: asText(m.top.nextMediaId), title: asText(m.top.nextTitle), item: m.top.nextItem })
end sub

sub togglePlayback()
  if m.video = invalid then return
  if m.video.state = "playing"
    m.video.control = "pause"
  else
    m.video.control = "resume"
  end if
  if m.ccOpen <> true then showChrome()
  holdFocus()
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
  if not press then return false
  intent = intentFromKey(key)
  if not m.ccOpen and not m.qualityOpen
    if handleUpNextKey(intent) then return true
  end if
  if m.qualityOpen
    if intent = "play" or intent = "pause" then togglePlayback() : return true
    if intent = "back" then closeQuality() : return true
    m.qualityPanel.remoteIntent = intent
    return true
  end if
  if m.video.state = "error" and intent = "select" and Left(m.top.mediaId, 5) = "live:"
    emit("next-channel", invalid)
    return true
  end if
  holdFocus()
  if intent = "play" or intent = "pause" then togglePlayback() : return true
  if m.ccOpen = true and (isDirectional(intent) or intent = "select" or intent = "back" or intent = "info")
    m.cc.callFunc("handleIntent", intent)
    return true
  end if
  if intent = "back" or intent = "stop"
    closePlayer()
    return true
  end if
  showChrome()
  if intent = "info"
    openQuality()
    return true
  end if
  if m.zone = "cc"
    if intent = "select"
      openCC()
    else if intent = "right"
      m.col = 1
      focusChrome()
    else if intent = "left"
      m.col = 0
      focusChrome()
    else if intent = "up"
      focusProgress()
    end if
    return true
  end if
  if intent = "left" and m.zone = "chrome" and m.col = 1
    focusCC()
    return true
  end if
  if intent = "select" and skipRecapFocused()
    doSkipRecap()
    return true
  end if
  if intent = "select" and nextFocused()
    doNext()
    return true
  end if
  if intent = "rewind" or (intent = "left" and seekKeysActive())
    seekBy(-10)
    return true
  end if
  if intent = "fastForward" or (intent = "right" and seekKeysActive())
    seekBy(10)
    return true
  end if
  if intent = "down" and isVideoFocused()
    focusProgress()
    return true
  end if
  if intent = "up" and isVideoFocused()
    if skipRecapShowing()
      focusSkip()
    else
      focusProgress()
    end if
    return true
  end if
  if intent = "up" and progressFocused()
    if skipRecapShowing()
      focusSkip()
    else
      focusVideo()
    end if
    return true
  end if
  if intent = "down" and progressFocused()
    focusChrome()
    return true
  end if
  if intent = "up" and skipRecapFocused()
    focusProgress()
    return true
  end if
  if intent = "down" and skipRecapFocused()
    m.col = 2
    focusChrome()
    return true
  end if
  if intent = "left" and skipRecapFocused()
    m.col = 3
    focusChrome()
    return true
  end if
  if intent = "right" and skipRecapFocused()
    if nextShowing()
      focusNext()
    end if
    return true
  end if
  if intent = "up" and nextFocused()
    focusProgress()
    return true
  end if
  if intent = "down" and nextFocused()
    m.col = 2
    focusChrome()
    return true
  end if
  if intent = "left" and nextFocused()
    if skipRecapShowing()
      focusSkip()
    else
      m.col = 3
      focusChrome()
    end if
    return true
  end if
  if intent = "up" and m.zone = "chrome"
    focusProgress()
    return true
  end if
  if intent = "left" and m.zone = "chrome" and m.col > 0
    m.col = m.col - 1
    if m.col = nextCol()
      focusNext()
    else
      paintFocus()
    end if
    return true
  end if
  if intent = "right" and m.zone = "chrome" and m.col < chromeLastCol()
    m.col = m.col + 1
    if m.col = nextCol()
      focusNext()
    else
      paintFocus()
    end if
    return true
  end if
  if intent = "select"
    if isVideoFocused() or progressFocused()
      togglePlayback()
      return true
    end if
    if m.col = 0
      closePlayer()
      return true
    end if
    if m.col = 1
      seekBy(-10)
      return true
    end if
    if m.col = 3
      seekBy(10)
      return true
    end if
    if m.col = recapCol()
      doSkipRecap()
      return true
    end if
    if m.col = nextCol()
      doNext()
      return true
    end if
    togglePlayback()
    return true
  end if
  return true
end function

' Hub presence: the scene observes playState and sends a heartbeat when it
' changes. Buffering keeps the last state (it is still "playing").
sub publishPlayState(state as String)
  if state = "playing" or state = "paused"
    if m.top.playState <> state then m.top.playState = state
  else if state = "error" or state = "finished" or state = "stopped" or state = "none"
    if m.top.playState <> "idle" then m.top.playState = "idle"
  end if
end sub

' Commands from another device through the Hub (already decided by
' hubDecide): effect is { kind: pause|resume|seek|skip, ... }.
function applyRemote(effect as Object) as Boolean
  if m.video = invalid or m.closing = true then return false
  kind = asText(aaGet(effect, "kind", ""))
  if kind = "pause"
    m.video.control = "pause"
  else if kind = "resume"
    m.video.control = "resume"
  else if kind = "seek"
    target = aaGet(effect, "positionSec", 0)
    if m.duration > 0 and target > m.duration then target = m.duration
    m.position = target
    m.video.seek = target
    paintBar()
  else if kind = "skip"
    seekBy(Int(aaGet(effect, "deltaSec", 0)))
  else
    return false
  end if
  showChrome()
  return true
end function

' Generic remote-intent hook: a Hub nav command becomes the same key a
' physical remote would send.
sub onRemoteIntent()
  intent = m.top.remoteIntent
  if intent = invalid or intent = "" then return
  keyName = keyFromIntent(intent)
  if keyName <> "" then onKeyEvent(keyName, true)
end sub

' ---- Control Centre ----

sub openCC()
  if m.cc = invalid or m.ccOpen = true then return
  m.ccOpen = true
  m.hideTimer.control = "stop"
  showChrome()
  dimForCC(true)
  m.cc.backdropUri = preferHeroUri(m.top.mediaItem)
  m.cc.coreUrl = m.top.coreUrl
  m.cc.coreToken = m.top.coreToken
  m.cc.accountToken = m.top.accountToken
  m.cc.profileId = m.top.profileId
  m.cc.deviceCredential = m.top.deviceCredential
  m.cc.mediaId = asText(m.top.mediaId)
  m.cc.mediaKind = asText(m.top.mediaKind)
  pushCCState()
  m.cc.callFunc("openPanel", invalid)
end sub

' Player state the panel shows. Track lists come straight from the Video node.
sub pushCCState()
  if m.cc = invalid then return
  m.cc.hasNext = nextIsOffered()
  m.cc.nextTitle = asText(m.top.nextTitle)
  m.cc.playing = (m.video.state = "playing" or m.video.state = "buffering")
  m.cc.position = m.position
  m.cc.hasVersions = tvmExtraEnabled("versionPicker")
  m.cc.versionLabel = asText(m.top.versionLabel)
  m.cc.sleepEnabled = tvmExtraEnabled("sleepTimer")
  m.cc.sleepMode = asText(m.sleepMode)
  m.cc.sleepRemaining = m.sleepRemaining
  if m.ccOpen <> true then return
  if m.video.hasField("availableAudioTracks") then m.cc.audioTracks = m.video.availableAudioTracks
  if m.video.hasField("currentAudioTrack") then m.cc.audioCurrent = asText(m.video.currentAudioTrack)
  if m.video.hasField("availableSubtitleTracks") then m.cc.subtitleTracks = m.video.availableSubtitleTracks
  if m.video.hasField("currentSubtitleTrack") then m.cc.subtitleCurrent = asText(m.video.currentSubtitleTrack)
  if m.video.hasField("globalCaptionMode") then m.cc.captionMode = asText(m.video.globalCaptionMode)
end sub

' While the panel is open the chrome fades out so the video and the panel are the
' only things on screen; the pill comes back with the chrome on close.
sub dimForCC(open as Boolean)
  if open
    fadeChrome(0.0)
    if m.skipRecap <> invalid then m.skipRecap.opacity = 0.0
  else
    if m.skipRecap <> invalid then m.skipRecap.opacity = 1.0
  end if
end sub

' Back, idle auto-close and Info all end here: the pill gets focus back and
' the chrome auto-hide timer runs again.
sub closeCCState()
  if m.ccOpen <> true then return
  m.ccOpen = false
  dimForCC(false)
  focusCC()
  showChrome()
end sub

' Leaving the player: stop the panel's timers (and with them its polling).
sub teardownCC()
  if m.cc = invalid then return
  m.ccOpen = false
  dimForCC(false)
  m.cc.callFunc("closePanel", "teardown")
end sub

sub onCCAction()
  action = m.cc.action
  if action = invalid then return
  kind = asText(aaGet(action, "type", ""))
  if kind = "closed"
    if asText(aaGet(action, "reason", "")) <> "teardown" then closeCCState()
  else if kind = "playback"
    id = asText(aaGet(action, "id", ""))
    if id = "toggle"
      togglePlayback()
    else if id = "back"
      seekBy(-10)
    else if id = "forward"
      seekBy(10)
    else if id = "restart"
      seekBy(-100000)
      if m.video.state <> "playing" then m.video.control = "resume"
    else if id = "next"
      if nextIsOffered() then doNext()
    end if
  else if kind = "sleep"
    applySleepTimer(asText(aaGet(action, "mode", "off")), true)
  else if kind = "openVersions"
    openPlayerVersions()
  else if kind = "audio"
    id = asText(aaGet(action, "trackId", ""))
    if id <> "" and m.video.hasField("audioTrack")
      m.audioChosen = true
      m.video.audioTrack = id
      for each t in aaArray(m.video, "availableAudioTracks")
        if asText(aaGet(t, "TrackName", "")) = id
          m.activeAudioLang = playerNormLang(asText(aaGet(t, "Language", "")))
          exit for
        end if
      end for
      onExtrasTracks()
    end if
  else if kind = "subtitle"
    applySubtitle(asText(aaGet(action, "trackId", "")), aaGet(action, "off", false) = true)
    rememberPlayerSubtitle(asText(aaGet(action, "trackId", "")), aaGet(action, "off", false) = true)
  else if kind = "openHub"
    leaveToHub()
  else if kind = "handoffApplied"
    ' The other device now plays the title: keep our position, pause here.
    saveProgress(true)
    if m.video.state = "playing" or m.video.state = "buffering" then m.video.control = "pause"
    showTransient("Playing on " + asText(aaGet(action, "name", "another device")))
  else if kind = "handoffFailed"
    if m.ccOpen <> true then showTransient(asText(aaGet(action, "text", "Could not continue on another device")))
  end if
end sub

' Open TVM Hub: save progress, close the player, let the scene route.
sub leaveToHub()
  m.orbit.active = false
  m.stallTimer.control = "stop"
  m.recoverTimer.control = "stop"
  m.msgTimer.control = "stop"
  teardownCC()
  m.extrasTick.control = "stop"
  m.closing = true
  m.top.playState = "idle"
  m.bufferTimer.control = "stop"
  m.hideTimer.control = "stop"
  stopFocusWatch()
  saveProgress(true)
  if m.video <> invalid then m.video.control = "stop"
  emit("openHub", invalid)
end sub

' Off hides captions; a track turns captions on for that track. The caption
' mode is what the Roku Video node needs to render a subtitle track.
sub applySubtitle(trackId as String, off as Boolean)
  if off or trackId = ""
    if m.video.hasField("globalCaptionMode") then m.video.globalCaptionMode = "Off"
    if m.video.hasField("subtitleTrack") then m.video.subtitleTrack = ""
    return
  end if
  if m.video.hasField("globalCaptionMode") then m.video.globalCaptionMode = "On"
  if m.video.hasField("subtitleTrack") then m.video.subtitleTrack = trackId
end sub

sub showTransient(text as String)
  m.top.message = text
  m.msgTimer.control = "stop"
  m.msgTimer.control = "start"
end sub

sub onMsgClear()
  if m.video.state = "playing" then m.top.message = ""
end sub

' A stream file whose only audio is TrueHD or DTS the TV cannot decode (or no audio at all) plays in silence.
' A few seconds into a new title, if no track can be heard, move on to the next version as a failed one would.
sub startSilenceCheck()
  if m.silenceChecked = true then return
  if Left(m.top.mediaId, 5) = "live:" then return
  if m.top.versions = invalid or m.top.versions.Count() < 2 or m.top.versionId = "" then return
  m.silenceChecked = true
  if m.silenceTimer = invalid
    m.silenceTimer = CreateObject("roSGNode", "Timer")
    m.silenceTimer.repeat = false
    m.silenceTimer.duration = 4
    m.silenceTimer.observeField("fire", "onSilenceCheck")
    m.top.appendChild(m.silenceTimer)
  end if
  m.silenceTimer.control = "start"
end sub

sub onSilenceCheck()
  if m.closing or m.video = invalid or not m.video.hasField("availableAudioTracks") then return
  if playerHasAudibleTrack(m.video.availableAudioTracks) then return
  m.video.control = "stop"
  m.top.message = "This version has no sound on this TV. Trying the next one."
  emit("versionFailed", { versionId: m.top.versionId, position: 0 })
end sub

function playerHasAudibleTrack(tracks as Dynamic) as Boolean
  if tracks = invalid or Type(tracks) <> "roArray" or tracks.Count() = 0 then return false
  di = CreateObject("roDeviceInfo")
  for each track in tracks
    fmt = UCase(asText(aaGet(track, "Format", "")))
    if Instr(1, fmt, "TRUEHD") > 0 or Instr(1, fmt, "MLP") > 0
      ' Roku cannot decode Dolby TrueHD.
    else if Instr(1, fmt, "DTS") > 0
      if lcAaBoolLocal(di.CanDecodeAudio({ codec: "dts" })) then return true
    else
      return true
    end if
  end for
  return false
end function

function lcAaBoolLocal(result as Dynamic) as Boolean
  if result = invalid or Type(result) <> "roAssociativeArray" then return false
  return result.result = true
end function
