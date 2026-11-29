' Menu sounds: every screen's key handler reports the press here, and TVMScene plays one soft click
' (move, select or back). Nested handlers report the same press twice; the scene drops repeats.
sub tvmKeySound(key as String, press as Boolean)
  if not press or m.global = invalid then return
  if not m.global.hasField("uiSound") then return
  m.global.uiSound = key
end sub
