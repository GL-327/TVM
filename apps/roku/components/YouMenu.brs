' "You" menu: a glass side panel opened from the profile orb. Root page lists
' TVM Hub, Switch profile, Settings, Account & Plan and Sources. Sources is a
' second page (studio hubs and apps, TVM Premium, Live picks, Live playlist,
' Inputs) so everything the old 17-button ribbon reached stays reachable.
sub init()
  m.top.focusable = true
  m.panel = m.top.findNode("panel")
  m.glass = m.top.findNode("glass")
  m.title = m.top.findNode("title")
  m.subtitle = m.top.findNode("subtitle")
  m.rowsGroup = m.top.findNode("rows")
  m.enter = m.top.findNode("enter")
  m.title.font = tvmFont("bold", tvmExactSize(34))
  m.title.color = tvmText()
  m.subtitle.font = tvmFont("regular", tvmExactSize(22))
  m.subtitle.color = tvmFaint()
  m.page = "root"
  m.col = 0
  m.seq = 0
  m.rows = []
  m.spec = []
  buildPage()
  if m.enter <> invalid and not tvmReduceMotion() then m.enter.control = "start"
end sub

' Rows as the Windows profile menu draws them: a 272px glass popover under the profile orb, 44px rows, the person
' watching first (avatar, name, a tick, lit blue), a rule, then the places to go.
sub buildPage()
  while m.rowsGroup.getChildCount() > 0
    m.rowsGroup.removeChildIndex(0)
  end while
  m.rows = []
  if m.page = "sources"
    m.spec = tvmSourcesMenuSpec()
  else
    root = tvmYouMenuSpec()
    m.spec = []
    for each entry in root
      if entry.id = "profiles" then m.spec.Push(entry)
    end for
    for each entry in root
      if entry.id <> "profiles" then m.spec.Push(entry)
    end for
  end if
  if m.global.hasField("kidsProfile") and m.global.kidsProfile
    m.spec = [{ id: "profiles", label: "Switch profile", detail: "Choose who is watching" }]
  else if m.page = "root"
    m.spec.Push({ id: "services", label: "Services", detail: "Your streaming channels" })
  end if
  rowW = 640
  rowH = 112
  pitch = 120
  icons = { hub: "inputs", settings: "settings", account: "profile", sources: "live", services: "apps", apps: "apps", premium: "profile", "live-picks": "live", "live-playlist": "live", inputs: "inputs" }
  profileName = ""
  if m.global.hasField("profileName") then profileName = asText(m.global.profileName)
  if profileName = "" then profileName = "Profile"
  y = 0
  i = 0
  while i < m.spec.Count()
    isProfile = (m.page = "root" and m.spec[i].id = "profiles")
    if i = 1 and m.page = "root" and m.spec[0].id = "profiles"
      rule = CreateObject("roSGNode", "Rectangle")
      rule.translation = [24, y + 6] : rule.width = rowW - 48 : rule.height = 2 : rule.color = "0xFFFFFF1C"
      m.rowsGroup.appendChild(rule)
      y = y + 16
    end if
    row = CreateObject("roSGNode", "Group")
    row.translation = [0, y]
    hl = CreateObject("roSGNode", "GlassPanel")
    hl.width = rowW
    hl.height = rowH
    hl.shape = "tab"
    hl.tintColor = "0xF5F7FAFF"
    hl.visible = false
    row.appendChild(hl)
    textX = 24
    avatar = invalid
    avatarLetter = invalid
    check = invalid
    icon = invalid
    if isProfile
      avatar = CreateObject("roSGNode", "Poster")
      avatar.uri = "pkg:/images/glass/dot.png"
      avatar.blendColor = "0x2F6BFFFF"
      avatar.translation = [28, 16] : avatar.width = 80 : avatar.height = 80
      row.appendChild(avatar)
      avatarLetter = CreateObject("roSGNode", "Label")
      avatarLetter.text = UCase(Left(profileName, 1))
      avatarLetter.font = tvmFont("bold", 44)
      avatarLetter.color = "0xFFFFFFFF"
      avatarLetter.translation = [28, 16] : avatarLetter.width = 80 : avatarLetter.height = 80
      avatarLetter.horizAlign = "center" : avatarLetter.vertAlign = "center"
      row.appendChild(avatarLetter)
      check = CreateObject("roSGNode", "Label")
      check.text = "•"
      check.font = tvmFont("bold", 48)
      check.color = "0xF5F7FAFF"
      check.translation = [rowW - 96, 0] : check.width = 56 : check.height = rowH
      check.horizAlign = "right" : check.vertAlign = "center"
      row.appendChild(check)
      textX = 136
    else
      iconName = ""
      if icons.DoesExist(m.spec[i].id) then iconName = icons[m.spec[i].id]
      if iconName <> ""
        icon = CreateObject("roSGNode", "Poster")
        icon.uri = "pkg:/images/icons/" + iconName + ".png"
        icon.translation = [28, 16] : icon.width = 80 : icon.height = 80
        icon.blendColor = "0xE6EBF2FF"
        row.appendChild(icon)
      end if
      textX = 136
    end if
    title = CreateObject("roSGNode", "Label")
    if isProfile then title.text = profileName else title.text = m.spec[i].label
    title.font = tvmFont("bold", 48)
    title.color = tvmText()
    title.translation = [textX, 0]
    title.width = rowW - textX - 100
    title.height = rowH
    title.vertAlign = "center"
    row.appendChild(title)
    m.rowsGroup.appendChild(row)
    m.rows.Push({ hl: hl, title: title, icon: icon, avatar: avatar, check: check })
    y = y + pitch
    i = i + 1
  end while
  m.glass.height = y + 32 + 4
  if m.col > m.spec.Count() - 1 then m.col = m.spec.Count() - 1
  paintFocus()
end sub

sub paintFocus()
  i = 0
  while i < m.rows.Count()
    focused = (i = m.col)
    m.rows[i].hl.visible = focused
    m.rows[i].hl.focused = focused
    if focused
      m.rows[i].title.color = "0x111318FF"
      if m.rows[i].check <> invalid then m.rows[i].check.color = "0x111318FF"
      if m.rows[i].icon <> invalid then m.rows[i].icon.blendColor = "0x111318FF"
    else
      m.rows[i].title.color = tvmText()
      if m.rows[i].check <> invalid then m.rows[i].check.color = "0xF5F7FAFF"
      if m.rows[i].icon <> invalid then m.rows[i].icon.blendColor = "0xA9B0BCFF"
    end if
    i = i + 1
  end while
  if m.page = "sources"
    m.top.focusKey = "sources:" + m.spec[m.col].id
  else
    m.top.focusKey = "root:" + m.spec[m.col].id
  end if
end sub

sub onRestoreKey()
  key = m.top.restoreKey
  if key = invalid or key = "" then return
  parsed = parseFocusKey(key)
  want = "root"
  if m.page = "sources" then want = "sources"
  if parsed.zone <> want then return
  i = 0
  while i < m.spec.Count()
    if m.spec[i].id = parsed.a
      m.col = i
      paintFocus()
      return
    end if
    i = i + 1
  end while
end sub

sub emit(kind as String, id as String)
  m.seq = m.seq + 1
  m.top.action = { type: kind, id: id, seq: m.seq }
end sub

function onKeyEvent(key as String, press as Boolean) as Boolean
  tvmKeySound(key, press)
  if not press then return false
  intent = intentFromKey(key)
  if intent = "" then return true
  if intent = "back"
    if m.page = "sources"
      m.page = "root"
      m.col = 0
      buildPage()
      for i = 0 to m.spec.Count() - 1
        if m.spec[i].id = "sources" then m.col = i
      end for
      paintFocus()
      return true
    end if
    return false
  end if
  if intent = "up" and m.col > 0
    m.col = m.col - 1
    paintFocus()
  else if intent = "down" and m.col < m.spec.Count() - 1
    m.col = m.col + 1
    paintFocus()
  else if intent = "select"
    id = m.spec[m.col].id
    if m.page = "root" and id = "sources"
      m.page = "sources"
      m.col = 0
      buildPage()
    else
      emit("select", id)
    end if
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
