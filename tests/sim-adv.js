const fs=require('fs');
const html=fs.readFileSync((process.argv[2]||require('path').join(__dirname,'..','index.html')),'utf8');
const code=html.split('<script>')[1].split('</script>')[0];
// minimal DOM
const els={};
const mk=id=>els[id]||(els[id]={id,value:'',checked:true,textContent:'',innerHTML:'',disabled:false,children:[],appendChild(c){this.children.push(c)},set onclick(f){this._c=f},get onclick(){return this._c},scrollTop:0,scrollHeight:0});
els.prefix=mk('prefix');els.prefix.value='ATC_';els.nmeas=mk('nmeas');els.nmeas.value='1';mk('drift').checked=false;mk('fastmode').checked=false;mk('dpause').value='0';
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
      else if(b[0]==0x33){const t=Math.round((trueT+(ver<0x47?st.offT:st.tz/100))*100),h=Math.round((trueH+(ver<0x47?st.offH:st.hz/100))*100);this.emit([0x33,...i16(3000),...i16(t),...i16(h),0,0]);}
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
  // A: Verbindung nur NACH einem Werbepaket möglich; B: watchAdvertisements wirft (Browser erlaubt es nicht) -> Fallback
  const A=sims[0].dev,B=sims[1].dev; let advA=false,connA=0; const lis=[];
  A.addEventListener=(t,f)=>lis.push(f); A.removeEventListener=()=>{};
  A.watchAdvertisements=async()=>{setTimeout(()=>{advA=true;lis.forEach(f=>f({rssi:-71}));},30);};
  const c0=A.gatt.connect.bind(A.gatt); A.gatt.connect=async()=>{connA++; if(!advA)throw new Error('connect ohne Werbepaket'); return c0();};
  B.addEventListener=()=>{}; B.removeEventListener=()=>{}; B.watchAdvertisements=async()=>{throw new Error('NotSupportedError');};
  await els.bScan._c();
  await els.bR1._c(); while(S.busy)await new Promise(r=>setTimeout(r,20));
  const d=[...S.devices.values()];
  console.log(d.map(e=>e.name+' '+e.status),'| A verbunden nach Werbepaket:',advA,'Verbindungsversuche A:',connA);
  const ok=advA&&connA===1&&d.every(e=>e.status==='OK')&&S.avg!==null;
  console.log(ok?'ADV_TEST_OK':'ADV_TEST_FAIL');
  process.exit(ok?0:1);
})();
