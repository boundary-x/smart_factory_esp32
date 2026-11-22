export const JOINTS = [
  {key:'b', name:'베이스', english:'BASE', pin:32, model:'MG995', min:0, max:180, low:'오른쪽', high:'왼쪽', color:'#3261e9'},
  {key:'s', name:'어깨', english:'SHOULDER', pin:33, model:'MG995', min:0, max:180, low:'뒤쪽', high:'앞쪽', color:'#8254ce'},
  {key:'e', name:'팔꿈치', english:'ELBOW', pin:25, model:'MG995', min:0, max:180, low:'위쪽', high:'아래쪽', color:'#008779'},
  {key:'g', name:'집게', english:'GRIPPER', pin:26, model:'MG90S', min:90, max:180, low:'닫힘', high:'열림', color:'#bb6220'}
];
export function validAngles(a) { return a && JOINTS.every(j => Number.isInteger(a[j.key]) && a[j.key]>=j.min && a[j.key]<=j.max); }
export function validPose(p) {return p && typeof p.name==='string' && p.name.length<=60 && validAngles(p.angles) && Number.isFinite(p.wait) && p.wait>=0.2 && p.wait<=30;}
export function packet(a) {if(!validAngles(a)) throw Error('각도 범위를 확인하세요.'); return 'P'+JOINTS.map(j=>String(a[j.key]).padStart(3,'0')).join(',')+'\n';}
export function generateCode(poses, repeat=false) {
  if(!poses.length || !poses.every(validPose)) throw Error('올바른 포지션을 먼저 저장하세요.');
  const lines = poses.map(p => `    (${JOINTS.map(j=>p.angles[j.key]).join(', ')}, ${p.wait}),  # ${p.name.replace(/[\r\n\u2028\u2029]/g,' ')}`);
  return `# 로봇팔 스튜디오에서 만든 자세 시퀀스\n# servo.py를 ESP32에 함께 저장하세요.\n# 집게: 90도 닫힘 / 180도 열림\nfrom servo import Servo\nfrom time import sleep\n\nbase = Servo(32, "MG995")\nshoulder = Servo(33, "MG995")\nelbow = Servo(25, "MG995")\ngripper = Servo(26, "MG90S")\n\n# 베이스, 어깨, 팔꿈치, 집게, 대기 시간(초)\npositions = [\n${lines.join('\n')}\n]\n\nindex = 0\n\nwhile index < len(positions):\n    b, s, e, g, wait = positions[index]\n\n    base.write(b)\n    shoulder.write(s)\n    elbow.write(e)\n    gripper.write(g)\n    sleep(wait)\n\n    index = index + 1\n${repeat?'\n    if index == len(positions):\n        index = 0\n':''}`;
}
// A single writer avoids concurrent GATT operations. Cancel drops queued commands.
export class Transport {
  constructor(){this.characteristic=null;this.epoch=0;this.tail=Promise.resolve();}
  connect(c){this.cancel();this.tail=Promise.resolve();this.characteristic=c;}
  cancel(){this.epoch++;}
  disconnect(){this.cancel();this.characteristic=null;}
  write(text){
    const epoch=this.epoch, c=this.characteristic;
    const job=this.tail.catch(()=>{}).then(async()=>{
      if(epoch!==this.epoch || c!==this.characteristic) return false;
      if(!c) throw Error('ESP32를 연결하세요.');
      const bytes=new TextEncoder().encode(text);
      if(c.properties.write && c.writeValueWithResponse) await c.writeValueWithResponse(bytes);
      else if(c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(bytes);
      else await c.writeValue(bytes);
      return epoch===this.epoch && c===this.characteristic;
    });
    this.tail=job;return job;
  }
}
