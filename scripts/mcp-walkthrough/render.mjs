/**
 * Reproducible offline authoring: node scripts/mcp-walkthrough/render.mjs.
 * Pinned Three.js comes from the existing package lock, Playwright captures actual WebGL.
 * FFmpeg encodes a locally served, silent, finite alpha WebM, transparent poster and animated WebP fallback; no runtime WebGL is needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const frameDir=fs.mkdtempSync(path.join(os.tmpdir(),'vhouse-three-render-'));
const assets=path.join(root,'apps/web/public');
const previewDir=process.env.MCP_PREVIEW_DIR||frameDir;fs.mkdirSync(previewDir,{recursive:true});
const pages={ '/scene.mjs':path.join(root,'scripts/mcp-walkthrough/scene.mjs'), '/three/three.module.js':path.join(root,'node_modules/three/build/three.module.js'),'/three/three.core.js':path.join(root,'node_modules/three/build/three.core.js'),'/font.woff2':path.join(root,'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2'),'/brand.png':path.join(root,'apps/web/public/brand/vhouse-mark-transparent.png'),'/mcp.svg':path.join(root,'apps/web/public/mcp-mark.svg')};
const server=http.createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}canvas{display:block}</style><script type="module" src="/scene.mjs"></script>')}
 if(!pages[req.url]){res.statusCode=404;return res.end()}
 res.setHeader('Content-Type',req.url.endsWith('woff2')?'font/woff2':req.url.endsWith('.png')?'image/png':req.url.endsWith('.svg')?'image/svg+xml':'text/javascript');fs.createReadStream(pages[req.url]).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
const run=(args)=>{const r=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr)};
try{
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:600},deviceScaleFactor:1});
 page.on('pageerror',e=>console.error(e.message));await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>window.walkthroughReady,{},{timeout:30000});
 const fps=12,duration=4.8,frames=Math.round(fps*duration);
 for(let i=0;i<frames;i++){
   const png=await page.evaluate(t=>window.renderWalkthrough(t),i/fps);
   const f=path.join(frameDir,String(i).padStart(3,'0')+'.png');fs.writeFileSync(f,Buffer.from(png,'base64'));
   if(i===0||i===Math.round(2.5*fps)||i===frames-1)fs.copyFileSync(f,path.join(previewDir,'three-stage-'+i+'.png'));
 }
 console.log('Rendered',frames,'actual Three.js frames; Three.js',JSON.parse(fs.readFileSync(path.join(root,'node_modules/three/package.json'),'utf8')).version);
 const framePattern=path.join(frameDir,'%03d.png');
 run(['-framerate',String(fps),'-i',framePattern,'-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-b:v','0','-crf','28','-deadline','good','-cpu-used','3','-an',path.join(assets,'mcp-walkthrough.webm')]);
 run(['-i',path.join(frameDir,'000.png'),'-vf','scale=720:450:flags=lanczos','-c:v','libwebp','-quality','86',path.join(assets,'mcp-walkthrough.webp')]);
 run(['-i',path.join(frameDir,'000.png'),'-vf','scale=720:450:flags=lanczos','-compression_level','9',path.join(assets,'mcp-walkthrough-poster.png')]);
 run(['-framerate',String(fps),'-i',framePattern,'-vf','scale=720:-1:flags=lanczos','-c:v','libwebp_anim','-quality','78','-compression_level','5','-loop','1','-an',path.join(assets,'mcp-walkthrough-fallback.webp')]);
 // User-review GIF is optional; its binary alpha is less smooth than the actual runtime assets.
 run(['-framerate',String(fps),'-i',framePattern,'-vf','fps=12,scale=720:-1:flags=lanczos,palettegen=reserve_transparent=1:stats_mode=diff',path.join(frameDir,'palette.png')]);
 run(['-framerate',String(fps),'-i',framePattern,'-i',path.join(frameDir,'palette.png'),'-lavfi','fps=12,scale=720:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:alpha_threshold=128','-loop','-1',path.join(previewDir,'mcp-transparent-walkthrough.gif')]);
 for(const file of ['mcp-walkthrough.webm','mcp-walkthrough.webp','mcp-walkthrough-poster.png','mcp-walkthrough-fallback.webp'])fs.copyFileSync(path.join(assets,file),path.join(previewDir,file));

}finally{await browser?.close();server.close();fs.rmSync(frameDir,{recursive:true,force:true})}
