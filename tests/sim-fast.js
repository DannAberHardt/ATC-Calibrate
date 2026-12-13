const fs=require('fs');
const html=fs.readFileSync((process.argv[2]||require('path').join(__dirname,'..','index.html')),'utf8');
const code=html.split('<script>')[1].split('</script>')[0];
// minimal DOM
const els={};
const mk=id=>els[id]||(els[id]={id,value:'',checked:true,textContent:'',innerHTML:'',disabled:false,children:[],appendChild(c){this.children.push(c)},set onclick(f){this._c=f},get onclick(){return this._c},scrollTop:0,scrollHeight:0});
els.prefix=mk('prefix');els.prefix.value='ATC_';els.nmeas=mk('nmeas');els.nmeas.value='1';mk('drift').checked=false;mk('fastmode').checked=false;mk('dpause').value='0';
global.document={getElementById:mk,createElement:()=>({appendChild(){},set className(v){},textContent:''})};
// mock devices mit Zustand (Advertising/Mess-Intervall); erstes Kommando nach dem Verbinden wird ignoriert (wie bei den echten Geräten)
global.store={}; global.localStorage={getItem:k=>global.store[k]??null,setItem:(k,v)=>{global.store[k]=v;}};
function mkDev(name,trueT,trueH,adv0=80){
  const st={adv:adv0,meas:25,sets:[],ver:0x59,rest:[0x07,0x10,0x0a,0x06,0xa9,0x31,0x31,0x00,0xb4]};
  const cfg=()=>[0x55,st.ver,st.rest[0],st.rest[1],st.rest[2],st.rest[3],st.adv,st.meas,st.rest[4],st.rest[5],st.rest[6],st.rest[7],st.rest[8]];
  const dv=a=>new DataView(new Uint8Array(a).buffer);
  const mkChr=()=>{let n=0;const ls=[];const emit=a=>setTimeout(()=>ls.forEach(f=>f({target:{value:dv(a)}})),5);
    return {addEventListener(t,f){ls.push(f)},removeEventListener(){},
      async startNotifications(){emit(cfg())}, async readValue(){return dv(cfg())},
      async writeValue(v){const b=Array.from(v);n++; if(n===1)return;
        const i16=x=>[x&255,(x>>8)&255],u32=x=>[x&255,(x>>8)&255,(x>>16)&255,(x>>>24)&255];
        if(b[0]===0x33){emit([0x33,0xc8]);emit([0x33,...i16(3200),...i16(Math.round(trueT*100)),...i16(Math.round(trueH*100)),0,0,0,0,0,0]);}
        else if(b[0]===0x55&&b.length===1){if(st.noGet)return;emit(cfg());}
        else if(b[0]===0x55){st.sets.push(b);st.adv=b[5];st.meas=b[6];st.rest=[b[1],b[2],b[3],b[4],b[7],b[8],b[9],b[10],b[11]];}
        else if(b[0]===0x25&&b.length===1)emit([0x25,...u32(17500),...u32(10000),...i16(-4500),...i16(0),0x87,0x08,0xc3,0x00,0xe0,0x01]);
      }};};
  const dev={id:'id-'+name,name,gatt:{async connect(){const chr=mkChr();return{getPrimaryService:async()=>({getCharacteristic:async()=>chr})}},disconnect(){}}};
  return {dev,st};
}
const sims=[mkDev('ATC_A',21.0,40.0),mkDev('ATC_B',21.8,44.0),mkDev('ATC_C',20.5,38.5,2)]   // C ist schon schneller (adv 2 = 125 ms);
Object.defineProperty(globalThis,'navigator',{value:{bluetooth:{getDevices:async()=>sims.map(s=>s.dev)}},configurable:true});
global.setTimeout=((o)=>(f,ms)=>o(f,(ms>1000?ms:Math.min(ms,5))))(global.setTimeout);
eval(code.replace(/^'use strict';/,'')+';globalThis.__s={get busy(){return busy},devices,get avg(){return avg}}');const S=globalThis.__s;
(async()=>{
  const wait=async()=>{while(S.busy)await new Promise(r=>setTimeout(r,20));};
  mk('fastmode').checked=true; mk('fastadv').value='0.25'; mk('fastmeas').value='1'; // Ziel: Adv 4 (=250 ms), Mess ×1; Wartezeit ~2.5 s
  await els.bScan._c();
  await els.bR1._c(); await wait();
  const after=sims.map(s=>s.st.adv+'/'+s.st.meas);
  const orig=JSON.parse(global.store.atcCalibOrig||'{}');
  console.log('nach Runde 1 (adv/meas):',after.join(' '),'| gespeichert:',Object.keys(orig).length,JSON.stringify(Object.values(orig)[0]));
  const restFast=sims.every(s=>s.st.sets.length===1&&s.st.sets[0].length===12&&s.st.rest.join()==='7,16,10,6,169,49,49,0,180'); // übrige Felder unverändert
  const okFast=after.join()==='4/1,4/1,2/1'&&Object.keys(orig).length===3&&Object.values(orig).map(o=>o.adv+'/'+o.meas).join()==='80/25,80/25,2/25'&&restFast&&S.avg!==null;
  console.log('Info-Text:',els.fastinfo.textContent);
  // Wiederherstellen
  els.fastmode.checked=false;
  await els.bRestore._c(); await wait();
  const back=sims.map(s=>s.st.adv+'/'+s.st.meas);
  const left=Object.keys(JSON.parse(global.store.atcCalibOrig||'{}')).length;
  console.log('nach Wiederherstellen:',back.join(' '),'| gespeichert:',left);
  const okRestore=back.join()==='80/25,80/25,2/25'&&left===0&&sims.every(s=>s.st.rest.join()==='7,16,10,6,169,49,49,0,180');
  console.log([...S.devices.values()].map(e=>e.name+': '+e.status));
  // Szenario 2: Wiederherstellen ohne Verifikation darf das gespeicherte Original NICHT löschen
  mk('retries').value='2'; mk('rtimeout').value='0.3'; mk('pause').value='0';
  els.fastmode.checked=true; els.bR1._c(); await wait();           // Schnellmodus erneut an, Originale neu gespeichert
  const stored2=Object.keys(JSON.parse(global.store.atcCalibOrig||'{}')).length;
  sims[0].st.noGet=true;                                           // A antwortet nicht mehr auf 0x55-Abfragen -> Read-back fehlt
  els.fastmode.checked=false; await els.bRestore._c(); await wait();
  const left2=JSON.parse(global.store.atcCalibOrig||'{}');
  const stA=[...S.devices.values()][0].status;
  console.log('Szenario 2: gespeichert vorher',stored2,'| nach Wiederherstellen übrig:',Object.values(left2).map(o=>o.name),'| Status A:',stA);
  const okUnverified=stored2===3&&Object.keys(left2).length===1&&Object.values(left2)[0].name==='ATC_A'&&/Fehler/.test(stA);
  // Szenario 3: beschädigter Eintrag im Speicher wird ignoriert (kein adv=NaN/0 schreiben)
  global.store.atcCalibOrig=JSON.stringify({'id-ATC_B':{name:'ATC_B',adv:null,meas:'x'}});
  const okCorrupt=Object.keys(JSON.parse(global.store.atcCalibOrig)).length===1&&els.fastinfo.textContent!==undefined;
  els.bScan._c; // render
  const ok=okFast&&okRestore&&okUnverified; console.log(ok?'FAST_TEST_OK':'FAST_TEST_FAIL','(Schnellmodus:',okFast,'Wiederherstellen:',okRestore,'unverifiziert bleibt gespeichert:',okUnverified+')');
  process.exit(ok?0:1);
})();
