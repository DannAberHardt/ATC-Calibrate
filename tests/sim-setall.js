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
function mkDev(name,trueT,trueH,adv0=80,meas0=25){
  const st={adv:adv0,meas:meas0,sets:[],ver:0x59,rest:[0x07,0x10,0x0a,0x06,0xa9,0x31,0x31,0x00,0xb4]};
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
const sims=[mkDev('ATC_A',21.0,40.0,40,10),mkDev('ATC_B',21.8,44.0,16,2),mkDev('ATC_C',20.5,38.5,80,25)];
Object.defineProperty(globalThis,'navigator',{value:{bluetooth:{getDevices:async()=>sims.map(s=>s.dev)}},configurable:true});
global.setTimeout=((o)=>(f,ms)=>o(f,(ms>1000?ms:Math.min(ms,5))))(global.setTimeout);
eval(code.replace(/^'use strict';/,'')+';globalThis.__s={get busy(){return busy},devices,get avg(){return avg}}');const S=globalThis.__s;
(async()=>{
  const wait=async()=>{while(S.busy)await new Promise(r=>setTimeout(r,20));};
  mk('pause').value='0'; mk('retries').value='2'; mk('rtimeout').value='0.5';
  // B hat noch gespeicherte Originalwerte aus einem früheren Kalibriermodus
  global.store.atcCalibOrig=JSON.stringify({'id-ATC_B':{name:'ATC_B',adv:80,meas:25}});
  await els.bScan._c();
  // Szenario 1: Standardwerte 5000 ms / 25 (= adv 80, meas 25) auf alle Geräte
  mk('setadv').value='5000'; mk('setmeas').value='25';
  await els.bSetAll._c(); await wait();
  const s1=sims.map(s=>s.st.adv+'/'+s.st.meas).join(' ');
  const writes=sims.map(s=>s.st.sets.length).join(',');                    // C war schon 80/25 -> kein Schreibzugriff
  const left=Object.keys(JSON.parse(global.store.atcCalibOrig||'{}')).length;
  console.log('Szenario 1:',s1,'| Schreibzugriffe A,B,C:',writes,'| gespeicherte Originale übrig:',left);
  const ok1=s1==='80/25 80/25 80/25'&&writes==='1,1,0'&&left===0&&sims.every(s=>s.st.rest.join()==='7,16,10,6,169,49,49,0,180');
  // Szenario 2: andere Werte in der Anzeige (2000 ms = adv 32, Mess ×10)
  mk('setadv').value='2000'; mk('setmeas').value='10';
  await els.bSetAll._c(); await wait();
  const s2=sims.map(s=>s.st.adv+'/'+s.st.meas).join(' ');
  console.log('Szenario 2:',s2);
  const ok2=s2==='32/10 32/10 32/10';
  // Szenario 3: ungültige Eingabe (adv 10 ms, <1 Einheit) wird auf Minimum begrenzt, nicht als 0 geschrieben
  mk('setadv').value='10'; mk('setmeas').value='999';
  await els.bSetAll._c(); await wait();
  const s3=sims.map(s=>s.st.adv+'/'+s.st.meas).join(' ');
  console.log('Szenario 3:',s3);
  const ok3=s3==='1/255 1/255 1/255';
  console.log([...S.devices.values()].map(e=>e.name+': '+e.status));
  const ok=ok1&&ok2&&ok3; console.log(ok?'SETALL_TEST_OK':'SETALL_TEST_FAIL','(1:',ok1,'2:',ok2,'3:',ok3+')');
  process.exit(ok?0:1);
})();
