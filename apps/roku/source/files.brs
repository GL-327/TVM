' Render-thread-safe JSON reads. A missing file is remembered, so a cold cache does not log an error on every call,
' and parsed content is kept so lists of cards do not re-parse the same file for each one.
function tvmReadJsonOnce(path as String) as Dynamic
  g = GetGlobalAA()
  if g.tvmJsonCache = invalid then g.tvmJsonCache = {}
  cache = g.tvmJsonCache
  if cache.DoesExist(path) then return cache[path]
  value = invalid
  ' No roFileSystem here: it's MAIN|TASK-only and this runs on the render thread. ReadAsciiFile gives "" when missing.
  raw = ReadAsciiFile(path)
  if raw <> invalid and raw <> "" then value = ParseJson(raw)
  if value <> invalid or Left(path, 4) = "pkg:" then cache[path] = value
  return value
end function

' tmp, then cachefs, then the packaged copy.
function tvmContentJson(name as String) as Dynamic
  data = tvmReadJsonOnce("tmp:/tvm_content_" + name + ".json")
  if data = invalid then data = tvmReadJsonOnce("cachefs:/tvm_v11_content_" + name + ".json")
  if data = invalid then data = tvmReadJsonOnce("pkg:/source/data/content/" + name + ".json")
  return data
end function
