(async function(codioIDE, window) {
  codioIDE.coachBot.register("demo", "Test button", onButtonPress)

////////////////////////////////////////

  async function onButtonPress() {

    codioIDE.coachBot.open()
    codioIDE.coachBot.write("Hello I'm alive but I don't execute the command below")

    await codioIDE.remoteCommand.run("echo 'blah' > somefile.txt")
  }
}) (window.codioIDE, window)
