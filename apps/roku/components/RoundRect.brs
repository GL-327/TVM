sub init()
  m.plate = m.top.findNode("plate")
  onSize()
  onColor()
end sub

sub onSize()
  if m.plate = invalid then return
  m.plate.width = m.top.width
  m.plate.height = m.top.height
end sub

sub onColor()
  if m.plate = invalid then return
  m.plate.blendColor = m.top.color
end sub
