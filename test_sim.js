const fs=require('fs');
const src=fs.readFileSync('src/data.js','utf8')+'\n'+fs.readFileSync('src/sim.js','utf8')+'\nmodule.exports=Sim;';
const m={exports:{}};new Function('module',src)(m);const Sim=m.exports;
Sim.setState(Sim.newState(42));
const S=Sim.S;
let r=Sim.order({cpu_i7_920:1,mb_x58:1,ram_d3_6:1,hdd_250:1,psu_650:1,case_game:1,os_linux:1,cool_tower:1});console.log(r,S.cash);
Sim.step(1500);while(S.boxes.length)Sim.unbox(0);
console.log(Sim.fmtDate(S.t),S.inv);
const sel={cpu:'cpu_i7_920',mobo:'mb_x58',ram:'ram_d3_6',hdd:'hdd_250',psu:'psu_650',case:'case_game',os:'os_linux',cooler:'cool_tower',gpus:[]};
console.log(Sim.checkBuild(sel).ok, Sim.buildPC(sel));
console.log(Sim.powerOn(),Sim.installClient());
for(let i=0;i<30;i++)Sim.step(5);
console.log(S.clientSynced,S.sync);
console.log(Sim.setGenerate(true));
let st=Sim.stats();console.log(JSON.stringify({h:st.hashMH,w:st.wall,lam:st.lam,mtb:st.minToBlock/60,share:st.share}));
for(let d=0;d<120;d++){Sim.advance(0.25,100);} // not many
S.settings.secPerDay=60;
let days=0;const t0=S.t;while(S.t<t0+1440*365*1.5&&!S.bankrupt){Sim.step(30);S.events.length=0; if(S.rig.status==='crashed')Sim.reboot(); if(S.breaker.tripped)Sim.resetBreaker();}
console.log(Sim.fmtDate(S.t),'btc',S.btc.toFixed(1),'blocks',S.blocksFound,'cash',S.cash.toFixed(0),'temp',S.rig.temp.toFixed(0),'gT',S.garageT.toFixed(1),'crashes',S.rig.crashes,'bankrupt',S.bankrupt,'price',Sim.priceAt(S.t));
console.log(Sim.stats().hashMH, Sim.stats().share, 'save ok', JSON.stringify(Sim.S).length);
