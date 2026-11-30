export const JOINTS = [
  {key:'b', name:'베이스', english:'BASE', pin:32, model:'MG995', min:0, max:180, low:'오른쪽', high:'왼쪽', color:'#3261e9'},
  {key:'s', name:'어깨', english:'SHOULDER', pin:33, model:'MG995', min:0, max:180, low:'뒤쪽', high:'앞쪽', color:'#8254ce'},
  {key:'e', name:'팔꿈치', english:'ELBOW', pin:25, model:'MG995', min:0, max:180, low:'위쪽', high:'아래쪽', color:'#008779'},
  {key:'g', name:'집게', english:'GRIPPER', pin:26, model:'MG90S', min:90, max:180, low:'닫힘', high:'열림', color:'#bb6220'}
];
export function validAngles(a) { return a && JOINTS.every(j => Number.isInteger(a[j.key]) && a[j.key]>=j.min && a[j.key]<=j.max); }
export function validPose(p) {return p && typeof p.name==='string' && p.name.length<=60 && validAngles(p.angles) && Number.isFinite(p.wait) && p.wait>=0.2 && p.wait<=30;}
export function packet(a) {if(!validAngles(a)) throw Error('각도 범위를 확인하세요.'); return 'P'+JOINTS.map(j=>String(a[j.key]).padStart(3,'0')).join(',')+'\n';}
export function validMoveTime(n){return Number.isFinite(n)&&n>=0.5&&n<=10;}
export function interpolate(from,to,t){
  t=Math.max(0,Math.min(1,t));const smooth=t*t*t*(10+t*(-15+6*t));
  return Object.fromEntries(JOINTS.map(j=>[j.key,Math.round(from[j.key]+(to[j.key]-from[j.key])*smooth)]));
}
export async function moveSmooth(from,to,seconds,{active,write,display,pause}){
  const steps=Math.ceil(seconds/0.05);
  for(let step=1;step<=steps;step++){
    if(!active())return false;
    const next=interpolate(from,to,step/steps);
    if(!await write(next)||!active())return false;
    display(next);await pause(seconds*1000/steps);
  }
  return active();
}
export function generateCode(poses, repeat=false, moveTime=2) {
  if(!validMoveTime(moveTime))throw Error('이동 시간은 0.5~10초로 설정하세요.');
  if(!poses.length || !poses.every(validPose)) throw Error('올바른 포지션을 먼저 저장하세요.');
  const lines = poses.map(p => `    (${JOINTS.map(j=>p.angles[j.key]).join(', ')}, ${p.wait}),  # ${p.name.replace(/[\r\n\u2028\u2029]/g,' ')}`);
  return `# 로봇팔 스튜디오에서 만든 자세 시퀀스\n# servo.py를 ESP32에 함께 저장하세요.\n# 집게: 90도 닫힘 / 180도 열림\nfrom servo import Servo\nfrom time import sleep\nfrom math import sqrt, ceil\n\nbase = Servo(32, "MG995")\nshoulder = Servo(33, "MG995")\nelbow = Servo(25, "MG995")\ngripper = Servo(26, "MG90S")\n\n# 베이스, 어깨, 팔꿈치, 집게, 대기 시간(초)\npositions = [\n${lines.join('\n')}\n]\n\n# 시작 자세는 모두 90도입니다.\nbase.write(90)\nshoulder.write(90)\nelbow.write(90)\ngripper.write(90)\ncurrent_b = current_s = current_e = current_g = 90\nsleep(1)\nmove_time = ${moveTime}\nsteps = ${Math.ceil(moveTime / 0.02)}\nindex = 0\n\nwhile index < len(positions):\n    b, s, e, g, wait = positions[index]\n\n    # 관절별 속도·가속도 제한에 맞춰 필요한 이동 시간을 계산합니다.\n    duration = move_time\n    for distance, speed, acceleration in zip(\n        (abs(b-current_b), abs(s-current_s), abs(e-current_e), abs(g-current_g)),\n        (80, 60, 60, 90), (160, 120, 120, 180)):\n        duration = max(duration, 1.875 * distance / speed, sqrt(5.774 * distance / acceleration))\n    steps = int(ceil(duration / 0.02))\n    step = 1\n    while step <= steps:\n        ratio = step / steps\n        smooth = ratio * ratio * ratio * (10 + ratio * (-15 + 6 * ratio))\n        base.write(current_b + (b - current_b) * smooth)\n        shoulder.write(current_s + (s - current_s) * smooth)\n        elbow.write(current_e + (e - current_e) * smooth)\n        gripper.write(current_g + (g - current_g) * smooth)\n        sleep(duration / steps)\n        step = step + 1\n\n    current_b, current_s, current_e, current_g = b, s, e, g\n    sleep(0.3)  # 안정화 대기\n    sleep(wait)\n\n    index = index + 1\n${repeat?'\n    if index == len(positions):\n        index = 0\n':''}`;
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
