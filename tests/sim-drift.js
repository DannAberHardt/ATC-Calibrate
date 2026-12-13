const fs=require('fs');
const html=fs.readFileSync((process.argv[2]||require('path').join(__dirname,'..','index.html')),'utf8');
const code=html.split('<script>')[1].split('</script>')[0];
// minimal DOM
const els={}; global.v0=Date.parse('2026-12-13T12:00:00Z'); global.vclock=global.v0; Date.now=()=>global.vclock;
const mk=id=>els[id]||(els[id]={id,value:'',checked:true,textContent:'',innerHTML:'',disabled:false,children:[],appendChild(c){this.children.push(c)},set onclick(f){this._c=f},get onclick(){return this._c},scrollTop:0,scrollHeight:0});
els.prefix=mk('prefix');els.prefix.value='ATC_';els.nmeas=mk('nmeas');els.nmeas.value='1';mk('drift').checked=true;mk('fastmode').checked=false;mk('dpause').value='0';
global.document={getElementById:mk,createElement:()=>({appendChild(){},set className(v){},textContent:''})};
// mock devices
function mkDev(name,ver,trueT,trueH,offT,offH){
  const st={ver,offT,offH,tz:Math.round(offT*100),hz:Math.round(offH*100),k:[100,100]};
  const chr={ls:[],addEventListener(t,f){this.ls.push(f)},removeEventListener(){},async startNotifications(){},
    emit(b){const u=new Uint8Array(b);const dv=new DataView(u.buffer);setTimeout(()=>this.ls.forEach(f=>f({target:{value:dv}})),5)},
    async writeValue(v){const b=Array.from(v);
      const i16=x=>[x&255,(x>>8)&255],u32=x=>[x&255,(x>>8)&255,(x>>16)&255,(x>>>24)&255];
      const ctz=()=>ver<0x47?Math.round(st.offT*10)/10:st.tz/100, chz=()=>ver<0x47?Math.round(st.offH*10)/10:st.hz/100;
      if(b[0]==0x55&&b.length==1){this.emit([0x55,ver,0,0,ver<0x47?(st.offT*10)&255:0,ver<0x47?(st.offH*10)&255:0,32,5,191,49,55,0x80,60]);}
      else if(b[0]==0x55){ if(ver<0x47){st.offT=((b[3]<<24)>>24)/10;st.offH=((b[4]<<24)>>24)/10;} }
      else if(b[0]==0x25&&b.length==1){this.emit([0x25,...u32(st.k[0]),...u32(st.k[1]),...i16(st.tz),...i16(st.hz),0,0,0,0,0,0,0,0]);}
      else if(b[0]==0x25){st.tz=(((b[9]|(b[10]<<8))<<16)>>16);st.hz=(((b[11]|(b[12]<<8))<<16)>>16);}
      else if(b[0]==0x33){global.vclock+=60000; const mins=(global.vclock-global.v0)/60000; const dT=0.1*mins, dH=0.2*mins; const tt=Math.round((trueT+dT+(ver<0x47?st.offT:st.tz/100))*100), hh=Math.round((trueH+dH+(ver<0x47?st.offH:st.hz/100))*100); this.emit([0x33,...i16(3000),...i16(tt),...i16(hh),0,0]); return;const t=Math.round((trueT+(ver<0x47?st.offT:st.tz/100))*100),h=Math.round((trueH+(ver<0x47?st.offH:st.hz/100))*100);this.emit([0x33,...i16(3000),...i16(t),...i16(h),0,0]);}
    }};
  const svc={getCharacteristic:async()=>chr};
  const dev={id:name,name,gatt:{async connect(){return{getPrimaryService:async()=>svc}},disconnect(){}}};
  return {dev,st};
}
// sensors with intrinsic errors: raw readings differ
const sims=[mkDev('ATC_A',0x35,21.0,40.0,0,0),mkDev('ATC_B',0x55,21.8,44.0,0,0),mkDev('ATC_C',0x35,20.5,38.5,0.3,0),mkDev('ATC_D',0x55,21.2,41.0,0.5,-2)];
const trueEnv=[21.0,21.0,21.0,21.0]; // sensors are in the same place; trueT above = raw reading incl. error
Object.defineProperty(globalThis,'navigator',{value:{bluetooth:{getDevices:async()=>sims.map(s=>s.dev)}},configurable:true});
global.setTimeout=((o)=>(f,ms)=>o(f,(ms>1000?ms:Math.min(ms,5))))(global.setTimeout);
eval(code.replace(/^'use strict';/,'')+';globalThis.__s={get busy(){return busy},devices,get avg(){return avg}}');const S=globalThis.__s;
(async()=>{
  await els.bScan._c();
  await els.bR1._c(); while(S.busy)await new Promise(r=>setTimeout(r,20));
  const d=[...S.devices.values()];
  // wahre Rohwerte (ohne Drift) der Mock-Geräte
  const base=[[21.0,40.0],[21.8,44.0],[20.5,38.5],[21.2,41.0]];
  // erwartet: korrigierte Werte = Basiswerte + Offset-Anteil (A,B,..: Offsets 0/0/0.3/0.5 und 0/0/0/-2) -> prüfe Differenz zur Drift
  const errs=d.map((e,i)=>{const dm=(e.tm-d[0].tm)/60000;return {raw:+(e.t-base[i][0]).toFixed(2),corr:+(e.tc-base[i][0]).toFixed(2),dm:+dm.toFixed(1)};});
  console.log(d.map(e=>e.name+' '+e.status));
  console.log(errs.map(e=>JSON.stringify(e)).join('\n'));
  // Offsets der Mock-Geräte C,D (0.3 bzw. 0.5) stecken in den Rohwerten; Drift darf nicht mehr drin sein:
  const off=[0,0,0.3,0.5];
  const offH=[0,0,0,-2]; const okCorr=errs.every((e,i)=>Math.abs(e.corr-(off[i]+0.1))<0.02) && d.every((e,i)=>Math.abs(e.hc-(base[i][1]+offH[i]+0.2))<0.03); // Bezug: Referenz-Zeitpunkt t0 (dort Drift +0.1 °C / +0.2 %)
  const okRaw=errs.slice(1).some(e=>Math.abs(e.raw-e.corr)>0.05);   // ohne Korrektur wäre die Drift sichtbar
  const okStatus=d.every(e=>e.status==='OK');
  console.log(okCorr&&okRaw&&okStatus?'DRIFT_TEST_OK':'DRIFT_TEST_FAIL','(korrigiert:',okCorr,'Drift ohne Korrektur sichtbar:',okRaw,'Status:',okStatus+')');
  process.exit(okCorr&&okRaw&&okStatus?0:1);
})();
