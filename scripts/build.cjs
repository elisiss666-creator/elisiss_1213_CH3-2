/* Create the fully self-contained, offline HTML deliverable. */
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const names=['town','mascot','solar','wind','battery','gas','led','star','certificate'];
const assets=Object.fromEntries(names.map(n=>[n,'data:image/webp;base64,'+fs.readFileSync(path.join(root,'assets',n+'.webp')).toString('base64')]));
const sounds=Object.fromEntries(fs.readdirSync(path.join(root,'sound')).filter(n=>n.endsWith('.mp3')).map(n=>[path.basename(n,'.mp3'),'data:audio/mpeg;base64,'+fs.readFileSync(path.join(root,'sound',n)).toString('base64')]));
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
html=html.replace('<link rel="stylesheet" href="style.css">','<style>\n'+fs.readFileSync(path.join(root,'style.css'),'utf8')+'\n</style>');
let scripts='';
for(const filename of ['engine.js','content.js','app.js']){
 const code=fs.readFileSync(path.join(root,filename),'utf8').replace(/<\/script/gi,'<\\/script');
 const prefix=filename==='engine.js'?'window.ENERGY_SOUNDS='+JSON.stringify(sounds)+';window.ENERGY_ASSET_URLS='+JSON.stringify(assets)+';\n':'';
 html=html.replace('<script defer src="'+filename+'"></script>','');
 scripts+='<script>\n'+prefix+code+'\n</script>\n';
}
html=html.replace('</body>',scripts+'</body>');
const filename='今晚別停電_能源小鎮救援_離線版.html';
fs.writeFileSync(path.join(root,filename),html,'utf8');
console.log(JSON.stringify({file:filename,bytes:Buffer.byteLength(html),externalRuntimeDependencies:0},null,2));
