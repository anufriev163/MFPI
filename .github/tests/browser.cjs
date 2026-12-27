const {chromium,webkit,devices}=require(process.env.MFPI_PLAYWRIGHT || 'playwright');
const {createServer}=require('node:http');
const {readFileSync}=require('node:fs');
const {strict:assert}=require('node:assert');
const allowed={'index.html':'text/html; charset=utf-8','sw.js':'application/javascript','manifest.webmanifest':'application/manifest+json','icon.svg':'image/svg+xml','icon-192.png':'image/png','icon-512.png':'image/png'};
const server=createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const name=u.pathname==='/mfpi-tracker/'?'index.html':u.pathname.replace(/^\/mfpi-tracker\//,'');if(!Object.hasOwn(allowed,name)){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':allowed[name],'Cache-Control':'no-store'});res.end(readFileSync(name))});
async function safariNavigation(base){
 const browser=await webkit.launch({headless:true});
 try {
 const context=await browser.newContext({...devices['iPhone 13'],acceptDownloads:true});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&m.text().includes('MFPI: screen render failed'))errors.push(m.text())});
 await page.goto(base);
 await page.locator('[data-adaptive-mode=A]').tap();
 const checkTabs=async()=>{for(const [tab,selector] of [['thoughts','#free-note'],['path','.strategy-card'],['analysis','#adaptive-audit'],['today','#day-add-form']]){await page.locator('[data-nav='+tab+']').tap();await page.locator(selector).first().waitFor({state:'visible'});assert.equal(await page.locator('[data-nav='+tab+']').getAttribute('aria-current'),'page')}};
 await checkTabs();
 await page.locator('[data-nav=thoughts]').tap();await page.locator('#free-note').fill('Safari note');await page.locator('[data-nav=path]').tap();await page.locator('.strategy-card').first().waitFor({state:'visible'});
 await page.locator('[data-override]').last().fill('Safari weekly goal');await page.locator('[data-nav=analysis]').tap();await page.locator('#adaptive-audit').waitFor({state:'visible'});
 await page.reload();await page.locator('#adaptive-audit').waitFor({state:'visible'});
 await page.locator('[data-nav=path]').tap();await page.locator('.strategy-card').filter({hasText:'Safari weekly goal'}).waitFor({state:'visible'});
 await page.locator('#additional-goals summary').tap();await page.locator('#period-week-form input[name=text]').fill('Safari linked goal');await page.locator('#period-week-form button').tap();
 await page.locator('[data-nav=today]').tap();const linked=page.locator('.task').filter({hasText:'Личный план: Safari linked goal'});await linked.waitFor({state:'visible'});assert.equal(await linked.count(),1);await linked.locator('.task-toggle').tap();
 await page.locator('[data-nav=path]').tap();const g=page.locator('.period-parent').filter({hasText:'Safari linked goal'});if(!await page.locator('#additional-goals').evaluate(el=>el.open))await page.locator('#additional-goals summary').tap();await g.waitFor({state:'visible'});assert.ok((await g.getAttribute('class')).includes('completed-task'));
 await page.locator('[data-nav=analysis]').tap();await page.locator('#adaptive-good').fill('Safari synced audit');const dl=page.waitForEvent('download');await page.locator('#adaptive-md').tap();assert.ok((await dl).suggestedFilename().endsWith('.md'));
 await page.reload();await page.locator('#adaptive-good').waitFor({state:'visible'});assert.equal(await page.locator('#adaptive-good').inputValue(),'Safari synced audit');await page.locator('[data-nav=path]').tap();await page.locator('.strategy-card').first().waitFor({state:'visible'});
 await page.locator('#date').fill('2027-03-08');await page.waitForFunction(()=>date==='2027-03-08');await checkTabs();
 await page.locator('[data-nav=thoughts]').tap();assert.equal(await page.locator('#free-note').inputValue(),'Safari note');
 assert.deepEqual(errors,[]);console.log('PASS WebKit iPhone-size touch navigation, edits, future dates, notes and reload');
 await context.close();
 }finally{await browser.close()}
}
async function run(){
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
 const base='http://127.0.0.1:'+server.address().port+'/mfpi-tracker/';
 if(process.env.MFPI_WEBKIT_ONLY){await safariNavigation(base);return}
 const browser=await chromium.launch({headless:true,...(process.env.MFPI_CHROMIUM?{executablePath:process.env.MFPI_CHROMIUM,args:['--no-sandbox']}: {})});
 try {
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,colorScheme:'dark'});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('dialog',d=>d.accept());
 const visible=async selector=>page.locator(selector).waitFor({state:'visible'});
 const check=(name,value)=>{assert.ok(value,name);console.log('PASS '+name)};
 const add=async text=>{await page.locator('#day-add-form input[name=text]').fill(text);await page.locator('#day-add-form button').click()};
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('mfpi.v2')));
 await page.goto(base);await visible('#day-add-form');await visible('#adaptive-dialog');check('morning modal asks for mode',await page.locator('#adaptive-dialog').innerText().then(x=>x.includes('Доброе утро, Денис')));await page.locator('[data-adaptive-mode=D]').click();await page.locator('#adaptive-dialog').waitFor({state:'hidden'});
 check('four plain text sections',(await page.locator('#bottom-nav button').allTextContents()).join('|')==='День|Мысль|Цель|Анализ'&&await page.locator('#bottom-nav svg').count()===0);
 check('no settings, undo, empty-state filler or category tabs',await page.locator('[data-nav=settings],.category-tabs').count()===0&&await page.locator('#undo').isHidden()&&!(await page.locator('#view').innerText()).includes('Нет дел'));
 check('blank initial home',await page.locator('.task').count()===0&&await page.locator('#free-note').count()===0);
 check('light theme despite dark OS',await page.evaluate(()=>getComputedStyle(document.body).backgroundColor==='rgb(255, 255, 255)'&&getComputedStyle(document.documentElement).colorScheme.includes('light')));
 check('mobile no horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const selectedDay=await page.evaluate(()=>date),nextDay=await page.evaluate(()=>addDays(date,1));
 await page.locator('#date').fill(nextDay);await page.waitForFunction(d=>date===d,nextDay);await add('Future task');await page.reload();await visible('#day-add-form');check('chosen day and future task survive reload',await page.evaluate(()=>date)===nextDay&&await page.locator('.task-edit').innerText()==='Future task');await page.locator('[data-action=today]').click();await page.waitForFunction(()=>date===key());
 await add('Need task');await add('Want task');await add('Personal task');
 check('new tasks default to needed, single list',await page.locator('.simple-task-group').count()===0&&await page.locator('.task-edit').count()===3);
 await page.locator('.compact-task').filter({hasText:'Want task'}).locator('.task-pencil').click();await page.locator('#edit-task-form [data-action=task-category]').filter({hasText:'Хочу'}).click();check('additional task settings initially collapsed',!(await page.locator('.task-options').evaluate(el=>el.open)));await page.locator('.task-options summary').click();await page.locator('#edit-task-form select[name=repeat]').selectOption('daily');await page.locator('#edit-task-form button.primary').click();
 await page.locator('.task-edit').filter({hasText:'Personal task'}).click();await page.locator('#edit-task-form [data-action=task-category]').filter({hasText:'Для себя'}).click();await page.locator('#edit-task-form button.primary').click();
 check('three groups visible simultaneously',await page.locator('.simple-task-group h2').allTextContents().then(x=>x.join('|')==='Нужно|Хочу|Для себя'));
 await page.locator('.simple-task-group').filter({has:page.locator('h2',{hasText:'Нужно'})}).locator('.task-toggle').click();
 check('completion crossed out and no undo banner',await page.locator('.completed-task').count()===1&&await page.locator('#undo').isHidden());
 await page.locator('.task-edit').filter({hasText:'Personal task'}).click();await page.locator('[data-action=delete-task]').click();check('delete accessible in editor',await page.locator('.task-edit').filter({hasText:'Personal task'}).count()===0);
 await page.locator('[data-nav=thoughts]').click();await visible('#free-note');check('empty thoughts with no date or money controls',await page.locator('#free-note').inputValue()===''&&await page.locator('#date,#finance-form').count()===0);await page.locator('#free-note').fill('Plans and notes');await page.reload();await visible('#free-note');check('thoughts persist on reload',await page.locator('#free-note').inputValue()==='Plans and notes');await page.locator('[data-nav=today]').click();await page.locator('#date').fill(nextDay);await page.waitForFunction(d=>date===d,nextDay);
 check('daily task generated, thoughts separate from day',await page.locator('#free-note').count()===0&&await page.locator('.task-edit').filter({hasText:'Want task'}).count()===1);
 await page.locator('[data-action=today]').click();await page.locator('#day-add-form input[name=text]').fill('Draft task');await page.reload();await visible('#day-add-form');check('draft persists across reload',await page.locator('#day-add-form input[name=text]').inputValue()==='Draft task');await page.locator('#day-add-form input[name=text]').fill('');
 await page.locator('[data-nav=path]').click();await page.locator('summary').filter({hasText:'Дополнительные цели'}).click();await visible('#period-week-form');check('weekly and monthly goals empty by default',await page.locator('.simple-period .task').count()===0&&await page.locator('.simple-period').count()===2);
 await page.locator('#period-week-form input[name=text]').fill('Week goal');await page.locator('#period-week-form button').click();await page.locator('#period-month-form input[name=text]').fill('Month goal');await page.locator('#period-month-form button').click();
 await page.locator('.simple-period').first().locator('.task-toggle').click();check('weekly goal crossed out independently',await page.locator('.simple-period').first().locator('.completed-task').count()===1&&await page.locator('.simple-period').last().locator('.completed-task').count()===0);
 await page.locator('.simple-period').last().locator('.task-edit').click();await page.locator('#period-edit-form input[name=text]').fill('Renamed goal');await page.locator('#period-edit-form button').click();check('goal edit saved',await page.locator('.simple-period').last().locator('.task-edit').innerText()==='Renamed goal');
 await page.locator('.simple-period').last().locator('.task-edit').click();await page.locator('[data-action=period-delete]').click();check('goal deleted',await page.locator('.simple-period').last().locator('.task').count()===0);
 const nextWeek=await page.evaluate(()=>addDays(date,7));await page.locator('#date').fill(nextWeek);await page.waitForFunction(d=>date===d,nextWeek);check('different week has separate goals',await page.locator('.simple-period').first().locator('.task').count()===0);
 await page.locator('#date').fill(selectedDay);await page.waitForFunction(d=>date===d,selectedDay);
 check('period headings without date captions',await page.locator('.simple-section-head small').count()===0&&(await page.locator('.simple-section-head h2').allTextContents()).join('|')==='На неделю|На месяц');
 await page.locator('#period-month-form input[name=text]').fill('Monthly steps');await page.locator('#period-month-form button').click();
 for(const [section,label] of [[0,'Weekly step'],[1,'Monthly step']]){const goal=page.locator('.simple-period').nth(section);await goal.locator('[data-action=period-steps-toggle]').click();await goal.locator('.inline-step-form input[name=text]').fill(label);await goal.locator('.inline-step-form button').click();await goal.locator('.period-step').waitFor({state:'visible'});await goal.locator('.period-step .task-toggle').click();check(label+' independently completed',await goal.locator('.period-step.completed-task').count()===1);await goal.locator('[data-action=period-steps-toggle]').click();check(label+' collapsed',await goal.locator('.period-step').count()===0);await goal.locator('[data-action=period-steps-toggle]').click();check(label+' expanded without data loss',await goal.locator('.period-step.completed-task').count()===1)}
 await page.reload();await page.locator('#additional-goals summary').first().click();await visible('#period-week-form');check('nested steps survive reload in both periods',await page.locator('#view .period-step.completed-task').count()===2);
 await page.locator('#view .period-step .task-edit').last().click();await page.locator('#period-edit-form input[name=text]').fill('Edited step');await page.locator('#period-edit-form button').click();check('step editable',await page.locator('#view .period-step .task-edit').last().innerText()==='Edited step');await page.locator('#view .period-step .task-edit').last().click();await page.locator('[data-action=period-delete]').click();check('step deletion leaves parent and other period',await page.locator('#view .period-step').count()===1&&await page.locator('#view .period-parent').count()===2);
 await page.locator('[data-nav=thoughts]').click();await visible('#free-note');check('thoughts independent of dates and saved through navigation',await page.locator('#free-note').inputValue()==='Plans and notes'&&(await saved()).freeNote==='Plans and notes'&&await page.locator('[data-nav=money],#finance-form').count()===0);
 await page.locator('[data-nav=today]').click();await visible('#day-add-form');
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:20000});await page.waitForFunction(async()=>!!await caches.match(new URL('./index.html',location.href)),{},{timeout:20000});
 await context.setOffline(true);await page.reload();await visible('#day-add-form');await add('Offline task');check('offline task mutation',await page.locator('.task-edit').filter({hasText:'Offline task'}).count()===1);await page.locator('[data-nav=thoughts]').click();await visible('#free-note');check('thoughts available offline',await page.locator('#free-note').inputValue()==='Plans and notes');await page.locator('#free-note').fill('Offline thoughts');await page.locator('[data-nav=today]').click();
 await page.waitForFunction(async()=>{const copies=await listBackups();return copies.some(b=>Object.values(JSON.parse(b.data).days).some(d=>d.tasks.some(t=>t.text==='Offline task')))}, {}, {timeout:15000});
 await context.setOffline(false);await page.evaluate(()=>localStorage.removeItem('mfpi.v2'));await page.reload();await visible('#day-add-form');check('automatic IndexedDB recovery restores offline task',await page.locator('.task-edit').filter({hasText:'Offline task'}).count()===1);
 const second=await context.newPage();await second.goto(base);await second.locator('[data-nav=today]').click();await second.locator('#day-add-form input[name=text]').fill('Other tab task');await second.locator('#day-add-form button').click();await page.waitForFunction(()=>Object.values(S.days).some(d=>d.tasks.some(t=>t.text==='Other tab task')));check('clean tabs synchronize',await page.locator('#storage-alert').isHidden());await second.close();
 await page.setViewportSize({width:320,height:640});check('small mobile viewport does not overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 check('no uncaught JS errors',errors.length===0);await context.close();
 const adaptiveContext=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
 const ap=await adaptiveContext.newPage(),adaptiveErrors=[];ap.on('pageerror',e=>adaptiveErrors.push(String(e)));ap.on('dialog',d=>d.accept());
 await ap.goto(base);await ap.locator('#adaptive-dialog').waitFor({state:'visible'});
 await ap.locator('[data-adaptive-mode=B]').click();
 await ap.locator('.task-edit').filter({hasText:'ELYCE:'}).waitFor();check('reduced mode includes agency and editing',await ap.locator('.task-edit').filter({hasText:'Монтаж'}).count()===1);
 const first=ap.locator('.task').filter({hasText:'ELYCE:'});await first.locator('.task-toggle').click();
 const family=ap.locator('.task-edit').filter({hasText:'Семья'});await family.click();await ap.locator('[data-action=delete-task]').click();
 await ap.locator('#adaptive-change').click();await ap.locator('[data-adaptive-mode=D]').click();
 check('rest preserves completed tasks and no untouched auto tasks',await ap.locator('.task-edit').count()===1&&await ap.locator('.completed-task').count()===1);
 await ap.locator('#adaptive-change').click();await ap.locator('[data-adaptive-mode=A]').click();
 check('deleted task not restored by changing mode',await ap.locator('.task-edit').filter({hasText:'Семья'}).count()===0&&await ap.locator('.completed-task').count()===1);
 await ap.reload();await ap.locator('#adaptive-change').waitFor();check('morning modal only once per day',await ap.locator('#adaptive-dialog[open]').count()===0);
 await ap.locator('[data-nav=analysis]').click();await ap.locator('summary').filter({hasText:'Фактические показатели недели'}).click();await ap.locator('[data-week-result=leads]').fill('5');
 await ap.locator('#adaptive-audit').waitFor();await ap.locator('#adaptive-good').fill('Test review');await ap.locator('#adaptive-review-save').click();
 const downloadPromise=ap.waitForEvent('download');await ap.locator('#adaptive-md').click();const report=await downloadPromise;check('Markdown export downloads with correct name',report.suggestedFilename().endsWith('.md'));
 await ap.locator('[data-nav=path]').click();await ap.locator('.strategy-card').first().waitFor({state:'visible'});check('goals open after saving audit',await ap.locator('.strategy-card').count()>0);
 await ap.reload();await ap.locator('.strategy-card').first().waitFor({state:'visible'});check('goals survive reload',await ap.locator('.strategy-card').count()>0);
 await ap.locator('#additional-goals summary').click();await ap.locator('#period-month-form input[name=text]').fill('Изучить новый AI инструмент');await ap.locator('#period-month-form button').click();
 check('new monthly goal appears in week plan',await ap.locator('#adaptive-cards-week').innerText().then(x=>x.includes('Изучить новый AI инструмент')));
 check('daily rules no longer clutter goals',await ap.locator('#adaptive-daily-rules').count()===0);
 await ap.locator('[data-nav=today]').click();const monthActionRow=ap.locator('.compact-task').filter({hasText:'Личный план: Изучить новый AI инструмент'});await monthActionRow.waitFor({state:'visible'});check('month goal adds one concrete daily action',await monthActionRow.count()===1);
 await monthActionRow.locator('.task-pencil').click();await ap.locator('#edit-task-form input[name=text]').fill('Проверить AI инструмент на проекте');await ap.locator('#edit-task-form button.primary').click();await ap.reload();await ap.locator('.task-edit').filter({hasText:'Проверить AI инструмент на проекте'}).waitFor({state:'visible'});
 check('pencil edit persists after reload',await ap.locator('.task-edit').filter({hasText:'Проверить AI инструмент на проекте'}).count()===1);

 await ap.locator('[data-nav=analysis]').click();await ap.locator('#adaptive-audit').waitFor({state:'visible'});check('audit uses completed days only', (await ap.locator('#adaptive-audit').innerText()).includes('Выполнено дней:')&&!(await ap.locator('#adaptive-audit').innerText()).includes('текущая неделя, не итог'));
 await ap.locator('[data-nav=thoughts]').click();await ap.locator('#free-note').waitFor({state:'visible'});await ap.locator('[data-nav=today]').click();await ap.locator('#adaptive-change').waitFor({state:'visible'});check('all four tabs remain navigable',await ap.locator('#day-add-form').isVisible());
 await ap.setViewportSize({width:320,height:640});check('adaptive strategy fits small mobile viewport',await ap.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 check('adaptive workflow has no uncaught JS errors',adaptiveErrors.length===0);await adaptiveContext.close();
 const desktop=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 const dp=await desktop.newPage(),desktopErrors=[];dp.on('pageerror',e=>desktopErrors.push(String(e)));
 await dp.goto(base);await dp.locator('[data-adaptive-mode=A]').click();
 for(const [tab,selector] of [['thoughts','#free-note'],['path','.strategy-card'],['analysis','#adaptive-audit'],['today','#day-add-form']]){
   await dp.locator('[data-nav='+tab+']').click();await dp.locator(selector).first().waitFor({state:'visible'});
   check('desktop '+tab+' navigation and layout',await dp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await dp.locator('#adaptive-change').click();await dp.locator('[data-adaptive-mode=D]').click();
 await dp.locator('[data-nav=analysis]').click();
 check('desktop rest is not completed work', (await dp.locator('#adaptive-audit').innerText()).includes('Выполнено дней: 0 из 0'));
 check('desktop no uncaught JS errors',desktopErrors.length===0);await desktop.close();

 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
