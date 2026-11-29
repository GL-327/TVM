sub init()
  m.top.focusable = true
  m.kicker = m.top.findNode("kicker")
  m.heading = m.top.findNode("heading")
  m.lede = m.top.findNode("lede")
  m.account = m.top.findNode("account")
  m.premium = m.top.findNode("premium")
  m.back = m.top.findNode("back")
  m.kicker.font = tvmFontCaption()
  m.heading.font = tvmFontTitle()
  m.lede.font = tvmFontBody()
  m.account.font = tvmFontBodyLg()
  m.premium.font = tvmFontBody()
  m.back.variant = "glassPill"
  m.back.pillWidth = 540
  m.back.accent = true
  m.back.label = "Back"
  m.seq = 0
  paintFocus()
end sub

sub onFirstLoad()
  if m.back = invalid then return
  if m.top.firstLoad = true
    m.back.label = "Skip for now"
  else
    m.back.label = "Back"
  end if
end sub

function premiumStatusMessage(status as Dynamic) as String
  if status = invalid then return "TVM Premium is off for this account."
  err = asText(aaGet(status, "error", ""))
  if err <> ""
    if err = "config-unavailable" then return "Can't reach TVM to set up TVM Premium."
    if err = "needs-auth" then return "Your TVM Premium key isn't working."
    if err = "expired" then return "TVM Premium has run out."
    if err = "rate-limited" then return "TVM Premium is busy. Try again in a minute."
    if err = "unreachable" then return "Could not reach TVM Premium right now."
    return err
  end if
  configured = aaGet(status, "configured", false) = true
  if not configured then return "TVM Premium is off for this account."
  active = aaGet(status, "active", aaGet(status, "premium", false)) = true
  if active then return "TVM Premium is on"
  return "TVM Premium has run out."
end function

sub onStatus()
  status = m.top.status
  msg = premiumStatusMessage(status)
  configured = aaGet(status, "configured", false) = true
  active = aaGet(status, "active", aaGet(status, "premium", false)) = true
  err = asText(aaGet(status, "error", ""))

  if configured and active and err = ""
    m.account.text = "TVM Premium is on"
    m.lede.text = "Your TVM account includes TVM Premium automatically."
    m.premium.text = ""
  else
    m.account.text = msg
    m.lede.text = "TVM Premium access is managed on your TVM account."
    m.premium.text = ""
  end if
  paintFocus()
end sub

sub paintFocus()
  if m.back <> invalid then m.back.hasFocusStyle = true
end sub

sub emit(kind as String)
  m.seq = m.seq + 1
  m.top.action = { type: kind, seq: m.seq }
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
  tvmKeySound(key, press)
  if not press then return false
  intent = intentFromKey(key)
  if intent = "" then return false
  if intent = "back" then return false
  if intent = "home"
    emit("home")
    return true
  end if
  if intent = "select"
    emit("back")
    return true
  end if
  paintFocus()
  return true
end function

' TVM Hub nav command: the same key a physical remote would send.
sub onRemoteIntent()
  intent = m.top.remoteIntent
  if intent = invalid or intent = "" then return
  keyName = keyFromIntent(intent)
  if keyName <> "" then onKeyEvent(keyName, true)
end sub
