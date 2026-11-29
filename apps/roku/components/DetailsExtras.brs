sub onExtras()
  if m.picker = invalid then return
  extras = m.top.extras
  label = m.top.findNode("comingUp")
  label.font = tvmFontMeta()
  label.text = "" : label.visible = false
  nextEp = aaGet(extras, "next", invalid)
  if nextEp <> invalid
    stamp = asText(aaGet(nextEp, "airstamp", ""))
    if stamp <> ""
      dt = CreateObject("roDateTime") : dt.FromISO8601String(stamp) : dt.ToLocalTime()
      weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
      months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
      label.text = "Coming up: New episode " + weekdays[dt.GetDayOfWeek()] + ", " + dt.GetDayOfMonth().ToStr() + " " + months[dt.GetMonth() - 1]
      label.visible = true
    end if
  end if
  english = asText(aaGet(extras, "english", ""))
  if english <> "" and english <> asText(aaGet(m.top.item, "title", "")) then m.kicker.text = "ANIME  " + english
  m.collectionItems = []
  collection = aaGet(extras, "collection", {})
  if not m.seriesLike then m.collectionItems = aaArray(collection, "items")
  host = m.top.findNode("collectionHost")
  while host.getChildCount() > 0
    host.removeChildIndex(0)
  end while
  m.collectionRail = invalid
  m.collectionCards = []
  if m.collectionItems.Count() >= 1
    m.collectionName = asText(aaGet(collection, "name", "Collection")) + " collection"
    if m.collectionCol = invalid then m.collectionCol = 0
    if m.collectionCol >= m.collectionItems.Count() then m.collectionCol = 0
    if m.pendingCollectionId <> invalid and m.pendingCollectionId <> ""
      for i = 0 to m.collectionItems.Count() - 1
        if m.collectionItems[i].id = m.pendingCollectionId then m.zone = "collection" : m.collectionCol = i
      end for
      m.pendingCollectionId = ""
    end if
    m.collectionFirst = 0
    m.collectionRail = host
    paintCollection()
    paintFocus()
  else if m.zone = "collection"
    m.zone = "actions" : paintFocus()
  end if
end sub

' The franchise row as the Windows page draws it: a heading, then glass cards 9.5rem by 17rem, 10.5rem apart, each
' with its poster inset 0.3rem and its title under it.
sub paintCollection()
  host = m.top.findNode("collectionHost")
  while host.getChildCount() > 0
    host.removeChildIndex(0)
  end while
  m.collectionCards = []
  if m.collectionItems = invalid or m.collectionItems.Count() = 0 then return
  heading = CreateObject("roSGNode", "Label")
  heading.font = tvmFont("bold", tvmExactSize(42))
  heading.color = tvmText()
  heading.text = m.collectionName
  heading.translation = [192, 0]
  heading.width = 3000
  heading.height = 64
  host.appendChild(heading)
  maxCards = 10
  if m.collectionFirst = invalid then m.collectionFirst = 0
  if m.collectionCol < m.collectionFirst then m.collectionFirst = m.collectionCol
  if m.collectionCol > m.collectionFirst + maxCards - 1 then m.collectionFirst = m.collectionCol - maxCards + 1
  last = m.collectionFirst + maxCards - 1
  if last > m.collectionItems.Count() - 1 then last = m.collectionItems.Count() - 1
  for i = m.collectionFirst to last
    item = m.collectionItems[i]
    card = CreateObject("roSGNode", "Group")
    card.translation = [192 + (i - m.collectionFirst) * 336, 90]
    ring = CreateObject("roSGNode", "Poster")
    ring.uri = "pkg:/images/glass/focus-ring.9.png"
    ring.translation = [-12, -12]
    ring.width = 328 : ring.height = 568
    ring.visible = false
    card.appendChild(ring)
    bg = CreateObject("roSGNode", "GlassPanel")
    bg.shape = "card"
    bg.width = 304 : bg.height = 544
    bg.tintColor = "0x12141ABD"
    card.appendChild(bg)
    mask = CreateObject("roSGNode", "MaskGroup")
    mask.translation = [10, 10]
    mask.maskUri = "pkg:/images/glass/mask-portrait.png"
    mask.maskSize = [285 * tvmUiScale(), 426 * tvmUiScale()]
    fill = CreateObject("roSGNode", "Rectangle")
    fill.width = 285 : fill.height = 426 : fill.color = "0x181E2BFF"
    mask.appendChild(fill)
    art = CreateObject("roSGNode", "Poster")
    art.width = 285 : art.height = 426
    art.loadWidth = 285 : art.loadHeight = 426
    art.loadDisplayMode = "scaleToZoom"
    art.uri = preferPosterUri(item)
    mask.appendChild(art)
    card.appendChild(mask)
    lbl = CreateObject("roSGNode", "Label")
    lbl.font = tvmFont("bold", tvmExactSize(29))
    lbl.color = tvmText()
    lbl.text = asText(aaGet(item, "title", ""))
    lbl.translation = [16, 448]
    lbl.width = 272 : lbl.height = 80
    lbl.wrap = true : lbl.maxLines = 2
    card.appendChild(lbl)
    host.appendChild(card)
    m.collectionCards.Push({ index: i, ring: ring, bg: bg })
  end for
  paintCollectionFocus()
end sub

sub paintCollectionFocus()
  if m.collectionCards = invalid then return
  for each card in m.collectionCards
    on = (m.zone = "collection" and card.index = m.collectionCol)
    card.ring.visible = on
    card.bg.focused = on
    if on then card.bg.tintColor = tvmGlassTintFocused() else card.bg.tintColor = "0x12141ABD"
  end for
end sub

function handleCollectionIntent(intent as String) as Boolean
  if m.collectionRail = invalid then return false
  if m.zone = "actions" and intent = "down"
    m.zone = "collection" : m.collectionCol = 0 : paintFocus()
    paintCollection()
    m.top.focusKey = "collection:" + m.collectionItems[m.collectionCol].id
    return true
  end if
  if m.zone <> "collection" then return false
  if intent = "back" or intent = "up"
    m.zone = "actions" : paintFocus() : paintCollectionFocus()
    return true
  end if
  if intent = "left" and m.collectionCol > 0 then m.collectionCol = m.collectionCol - 1
  if intent = "right" and m.collectionCol < m.collectionItems.Count() - 1 then m.collectionCol = m.collectionCol + 1
  paintCollection()
  m.top.focusKey = "collection:" + m.collectionItems[m.collectionCol].id
  if intent = "select" then emit("collection-details", { item: m.collectionItems[m.collectionCol] })
  return true
end function
