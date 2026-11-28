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
    m.mark.width = 28
    m.mark.height = 28
    m.mark.translation = [0, 10]
    m.word.visible = true
    m.word.text = "TVM"
    m.word.color = tvmText()
    m.word.font = tvmFont("semibold", 60)
    m.word.translation = [0, 0]
    m.word.width = 240
    m.word.height = 72
    m.word.vertAlign = "center"
    m.top.width = 240
    m.top.height = 72
  else
    m.mark.visible = true
    m.mark.width = 112
    m.mark.height = 112
    m.mark.translation = [0, 0]
    m.word.visible = false
    m.word.text = ""
    m.top.width = 112
    m.top.height = 112
  end if
end sub
