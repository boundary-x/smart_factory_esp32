import {JOINTS,validAngles,validMoveTime} from './core.mjs?v=20261130v2';
export function motionPacket(id,angles,seconds){
 if(!/^[0-9A-F]{4}$/.test(id)||!validAngles(angles)||!validMoveTime(seconds))throw Error('잘못된 이동 명령');
 return 'M'+id+JOINTS.map(j=>angles[j.key].toString(16).toUpperCase().padStart(2,'0')).join('')+Math.round(seconds*1000).toString(16).toUpperCase().padStart(4,'0')+'\n';
}
export class ArmLink{
 constructor(send,onAngles,onTiming){this.send=send;this.onAngles=onAngles;this.onTiming=onTiming;this.buffer='';this.serial=Math.floor(Math.random()*65536);this.job=null;this.hello=null;}
 connect(){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{this.hello=null;reject(Error('새 ESP32 코드가 필요합니다. 연결 가이드에서 V2 코드 묶음을 받아 보드에 저장하세요.'));},4000);
   this.hello={resolve:()=>{clearTimeout(timer);this.hello=null;resolve();},reject:()=>{clearTimeout(timer);this.hello=null;reject(Error('연결이 해제되었습니다.'));}};
   this.send('V\n').catch(error=>{clearTimeout(timer);this.hello=null;reject(error);});
  });
 }
 receive(chunk){
  this.buffer+=chunk;if(this.buffer.length>2048){this.buffer='';return;}
  while(this.buffer.includes('\n')){
   const at=this.buffer.indexOf('\n'),line=this.buffer.slice(0,at).trim();this.buffer=this.buffer.slice(at+1);
   if(line==='V2'){this.hello?.resolve();continue;}
   const stopped=/^S([0-9A-F]{8})$/.exec(line);
   if(stopped){this.show(stopped[1]);continue;}
   const j=this.job;if(!j||line.slice(1,5)!==j.id)continue;
   if(/^A[0-9A-F]{4},\d{1,5}$/.test(line)){
    const ms=Number(line.slice(6));
    if(ms<350||ms>30000)continue;
    if(!j.accepted){j.accepted=true;clearTimeout(j.timer);j.timer=setTimeout(()=>this.fail(Error('이동 완료 응답이 없습니다. 로봇과 연결을 확인하세요.')),ms+5000);this.onTiming(ms);}
   }else if(/^U[0-9A-F]{12}$/.test(line)){this.show(line.slice(5));}
   else if(/^D[0-9A-F]{4}$/.test(line)){this.finish(true);}
   else if(/^E[0-9A-F]{4},[A-Z]+$/.test(line)){this.fail(Error('ESP32가 이동을 중단했습니다: '+line.slice(6)));}
  }
 }
 show(hex){const a=Object.fromEntries(JOINTS.map((j,i)=>[j.key,parseInt(hex.slice(i*2,i*2+2),16)]));if(validAngles(a))this.onAngles(a);}
 move(angles,seconds){
  if(this.job)throw Error('이전 이동이 아직 끝나지 않았습니다.');
  const id=(++this.serial%65536).toString(16).toUpperCase().padStart(4,'0');
  return new Promise((resolve,reject)=>{
   this.job={id,resolve,reject,accepted:false,timer:setTimeout(()=>this.fail(Error('ESP32가 이동을 수락하지 않았습니다.')),4000),poll:setInterval(()=>{if(this.job?.id===id)this.send('Q'+id+'\n').catch(e=>this.fail(e));},700)};
   this.send(motionPacket(id,angles,seconds)).then(sent=>{if(!sent&&this.job?.id===id)this.finish(false);}).catch(e=>this.fail(e));
  });
 }
 finish(value){const j=this.job;if(!j)return;this.job=null;clearTimeout(j.timer);clearInterval(j.poll);j.resolve(value);}
 fail(error){const j=this.job;if(!j)return;this.job=null;clearTimeout(j.timer);clearInterval(j.poll);j.reject(error);}
 cancel(){this.finish(false);}
 disconnect(){this.cancel();this.hello?.reject();this.buffer='';}
}
