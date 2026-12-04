import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createDisplay,createSession,expect,openViewer,publishPrepared,register,sessionApi,test} from './support';

// Real host receiver and native decoder; no browser is connected to the source.
test('source commands control every inset receiver once and preserve the main view',async({page},info)=>{
 await register(page);const session=await createSession(page,'Inset playback'),host=await createDisplay(page,session,'Host'),second=await createDisplay(page,session,'Other host'),source=await createDisplay(page,session,'Source');
 const root='/api/sessions/'+session+'/displays/',src=root+source.id;
 // sample.mp4 is a three-frame, 0.12-second native clip; targets must be in range.
 const upload=await sessionApi<any>(page,'/api/sessions/'+session+'/assets','POST',{name:'inset.mp4',mimeType:'video/mp4',base64:(await readFile(new URL('../rendering/fixtures/sample.mp4',import.meta.url))).toString('base64')});expect(upload.status).toBe(201);
 await publishPrepared(page,session,[host.id,second.id],{version:1,template:'fact',data:{text:'Main content stays'}});
 await publishPrepared(page,session,[source.id],{version:1,template:'video',data:{url:upload.data.url,muted:true,loop:true}});
 for(const id of [host.id,second.id])expect((await sessionApi(page,root+id+'/picture-in-picture','POST',{sourceDisplayId:source.id,requestId:randomUUID()})).status).toBe(200);
 const a=await openViewer(page,session,host.id),b=await openViewer(page,session,second.id),videos=[a,b].map(p=>p.locator('.picture-in-picture video'));
 for(const v of videos)await expect.poll(()=>v.evaluate(e=>(e as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
 const command=async(value:Record<string,unknown>)=>{const sent=await sessionApi<any>(page,src+'/video-control','POST',{requestId:randomUUID(),command:value});expect(sent.status).toBe(200);await expect.poll(async()=> (await sessionApi<any>(page,src+'/video-status?commandId='+sent.data.id)).data?.status).toBe('applied');return sent.data.id;};
 await command({action:'play'});for(const v of videos)await expect(v).toHaveJSProperty('paused',false);
 await command({action:'pause'});for(const v of videos)await expect(v).toHaveJSProperty('paused',true);
 await command({action:'seek',time:.04});for(const v of videos)await expect.poll(()=>v.evaluate(e=>(e as HTMLVideoElement).currentTime)).toBeCloseTo(.04,3);
 await command({action:'volume',value:.3});for(const v of videos)await expect(v).toHaveJSProperty('volume',.3);
 await command({action:'unmute'});for(const v of videos)await expect(v).toHaveJSProperty('muted',false);
 await command({action:'mute'});for(const v of videos)await expect(v).toHaveJSProperty('muted',true);
 const id=await command({action:'skip',value:.04});for(const v of videos)await expect.poll(()=>v.evaluate(e=>(e as HTMLVideoElement).currentTime)).toBeCloseTo(.08,3);
 // Trigger repeat host reads while the applied command is still deliverable.
 for(const p of [a,b])await p.evaluate(sessionId=>{for(let i=0;i<3;i++)window.dispatchEvent(new CustomEvent('kanvas:session-change',{detail:{sessionId}}));},session);
 await expect.poll(()=>videos[0].evaluate(e=>(e as HTMLVideoElement).currentTime)).toBeCloseTo(.08,3);
 await a.waitForTimeout(2200);for(const v of videos)expect(await v.evaluate(e=>(e as HTMLVideoElement).currentTime)).toBeCloseTo(.08,3);
 for(const p of [a,b])await expect(p.locator('.viewer-candidate')).toContainText('Main content stays');
 await info.attach('native-inset-receivers',{body:JSON.stringify({commandId:id,sourceDisplayId:source.id,hostDisplayIds:[host.id,second.id],directSourceReceivers:0,viewport:a.viewportSize()}),contentType:'application/json'});
 await info.attach('native-inset',{body:await a.screenshot(),contentType:'image/png'});
 // Direct non-PiP control remains supported.
 await a.goto('/view/'+session+'/'+source.id);const direct=a.locator('.viewer-candidate video');await expect(direct).toBeVisible();
 await command({action:'play'});await expect(direct).toHaveJSProperty('paused',false);await command({action:'pause'});await expect(direct).toHaveJSProperty('paused',true);
});

// Deterministic YouTube wire protocol stub, not external YouTube availability.
test('inset embeds wait for provider acknowledgment instead of accepting iframe load or command send',async({page},info)=>{
 await register(page);const session=await createSession(page,'Embed inset'),host=await createDisplay(page,session,'Host'),source=await createDisplay(page,session,'Source'),root='/api/sessions/'+session+'/displays/';
 await page.context().route('https://www.youtube-nocookie.com/embed/**',route=>route.fulfill({contentType:'text/html',body:
 `<!doctype html><script>
 let peer,origin,time=0,paused=false,muted=true,volume=100,rate=1;window.commands=[];window.confirm=true;
 const send=()=>parent.postMessage(JSON.stringify({event:'infoDelivery',id:peer.id,channel:peer.channel,info:{videoData:{video_id:'M7lc1UVf-VE'},duration:60,currentTime:time,playerState:paused?2:1,muted,volume,playbackRate:rate}}),origin);
 window.ack=send;addEventListener('message',e=>{if(e.source!==parent)return;let m;try{m=JSON.parse(e.data)}catch{return}peer=m;origin=e.origin;if(m.event==='listening'){send();return}if(m.func==='addEventListener')return;window.commands.push(m.func);if(m.func==='pauseVideo')paused=true;if(m.func==='playVideo')paused=false;if(m.func==='seekTo')time=m.args[0];if(m.func==='mute')muted=true;if(m.func==='unMute')muted=false;if(m.func==='setVolume')volume=m.args[0];if(window.confirm)send();});
 </script><p>Local provider protocol fixture</p>`}));
 await publishPrepared(page,session,[host.id],{version:1,template:'fact',data:{text:'Host survives playback'}});
 await publishPrepared(page,session,[source.id],{version:1,template:'video',data:{url:'https://www.youtube.com/watch?v=M7lc1UVf-VE',embed:true,muted:true}});
 expect((await sessionApi(page,root+host.id+'/picture-in-picture','POST',{sourceDisplayId:source.id,requestId:randomUUID()})).status).toBe(200);
 const receiver=await openViewer(page,session,host.id),frame=receiver.locator('.picture-in-picture iframe').contentFrame();await expect(frame.locator('p')).toHaveText('Local provider protocol fixture');
 await expect.poll(()=>frame.locator('body').evaluate(()=>typeof (window as any).ack)).toBe('function');
 await frame.locator('body').evaluate(()=>{(window as any).confirm=false;});
 const sent=await sessionApi<any>(page,root+source.id+'/video-control','POST',{requestId:randomUUID(),command:{action:'pause'}});expect(sent.status).toBe(200);
 await expect.poll(()=>frame.locator('body').evaluate(()=>(window as any).commands.includes('pauseVideo'))).toBe(true);
 const status=()=>sessionApi<any>(page,root+source.id+'/video-status?commandId='+sent.data.id);
 expect((await status()).data.status).toBe('pending');
 await frame.locator('body').evaluate(()=>{(window as any).ack();(window as any).confirm=true;});
 await expect.poll(async()=>(await status()).data.status).toBe('applied');
 for(const command of [{action:'play'},{action:'pause'},{action:'seek',time:12},{action:'volume',value:.2},{action:'unmute'},{action:'mute'}]){
  const r=await sessionApi<any>(page,root+source.id+'/video-control','POST',{requestId:randomUUID(),command});
  await expect.poll(async()=>(await sessionApi<any>(page,root+source.id+'/video-status?commandId='+r.data.id)).data.status).toBe('applied');
 }
 await expect(receiver.locator('.viewer-candidate')).toContainText('Host survives playback');
 await info.attach('embed-protocol-receipt',{body:JSON.stringify({externalProviderTest:false,fixture:'YouTube postMessage protocol stub',commands:await frame.locator('body').evaluate(()=>(window as any).commands)}),contentType:'application/json'});
});

