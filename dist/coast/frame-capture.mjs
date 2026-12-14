import {targetFps} from './graphics.mjs';

export const captureLimitMs=180000;
const frameBudget=1000/targetFps;
const round=(value)=>Math.round(value*100)/100;

export class FrameCapture {
  intervals=[];
  changes=[];
  renderTotals={triangles:0,drawCalls:0,visibleSectors:0};
  renderPeaks={triangles:0,drawCalls:0,visibleSectors:0};
  renderCounts={triangles:0,drawCalls:0,visibleSectors:0};
  started=null;
  last=null;
  elapsed=0;

  sample(now,settings,render){
    this.started??=now;
    if(this.last!==null&&now>this.last)this.intervals.push(now-this.last);
    this.last=now;
    this.elapsed=now-this.started;

    const previous=this.changes.at(-1);
    if(!previous||Object.keys(settings).some(key=>settings[key]!==previous[key])){
      this.changes.push({elapsedMs:round(this.elapsed),...settings});
    }
    if(render){
      for(const key of Object.keys(this.renderTotals)){
        if(!Number.isFinite(render[key]))continue;
        this.renderTotals[key]+=render[key];
        this.renderPeaks[key]=Math.max(this.renderPeaks[key],render[key]);
        this.renderCounts[key]++;
      }
    }
    return this.elapsed>=captureLimitMs;
  }

  report(reason){
    const sorted=[...this.intervals].sort((a,b)=>a-b);
    const count=sorted.length;
    const percentile=(p)=>count?round(sorted[Math.ceil(p*count)-1]):null;
    const overBudget=sorted.filter(ms=>ms>frameBudget+1).length;
    return {
      version:2,
      reason,
      targetFps,
      sustainedFps:count?round(count*1000/this.elapsed):null,
      durationMs:round(this.elapsed),
      frameIntervals:count,
      frameBudgetMs:round(frameBudget),
      medianMs:percentile(.5),
      p95Ms:percentile(.95),
      p99Ms:percentile(.99),
      longestMs:percentile(1),
      overBudgetPercent:count?round(overBudget*100/count):null,
      renderer:Object.fromEntries(Object.keys(this.renderTotals).map(key=>[key,
        this.renderCounts[key]?{average:round(this.renderTotals[key]/this.renderCounts[key]),peak:this.renderPeaks[key]}:null
      ])),
      changes:this.changes
    };
  }
}

export function wireFrameCapture(){
  const panel=document.querySelector('#performance-panel');
  const toggle=document.querySelector('#performance-toggle');
  const record=document.querySelector('#performance-record');
  const save=document.querySelector('#performance-save');
  const status=document.querySelector('#performance-status');
  let capture=null,downloadUrl=null,elapsedSecond=-1;
  toggle.onclick=()=>{
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
  };
  function finish(reason){
    if(!capture)return;
    const report=capture.report(reason);
    capture=null;
    record.textContent='Record drive';
    if(!report.frameIntervals){
      status.textContent='No frame intervals recorded.';
      return;
    }
    status.textContent=report.sustainedFps+' FPS average · '+report.p95Ms+' ms p95 · '+
      report.overBudgetPercent+'% over budget · '+Math.round(report.durationMs/1000)+' s';
    const file=new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'});
    downloadUrl=URL.createObjectURL(file);
    save.href=downloadUrl;save.hidden=false;
    if(reason==='rendering stopped')panel.hidden=false;
  }
  record.onclick=()=>{
    if(capture){finish('stopped by player');return;}
    if(downloadUrl)URL.revokeObjectURL(downloadUrl);
    downloadUrl=null;save.hidden=true;elapsedSecond=-1;
    capture=new FrameCapture();
    record.textContent='Stop recording';
    status.textContent='Recording frame pacing…';
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)finish('tab hidden');
  });
  window.addEventListener('pagehide',()=>{
    if(downloadUrl)URL.revokeObjectURL(downloadUrl);
  });
  return {
    get active(){return capture!==null;},
    frame(now,settings,render){
      if(!capture)return;
      if(capture.sample(now,settings,render)){finish('time limit');return;}
      const seconds=Math.floor(capture.elapsed/1000);
      if(seconds!==elapsedSecond){
        elapsedSecond=seconds;
        status.textContent='Recording frame pacing · '+seconds+' s';
      }
    },
    stop(){
      finish('rendering stopped');record.disabled=true;
    }
  };
}
