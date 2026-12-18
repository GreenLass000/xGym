import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4192','--strictPort'],{stdio:['ignore','pipe','pipe']});let browser;
try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('server timeout')),15000);server.once('error',reject);server.once('exit',code=>reject(new Error(`server exit ${code}`)));server.stdout.on('data',data=>{if(String(data).includes('http://')){clearTimeout(timer);resolve();}});});
 const executablePath=process.env.CHROME_PATH||['/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:['--no-sandbox']});const page=await browser.newPage();await page.goto('http://127.0.0.1:4192/tests/storage.html');console.log(await page.evaluate(async()=>{const {bodyStorageScenario,contextualPlaybackScenario,disjointModeScenario,shortModeScenario,placeholderBeforePlanScenario}=await import('/tests/body-storage-scenarios.js');return [await bodyStorageScenario(),await contextualPlaybackScenario(),await disjointModeScenario(),await shortModeScenario(),await placeholderBeforePlanScenario()];}));
 await page.setViewportSize({width:360,height:740});
 console.log(await page.evaluate(async()=>{
  await import('/src/style.css');
  await import('/src/ui/tokens.css');
  await import('/src/ui/remaining-views.css');
  const {mountBody}=await import('/src/views/body.js');
  const root=document.createElement('div');
  document.body.append(root);
  const view=mountBody(root,{profile:{minutes:30},fetch:null});
  try{
   root.querySelector('.body-maps').scrollIntoView({block:'center',behavior:'instant'});
   for(const [index,map] of [...root.querySelectorAll('.body-map')].entries()){
    const points=[
     ['cuello',57,36],['hombro',34,48],['brazo',25,79],['brazo',18,110],
     ['espalda',index===0?40:57,72],['cadera',39,101],['pierna',45,129],
     ['rodilla',47,151],['pierna',45,171],['pie',43,200],
    ];
    for(const [zone,x,y] of points){
     for(const px of new Set([x,114-x])){
      const point=new DOMPoint(px,y).matrixTransform(map.getScreenCTM());
      const target=document.elementFromPoint(point.x,point.y)?.closest('[data-body-zone]');
      if(target?.dataset.bodyZone!==zone||!map.contains(target)){
       throw new Error(map.getAttribute('aria-label')+' '+px+','+y+': expected '+zone+', got '+target?.dataset.bodyZone);
      }
     }
    }
   }
   return 'body maps: bilateral touch targets on the mobile silhouettes';
  }finally{view.destroy();root.remove();}
 }));
}finally{await browser?.close();server.kill();}
