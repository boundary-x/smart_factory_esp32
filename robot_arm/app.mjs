import {ArmLink} from './arm-link.mjs?v=20261130v2';
import {JOINTS,validPose,packet,generateCode,Transport,validMoveTime,moveSmooth} from './core.mjs?v=20261130v2';
const $=id=>document.getElementById(id);
const storageKey='boundaryx-arm-studio-v1';
let angles={b:90,s:90,e:90,g:90},poses=[],device=null,connected=false,connecting=false;
let playing=false,runId=0,waitTimer=null,finishWait=null,manualPending=null,manualBusy=false,code='';
const transport=new Transport();
let moveTime=2,lastCommanded={b:90,s:90,e:90,g:90};
let notifyCharacteristic=null,heartbeatBusy=false;
const armLink=new ArmLink(send,a=>{lastCommanded={...a};if(playing)setAngles(a);},ms=>{
  $('playStatus').textContent += ` · ESP32 이동 ${(ms/1000).toFixed(1)}초 / 완료 대기`;
});
setInterval(async()=>{
 if(!connected||heartbeatBusy||document.hidden)return;
 heartbeatBusy=true;
 try{await send('H\n');}catch(error){transmissionError(error);}finally{heartbeatBusy=false;}
},400);
function totalTime(){$('totalTime').textContent='약 '+poses.reduce((sum,p)=>sum+p.wait+moveTime+0.3,0).toFixed(1)+'초';}
function showMoveTime(){$('moveTime').value=moveTime;$('moveTimeValue').textContent=moveTime.toFixed(1)+'초';totalTime();}
function pause(ms){return new Promise(resolve=>{finishWait=resolve;waitTimer=setTimeout(()=>{finishWait=null;resolve();},ms);});}

function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function save(){
  try{localStorage.setItem(storageKey,JSON.stringify({version:1,poses,repeat:$('repeat').checked,moveTime}));$('saveStatus').textContent='이 브라우저에 자동 저장';}
  catch{$('saveStatus').textContent='자동 저장 불가 · 파일로 저장하세요';}
}
function load(){
  try{const raw=localStorage.getItem(storageKey);if(!raw)return;const data=JSON.parse(raw);if(data.version!==1||!Array.isArray(data.poses)||data.poses.length>200||!data.poses.every(validPose))throw Error();poses=data.poses;moveTime=validMoveTime(data.moveTime)?data.moveTime:2;showMoveTime();$('repeat').checked=Boolean(data.repeat);}
  catch{notice('저장된 포지션을 읽지 못했습니다. 백업 파일을 불러오거나 새 자세를 저장하세요.',true);}
}
function updateControls(){
  for(const j of JOINTS){$(j.key+'Range').value=angles[j.key];$(j.key+'Number').value=angles[j.key];$(j.key+'Range').style.setProperty('--fill',((angles[j.key]-j.min)/(j.max-j.min)*100)+'%');}
}
function setAngles(a){angles={...a};updateControls();}
function updateButtons(){
  $('play').disabled=playing||!connected||!poses.length;
  $('preview').disabled=playing||!poses.length;
  $('stop').disabled=!playing;
  $('savePose').disabled=playing||poses.length>=200;
  $('makeCode').disabled=!poses.length;
  $('export').disabled=!poses.length;
  $('importButton').disabled=playing;
  $('repeat').disabled=playing;$('moveTime').disabled=playing;
  $('poseName').disabled=playing;
  document.querySelectorAll('#joints input,#poseList input,#poseList button').forEach(el=>el.disabled=playing||el.dataset.boundary==='true');
  $('connect').disabled=connecting;
  $('connect').textContent=connecting?'연결 중…':connected?'연결 해제':'블루투스 연결';
  $('connectionStatus').classList.toggle('online',connected);
  $('connectionStatus').replaceChildren(Object.assign(document.createElement('i'),{}),document.createTextNode(connected?' ESP32 연결됨':' ESP32 연결 전'));
  $('controlMode').textContent=playing?'시퀀스 재생 중':connected?'실시간 전송':'오프라인 편집';
}
for(const [index,j] of JOINTS.entries()){
  const card=document.createElement('article');card.className='joint';card.style.setProperty('--joint-color',j.color);
  card.innerHTML=`<div class="joint-head"><h3>${j.name}<span>${j.english}</span></h3><span class="joint-symbol" aria-hidden="true">${['↻','∠','⌁','⋈'][index]}</span></div><div class="angle-row"><input class="angle-input" id="${j.key}Number" type="number" min="${j.min}" max="${j.max}" step="1" aria-label="${j.name} 각도"><span class="degree">°</span><span class="pin">GPIO ${j.pin}</span></div><input id="${j.key}Range" type="range" min="${j.min}" max="${j.max}" step="1" aria-label="${j.name} 슬라이더"><div class="range-labels"><span>${j.min}° ${j.low}</span><span>${j.max}° ${j.high}</span></div>`;
  $('joints').append(card);
  const change=value=>{if(playing)return;const n=Number(value);if(value===''||!Number.isFinite(n)){updateControls();return;}angles[j.key]=Math.max(j.min,Math.min(j.max,Math.round(n)));updateControls();if(connected)manualPending=packet(angles);};
  $(j.key+'Range').addEventListener('input',e=>change(e.target.value));
  $(j.key+'Number').addEventListener('input',e=>{
    const n=Number(e.target.value);
    if(playing||e.target.value===''||!Number.isInteger(n)||n<j.min||n>j.max)return;
    angles[j.key]=n;$(j.key+'Range').value=n;
    $(j.key+'Range').style.setProperty('--fill',((n-j.min)/(j.max-j.min)*100)+'%');
    if(connected)manualPending=packet(angles);
  });
  $(j.key+'Number').addEventListener('change',e=>change(e.target.value));
}
function renderPoses(){
  $('poseCount').textContent=poses.length;
  totalTime();
  $('poseList').replaceChildren();
  if(!poses.length){$('poseList').innerHTML='<div class="empty"><div class="empty-icon" aria-hidden="true">＋</div><strong>첫 번째 자세를 만들어 보세요.</strong><p>왼쪽에서 각도를 조절한 뒤<br>현재 자세 저장을 눌러주세요.</p></div>';}
  poses.forEach((p,i)=>{
    const item=document.createElement('article');item.className='pose';item.dataset.index=i;
    item.innerHTML=`<span class="pose-index">${String(i+1).padStart(2,'0')}</span><div class="pose-content"><div class="pose-top"><input class="pose-name" maxlength="60" aria-label="포지션 ${i+1} 이름"></div><p class="pose-angles"></p><div class="pose-bottom"><label class="wait-label">대기 <input type="number" min="0.2" max="30" step="0.1" aria-label="포지션 ${i+1} 대기 시간">초</label><div class="pose-actions"><button data-action="apply">불러오기</button><button data-action="up" aria-label="포지션 ${i+1} 위로">위로</button><button data-action="down" aria-label="포지션 ${i+1} 아래로">아래로</button><button data-action="duplicate">복제</button><button data-action="delete">삭제</button></div></div></div>`;
    const name=item.querySelector('.pose-name');name.value=p.name;name.oninput=()=>{p.name=name.value.trim()||`포지션 ${i+1}`;save();};name.onchange=()=>{name.value=p.name;};
    item.querySelector('.pose-angles').textContent=JOINTS.map(j=>j.name+' '+p.angles[j.key]+'°').join(' · ');
    const wait=item.querySelector('input[type=number]');wait.value=p.wait;wait.onchange=()=>{const n=Number(wait.value);if(wait.value===''||!Number.isFinite(n)||n<.2||n>30){wait.value=p.wait;notice('대기 시간은 0.2~30초로 입력하세요.',true);return;}p.wait=Math.round(n*10)/10;save();renderPoses();};
    wait.oninput=()=>{const n=Number(wait.value);if(wait.value!==''&&Number.isFinite(n)&&n>=.2&&n<=30){p.wait=Math.round(n*10)/10;save();totalTime();}};
    item.querySelector('[data-action=up]').dataset.boundary=String(i===0);
    item.querySelector('[data-action=down]').dataset.boundary=String(i===poses.length-1);
    item.querySelector('[data-action=duplicate]').dataset.boundary=String(poses.length>=200);
    item.querySelectorAll('button').forEach(b=>b.onclick=()=>poseAction(b.dataset.action,i));
    $('poseList').append(item);
  });updateButtons();
}
function poseAction(action,i){
  if(playing)return;
  if(action==='apply'){setAngles(poses[i].angles);if(connected)manualPending=packet(angles);notice(connected?'저장한 자세를 불러와 ESP32로 전송합니다.':'저장한 자세를 슬라이더에 불러왔습니다.');return;}
  if(action==='up'&&i>0)[poses[i-1],poses[i]]=[poses[i],poses[i-1]];
  if(action==='down'&&i<poses.length-1)[poses[i+1],poses[i]]=[poses[i],poses[i+1]];
  if(action==='delete')poses.splice(i,1);
  if(action==='duplicate'&&poses.length<200)poses.splice(i+1,0,{...poses[i],name:(poses[i].name+' 복사').slice(0,60),angles:{...poses[i].angles}});
  save();renderPoses();
}
$('savePose').onclick=()=>{
  if(playing||poses.length>=200)return;
  poses.push({name:$('poseName').value.trim()||`포지션 ${String(poses.length+1).padStart(2,'0')}`,angles:{...angles},wait:1});
  $('poseName').value='';save();renderPoses();$('poseList').scrollTop=$('poseList').scrollHeight;
  $('playStatus').textContent='포지션을 저장했습니다. 대기 시간과 순서를 조절해 보세요.';
};
$('repeat').onchange=save;
$('moveTime').oninput=()=>{const n=Number($('moveTime').value);if(playing||!validMoveTime(n))return;moveTime=n;showMoveTime();save();};
function stop(message='재생 중지 · 마지막 목표 자세를 유지합니다.'){
  runId++;playing=false;manualPending=null;transport.cancel();armLink.cancel();
  if(connected)send('X\n').catch(error=>transmissionError(error));
  clearTimeout(waitTimer);if(finishWait){finishWait();finishWait=null;}
  $('playStatus').textContent=message;
  document.querySelectorAll('.pose.active').forEach(el=>el.classList.remove('active'));updateButtons();
}
function disconnected(){connected=false;armLink.disconnect();transport.disconnect();stop('연결 해제 · 마지막 목표 자세를 유지합니다.');notice('ESP32 연결이 끊겼습니다. 다시 연결한 뒤 재생하세요.',true);}
$('connect').onclick=async()=>{
  if(connected){device.gatt.disconnect();return;}
  if(!navigator.bluetooth){notice('이 브라우저는 Web Bluetooth를 지원하지 않습니다. 노트북의 Chrome 또는 Edge에서 열어주세요.',true);return;}
  if(!window.isSecureContext){notice('블루투스 연결에는 HTTPS 주소 또는 localhost가 필요합니다.',true);return;}
  connecting=true;updateButtons();let candidate;
  try{
    candidate=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'ESP'},{namePrefix:'MPY'}],optionalServices:['6e400001-b5a3-f393-e0a9-e50e24dcca9e']});
    const server=await candidate.gatt.connect();
    const service=await server.getPrimaryService('6e400001-b5a3-f393-e0a9-e50e24dcca9e');
    const c=await service.getCharacteristic('6e400002-b5a3-f393-e0a9-e50e24dcca9e');
        device=candidate;transport.connect(c);manualPending=null;
    notifyCharacteristic=await service.getCharacteristic('6e400003-b5a3-f393-e0a9-e50e24dcca9e');
    notifyCharacteristic.addEventListener('characteristicvaluechanged',event=>armLink.receive(new TextDecoder().decode(event.target.value)));
    await notifyCharacteristic.startNotifications();
    await armLink.connect();
    connected=true;
    candidate.addEventListener('gattserverdisconnected',()=>{if(device===candidate)disconnected();},{once:true});
    notice('V2 연결 완료. ESP32가 가속·감속 이동을 처리하고 완료 응답을 보내면 다음 포지션으로 넘어갑니다.');
  }catch(error){armLink.disconnect();transport.disconnect();connected=false;if(candidate?.gatt.connected)candidate.gatt.disconnect();notice(error.name==='NotFoundError'?'연결할 기기를 선택하지 않았습니다.':'연결 실패: '+error.message,true);}
  finally{connecting=false;updateButtons();}
};
async function send(text){
  let timeout;
  try{
    const sent=await Promise.race([transport.write(text),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('전송 응답이 없습니다. ESP32 연결을 확인하세요.')),5000);})]);
    if(sent&&!/^[HQV]/.test(text)){if(text.startsWith('P')){const v=text.trim().slice(1).split(',').map(Number);lastCommanded={b:v[0],s:v[1],e:v[2],g:v[3]};}$('lastPacket').textContent=text.trim();$('lastSent').textContent=new Date().toLocaleTimeString('ko-KR')+' · 전송 완료';}
    return sent;
  }finally{clearTimeout(timeout);}
}
function transmissionError(error){
  connected=false;armLink.disconnect();manualPending=null;stop('전송 실패 · 재생을 중지했습니다.');
  if(device?.gatt.connected)device.gatt.disconnect();
  connected=false;transport.disconnect();updateButtons();notice(error.message,true);
}
setInterval(async()=>{
  if(!connected||playing||manualBusy||!manualPending)return;
  manualBusy=true;const text=manualPending;manualPending=null;
  try{await send(text);}catch(error){transmissionError(error);}finally{manualBusy=false;}
},100);
async function play(preview){
  if(playing||!poses.length||(!preview&&!connected))return;
  manualPending=null;playing=true;const id=++runId;
  const sequence=poses.map(p=>({...p,angles:{...p.angles}})),repeat=$('repeat').checked;updateButtons();
  try{
    await transport.tail.catch(()=>{});
    if(id!==runId)return;
    transport.cancel();
    if(!preview)await send('X\n');
    do{
      for(let i=0;i<sequence.length;i++){
        if(id!==runId)return;
        const pose=sequence[i],from={...(preview?angles:lastCommanded)};
        document.querySelectorAll('.pose').forEach((el,n)=>el.classList.toggle('active',n===i));
        $('playStatus').textContent=`${preview?'화면 미리보기':'로봇 재생'} · ${i+1}/${sequence.length} ${pose.name}`;
        $('progress').style.width=((i+1)/sequence.length*100)+'%';
        const moved=preview ? await moveSmooth(from,pose.angles,moveTime,{
          active:()=>id===runId,write:async()=>true,display:setAngles,pause
        }) : await armLink.move(pose.angles,moveTime);
        if(!moved||id!==runId)return;
        $('playStatus').textContent+=' · 도착 후 대기';
        await pause(pose.wait*1000);
      }
    }while(repeat&&id===runId);
    if(id===runId)stop(preview?'화면 미리보기 완료 · ESP32로 전송하지 않았습니다.':'재생 완료 · 마지막 목표 자세를 유지합니다.');
  }catch(error){if(id===runId)transmissionError(error);}
}
$('play').onclick=()=>play(false);$('preview').onclick=()=>play(true);$('stop').onclick=()=>stop();
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('makeCode').onclick=()=>{code=generateCode(poses,$('repeat').checked,moveTime);$('generatedCode').textContent=code;$('copyStatus').textContent='';$('codeDialog').showModal();};
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(code);$('copyStatus').textContent='코드를 복사했습니다.';}catch{$('copyStatus').textContent='자동 복사가 허용되지 않았습니다. 코드를 선택해 복사하거나 파일을 다운로드하세요.';}};
$('downloadCode').onclick=()=>download('robot_arm_sequence.py',code,'text/x-python;charset=utf-8');
$('export').onclick=()=>download('robot_arm_positions.json',JSON.stringify({version:1,poses,repeat:$('repeat').checked,moveTime},null,2),'application/json');
$('importButton').onclick=()=>$('importFile').click();
$('importFile').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    if(file.size>200000)throw Error('파일이 너무 큽니다.');
    const data=JSON.parse(await file.text());
    if(data.version!==1||!Array.isArray(data.poses)||data.poses.length>200||!data.poses.every(validPose))throw Error('이 앱에서 저장한 올바른 포지션 파일을 선택하세요.');
    if(poses.length&&!confirm('현재 포지션 목록을 파일의 포지션으로 바꿀까요?'))return;
    poses=data.poses.map(p=>({name:p.name,wait:p.wait,angles:{b:p.angles.b,s:p.angles.s,e:p.angles.e,g:p.angles.g}}));
    moveTime=validMoveTime(data.moveTime)?data.moveTime:2;showMoveTime();$('repeat').checked=Boolean(data.repeat);save();renderPoses();notice('포지션 파일을 불러왔습니다. 아직 로봇으로 전송하지 않았습니다.');
  }catch(error){notice(error.message,true);}finally{event.target.value='';}
};
$('guideButton').onclick=()=>$('guideDialog').showModal();
document.querySelectorAll('.close-dialog').forEach(b=>b.onclick=()=>b.closest('dialog').close());
window.addEventListener('pagehide',()=>{stop();if(device?.gatt.connected)device.gatt.disconnect();});
load();showMoveTime();updateControls();renderPoses();
if(poses.length)$('playStatus').textContent=`저장된 포지션 ${poses.length}개를 불러왔습니다.`;

document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('화면을 벗어나 재생을 중지했습니다.');});
