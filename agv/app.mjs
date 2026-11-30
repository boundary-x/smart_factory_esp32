import {SERVICE,RX,TX,MODES,KEYS,DEFAULTS,config,parse,Writer,pad} from './core.mjs';
const $=id=>document.getElementById(id),writer=new Writer();
let device=null,notify=null,ready=false,connecting=false,demo=false,busy=false,mode=null;
let profiles=DEFAULTS.map(p=>({...p})),held=null,keyBusy=false,heartbeatBusy=false,buffer='',waiter=null;
let lastState=0,lastSensor=0,running=false,confirmedMode=null,telemetryTimer=null;
const reasons={STOP:'정지',OFFLINE:'연결 끊김',TIMEOUT:'통신 시간 초과 · 정지',READY:'주행 준비',FORWARD:'전진',LEFT:'좌회전',RIGHT:'우회전',NO_LINE:'선 없음 · 전진',ALL_BLACK:'모두 검은색 · 정지',RANGE_ERR:'거리 측정 불가 · 정지',LINE_ERR:'라인센서 오류 · 정지',OBSTACLE:'장애물 감지 · 정지',AVOID:'장애물 회피 · 우회전',BAD_DATA:'수신 오류 · 정지'};
try{const saved=JSON.parse(localStorage.getItem('boundaryx-car-profiles'));if(Array.isArray(saved)&&saved.length===3){saved.forEach((p,i)=>config(i,p));profiles=saved;}}catch{}
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
function save(){try{localStorage.setItem('boundaryx-car-profiles',JSON.stringify(profiles));}catch{message('브라우저 설정 저장이 제한되어 있습니다. 현재 설정은 사용할 수 있어요.');}}
function controls(){
 const enabled=(ready||demo)&&!busy&&mode!==null&&confirmedMode===mode;
 document.querySelectorAll('#keypad button,#start').forEach(b=>b.disabled=!enabled);
 document.querySelectorAll('#sliders input,#threshold,#crossStop').forEach(e=>e.disabled=busy);
 $('stop').disabled=!(ready||demo);$('connect').disabled=connecting;
 $('connect').textContent=connecting?'ESP32 코드 확인 중…':'블루투스 기기 연결 →';
 $('disconnect').disabled=busy;
}
function state(isRunning,reason){running=isRunning;$('runBadge').textContent=isRunning?'주행 중':'정지';$('runBadge').classList.toggle('neutral',!isRunning);$('driveStatus').textContent=reasons[reason]||(reason.startsWith('KEY')?KEYS[Number(reason.slice(3))-1]?.[1]:reason)||'정지';}
function clearSensors(){ $('distance').textContent='—';document.querySelectorAll('#lineDots i').forEach(e=>{e.className='unknown';});$('sensorAge').textContent='센서 데이터 대기';lastSensor=0;}
function showLines(values){document.querySelectorAll('#lineDots i').forEach((e,i)=>{e.className=values[i]?'on':'';e.setAttribute('aria-label',`OUT${5-i}: ${values[i]}`);});}
for(let i=0;i<5;i++){$('lineDots').append(document.createElement('i'));}
for(const [i,m] of MODES.entries()){
 const b=document.createElement('button');b.className='mode-card';b.innerHTML=`<span class="arrow">↗</span><span class="mode-icon">${m.icon}</span><span class="eyebrow">${m.tag}</span><h3>${m.name}</h3><p>${m.description}</p>`;b.onclick=()=>selectMode(i);$('modeCards').append(b);
}
for(const [i,k]of KEYS.entries()){
 const n=i+1,b=document.createElement('button');b.className='key'+([5,11].includes(n)?' key-stop':'');b.dataset.key=n;b.setAttribute('aria-label',`${n}번 ${k[1]}`);b.innerHTML=`<span class="number">${n}</span><span class="symbol">${k[0]}</span><span class="label">${k[1]}</span>`;
 b.onpointerdown=e=>{e.preventDefault();if(b.disabled)return;b.setPointerCapture(e.pointerId);press(n);};
 b.onpointerup=()=>release();b.onpointercancel=()=>release();b.onlostpointercapture=()=>release();
 b.onclick=e=>{if(e.detail===0&&[5,11].includes(n))stop();};$('keypad').append(b);
}
function waitFor(check){
 if(waiter)throw Error('연결 작업이 진행 중입니다.');
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{waiter=null;reject(Error('ESP32 응답이 없습니다. 준비 가이드의 전용 코드를 확인하세요.'));},4000);waiter={check,resolve:()=>{clearTimeout(timer);waiter=null;resolve();},reject:e=>{clearTimeout(timer);waiter=null;reject(e);}};});
}
function receive(text){
 buffer+=text;if(buffer.length>2048){buffer='';return;}
 while(buffer.includes('\n')){
  const at=buffer.indexOf('\n'),line=buffer.slice(0,at).trim();buffer=buffer.slice(at+1);const event=parse(line);if(!event)continue;
  if(waiter?.check(event))waiter.resolve();
  if(event.type==='state'){lastState=Date.now();confirmedMode=event.mode;if(mode===event.mode)state(event.running,event.reason);controls();}
  if(event.type==='distance'){$('distance').textContent=event.value===null?'—':event.value.toFixed(1);lastSensor=Date.now();}
  if(event.type==='line'){showLines(event.value);lastSensor=Date.now();}
 }
}
async function write(text){if(demo)return true;return writer.send(text);}
function fail(error){const old=device;cleanup();if(old?.gatt.connected)old.gatt.disconnect();message(error.message||'연결이 끊겼습니다. 다시 연결해 주세요.',true);}
function cleanup(){
 ready=false;demo=false;busy=false;held=null;writer.disconnect();buffer='';waiter?.reject(Error('연결이 해제되었습니다.'));device=null;mode=null;confirmedMode=null;clearInterval(telemetryTimer);
 $('workspace').hidden=true;$('connection').hidden=false;$('demoNote').hidden=true;$('step1').classList.add('current');$('step2').classList.remove('current');$('step3').classList.remove('current');clearSensors();controls();
}
function openWorkspace(){
 $('connection').hidden=true;$('workspace').hidden=false;$('selection').hidden=false;$('control').hidden=true;
 $('step1').classList.remove('current');$('step2').classList.add('current');$('step3').classList.remove('current');
 $('deviceName').textContent=demo?'화면 체험':device?.name||'ESP_CAR';$('connectionBadge').textContent=demo?'체험 모드':'연결됨';$('sessionLabel').textContent=demo?'INTERACTIVE DEMO':'CONNECTED DEVICE';$('demoNote').hidden=!demo;
 controls();
}
$('connect').onclick=async()=>{
 if(!navigator.bluetooth){message('Web Bluetooth를 지원하는 노트북 Chrome·Edge에서 열어 주세요. 화면 체험은 사용할 수 있습니다.',true);return;}
 if(connecting)return;connecting=true;controls();let candidate;
 try{
  candidate=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'ESP_CAR'}],optionalServices:[SERVICE]});device=candidate;
  candidate.addEventListener('gattserverdisconnected',()=>{if(device===candidate)fail(Error('연결이 끊겼습니다. 자동차는 정지합니다.'));},{once:true});
  const server=await candidate.gatt.connect(),service=await server.getPrimaryService(SERVICE);
  writer.connect(await service.getCharacteristic(RX));notify=await service.getCharacteristic(TX);
  notify.addEventListener('characteristicvaluechanged',e=>receive(new TextDecoder().decode(e.target.value)));
  await notify.startNotifications();const version=waitFor(e=>e.type==='version');await Promise.all([writer.send('V\n'),version]);
  await writer.send('X\n');ready=true;lastState=Date.now();clearSensors();openWorkspace();message('ESP_CAR 연결 완료. 사용할 주행 모드를 선택하세요.');
 }catch(error){if(candidate?.gatt.connected)candidate.gatt.disconnect();fail(Error(error.name==='NotFoundError'?'기기 선택을 취소했습니다.':error.message));}
 finally{connecting=false;controls();}
};
$('demo').onclick=()=>{demo=true;clearSensors();openWorkspace();message('화면 체험입니다. 실제 기기와 연결하지 않습니다.');telemetryTimer=setInterval(()=>{lastSensor=Date.now();$('distance').textContent=mode===2&&running?'18.0':'64.2';showLines(running&&mode===1?[0,1,1,0,0]:[0,0,1,0,0]);if(mode===2&&running)state(true,'AVOID');},350);};
$('disconnect').onclick=async()=>{const old=device;await stop();cleanup();old?.gatt.disconnect();message('연결을 해제했습니다.');};
async function configure(){
 if(mode===null||busy)return;busy=true;held=null;state(false,'STOP');controls();const p=profiles[mode];
 try{
  if(!demo){writer.cancel();await write('X\n');const text=config(mode,p);const ack=waitFor(e=>e.type==='ack'&&e.value==='A'+text.slice(1).trim());await Promise.all([write(text),ack]);await write('Y'+pad(p.side)+'\n');}
  confirmedMode=mode;message(demo?'체험 모드 · 설정을 적용했습니다.':'설정을 적용했습니다. 자동 주행은 시작 버튼, 원격 제어는 키패드를 사용하세요.');
 }catch(error){fail(error);}finally{busy=false;controls();}
}
function renderSettings(){
 const p=profiles[mode];$('sliders').replaceChildren();
 for(const [key,label]of [['speed','주행 속도'],['turn','회전 속도'],...(mode===0?[['side','수평 이동 속도']]:[])]){
  const div=document.createElement('div');div.className='slider-setting';div.innerHTML=`<label for="${key}">${label}<output id="${key}Value">${p[key]}</output></label><input type="range" id="${key}" min="0" max="100" value="${p[key]}"><div class="range-labels"><span>정지 · 0</span><span>최대 · 100</span></div>`;
  $('sliders').append(div);$(key).oninput=e=>{p[key]=Number(e.target.value);$(key+'Value').textContent=p[key];};$(key).onchange=()=>{save();configure();};
 }
 $('threshold').value=p.threshold;$('thresholdValue').textContent=p.threshold+' cm';$('crossStop').checked=p.cross;
 $('avoidOptions').hidden=mode!==2;$('lineOptions').hidden=mode!==1;
}
async function selectMode(index){
 if(busy)return;await stop();if(!ready&&!demo)return;mode=index;confirmedMode=null;
 $('selection').hidden=true;$('control').hidden=false;$('step2').classList.remove('current');$('step3').classList.add('current');
 const m=MODES[mode];$('modeTag').textContent=m.tag;$('modeTitle').textContent=m.name;$('modeDescription').textContent=m.description;
 $('remotePanel').hidden=mode!==0;$('autoPanel').hidden=mode===0;$('autoIcon').textContent=m.icon;$('autoTitle').textContent=m.title;
 $('autoHelp').textContent=mode===1?'검은색 선 위에 자동차를 놓고 시작하세요.':'앞쪽 거리센서가 유효한 거리를 읽는지 확인하고 시작하세요.';
 renderSettings();await configure();
}
$('threshold').oninput=e=>{profiles[mode].threshold=Number(e.target.value);$('thresholdValue').textContent=e.target.value+' cm';};$('threshold').onchange=()=>{save();configure();};
$('crossStop').onchange=e=>{profiles[mode].cross=e.target.checked;save();configure();};
$('back').onclick=async()=>{if(busy)return;await stop();mode=null;openWorkspace();};
async function stop(){
 held=null;document.querySelectorAll('.key.active').forEach(e=>e.classList.remove('active'));state(false,'STOP');
 if(ready){if(!busy)writer.cancel();try{await write('X\n');}catch(error){fail(error);}}
}
$('stop').onclick=stop;
$('start').onclick=async()=>{if(busy||(!ready&&!demo)||mode===0)return;try{await write('R\n');if(demo)state(true,mode===1?'FORWARD':'AVOID');else $('driveStatus').textContent='시작 명령 전송 · 자동차 응답 대기';}catch(error){fail(error);}};
function press(n){
 if(mode!==0||busy||(!ready&&!demo)||confirmedMode!==mode)return;
 if([5,11].includes(n)){stop();return;}
 if(held!==null)return;held=n;document.querySelector(`[data-key="${n}"]`).classList.add('active');sendKey();
}
function release(){if(held!==null)stop();}
async function sendKey(){
 if(held===null||keyBusy||busy)return;keyBusy=true;const n=held;
 try{await write('K'+String(n).padStart(2,'0')+'\n');if(demo&&held===n)state(true,'KEY'+n);}catch(error){fail(error);}finally{keyBusy=false;}
}
setInterval(()=>{if(!document.hidden)sendKey();},150);
setInterval(async()=>{
 if(!ready||heartbeatBusy||document.hidden)return;
 if(Date.now()-lastState>2000){fail(Error('자동차 상태 응답이 끊겼습니다. 정지 후 다시 연결하세요.'));return;}
 if(writer.pending)return;heartbeatBusy=true;
 try{await write('H\n');}catch(error){fail(error);}finally{heartbeatBusy=false;}
},300);
setInterval(()=>{const age=Date.now()-lastSensor;$('sensorAge').textContent=lastSensor?(demo?'예시 센서값':age<1500?'실시간 수신 중':'센서값 수신 지연'):'센서 데이터 대기';if(lastSensor&&age>=1500){$('distance').textContent='—';document.querySelectorAll('#lineDots i').forEach(e=>e.className='unknown');}},500);
const keyboard={'1':1,'2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,q:10,w:11,e:12};
window.addEventListener('keydown',e=>{
 if($('guideDialog').open||e.target.matches('input,textarea,select'))return;
 if(e.code==='Space'){e.preventDefault();stop();return;}
 const n=keyboard[e.key.toLowerCase()];if(n&&!e.repeat){e.preventDefault();press(n);}
});window.addEventListener('keyup',e=>{if(keyboard[e.key.toLowerCase()]===held)release();});
window.addEventListener('blur',()=>{if(ready||demo)stop();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
window.addEventListener('pagehide',()=>{stop();device?.gatt.disconnect();});
$('guide').onclick=()=>{stop();$('guideDialog').showModal();};$('closeGuide').onclick=()=>$('guideDialog').close();
if(!navigator.bluetooth)$('support').textContent='이 브라우저에서는 화면 체험을 이용해 주세요';
clearSensors();controls();
