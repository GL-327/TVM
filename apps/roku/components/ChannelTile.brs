sub init()
  m.body = m.top.findNode("body")
  m.shadow = m.top.findNode("shadow")
  m.ring = m.top.findNode("ring")
  m.mask = m.top.findNode("mask")
  m.fill = m.top.findNode("fill")
  m.art = m.top.findNode("art")
  m.topGrad = m.top.findNode("topGrad")
  m.rim = m.top.findNode("rim")
  m.logo = m.top.findNode("logo")
  m.initial = m.top.findNode("initial")
  m.nameLabel = m.top.findNode("nameLabel")
  m.groupLabel = m.top.findNode("groupLabel")
  m.badge = m.top.findNode("badge")
  m.badgeLabel = m.top.findNode("badgeLabel")
  m.nameLabel.font = tvmFont("semibold", tvmTypeSize(32))
  m.groupLabel.font = tvmFont("regular", tvmTypeSize(26))
  m.initial.font = tvmFont("bold", tvmTypeSize(60))
  m.badgeLabel.font = tvmFont("semibold", 24)
  m.logo.observeField("loadStatus", "onLogoLoad")
  layout()
end sub

function channelHue(name as String) as Integer
  lo = 0
  hi = 0
  i = 1
  while i <= Len(name)
    c = Asc(Mid(name, i, 1))
    v = lo * 33 + c
    carry = Int(v / 65536)
    lo = v mod 65536
    hi = (hi * 33 + carry) mod 65536
    i = i + 1
  end while
  return (((hi mod 360) * 65536 + lo) mod 360)
end function

function channelHslHex(hue as Integer, sat as Float, lit as Float) as String
  h = hue mod 360
  if h < 0 then h = h + 360
  c = (1.0 - Abs(2.0 * lit - 1.0)) * sat
  hp = h / 60.0
  sector = Int(hp / 2.0) * 2.0
  frac = hp - sector
  x = c * (1.0 - Abs(frac - 1.0))
  r = 0.0 : g = 0.0 : b = 0.0
  if hp < 1.0
    r = c : g = x
  else if hp < 2.0
    r = x : g = c
  else if hp < 3.0
    g = c : b = x
  else if hp < 4.0
    g = x : b = c
  else if hp < 5.0
    r = x : b = c
  else
    r = c : b = x
  end if
  m0 = lit - c / 2.0
  ri = Int((r + m0) * 255.0 + 0.5)
  gi = Int((g + m0) * 255.0 + 0.5)
  bi = Int((b + m0) * 255.0 + 0.5)
  return "0x" + chHex2(ri) + chHex2(gi) + chHex2(bi) + "FF"
end function

function chHex2(v as Integer) as String
  n = v
  if n < 0 then n = 0
  if n > 255 then n = 255
  d = "0123456789ABCDEF"
  hi = Int(n / 16)
  lo = n mod 16
  return Mid(d, hi + 1, 1) + Mid(d, lo + 1, 1)
end function

function channelWordmark(name as String) as String
  cleaned = name.Trim()
  if cleaned = "" then return "#"
  words = cleaned.Split(" ")
  out = ""
  for each w in words
    t = w.Trim()
    if t <> ""
      out = out + UCase(Left(t, 1))
      if Len(out) >= 3 then exit for
    end if
  end for
  if Len(out) <= 1 and Len(cleaned) >= 2
    out = UCase(Left(cleaned, 3))
  end if
  return out
end function

sub layout()
  if m.ring = invalid then return
  picking = m.top.picking = true
  if picking
    w = 3520
    h = 176
    m.top.width = w
    m.top.height = h
    m.shadow.visible = false
    m.ring.width = w + 16
    m.ring.height = h + 16
    m.ring.translation = [-8, -8]
    m.mask.translation = [8, 8]
    m.mask.maskSize = [3504 * tvmUiScale(), 160 * tvmUiScale()]
    m.fill.width = 3504
    m.fill.height = 160
    m.fill.color = "0x121620FF"
    m.art.width = 220
    m.art.height = 124
    m.art.translation = [20, 18]
    m.topGrad.width = 220 : m.topGrad.height = 124 : m.topGrad.translation = [240, 142]
    m.rim.width = 3504 : m.rim.height = 160 : m.rim.translation = [8, 8]
    m.logo.width = 160
    m.logo.height = 72
    m.logo.translation = [50, 44]
    m.initial.width = 220
    m.initial.height = 124
    m.initial.translation = [20, 18]
    m.nameLabel.width = 2800
    m.nameLabel.height = 56
    m.nameLabel.translation = [280, 32]
    m.groupLabel.visible = true
    m.groupLabel.width = 2800
    m.groupLabel.height = 44
    m.groupLabel.translation = [280, 92]
    m.badge.width = 140
    m.badge.height = 52
    m.badge.translation = [3272, 54]
    m.badgeLabel.width = 140
    m.badgeLabel.height = 52
    m.badgeLabel.translation = [3272, 54]
  else
    w = 480
    h = 270
    m.top.width = w
    m.top.height = h + 66
    m.shadow.visible = false
    m.ring.width = w + 32 : m.ring.height = h + 32 : m.ring.translation = [-16, -16]
    m.mask.translation = [0, 0]
    m.mask.maskSize = [w * tvmUiScale(), h * tvmUiScale()]
    m.fill.width = w : m.fill.height = h
    m.art.width = w : m.art.height = h : m.art.translation = [0, 0]
    m.topGrad.width = w : m.topGrad.height = h : m.topGrad.translation = [w, h]
    m.rim.width = w : m.rim.height = h : m.rim.translation = [0, 0]
    m.logo.width = 304
    m.logo.height = 156
    m.logo.translation = [88, 57]
    m.initial.width = w
    m.initial.height = h
    m.initial.translation = [0, 0]
    m.nameLabel.width = w
    m.nameLabel.height = 50
    m.nameLabel.translation = [0, h + 14]
    m.groupLabel.visible = false
    m.badge.width = 92
    m.badge.height = 42
    m.badge.translation = [w - 110, 18]
    m.badgeLabel.width = 92
    m.badgeLabel.height = 42
    m.badgeLabel.translation = [w - 110, 18]
  end if
  m.body.scaleRotateCenter = [w / 2, h / 2]
  onFocusStyle()
end sub

sub onItem()
  if m.nameLabel = invalid then return
  layout()
  item = m.top.item
  name = aaGet(item, "name", aaGet(item, "title", "Channel"))
  group = aaGet(item, "group", "Live")
  logo = aaGet(item, "logo", "")
  picked = aaGet(item, "picked", false)
  m.nameLabel.text = name
  m.groupLabel.text = group
  hue = channelHue(name)
  m.fill.color = channelHslHex(hue, 0.30, 0.12)
  m.art.color = channelHslHex(hue, 0.42, 0.30)
  m.initial.text = channelWordmark(name)
  if logo <> ""
    m.logo.uri = logo
    m.logo.visible = true
    m.initial.visible = false
  else
    m.logo.uri = ""
    m.logo.visible = false
    m.initial.visible = true
  end if
  picking = m.top.picking = true
  uk = aaGet(item, "geo", "") = "GB"
  m.badge.visible = picking or uk
  m.badgeLabel.visible = picking or uk
  if not picking and uk
    m.badgeLabel.text = "UK"
    m.badge.blendColor = "0xFFFFFF40"
    m.badgeLabel.color = tvmText()
  else if picked = true
    m.badgeLabel.text = "ON"
    m.badge.blendColor = tvmFocus()
    m.badgeLabel.color = tvmAccentInk()
  else
    m.badgeLabel.text = "ADD"
    m.badge.blendColor = "0x00000099"
    m.badgeLabel.color = tvmMuted()
  end if
end sub

sub onFocusStyle()
  if m.ring = invalid then return
  focused = m.top.hasFocusStyle = true
  m.ring.visible = focused
  m.nameLabel.color = tvmMuted()
  if focused then m.nameLabel.color = tvmText()
  if focused and not tvmReduceMotion()
    m.body.scale = [tvmPosterFocusScale(), tvmPosterFocusScale()]
    m.body.translation = [0, -10]
  else
    m.body.scale = [1.0, 1.0]
    m.body.translation = [0, 0]
  end if
end sub

sub onLogoLoad()
  m.logo.visible = m.logo.loadStatus = "ready"
  m.initial.visible = not m.logo.visible
end sub
