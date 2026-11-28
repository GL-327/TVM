sub init()
  m.plate = m.top.findNode("plate")
  m.host = m.top.findNode("modulesHost")
  m.renderedValue = ""
  m.renderedSize = 0
  onValue()
end sub

sub onValue()
  if m.plate = invalid or m.host = invalid then return
  boxSize = m.top.boxSize
  if boxSize <= 0 then boxSize = 620
  m.plate.width = boxSize
  m.plate.height = boxSize
  m.plate.color = m.top.plateColor
  m.top.width = boxSize
  m.top.height = boxSize

  val = m.top.value
  if val = invalid then val = ""
  if val = ""
    if m.renderedValue <> ""
      m.host.removeChildren(m.host.getChildren(-1, 0))
      m.renderedValue = ""
      m.renderedSize = 0
    end if
    return
  end if
  if val = m.renderedValue and boxSize = m.renderedSize then return

  encoded = qrEncode(val)
  if encoded = invalid then return
  m.host.removeChildren(m.host.getChildren(-1, 0))

  quiet = m.top.quietModules
  if quiet < 4 then quiet = 4
  totalModules = encoded.size + (2 * quiet)
  ' Keep cell and offset divisible by 6 (3840->1920 scales 0.5x, 3840->1280 scales 1/3x) so every QR module
  ' lands on exact whole pixels on both 720p and 1080p displays with at least a 4-module white quiet zone.
  cell = Int(boxSize / totalModules)
  if cell >= 6
    cell = Int(cell / 6) * 6
  else if cell >= 2
    cell = Int(cell / 2) * 2
  end if
  if cell < 2 then cell = 2

  qrPx = encoded.size * cell
  minQuietPx = quiet * cell
  offset = Int(((boxSize - qrPx) / 2) / 6) * 6
  if offset < minQuietPx then offset = minQuietPx
  if offset + qrPx + minQuietPx > boxSize
    if cell > 6
      cell = cell - 6
    else if cell > 2
      cell = 2
    end if
    qrPx = encoded.size * cell
    minQuietPx = quiet * cell
    offset = Int(((boxSize - qrPx) / 2) / 6) * 6
    if offset < minQuietPx then offset = minQuietPx
  end if

  modColor = m.top.moduleColor
  runs = qrDarkRuns(encoded.modules)
  for each qrRun in runs
    rect = CreateObject("roSGNode", "Rectangle")
    rect.translation = [offset + (qrRun.x * cell), offset + (qrRun.y * cell)]
    rect.width = qrRun.w * cell
    rect.height = cell
    rect.color = modColor
    m.host.appendChild(rect)
  end for

  m.renderedValue = val
  m.renderedSize = boxSize
end sub
