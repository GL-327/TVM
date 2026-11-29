' Font sizes for the screens that follow the Windows page point for point (Details, Live TV, the guide, Library,
' Settings, the profile menu, the player). tvmTypeSize lifts every size to 18 device pixels, which would turn the
' Windows page's 12 to 15 pixel captions into 18 pixel ones; this keeps the size asked for and only floors at
' 11 device pixels, so small print stays readable on a TV.
function tvmExactSize(base as Integer) as Integer
  scale = tvmUiScale()
  sized = Int((base * 1.18) + 0.5)
  floorSize = Int((13 / scale) + 0.999)
  if sized < floorSize then return floorSize
  return sized
end function
