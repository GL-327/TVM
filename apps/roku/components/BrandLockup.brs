sub init()
  m.mark = m.top.findNode("mark")
  m.word = m.top.findNode("word")
  layout()
end sub

sub layout()
  if m.mark = invalid then return
  kind = m.top.kind
  if kind = "wordmark"
    m.mark.visible = false
    m.mark.width = 34
    m.mark.height = 34
    m.mark.translation = [0, 12]
    m.word.visible = true
    m.word.text = "TVM"
    m.word.color = tvmText()
    m.word.font = tvmFont("semibold", 72)
    m.word.translation = [0, 0]
    m.word.width = 288
    m.word.height = 86
    m.word.vertAlign = "center"
    m.top.width = 288
    m.top.height = 86
  else
    m.mark.visible = true
    m.mark.width = 56
    m.mark.height = 56
    m.mark.translation = [0, 0]
    m.word.visible = true
    m.word.text = "TVM"
    m.word.color = tvmText()
    m.word.font = tvmFont("bold", 34)
    m.word.translation = [74, 0]
    m.word.width = 160
    m.word.height = 56
    m.word.vertAlign = "center"
    m.top.width = 234
    m.top.height = 56
  end if
end sub
