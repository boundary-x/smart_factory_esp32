export const SERVICE='6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const RX='6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const TX='6e400003-b5a3-f393-e0a9-e50e24dcca9e';
export const MODES=[
 {name:'원격 제어',tag:'BLUETOOTH',title:'내 손으로 방향을 정해요',description:'12개 키패드로 전진·회전·메카넘 수평 이동을 조종합니다.',icon:'↗'},
 {name:'라인 주행',tag:'LINE SENSOR',title:'검은 선을 따라 달려요',description:'5개 센서가 읽은 선의 위치에 따라 진행 방향을 바꿉니다.',icon:'⌁'},
 {name:'장애물 회피',tag:'LASER SENSOR',title:'앞의 물체를 감지해요',description:'설정 거리 안의 장애물을 만나면 멈춘 뒤 우회전합니다.',icon:'◉'}
];
export const KEYS=[['↖','좌전진'],['↑','전진'],['↗','우전진'],['↶','좌회전'],['■','정지'],['↷','우회전'],['↙','좌후진'],['↓','후진'],['↘','우후진'],['⇤','좌이동'],['■','정지'],['⇥','우이동']];
export const DEFAULTS=[{speed:70,turn:70,side:70,threshold:20,cross:true},{speed:70,turn:70,side:70,threshold:20,cross:true},{speed:50,turn:60,side:70,threshold:20,cross:true}];
export const pad=n=>String(n).padStart(3,'0');
export function config(mode,p){
 if(!Number.isInteger(mode)||mode<0||mode>2||!['speed','turn','side'].every(k=>Number.isInteger(p[k])&&p[k]>=0&&p[k]<=100)||!Number.isInteger(p.threshold)||p.threshold<5||p.threshold>80||typeof p.cross!=='boolean')throw Error('잘못된 설정');
 return `C${mode},${pad(p.speed)},${pad(p.turn)},${pad(p.threshold)},${Number(p.cross)}\n`;
}
export function parse(text){
 if(text==='V1')return {type:'version'};
 if(/^A[012],\d{3},\d{3},\d{3},[01]$/.test(text))return {type:'ack',value:text};
 if(/^L[01]{5}$/.test(text))return {type:'line',value:[...text.slice(1)].map(Number)};
 if(/^D(?:-|\d{1,3}(?:\.\d)?)$/.test(text))return {type:'distance',value:text.slice(1)==='-'?null:Number(text.slice(1))};
 const m=/^S([012]),([01]),([A-Z_0-9]{1,12})$/.exec(text);
 if(m)return {type:'state',mode:Number(m[1]),running:m[2]==='1',reason:m[3]};
 return null;
}
export class Writer{
 constructor(){this.tail=Promise.resolve();this.epoch=0;this.characteristic=null;this.pending=0;}
 connect(c){this.cancel();this.characteristic=c;}
 cancel(){this.epoch++;}
 disconnect(){this.cancel();this.characteristic=null;}
 send(text){
  const token=this.epoch,c=this.characteristic;this.pending++;
  const task=this.tail.then(async()=>{
   if(token!==this.epoch||!c||c!==this.characteristic)return false;
   let timer;
   try{
    const bytes=new TextEncoder().encode(text);
    if(bytes.length>20)throw Error('명령 길이 오류');
    const write=c.properties.write?c.writeValueWithResponse(bytes):c.writeValueWithoutResponse(bytes);
    await Promise.race([write,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('전송 시간 초과')),2000);})]);
    return token===this.epoch&&c===this.characteristic;
   }finally{clearTimeout(timer);}
  });
  this.tail=task.catch(()=>{});return task.finally(()=>this.pending--);
 }
}
