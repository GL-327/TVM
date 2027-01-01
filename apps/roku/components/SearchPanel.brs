sub init()
  m.top.focusable = true
  m.nav = m.top.findNode("nav")
  m.lede = m.top.findNode("lede")
  m.queryLabel = m.top.findNode("queryLabel")
  m.pillRing = m.top.findNode("pillRing")
  m.hairline = m.top.findNode("hairline")
  m.keys = m.top.findNode("keys")
  m.rail = m.top.findNode("rail")
  m.kbBtn = m.top.findNode("kbBtn")
  m.clearBtn = m.top.findNode("clearBtn")
  m.close = m.top.findNode("close")
  m.topCard = m.top.findNode("topCard")
  m.topSectionLbl = m.top.findNode("topSectionLbl")
  m.topGlass = m.top.findNode("topGlass")
  m.topRing = m.top.findNode("topRing")
  m.topMask = m.top.findNode("topMask")
  m.topPoster = m.top.findNode("topPoster")
  m.topKicker = m.top.findNode("topKicker")
  m.topTitle = m.top.findNode("topTitle")
  m.topMeta = m.top.findNode("topMeta")
  m.topSynopsis = m.top.findNode("topSynopsis")

  m.lede.font = tvmFont("regular", 30)
  m.queryLabel.font = tvmFont("bold", 88)
  if m.topSectionLbl <> invalid then m.topSectionLbl.font = tvmFont("bold", 48)
  m.topKicker.font = tvmFont("bold", tvmTypeSize(22))
  m.topTitle.font = tvmFont("bold", 60)
  m.topMeta.font = tvmFont("semibold", 30)
  m.topSynopsis.font = tvmFont("regular", tvmTypeSize(26))
  m.topMask.maskSize = [1020, 574]

  for each btn in [m.kbBtn, m.clearBtn, m.close]
    btn.variant = "glassPill" : btn.pillShape = "tab" : btn.quiet = true : btn.pillHeight = 72 : btn.fontSize = 30 : btn.focusable = false
  end for
  m.kbBtn.pillWidth = 0 : m.kbBtn.label = "Keyboard"
  m.clearBtn.pillWidth = 84 : m.clearBtn.label = Chr(215)
  m.close.pillWidth = 0 : m.close.label = "Close"
  ' Right-aligned on the field's row, centred on its line (Windows: the clear glyph sits at the far right).
  xBtn = 3616 - m.close.width
  m.close.translation = [xBtn, 72]
  xBtn = xBtn - m.clearBtn.width - 12
  m.clearBtn.translation = [xBtn, 72]
  xBtn = xBtn - m.kbBtn.width - 12
  m.kbBtn.translation = [xBtn, 72]

  m.rail.loop = false
  m.nav.activeId = "search"
  m.navCol = 5
  m.lede.text = "Type to search"
  m.query = ""
  m.seq = 0
  m.zone = "pill"
  m.row = 1
  m.col = 0
  m.resultCol = 0
  m.rows = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]
    ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"]
    ["A", "S", "D", "F", "G", "H", "J", "K", "L"]
    ["Z", "X", "C", "V", "B", "N", "M"]
    ["Keyboard", "Space", "Delete", "Clear", "Search"]
  ]
  m.keyNodes = []
  r = 0
  while r < m.rows.Count()
    rowNodes = []
    c = 0
    x = 0
    while c < m.rows[r].Count()
      btn = CreateObject("roSGNode", "FocusButton")
      label = m.rows[r][c]
      if r = 4
        if label = "Search"
          btn.variant = "glassPill"
          btn.pillShape = "tab"
          btn.pillWidth = 384
          btn.pillHeight = 112
          btn.accent = true
          btn.accentColor = "0x2F6BFFFF"
          btn.translation = [x + 8, r * 140 + 8]
        else
          btn.variant = "keywide"
          btn.translation = [x, r * 140]
        end if
        x = x + 400
      else
        btn.variant = "key"
        btn.translation = [c * 192, r * 140]
      end if
      btn.label = label
      btn.focusable = false
      m.keys.appendChild(btn)
      rowNodes.Push(btn)
      c = c + 1
    end while
    m.keyNodes.Push(rowNodes)
    r = r + 1
  end while
  paintQuery()
  paintFocus()
  holdFocus()
end sub

sub onMessage()
  m.lede.text = m.top.message
end sub

sub onExternalQuery()
  incoming = m.top.query
  if incoming = invalid then incoming = ""
  if incoming = m.query then return
  m.query = incoming
  paintQuery()
end sub

' The keys stay up while you type, with the matches in the row below. They make way for the top result once you leave them.
sub layoutResults()
  hasResults = resultCount() > 0
  typing = (m.zone = "keys")
  m.keys.visible = typing or not hasResults
  m.topCard.visible = hasResults and not typing
  if m.topSectionLbl <> invalid then m.topSectionLbl.visible = m.topCard.visible
end sub

sub onResults()
  items = m.top.results
  if items = invalid then items = []
  hasResults = (items.Count() > 0)
  ' Same list as before (a repeat of the same query): leave the cards alone instead of rebuilding the rail.
  sig = ""
  for each it in items
    if GetInterface(it, "ifAssociativeArray") <> invalid then sig = sig + asText(it.id) + "|"
  end for
  if sig = m.resultSig and m.resultSig <> invalid then return
  m.resultSig = sig
  layoutResults()
  if hasResults
    topItem = items[0]
    m.topPoster.uri = preferCardUri(topItem, true)
    m.topTitle.text = asText(aaGet(topItem, "title", ""))
    m.topMeta.text = homeHeroMeta(topItem)
    m.topSynopsis.text = asText(aaGet(topItem, "synopsis", ""))
    m.lede.text = StrI(items.Count()).Trim() + " matches"
    m.rail.title = "All results  ·  " + StrI(items.Count()).Trim()
    m.rail.items = items
  else
    m.lede.text = "Type to search"
    m.rail.title = ""
    m.rail.items = []
  end if
  if m.zone = "results" then m.rail.focusCol = m.resultCol else m.rail.focusCol = -1
  if m.resultCol >= items.Count() then m.resultCol = 0
  paintFocus()
end sub

sub paintQuery()
  if m.query = ""
    m.queryLabel.text = "Movies, Series, and More"
    m.queryLabel.color = "0x5E6674FF"
  else
    m.queryLabel.text = m.query
    m.queryLabel.color = tvmText()
  end if
  if m.top.query <> m.query then m.top.query = m.query
end sub

sub paintFocus()
  layoutResults()
  pillOn = (m.zone = "pill")
  if m.nav <> invalid
    m.nav.activeId = "search"
    m.nav.hasBarFocus = (m.zone = "nav")
    m.nav.focusCol = m.navCol
  end if
  ' Windows draws the field bare; focus shows as a bright rule under it and a white lens.
  if m.pillRing <> invalid then m.pillRing.visible = false
  if m.hairline <> invalid
    if pillOn
      m.hairline.color = "0xF5F7FACC"
      m.hairline.height = 4
    else
      m.hairline.color = "0xFFFFFF24"
      m.hairline.height = 2
    end if
  end if
  icon = m.top.findNode("pillIcon")
  if icon <> invalid
    if pillOn then icon.blendColor = tvmText() else icon.blendColor = tvmFaint()
  end if
  if m.kbBtn <> invalid then m.kbBtn.hasFocusStyle = (m.zone = "kb")
  if m.clearBtn <> invalid then m.clearBtn.hasFocusStyle = (m.zone = "clear")
  m.close.hasFocusStyle = (m.zone = "close")
  if m.topRing <> invalid then m.topRing.visible = (m.zone = "top")
  if m.topGlass <> invalid then m.topGlass.focused = (m.zone = "top")
  r = 0
  while r < m.keyNodes.Count()
    c = 0
    while c < m.keyNodes[r].Count()
      m.keyNodes[r][c].hasFocusStyle = (m.zone = "keys" and m.row = r and m.col = c)
      c = c + 1
    end while
    r = r + 1
  end while
  if m.zone = "results"
    m.rail.focusCol = m.resultCol
  else
    m.rail.focusCol = -1
  end if
end sub

sub holdFocus()
  if not m.top.hasFocus() then m.top.setFocus(true)
end sub

sub emit(kind as String, extra as Object)
  m.seq = m.seq + 1
  action = { type: kind, seq: m.seq, query: m.query }
  if extra <> invalid
    for each key in extra
      action[key] = extra[key]
    end for
  end if
  m.top.action = action
end sub

sub typeChar(ch as String)
  if ch = "" then return
  m.query = m.query + ch
  paintQuery()
  emit("query", invalid)
end sub

sub typeKey(label as String)
  if label = "Space"
    m.query = m.query + " "
  else if label = "Delete"
    if Len(m.query) > 0 then m.query = Left(m.query, Len(m.query) - 1)
  else if label = "Clear"
    m.query = ""
  else if label = "Keyboard"
    emit("keyboard", invalid)
    return
  else if label = "Search"
    emit("submit", invalid)
    return
  else
    m.query = m.query + LCase(label)
  end if
  paintQuery()
  emit("query", invalid)
end sub

function resultCount() as Integer
  items = m.top.results
  if items = invalid then return 0
  return items.Count()
end function

function onKeyEvent(key as String, press as Boolean) as Boolean
  tvmKeySound(key, press)
  if not press then return false
  intent = intentFromKey(key)
  ch = typedCharFromKey(key)
  if intent = "" and ch <> ""
    typeChar(ch)
    holdFocus()
    return true
  end if
  lower = LCase(key)
  if intent = "" and (lower = "backspace" or lower = "delete")
    typeKey("Delete")
    holdFocus()
    return true
  end if
  if intent = "" then return true
  if intent = "back" then return false

  if m.zone = "nav"
    if intent = "left" or intent = "right" then m.navCol = navStep(m.navCol, intent, tvmNavSpec().Count() + 1)
    if intent = "down" then m.zone = "pill"
    if intent = "select"
      if m.navCol >= tvmNavSpec().Count() then emit("you", invalid) else emit("nav", { id: tvmNavSpec()[m.navCol].id })
    end if
    paintFocus() : holdFocus() : return true
  end if

  if m.zone = "pill"
    if intent = "up" then m.zone = "nav"
    if intent = "right" then m.zone = "kb"
    if intent = "left" then m.zone = "close"
    if intent = "down"
      if resultCount() > 0 then m.zone = "top" else m.zone = "keys"
    end if
    if intent = "select" then emit("keyboard", invalid)
    paintFocus() : holdFocus() : return true
  end if

  if m.zone = "kb"
    if intent = "up" then m.zone = "nav"
    if intent = "left" then m.zone = "pill"
    if intent = "right" then m.zone = "clear"
    if intent = "down"
      if resultCount() > 0 then m.zone = "top" else m.zone = "keys"
    end if
    if intent = "select" then emit("keyboard", invalid)
    paintFocus() : holdFocus() : return true
  end if

  if m.zone = "clear"
    if intent = "up" then m.zone = "nav"
    if intent = "left" then m.zone = "kb"
    if intent = "right" then m.zone = "close"
    if intent = "down"
      if resultCount() > 0 then m.zone = "top" else m.zone = "keys"
    end if
    if intent = "select" then typeKey("Clear")
    paintFocus() : holdFocus() : return true
  end if

  if m.zone = "close"
    if intent = "up" then m.zone = "nav"
    if intent = "left" then m.zone = "clear"
    if intent = "right" then m.zone = "pill"
    if intent = "down"
      if resultCount() > 0 then m.zone = "top" else m.zone = "keys"
    end if
    if intent = "select" then emit("close", invalid)
    paintFocus() : holdFocus() : return true
  end if

  if m.zone = "top"
    if intent = "up" then m.zone = "pill"
    if intent = "down" and resultCount() > 0
      m.zone = "results"
      m.resultCol = 0
    end if
    if intent = "select" and resultCount() > 0
      emit("details", { item: m.top.results[0] })
    end if
    paintFocus() : holdFocus() : return true
  end if

  if m.zone = "keys"
    row = m.rows[m.row]
    if intent = "left"
      if m.col > 0 then m.col = m.col - 1 else m.col = row.Count() - 1
    end if
    if intent = "right"
      if m.col < row.Count() - 1 then m.col = m.col + 1 else m.col = 0
    end if
    if intent = "up"
      if m.row > 0
        m.row = m.row - 1
        if m.col >= m.rows[m.row].Count() then m.col = m.rows[m.row].Count() - 1
      else if m.col >= 7
        m.zone = "close"
      else
        m.zone = "pill"
      end if
    end if
    if intent = "down"
      if m.row < m.rows.Count() - 1
        m.row = m.row + 1
        if m.col >= m.rows[m.row].Count() then m.col = m.rows[m.row].Count() - 1
      else if resultCount() > 0
        m.zone = "results"
        m.resultCol = 0
      end if
    end if
    if intent = "select" then typeKey(m.rows[m.row][m.col])
    paintFocus()
    holdFocus()
    return true
  end if

  if m.zone = "results"
    items = m.top.results
    count = resultCount()
    if intent = "up"
      if m.topCard.visible then m.zone = "top" else m.zone = "keys"
    end if
    if intent = "left" and count > 0
      if m.resultCol > 0 then m.resultCol = m.resultCol - 1 else m.resultCol = count - 1
    end if
    if intent = "right" and count > 0
      if m.resultCol < count - 1 then m.resultCol = m.resultCol + 1 else m.resultCol = 0
    end if
    if intent = "select" and count > 0
      emit("details", { item: items[m.resultCol] })
    end if
    paintFocus()
    holdFocus()
    return true
  end if
  return true
end function

' TVM Hub nav command: the same key a physical remote would send.
sub onRemoteIntent()
  intent = m.top.remoteIntent
  if intent = invalid or intent = "" then return
  keyName = keyFromIntent(intent)
  if keyName <> "" then onKeyEvent(keyName, true)
end sub
