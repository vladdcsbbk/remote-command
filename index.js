(async function(codioIDE, window) {
  codioIDE.coachBot.register("stuck", "I'm stuck, give me a hint how to solve this💡", onButtonPress)

////////////////////////////////////////

  function getRepoRequestHeader() {
    const repoToken1 = "" //removed
    const repoToken2 = "" //removed
    
    return new Headers({
            authorization: `token ${repoToken1}_${repoToken2}`,
            accept: "application/vnd.github.v3+json",
            ["X-GitHub-Api-Version"]: "2022-11-28"
        })
  }

///////////////////////////////////////

  function getGitHubUrlPrefix(context) {

   if (!context.assignmentData.courseName.toLowerCase().includes("principles of programming")) {
    throw new Error("This extension is not compatible with your course!")
   }

   if (context.assignmentData.assignmentName.includes("Mid-term coursework") || context.assignmentData.assignmentName.includes("Project I")) {return "https://api.github.com/repos/Birkbeck/first-project/contents/.guides/"}
   else if (context.assignmentData.assignmentName.includes("Final coursework") || context.assignmentData.assignmentName.includes("Project II")) {return "https://api.github.com/repos/Birkbeck/POP-project-bbk/contents/.guides/"}
   else
   {
    throw new Error("This extension cannot be used with this assignment!")
   }
  }
/////////////////////////////////

  async function getJsonFromRepo(repoUrl, repoRequestHeader){

    const fetchRequest = await fetch(repoUrl,  {headers: repoRequestHeader})
    return JSON.parse(atob((await fetchRequest.json()).content))
  }

////////////////////////

  function decodeBase64(base64) {
    const text = atob(base64);
    const length = text.length;
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
        bytes[i] = text.charCodeAt(i);
    }
    const decoder = new TextDecoder(); // default is utf-8
    return decoder.decode(bytes);
  }

////////////////////////

  async function getAssignmentPrompt(repoUrlPref, repoRequestHeader, assessmentConfig, altContent){
    let assignmentText = "", found = false  

    for (const row of assessmentConfig.source.metadata.tags){
      if (row.name == "Guide Page Files"){ //usually tag "Guide Page Files" of the assessment metadata contains comma-separated paths to the guides pages relevant to this assessment
        found = true
        const file_names = row.value.split(",")
        for (const file_name of file_names){
          fetchRequest = await fetch(repoUrlPref+"content/"+file_name.trim(),  {headers: repoRequestHeader})
          assignmentText+= decodeBase64((await fetchRequest.json()).content)+"\n"
        }
      }
    }
    
    if (!found) {assignmentText =altContent} //if we didn't find "Guide Page Files" tag we'll use the guides page from the context
    if (assignmentText!="") {assignmentText = `<assignment>\n${assignmentText}\n</assignment>`}
    return assignmentText  
  }

////////////////////////////////////////////////////

  function getAssessmentSpecificPrompt(assessmentConfig){//usually tag "Error Coach Prompt" of the assessment metadata contains LLM prompts specific for assessment

    for (const row of assessmentConfig.source.metadata.tags){if (row.name == "Stuck Coach Prompt"){return row.value}}
    return ""
  }

////////////////////////////////////////////////////
  codioIDE.guides.assessments.onResult(async (assessmentId, outcome) => {

    let progress = JSON.parse(await codioIDE.files.getContent(".guides/progress.json"))
    for (const assessment of progress.sequence){
      if (assessment.assessmentId == assessmentId){
        if (assessment.outcome == outcome.result) {return}
        assessment.outcome = outcome.result
        break
      }
    }

    await codioIDE.files.deleteFiles([".guides/progress.json"])
    await codioIDE.files.add(".guides/progress.json", JSON.stringify(progress))
  })


  // function called when I have a question button is pressed
  async function onButtonPress() {
    // Function that automatically collects all available context 
    // returns the following object: {guidesPage, assignmentData, files, error}


    const context = await codioIDE.coachBot.getContext()
    
    let repoRequestHeader = getRepoRequestHeader()
    let repoUrlPref = getGitHubUrlPrefix(context)

//    let fetchRequest
//Fetch the prompts file
    const prompts = await getJsonFromRepo(repoUrlPref+"secure/coach-prompts.json", repoRequestHeader)

    let systemPrompt, userPrompt

    const progress = JSON.parse(await codioIDE.files.getContent(".guides/progress.json"))

    codioIDE.coachBot.open()
    codioIDE.coachBot.showThinkingAnimation()

    let assessmentConfig = await getJsonFromRepo(repoUrlPref+`assessments/${progress.baseAssessmentId}.json`, repoRequestHeader)

    //Fetch the assignment files

    let studentFilesContent = "", templateFilesContent = "", fetchRequest

    for (const fileName of assessmentConfig.source.metadata.files){
      studentFilesContent += "<student_file name="+fileName +">\n" + (await codioIDE.files.getContent(fileName)) + "</student_file>\n"
      fetchRequest = await fetch(repoUrlPref+"secure/template_"+fileName,  {headers: repoRequestHeader})
      templateFilesContent += "<template_file name="+fileName +">\n" + atob((await fetchRequest.json()).content) + "\n</template_file>\n"
    }
    
        
    

    const validation_result = await codioIDE.coachBot.ask({
    systemPrompt: "You are an instructor for a programming course. You will be given\n- Template files for a programming assignment surrounded by one or several tags of the form <template_file name =...> depending on how many files the assignment requires\n- the student's current code surrounded by one or several tags of the form <student_file name =...>",

    userPrompt: `${templateFilesContent}

    ${studentFilesContent}
    
    Please determine whether the student added their own implementation of any function in any of the template files. \nAnswer simply 'Yes' or 'No'.
`}, {stream:false, preventMenu: true})

    if (validation_result.result.includes("No")){
      codioIDE.coachBot.write("It looks like you haven't implemented any of your own code yet. If you are looking for an inspiration to start coding, I recommend you to open the section 'Prototype (optional)'; it will give you some ideas. When you have some code written, I will be able to help you better. Remember also that you can run your code through the auto-grader without any penalties, and I will pop-up to explain the errors💡")
      codioIDE.coachBot.hideThinkingAnimation()
      codioIDE.coachBot.showMenu()      
      return
    }

    let firstFailedAssessmentId = ""
    try{      
      for (const assessment of progress.sequence){
        if(assessment.outcome == "fail"){
          firstFailedAssessmentId = assessment.assessmentId
          break
        }
      }
      if (firstFailedAssessmentId == ""){
        throw new Error("Nothing found!")
      }
    }
    catch(e) {
      codioIDE.coachBot.write("It looks like you haven't used the autograder yet (I couldn't find any failed tests). I need to know what is failing with your code so that I'm able to help you better. Please try the auto-grader and then come back here, or look at my pop-up explanations of the errors 💡")
      codioIDE.coachBot.hideThinkingAnimation()
      codioIDE.coachBot.showMenu()
      return
    }
    
    assessmentConfig = await getJsonFromRepo(repoUrlPref+`assessments/${firstFailedAssessmentId}.json`, repoRequestHeader)

    let solutionFilesContent = ""

    for (const fileName of assessmentConfig.source.metadata.files){
      fetchRequest = await fetch(repoUrlPref+"secure/solution_"+fileName,  {headers: repoRequestHeader})
      solutionFilesContent += "<solution_file name="+fileName +">\n" + atob((await fetchRequest.json()).content) + "\n</solution_file>\n"
    }

    let assessmentSpecificPrompt = getAssessmentSpecificPrompt(assessmentConfig)


    // let starterFilesContent

    // if (pageInstructions.hasOwnProperty("starterFilesContent")) {starterFilesContent = pageInstructions.starterFilesContent}
    // else {starterFilesContent = ""}

    //Fetch the assignment text

    const assignmentText = await getAssignmentPrompt(repoUrlPref, repoRequestHeader, assessmentConfig, context.guidesPage.content)

    //set prompts
    systemPrompt = prompts.stuckExtension.systemCode
    userPrompt = `${studentFilesContent}
    
${assignmentText}

${solutionFilesContent}

${assessmentSpecificPrompt}

${prompts.stuckExtension.user}
`
    

    // codioIDE.coachBot.write(userPrompt)
    // codioIDE.coachBot.write(systemPrompt)

  codioIDE.coachBot.hideThinkingAnimation()
  const result = await codioIDE.coachBot.ask({
    systemPrompt: systemPrompt,
    messages: [{"role": "user", "content": userPrompt}]
  })

  }
}) (window.codioIDE, window)
