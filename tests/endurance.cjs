// Run with Chrome and Playwright installed. Defaults to a real 30-minute foreground run.
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright")
const {pathToFileURL}=require("node:url")
const assert=require("node:assert/strict")
;(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true})
  try{
    const page=await browser.newPage({offline:true})
    const errors=[]
    page.on("pageerror",e=>errors.push(e))
    await page.goto(pathToFileURL(process.cwd()+"/index.html").href)
    await page.bringToFront()
    await page.fill("#bpm","120")
    await page.selectOption("#rate","1")
    await page.selectOption("#model","Continuity")
    await page.click("#play")
    await page.waitForTimeout(Number(process.argv[2]||1800)*1000)
    console.log("Foreground",await page.evaluate(()=>document.visibilityState),"position",await page.textContent("#pos"))
    await page.click("#stop")
    await page.waitForTimeout(500)
    await page.click("#lab")
    const report=await page.locator("p").filter({hasText:"Peak sources"}).textContent()
    console.log(report)
    assert.match(report,/Outstanding 0/)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
