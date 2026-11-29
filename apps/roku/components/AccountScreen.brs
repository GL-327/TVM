' Account gate for 10-foot TV: Screen T1 (QR code + short URL + 8-char code)
' and Windows-matched Sign In (email/username -> password) and unified Create Account card,
' plus waiting, paused, email verify, terms acceptance, and Privacy & terms reader.

sub init()
  m.top.focusable = true
  m.card = m.top.findNode("card")
  m.lockup = m.top.findNode("lockup")
  m.phoneGroup = m.top.findNode("phoneGroup")
  m.cardGroup = m.top.findNode("cardGroup")

  m.phoneHeading = m.top.findNode("phoneHeading")
  m.phoneLead = m.top.findNode("phoneLead")
  m.qrCode = m.top.findNode("qrCode")
  m.qrLoading = m.top.findNode("qrLoading")
  m.qrLoadingLabel = m.top.findNode("qrLoadingLabel")
  m.urlCaption = m.top.findNode("urlCaption")
  m.codeLabel = m.top.findNode("codeLabel")
  m.pollSpinner = m.top.findNode("pollSpinner")
  m.pollDot = m.top.findNode("pollDot")
  m.pollLabel = m.top.findNode("pollLabel")
  m.phoneRightTitle = m.top.findNode("phoneRightTitle")
  m.phoneRightBody = m.top.findNode("phoneRightBody")
  m.btnUseForm = m.top.findNode("btnUseForm")
  m.btnNewCode = m.top.findNode("btnNewCode")
  m.btnPhonePrivacy = m.top.findNode("btnPhonePrivacy")
  m.phoneError = m.top.findNode("phoneError")

  m.kickerLabel = m.top.findNode("kickerLabel")
  m.headingLabel = m.top.findNode("headingLabel")
  m.ledeLabel = m.top.findNode("ledeLabel")
  m.emailChipRow = m.top.findNode("emailChipRow")
  m.emailChipGlass = m.top.findNode("emailChipGlass")
  m.emailChipText = m.top.findNode("emailChipText")
  m.btnChipChange = m.top.findNode("btnChipChange")
  m.settledPhase = ""

  m.regNameGroup = m.top.findNode("regNameGroup")
  m.regNameCaption = m.top.findNode("regNameCaption")
  m.regNameGlass = m.top.findNode("regNameGlass")
  m.regNameRing = m.top.findNode("regNameRing")
  m.regNameValue = m.top.findNode("regNameValue")

  m.regEmailGroup = m.top.findNode("regEmailGroup")
  m.regEmailCaption = m.top.findNode("regEmailCaption")
  m.regEmailGlass = m.top.findNode("regEmailGlass")
  m.regEmailRing = m.top.findNode("regEmailRing")
  m.regEmailValue = m.top.findNode("regEmailValue")

  m.wellGroup = m.top.findNode("wellGroup")
  m.wellCaption = m.top.findNode("wellCaption")
  m.wellGlass = m.top.findNode("wellGlass")
  m.wellRing = m.top.findNode("wellRing")
  m.wellValue = m.top.findNode("wellValue")
  m.wellHint = m.top.findNode("wellHint")
  m.wellHelper = m.top.findNode("wellHelper")
  m.wellError = m.top.findNode("wellError")

  m.regInviteGroup = m.top.findNode("regInviteGroup")
  m.regInviteCaption = m.top.findNode("regInviteCaption")
  m.regInviteGlass = m.top.findNode("regInviteGlass")
  m.regInviteRing = m.top.findNode("regInviteRing")
  m.regInviteValue = m.top.findNode("regInviteValue")

  m.checkGroup = m.top.findNode("checkGroup")
  m.checkGlass = m.top.findNode("checkGlass")
  m.checkRing = m.top.findNode("checkRing")
  m.checkBox = m.top.findNode("checkBox")
  m.checkMark = m.top.findNode("checkMark")
  m.checkLabel = m.top.findNode("checkLabel")
  m.checkError = m.top.findNode("checkError")

  m.statusPillRow = m.top.findNode("statusPillRow")
  m.statusPillGlass = m.top.findNode("statusPillGlass")
  m.statusDot = m.top.findNode("statusDot")
  m.statusPillText = m.top.findNode("statusPillText")

  m.readerGroup = m.top.findNode("readerGroup")
  m.readerGlass = m.top.findNode("readerGlass")
  m.readerBody = m.top.findNode("readerBody")
  m.readerPageLabel = m.top.findNode("readerPageLabel")
  m.resetQr = m.top.findNode("resetQr")
  m.resetUrlLabel = m.top.findNode("resetUrlLabel")
  m.verifyPlainStatus = m.top.findNode("verifyPlainStatus")

  m.bannerLabel = m.top.findNode("bannerLabel")
  m.subNoteLabel = m.top.findNode("subNoteLabel")
  m.cardDivider = m.top.findNode("cardDivider")

  m.btnPrimary = m.top.findNode("btnPrimary")
  m.btnShowPass = m.top.findNode("btnShowPass")
  m.btnForgot = m.top.findNode("btnForgot")
  m.btnPrevPage = m.top.findNode("btnPrevPage")
  m.btnNextPage = m.top.findNode("btnNextPage")
  m.btnSecondary1 = m.top.findNode("btnSecondary1")
  m.btnSecondary2 = m.top.findNode("btnSecondary2")
  m.btnLink = m.top.findNode("btnLink")
  m.spinnerTimer = m.top.findNode("spinnerTimer")

  m.row = 0
  m.col = 0
  m.seq = 0
  m.pageIndex = 0
  m.lastPhase = ""
  m.forgotNoteVisible = false
  m.spinDeg = 0
  m.termsPages = []

  styleText()
  if m.spinnerTimer <> invalid then m.spinnerTimer.observeField("fire", "onSpinnerTick")
  m.top.observeField("visible", "onVisibleChange")
  if m.global <> invalid and m.global.hasField("reduceMotion")
    m.global.observeField("reduceMotion", "syncSpinner")
    if m.global.hasField("typing") then m.global.observeField("typing", "syncSpinner")
  end if
  paint()
end sub

sub styleText()
  m.phoneHeading.font = tvmFont("bold", 56)
  m.phoneHeading.color = tvmText()
  m.phoneLead.font = tvmFont("regular", 32)
  m.phoneLead.color = tvmMuted()
  m.qrLoadingLabel.font = tvmFont("medium", 30)
  m.qrLoadingLabel.color = tvmMuted()
  m.urlCaption.font = tvmFont("regular", 30)
  m.urlCaption.color = tvmMuted()
  m.codeLabel.font = tvmFont("bold", 72)
  m.codeLabel.color = tvmGlassInk()
  m.pollLabel.font = tvmFont("regular", 30)
  m.pollLabel.color = tvmMuted()
  m.phoneRightTitle.font = tvmFont("bold", 44)
  m.phoneRightTitle.color = tvmText()
  m.phoneRightBody.font = tvmFont("regular", 30)
  m.phoneRightBody.color = tvmMuted()
  m.phoneError.font = tvmFont("regular", 28)
  m.phoneError.color = tvmDanger()

  m.kickerLabel.font = tvmFont("semibold", 24)
  m.kickerLabel.color = tvmMuted()
  m.headingLabel.font = tvmFont("bold", 52)
  m.headingLabel.color = tvmText()
  m.ledeLabel.font = tvmFont("regular", 30)
  m.ledeLabel.color = tvmMuted()
  m.emailChipText.font = tvmFont("regular", 28)
  m.emailChipText.color = tvmText()

  m.regNameCaption.font = tvmFont("semibold", 27)
  m.regNameCaption.color = tvmText()
  m.regNameValue.font = tvmFont("regular", 30)
  m.regNameValue.color = tvmText()

  m.regEmailCaption.font = tvmFont("semibold", 27)
  m.regEmailCaption.color = tvmText()
  m.regEmailValue.font = tvmFont("regular", 30)
  m.regEmailValue.color = tvmText()

  m.wellCaption.font = tvmFont("semibold", 27)
  m.wellCaption.color = tvmText()
  m.wellValue.font = tvmFont("regular", 30)
  m.wellValue.color = tvmText()
  m.wellHint.font = tvmFont("regular", 24)
  m.wellHint.color = tvmFaint()
  m.wellHelper.font = tvmFont("regular", 26)
  m.wellHelper.color = tvmFaint()
  m.wellError.font = tvmFont("regular", 26)
  m.wellError.color = tvmDanger()

  m.regInviteCaption.font = tvmFont("semibold", 27)
  m.regInviteCaption.color = tvmText()
  m.regInviteValue.font = tvmFont("regular", 30)
  m.regInviteValue.color = tvmText()

  m.checkMark.font = tvmFont("bold", 28)
  m.checkMark.color = "0xFFFFFFFF"
  m.checkLabel.font = tvmFont("regular", 28)
  m.checkLabel.color = tvmText()
  m.checkError.font = tvmFont("regular", 26)
  m.checkError.color = tvmDanger()

  m.statusPillText.font = tvmFont("regular", 28)
  m.statusPillText.color = tvmText()

  m.readerBody.font = tvmFont("regular", 30)
  m.readerBody.color = tvmText()
  m.readerPageLabel.font = tvmFont("regular", 26)
  m.readerPageLabel.color = tvmMuted()
  if m.resetUrlLabel <> invalid
    m.resetUrlLabel.font = tvmFont("regular", 28)
    m.resetUrlLabel.color = tvmText()
  end if
  if m.verifyPlainStatus <> invalid
    m.verifyPlainStatus.font = tvmFont("regular", 28)
    m.verifyPlainStatus.color = tvmText()
  end if

  m.bannerLabel.font = tvmFont("regular", 26)
  m.bannerLabel.color = tvmDanger()
  m.subNoteLabel.font = tvmFont("regular", 26)
  m.subNoteLabel.color = tvmMuted()
end sub

sub onPhase()
  phase = asText(m.top.phase)
  if phase <> m.lastPhase
    m.lastPhase = phase
    m.top.focusKey = ""
    m.row = 0
    m.col = 0
    m.forgotNoteVisible = false
    if phase = "terms" or phase = "privacy" then m.pageIndex = 0
    if phase = "signin_password" then m.row = 1
    if phase = "register_name" then m.row = 0
    if phase = "register_email" then m.row = 1
    if phase = "register_password" then m.row = 2
    if phase = "register_invite" then m.row = 3
    if phase = "register_terms" then m.row = 4
  end if
  paint()
  syncSpinner()
end sub

sub onFieldChange()
  paint()
end sub

sub onQrChange()
  urlComplete = asText(m.top.verifyUrlComplete)
  if urlComplete <> ""
    m.qrCode.value = urlComplete
    m.qrCode.visible = true
    m.qrLoading.visible = false
    m.qrLoadingLabel.visible = false
  else
    m.qrCode.visible = false
    m.qrLoading.visible = true
    m.qrLoadingLabel.visible = true
  end if
  if m.resetQr <> invalid
    resetUrl = asText(m.top.resetUrl)
    if resetUrl <> "" then m.resetQr.value = resetUrl
  end if
  paint()
end sub

sub onTermsDocChange()
  buildTermsPages()
  paint()
end sub

sub onVisibleChange()
  syncSpinner()
end sub

sub syncSpinner()
  if m.spinnerTimer = invalid then return
  shouldSpin = (m.top.visible = true and asText(m.top.phase) = "phone" and asText(m.top.pollState) = "waiting" and not tvmReduceMotion())
  if shouldSpin
    m.spinnerTimer.control = "start"
  else
    m.spinnerTimer.control = "stop"
  end if
end sub

sub onSpinnerTick()
  if m.pollSpinner = invalid then return
  m.spinDeg = (m.spinDeg + 0.35)
  if m.spinDeg >= 6.283 then m.spinDeg = 0
  m.pollSpinner.rotation = m.spinDeg
end sub

sub onRestoreKey()
  key = asText(m.top.restoreKey)
  if key = "" then return
  grid = focusGrid()
  r = 0
  while r < grid.Count()
    c = 0
    while c < grid[r].Count()
      if grid[r][c] = key
        m.row = r
        m.col = c
        paint()
        return
      end if
      c = c + 1
    end while
    r = r + 1
  end while
end sub

sub buildTermsPages()
  m.termsPages = tvmTermsPages(m.top.termsDoc)
  if m.pageIndex > m.termsPages.Count() - 1 then m.pageIndex = 0
  if m.pageIndex < 0 then m.pageIndex = 0
end sub

sub hideAllCardControls()
  m.kickerLabel.visible = false
  m.emailChipRow.visible = false
  m.regNameGroup.visible = false
  m.regEmailGroup.visible = false
  m.wellGroup.visible = false
  m.regInviteGroup.visible = false
  m.checkGroup.visible = false
  m.statusPillRow.visible = false
  m.readerGroup.visible = false
  m.cardDivider.visible = false
  if m.resetQr <> invalid then m.resetQr.visible = false
  if m.resetUrlLabel <> invalid then m.resetUrlLabel.visible = false
  if m.verifyPlainStatus <> invalid then m.verifyPlainStatus.visible = false
  m.bannerLabel.text = ""
  m.bannerLabel.visible = false
  m.subNoteLabel.text = ""
  m.subNoteLabel.visible = false
  m.btnPrimary.visible = false
  m.btnShowPass.visible = false
  m.btnForgot.visible = false
  m.btnPrevPage.visible = false
  m.btnNextPage.visible = false
  m.btnSecondary1.visible = false
  m.btnSecondary2.visible = false
  m.btnLink.visible = false
  for each btn in [m.btnUseForm, m.btnNewCode, m.btnPhonePrivacy, m.btnChipChange, m.btnPrimary, m.btnShowPass, m.btnForgot, m.btnPrevPage, m.btnNextPage, m.btnSecondary1, m.btnSecondary2, m.btnLink]
    btn.hasFocusStyle = false
    btn.active = false
    btn.disabled = false
    btn.hideDisabledHint = true
  end for
  m.btnUseForm.accent = true
  m.btnUseForm.accentColor = "0x2F6BFFF2"
  m.regNameRing.visible = false
  m.regEmailRing.visible = false
  m.wellRing.visible = false
  m.regInviteRing.visible = false
  m.checkRing.visible = false
end sub

' Maps the active phase into rows of logical focus ids so Left/Right/Up/Down stay deterministic.
function focusGrid() as Object
  phase = asText(m.top.phase)
  if phase = "checking" or phase = "" then return []
  if phase = "phone" then return [["btnUseForm"], ["btnNewCode"], ["btnPhonePrivacy"]]
  if phase = "signin_email" then return [["well"], ["btnPrimary"], ["btnSecondary2"], ["btnSecondary1"], ["btnLink"]]
  if phase = "signin_password" then return [["chipChange"], ["well", "btnShowPass"], ["btnPrimary"], ["btnForgot"], ["btnSecondary1"], ["btnLink"]]
  if Left(phase, 9) = "register_"
    return [["wellName"], ["wellEmail"], ["well", "btnShowPass"], ["wellInvite"], ["check", "btnLink"], ["btnPrimary"], ["btnSecondary1"], ["btnSecondary2"]]
  end if
  if phase = "waiting" or phase = "unreachable" then return [["btnPrimary"], ["btnSecondary1"], ["btnLink"]]
  if phase = "suspended" then return [["btnSecondary1"], ["btnLink"]]
  if phase = "check_inbox" or phase = "verify" then return [["btnPrimary"], ["btnSecondary1"], ["btnSecondary2"], ["btnLink"]]
  if phase = "forgot" then return [["btnPrimary"], ["btnSecondary1"]]
  if phase = "terms"
    row = []
    if m.pageIndex > 0 then row.Push("btnPrevPage")
    if m.pageIndex < m.termsPages.Count() - 1 then row.Push("btnNextPage")
    grid = []
    if row.Count() > 0 then grid.Push(row)
    if not (m.top.busy = true) then grid.Push(["btnPrimary"])
    grid.Push(["btnSecondary1"])
    return grid
  end if
  if phase = "privacy"
    row = []
    if m.pageIndex > 0 then row.Push("btnPrevPage")
    if m.pageIndex < m.termsPages.Count() - 1 then row.Push("btnNextPage")
    grid = []
    if row.Count() > 0 then grid.Push(row)
    grid.Push(["btnPrimary"])
    return grid
  end if
  return []
end function

sub paint()
  phase = asText(m.top.phase)
  if phase = "" then phase = "checking"
  prevFocusId = asText(m.top.focusKey)
  busy = (m.top.busy = true)
  hideAllCardControls()

  if phase = "phone"
    m.phoneGroup.visible = true
    m.cardGroup.visible = false
    m.card.width = 3040
    m.card.height = 1420
    m.card.translation = [400, 320]
    m.lockup.translation = [540, 376]
    paintPhonePhase(busy)
    grid = focusGrid()
    reconcileFocusId(grid, prevFocusId)
    applyFocusStyle(grid)
    settleButtonsOnPhaseChange(phase)
    return
  end if

  m.phoneGroup.visible = false
  m.cardGroup.visible = true
  paintSingleCardPhase(phase, busy)
  grid = focusGrid()
  reconcileFocusId(grid, prevFocusId)
  applyFocusStyle(grid)
  settleButtonsOnPhaseChange(phase)
end sub

' A button animating while its group was hidden kept its focused lift when the group came back
' (Privacy & terms looked selected after Back). On a new phase every button jumps to its real size.
sub settleButtonsOnPhaseChange(phase as String)
  if m.settledPhase = phase then return
  m.settledPhase = phase
  for each btn in [m.btnUseForm, m.btnNewCode, m.btnPhonePrivacy, m.btnChipChange, m.btnPrimary, m.btnShowPass, m.btnForgot, m.btnPrevPage, m.btnNextPage, m.btnSecondary1, m.btnSecondary2, m.btnLink]
    btn.settle = true
  end for
end sub

sub reconcileFocusId(grid as Object, targetId as String)
  if targetId = "" or grid.Count() = 0 then return
  r = 0
  while r < grid.Count()
    c = 0
    while c < grid[r].Count()
      if grid[r][c] = targetId
        m.row = r
        m.col = c
        return
      end if
      c = c + 1
    end while
    r = r + 1
  end while
end sub

sub paintPhonePhase(busy as Boolean)
  displayUrl = tvmFormatVerifyUrl(asText(m.top.verifyUrl))
  code = tvmFormatDeviceCode(asText(m.top.userCode))
  if displayUrl <> ""
    m.urlCaption.text = "Or go to " + displayUrl + " and enter"
  else
    m.urlCaption.text = "Or enter the code below once loaded"
  end if
  if code <> ""
    m.codeLabel.text = code
  else
    m.codeLabel.text = "—"
  end if
  urlComplete = asText(m.top.verifyUrlComplete)
  hasQr = (urlComplete <> "")
  m.qrCode.visible = hasQr
  m.qrLoading.visible = not hasQr
  m.qrLoadingLabel.visible = not hasQr

  pollState = asText(m.top.pollState)
  pollNote = asText(m.top.pollNote)
  if pollState = "error" or pollState = "rate_limited"
    m.qrLoadingLabel.text = "Code unavailable"
  else
    m.qrLoadingLabel.text = "Getting code..."
  end if
  m.pollSpinner.visible = (pollState = "waiting" and not tvmReduceMotion())
  m.pollDot.visible = not m.pollSpinner.visible
  if pollState = "approved"
    m.pollDot.color = tvmSuccess()
    m.pollLabel.color = tvmSuccess()
    if pollNote = "" then pollNote = "You're in"
  else if pollState = "error" or pollState = "rate_limited"
    m.pollDot.color = tvmWarning()
    m.pollLabel.color = tvmWarning()
  else
    m.pollDot.color = "0x9FE7FFFF"
    m.pollLabel.color = tvmMuted()
    if pollNote = "" then pollNote = "Waiting for you..."
  end if
  m.pollLabel.text = pollNote

  err = asText(m.top.status)
  m.phoneError.text = err
  m.phoneError.visible = (err <> "")
  m.btnUseForm.accent = true
  m.btnUseForm.accentColor = "0x2F6BFFF2"
  m.btnNewCode.disabled = busy
end sub

sub paintSingleCardPhase(phase as String, busy as Boolean)
  wideReader = (phase = "terms" or phase = "privacy")
  cardW = 880
  cardX = 1480
  innerX = 1536
  innerW = 768
  if wideReader
    cardW = 2480
    cardX = 680
    innerX = 840
    innerW = 2160
  end if
  m.kickerLabel.translation = [innerX, 392]
  m.kickerLabel.width = innerW
  m.headingLabel.translation = [innerX, 456]
  m.headingLabel.width = innerW
  m.ledeLabel.translation = [innerX, 530]
  m.ledeLabel.width = innerW
  m.ledeLabel.visible = true

  email = asText(m.top.emailDetail)
  signedAs = asText(m.top.signedAs)
  fieldError = asText(m.top.fieldError)
  banner = asText(m.top.status)
  cardY = 580
  cardH = 920

  if phase = "checking"
    m.headingLabel.text = "Checking your sign-in..."
    m.ledeLabel.text = "Just a moment."
    cardH = 380
    cardY = 890
  else if phase = "signin_email"
    m.headingLabel.text = "Sign in to TVM"
    m.ledeLabel.text = "Enter your email or username to continue."
    m.wellGroup.visible = true
    m.wellGroup.translation = [innerX, 606]
    m.wellGlass.height = 96
    m.wellRing.height = 120
    m.wellCaption.text = "Email or username"
    paintWellValue(email, "you@example.com", fieldError, "")
    errShift = 0
    if fieldError <> "" then errShift = 44
    placeButton(m.btnPrimary, innerX, 782 + errShift, innerW, 96, "Continue", true, busy, "")
    placeButton(m.btnSecondary2, innerX, 898 + errShift, innerW, 60, "New here? Create an account", false, false, "0x7DA8FFFF")
    placeButton(m.btnSecondary1, innerX, 962 + errShift, innerW, 60, "Sign in with phone instead", false, false, "0x7DA8FFFF")
    m.cardDivider.visible = true
    m.cardDivider.translation = [innerX, 1042 + errShift]
    m.cardDivider.width = innerW
    placeButton(m.btnLink, innerX, 1058 + errShift, innerW, 60, "Privacy & terms", false, false, "0xC4C4C4FF")
    cardH = 860 + errShift
    cardY = Int((2160 - cardH) / 2)
  else if phase = "signin_password"
    m.headingLabel.text = "Enter your password"
    m.ledeLabel.visible = false
    m.emailChipRow.visible = true
    m.emailChipRow.translation = [innerX, 534]
    m.emailChipText.text = email
    m.btnChipChange.visible = true
    m.wellGroup.visible = true
    m.wellGroup.translation = [innerX, 636]
    m.wellGlass.height = 96
    m.wellRing.height = 120
    m.wellCaption.text = "Password"
    paintPasswordWell(fieldError, "")
    placeButton(m.btnShowPass, innerX + 616, 692, 136, 68, showPassLabel(), false, false, "0xC4C4C4FF")
    errShift = 0
    if fieldError <> "" then errShift = 44
    lbl = "Sign in"
    if busy then lbl = "Signing in..."
    placeButton(m.btnPrimary, innerX, 812 + errShift, innerW, 96, lbl, true, busy, "")
    placeButton(m.btnForgot, innerX, 926 + errShift, innerW, 60, "Forgot password?", false, false, "0xC4C4C4FF")
    if banner = "" and m.forgotNoteVisible then banner = "Ask the owner to reset it."
    paintBanner(banner, innerX, 990 + errShift, innerW, m.forgotNoteVisible and fieldError = "")
    noteShift = 0
    if banner <> "" then noteShift = 44
    placeButton(m.btnSecondary1, innerX, 992 + errShift + noteShift, innerW, 60, "Sign in with phone instead", false, false, "0x7DA8FFFF")
    m.cardDivider.visible = true
    m.cardDivider.translation = [innerX, 1068 + errShift + noteShift]
    m.cardDivider.width = innerW
    placeButton(m.btnLink, innerX, 1084 + errShift + noteShift, innerW, 60, "Privacy & terms", false, false, "0xC4C4C4FF")
    cardH = 888 + errShift + noteShift
    cardY = Int((2160 - cardH) / 2)
  else if Left(phase, 9) = "register_"
    m.headingLabel.text = "Create your account"
    m.ledeLabel.text = "Access opens once the app owner approves you."

    m.regNameGroup.visible = true
    m.regNameGroup.translation = [innerX, 594]
    paintAuxWell(m.regNameValue, asText(m.top.nameDetail), "Your name (optional)")

    m.regEmailGroup.visible = true
    m.regEmailGroup.translation = [innerX, 742]
    paintAuxWell(m.regEmailValue, email, "you@example.com")

    m.wellGroup.visible = true
    m.wellGroup.translation = [innerX, 890]
    m.wellGlass.height = 88
    m.wellRing.height = 112
    m.wellCaption.text = "Password"
    passErr = ""
    otherErr = fieldError
    if phase = "register_password"
      passErr = fieldError
      otherErr = ""
    end if
    paintPasswordWell(passErr, "Use at least 10 characters.")
    placeButton(m.btnShowPass, innerX + 616, 942, 136, 68, showPassLabel(), false, false, "0xC4C4C4FF")

    m.regInviteGroup.visible = true
    m.regInviteGroup.translation = [innerX, 1076]
    paintAuxWell(m.regInviteValue, asText(m.top.inviteDetail), "From the owner, if you have one")

    m.checkGroup.visible = true
    m.checkGroup.translation = [innerX, 1226]
    if m.top.termsAgreed = true
      m.checkBox.accent = true
      m.checkBox.accentColor = "0x2F6BFFF2"
      m.checkMark.text = "•"
    else
      m.checkBox.accent = false
      m.checkMark.text = ""
    end if
    m.checkError.text = otherErr
    m.checkError.visible = (otherErr <> "")
    placeButton(m.btnLink, innerX + 468, 1228, 300, 60, "Privacy & terms", false, false, "0x7DA8FFFF")

    errShift = 0
    if otherErr <> "" then errShift = 44
    paintBanner(banner, innerX, 1304 + errShift, innerW, false)
    banShift = 0
    if banner <> "" then banShift = 44
    createLbl = "Create account"
    if busy then createLbl = "Creating account..."
    placeButton(m.btnPrimary, innerX, 1316 + errShift + banShift, innerW, 96, createLbl, true, busy, "")
    placeButton(m.btnSecondary1, innerX, 1430 + errShift + banShift, innerW, 60, "I already have an account", false, false, "0x7DA8FFFF")
    placeButton(m.btnSecondary2, innerX, 1492 + errShift + banShift, innerW, 60, "Sign in with phone instead", false, false, "0xC4C4C4FF")
    cardH = 1296 + errShift + banShift
    cardY = Int((2160 - cardH) / 2)
  else if phase = "waiting"
    m.headingLabel.text = "You're on the list"
    m.ledeLabel.text = "Your account is waiting for the app owner to approve it. This page checks automatically every minute."
    m.statusPillRow.visible = true
    m.statusPillRow.translation = [innerX, 640]
    m.statusDot.color = tvmWarning()
    m.statusPillText.text = pillWithEmail(signedAs, "Waiting for approval")
    if m.verifyPlainStatus <> invalid
      m.verifyPlainStatus.visible = true
      m.verifyPlainStatus.translation = [innerX, 780]
      if m.top.emailVerified = true
        m.verifyPlainStatus.text = "Email verified"
        m.verifyPlainStatus.color = tvmSuccess()
      else
        m.verifyPlainStatus.text = "Not verified yet"
        m.verifyPlainStatus.color = tvmMuted()
      end if
    end if
    chkLbl = "Check again"
    if busy then chkLbl = "Checking..."
    placeButton(m.btnPrimary, innerX, 840, innerW, 96, chkLbl, true, busy, "")
    m.subNoteLabel.visible = true
    m.subNoteLabel.translation = [innerX, 956]
    m.subNoteLabel.width = innerW
    note = asText(m.top.pollNote)
    if note = "" then note = "Checking automatically every minute"
    m.subNoteLabel.text = note
    paintBanner(banner, innerX, 1004, innerW, true)
    placeButton(m.btnSecondary1, innerX, 1052, innerW, 60, "Sign out", false, false, "0xC4C4C4FF")
    placeButton(m.btnLink, innerX, 1116, innerW, 60, "Privacy & terms", false, false, "0xC4C4C4FF")
    cardH = 920
    cardY = Int((2160 - cardH) / 2)
  else if phase = "unreachable"
    m.headingLabel.text = "Accounts are unreachable"
    m.ledeLabel.text = "Your sign-in is saved. Check your connection and choose Check again."
    m.statusPillRow.visible = true
    m.statusPillRow.translation = [innerX, 620]
    m.statusDot.color = tvmWarning()
    m.statusPillText.text = pillWithEmail(signedAs, "Connection problem")
    chkLbl = "Check again"
    if busy then chkLbl = "Checking..."
    placeButton(m.btnPrimary, innerX, 772, innerW, 96, chkLbl, true, busy, "")
    paintBanner(banner, innerX, 888, innerW, true)
    placeButton(m.btnSecondary1, innerX, 940, innerW, 60, "Sign out", false, false, "0xC4C4C4FF")
    placeButton(m.btnLink, innerX, 1004, innerW, 60, "Privacy & terms", false, false, "0xC4C4C4FF")
    cardH = 808
    cardY = Int((2160 - cardH) / 2)
  else if phase = "suspended"
    m.headingLabel.text = "Your account is paused"
    m.ledeLabel.text = "Ask the app owner to restore your access. You can sign out or switch accounts below."
    m.statusPillRow.visible = true
    m.statusPillRow.translation = [innerX, 636]
    m.statusDot.color = tvmDanger()
    m.statusPillText.text = pillWithEmail(signedAs, "Paused by the owner")
    paintBanner(banner, innerX, 780, innerW, false)
    placeButton(m.btnSecondary1, innerX, 824, innerW, 96, "Sign out", true, false, "")
    placeButton(m.btnLink, innerX, 940, innerW, 60, "Privacy & terms", false, false, "0xC4C4C4FF")
    cardH = 744
    cardY = Int((2160 - cardH) / 2)
  else if phase = "check_inbox" or phase = "verify"
    addr = signedAs
    if addr = "" then addr = email
    m.headingLabel.text = "Check your inbox"
    m.ledeLabel.text = "We sent a verification link to " + addr + ". Open the link in your email; TVM checks automatically every 5 seconds."
    cooldown = m.top.resendCooldown
    resendLbl = "Resend email"
    if cooldown > 0 then resendLbl = "Resend email (" + StrI(cooldown).Trim() + "s)"
    paintBanner(banner, innerX, 648, innerW, true)
    placeButton(m.btnPrimary, innerX, 704, innerW, 96, resendLbl, true, busy or cooldown > 0, "")
    placeButton(m.btnSecondary1, innerX, 820, innerW, 60, "Use a different email", false, busy, "0x7DA8FFFF")
    placeButton(m.btnSecondary2, innerX, 884, innerW, 60, "Sign out", false, busy, "0xC4C4C4FF")
    placeButton(m.btnLink, innerX, 948, innerW, 60, "Privacy & terms", false, false, "0xC4C4C4FF")
    cardH = 752
    cardY = Int((2160 - cardH) / 2)
  else if phase = "forgot"
    addr = email
    if addr = "" then addr = signedAs
    linkDisplay = tvmFormatVerifyUrl(asText(m.top.resetUrl))
    if linkDisplay = "" then linkDisplay = "tvm-accounts.tvm-accounts.workers.dev/link"
    m.headingLabel.text = "Check your inbox"
    m.ledeLabel.text = "If " + addr + " has an account, we sent a password reset link. Open the email link or visit the link page on your phone:"
    if m.resetQr <> invalid
      resetVal = asText(m.top.resetUrl)
      if resetVal = "" then resetVal = "https://tvm-accounts.tvm-accounts.workers.dev/link"
      m.resetQr.value = resetVal
      m.resetQr.translation = [innerX, 650]
      m.resetQr.visible = true
    end if
    if m.resetUrlLabel <> invalid
      m.resetUrlLabel.visible = true
      m.resetUrlLabel.translation = [innerX + 372, 690]
      m.resetUrlLabel.width = innerW - 372
      m.resetUrlLabel.text = linkDisplay + Chr(10) + "Scan with your phone's camera or check your email."
    end if
    cooldown = m.top.resendCooldown
    resendLbl = "Resend reset link"
    if cooldown > 0 then resendLbl = "Resend reset link (" + StrI(cooldown).Trim() + "s)"
    paintBanner(banner, innerX, 1020, innerW, true)
    placeButton(m.btnPrimary, innerX, 1068, innerW, 96, resendLbl, true, busy or cooldown > 0, "")
    placeButton(m.btnSecondary1, innerX, 1184, innerW, 60, "Back to sign in", false, false, "0x7DA8FFFF")
    cardH = 988
    cardY = Int((2160 - cardH) / 2)
  else if phase = "terms"
    m.headingLabel.text = "Accept the terms to continue"
    m.ledeLabel.text = termsMetaLine()
    paintReader(innerX, 610, innerW)
    paintBanner(banner, innerX, 1348, innerW, false)
    agreeLbl = "I agree and continue"
    if busy then agreeLbl = "Saving..."
    pageCtrlY = 1368
    if m.termsPages.Count() > 1
      placeButton(m.btnPrevPage, innerX, pageCtrlY, 1056, 88, "Previous page", false, m.pageIndex <= 0, "")
      placeButton(m.btnNextPage, innerX + 1104, pageCtrlY, 1056, 88, "Next page", false, m.pageIndex >= m.termsPages.Count() - 1, "")
      placeButton(m.btnPrimary, innerX, 1484, innerW, 96, agreeLbl, true, busy, "")
      placeButton(m.btnSecondary1, innerX, 1600, innerW, 64, "Sign out", false, false, "0xC4C4C4FF")
      cardH = 1420
    else
      placeButton(m.btnPrimary, innerX, 1388, innerW, 96, agreeLbl, true, busy, "")
      placeButton(m.btnSecondary1, innerX, 1504, innerW, 64, "Sign out", false, false, "0xC4C4C4FF")
      cardH = 1320
    end if
    cardY = Int((2160 - cardH) / 2)
  else if phase = "privacy"
    m.headingLabel.text = "Privacy & terms"
    m.ledeLabel.text = termsMetaLine()
    paintReader(innerX, 610, innerW)
    if m.termsPages.Count() > 1
      placeButton(m.btnPrevPage, innerX, 1368, 1056, 88, "Previous page", false, m.pageIndex <= 0, "")
      placeButton(m.btnNextPage, innerX + 1104, 1368, 1056, 88, "Next page", false, m.pageIndex >= m.termsPages.Count() - 1, "")
      placeButton(m.btnPrimary, innerX, 1484, innerW, 96, "Done", true, false, "")
      cardH = 1340
    else
      placeButton(m.btnPrimary, innerX, 1388, innerW, 96, "Done", true, false, "")
      cardH = 1240
    end if
    cardY = Int((2160 - cardH) / 2)
  end if

  if m.card <> invalid
    m.card.width = cardW
    m.card.height = cardH
    m.card.translation = [cardX, cardY]
  end if
  shiftY = cardY - 320
  m.lockup.translation = [innerX, cardY + 56]
  m.cardGroup.translation = [0, shiftY]
end sub

sub paintAuxWell(labelNode as Object, value as String, placeholder as String)
  if value <> ""
    labelNode.text = value
    labelNode.color = tvmText()
  else
    labelNode.text = placeholder
    labelNode.color = tvmFaint()
  end if
end sub

sub paintWellValue(value as String, placeholder as String, err as String, helper as String)
  if value <> ""
    m.wellValue.text = value
    m.wellValue.color = tvmText()
  else
    m.wellValue.text = placeholder
    m.wellValue.color = tvmFaint()
  end if
  if err <> ""
    m.wellError.visible = true
    m.wellError.text = err
    m.wellHelper.visible = false
  else
    m.wellError.visible = false
    m.wellHelper.visible = (helper <> "")
    m.wellHelper.text = helper
  end if
end sub

sub paintPasswordWell(err as String, helper as String)
  if m.top.showPassword = true
    display = asText(m.top.passwordPlain)
  else
    n = m.top.passwordLength
    if n < 0 then n = 0
    if n > 24 then n = 24
    display = ""
    i = 0
    while i < n
      display = display + "•"
      i = i + 1
    end while
  end if
  placeholder = "Your password"
  if Left(asText(m.top.phase), 9) = "register_" then placeholder = "At least 10 characters"
  paintWellValue(display, placeholder, err, helper)
end sub

function showPassLabel() as String
  if m.top.showPassword = true then return "Hide"
  return "Show"
end function

function pillWithEmail(email as String, statusWord as String) as String
  if email <> "" then return email + "  ·  " + statusWord
  return statusWord
end function

function termsMetaLine() as String
  doc = m.top.termsDoc
  if doc = invalid then return "Plain-English overview and rules for using TVM."
  v = asText(doc.version)
  u = asText(doc.updated)
  if v <> "" and u <> "" then return "Version " + v + "  ·  Updated " + u
  return "Plain-English overview and rules for using TVM."
end function

sub paintReader(x as Integer, y as Integer, w as Integer)
  if m.termsPages.Count() = 0 then buildTermsPages()
  m.readerGroup.visible = true
  m.readerGroup.translation = [x, y]
  m.readerGlass.width = w
  m.readerBody.width = w - 96
  m.readerPageLabel.width = w - 96
  idx = m.pageIndex
  if idx < 0 then idx = 0
  if m.termsPages.Count() > 0 and idx > m.termsPages.Count() - 1 then idx = m.termsPages.Count() - 1
  if m.termsPages.Count() > 0
    m.readerBody.text = m.termsPages[idx]
    m.readerPageLabel.text = "Page " + StrI(idx + 1).Trim() + " of " + StrI(m.termsPages.Count()).Trim() + "  ·  Left / Right to turn pages"
  else
    m.readerBody.text = "Terms of Service are loading."
    m.readerPageLabel.text = ""
  end if
end sub

sub paintBanner(text as String, x as Integer, y as Integer, w as Integer, soft as Boolean)
  m.bannerLabel.translation = [x, y]
  m.bannerLabel.width = w
  m.bannerLabel.text = text
  m.bannerLabel.visible = (text <> "")
  if soft
    m.bannerLabel.color = tvmWarning()
  else
    m.bannerLabel.color = tvmDanger()
  end if
end sub

sub placeButton(btn as Object, x as Integer, y as Integer, w as Integer, h as Integer, label as String, accent as Boolean, disabled as Boolean, linkColor as String)
  btn.visible = true
  btn.translation = [x, y]
  btn.pillWidth = w
  btn.pillHeight = h
  btn.label = label
  btn.accent = accent and not disabled
  btn.accentColor = "0x2F6BFFF2"
  btn.linkColor = linkColor
  btn.disabled = disabled
  btn.hideDisabledHint = true
end sub

sub applyFocusStyle(grid as Object)
  for each btn in [m.btnUseForm, m.btnNewCode, m.btnPhonePrivacy, m.btnChipChange, m.btnPrimary, m.btnShowPass, m.btnForgot, m.btnPrevPage, m.btnNextPage, m.btnSecondary1, m.btnSecondary2, m.btnLink]
    btn.hasFocusStyle = false
  end for
  m.regNameGlass.focused = false
  m.regNameRing.visible = false
  m.regEmailGlass.focused = false
  m.regEmailRing.visible = false
  m.wellGlass.focused = false
  m.wellRing.visible = false
  m.regInviteGlass.focused = false
  m.regInviteRing.visible = false
  m.checkGlass.focused = false
  m.checkRing.visible = false

  if grid.Count() = 0
    m.top.focusKey = ""
    return
  end if
  if m.row < 0 then m.row = 0
  if m.row > grid.Count() - 1 then m.row = grid.Count() - 1
  rowItems = grid[m.row]
  if m.col < 0 then m.col = 0
  if m.col > rowItems.Count() - 1 then m.col = rowItems.Count() - 1

  focusedId = rowItems[m.col]
  m.top.focusKey = focusedId

  if focusedId = "btnUseForm" then m.btnUseForm.hasFocusStyle = true
  if focusedId = "btnNewCode" then m.btnNewCode.hasFocusStyle = true
  if focusedId = "btnPhonePrivacy" then m.btnPhonePrivacy.hasFocusStyle = true
  if focusedId = "chipChange" then m.btnChipChange.hasFocusStyle = true
  if focusedId = "wellName"
    m.regNameRing.visible = true
  end if
  if focusedId = "wellEmail"
    m.regEmailRing.visible = true
  end if
  if focusedId = "well"
    m.wellRing.visible = true
  end if
  if focusedId = "wellInvite"
    m.regInviteRing.visible = true
  end if
  if focusedId = "check"
    m.checkRing.visible = true
  end if
  if focusedId = "btnPrimary" then m.btnPrimary.hasFocusStyle = true
  if focusedId = "btnShowPass" then m.btnShowPass.hasFocusStyle = true
  if focusedId = "btnForgot" then m.btnForgot.hasFocusStyle = true
  if focusedId = "btnPrevPage" then m.btnPrevPage.hasFocusStyle = true
  if focusedId = "btnNextPage" then m.btnNextPage.hasFocusStyle = true
  if focusedId = "btnSecondary1" then m.btnSecondary1.hasFocusStyle = true
  if focusedId = "btnSecondary2" then m.btnSecondary2.hasFocusStyle = true
  if focusedId = "btnLink" then m.btnLink.hasFocusStyle = true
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
  phase = asText(m.top.phase)

  if intent = "back"
    if phase = "privacy"
      emit("closePrivacy")
      return true
    else if phase = "signin_email"
      emit("backToPhone")
      return true
    else if phase = "signin_password"
      emit("backToEmail")
      return true
    else if Left(phase, 9) = "register_"
      emit("backToSignin")
      return true
    end if
    return false
  end if

  grid = focusGrid()
  if grid.Count() = 0 then return true

  if intent = "down"
    if m.row < grid.Count() - 1
      m.row = m.row + 1
      m.col = 0
    end if
    applyFocusStyle(grid)
    return true
  end if

  if intent = "up"
    if m.row > 0
      m.row = m.row - 1
      m.col = 0
    end if
    applyFocusStyle(grid)
    return true
  end if

  rowItems = grid[m.row]
  if intent = "left"
    if rowItems.Count() > 1 and m.col > 0
      m.col = m.col - 1
      applyFocusStyle(grid)
      return true
    end if
    if (phase = "terms" or phase = "privacy") and m.pageIndex > 0
      m.pageIndex = m.pageIndex - 1
      paint()
      return true
    end if
    return true
  end if

  if intent = "right"
    if rowItems.Count() > 1 and m.col < rowItems.Count() - 1
      m.col = m.col + 1
      applyFocusStyle(grid)
      return true
    end if
    if (phase = "terms" or phase = "privacy") and m.pageIndex < m.termsPages.Count() - 1
      m.pageIndex = m.pageIndex + 1
      paint()
      return true
    end if
    return true
  end if

  if intent = "select"
    activateFocused(rowItems[m.col], phase)
    return true
  end if
  return true
end function

sub activateFocused(focusedId as String, phase as String)
  if focusedId = "btnUseForm" then emit("switchToForm")
  if focusedId = "btnNewCode" then emit("refreshCode")
  if focusedId = "btnPhonePrivacy" or focusedId = "btnLink" then emit("openPrivacy")
  if focusedId = "chipChange" then emit("backToEmail")
  if focusedId = "wellName" then emit("editName")
  if focusedId = "wellEmail" then emit("editEmail")
  if focusedId = "wellInvite" then emit("editInvite")
  if focusedId = "well"
    if phase = "signin_email" or phase = "register_email" then emit("editEmail")
    if phase = "signin_password" or Left(phase, 9) = "register_" then emit("editPassword")
  end if
  if focusedId = "check" then emit("toggleTermsAgree")
  if focusedId = "btnShowPass" then emit("toggleShowPassword")
  if focusedId = "btnForgot"
    emit("forgotPassword")
  end if
  if focusedId = "btnPrevPage" and m.pageIndex > 0
    m.pageIndex = m.pageIndex - 1
    paint()
  end if
  if focusedId = "btnNextPage" and m.pageIndex < m.termsPages.Count() - 1
    m.pageIndex = m.pageIndex + 1
    paint()
  end if
  if focusedId = "btnPrimary"
    if phase = "signin_email"
      emit("nextStep")
    else if phase = "signin_password" or Left(phase, 9) = "register_"
      emit("submit")
    else if phase = "waiting" or phase = "unreachable"
      emit("recheck")
    else if phase = "check_inbox" or phase = "verify"
      emit("resendVerify")
    else if phase = "forgot"
      emit("forgotPassword")
    else if phase = "terms"
      emit("agree")
    else if phase = "privacy"
      emit("closePrivacy")
    end if
  end if
  if focusedId = "btnSecondary1"
    if phase = "signin_email" or phase = "signin_password"
      emit("backToPhone")
    else if Left(phase, 9) = "register_"
      emit("backToSignin")
    else if phase = "waiting" or phase = "unreachable" or phase = "suspended" or phase = "terms"
      emit("signout")
    else if phase = "check_inbox" or phase = "verify"
      emit("differentEmail")
    else if phase = "forgot"
      emit("backToPassword")
    end if
  end if
  if focusedId = "btnSecondary2"
    if phase = "signin_email"
      emit("startRegister")
    else if Left(phase, 9) = "register_"
      emit("backToPhone")
    else if phase = "check_inbox" or phase = "verify"
      emit("signout")
    end if
  end if
end sub

sub onRemoteIntent()
  intent = m.top.remoteIntent
  if intent = invalid or intent = "" then return
  keyName = keyFromIntent(intent)
  if keyName <> "" then onKeyEvent(keyName, true)
end sub
