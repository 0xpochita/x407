/** Best-effort process-local limiter; serverless instances do not share counters. */
export class FacilitatorGuard {
  private readonly clients = new Map<string, {start:number; count:number; failures:number; pausedUntil:number}>();
  constructor(private readonly limit=60, private readonly windowMs=60_000, private readonly cooldownMs=60_000) {}
  take(key:string, now=Date.now(), settle=true) {
    let state=this.clients.get(key);
    if(!state){
      if(this.clients.size>=5000) for(const [id,entry] of this.clients) if(now-entry.start>=this.windowMs && entry.pausedUntil<=now) this.clients.delete(id);
      if(this.clients.size>=5000) throw new Error('limiter_capacity');
      state={start:now,count:0,failures:0,pausedUntil:0};this.clients.set(key,state);
    }
    if(now-state.start>=this.windowMs){state.start=now;state.count=0;}
    if(settle && state.pausedUntil>now) return false;
    if(state.count>=this.limit) return false;
    state.count++;return true;
  }
  result(key:string,success:boolean,now=Date.now()) {
    const state=this.clients.get(key); if(!state)return;
    if(success){state.failures=0;return;}
    state.failures++;
    if(state.failures>=3){state.pausedUntil=now+this.cooldownMs;state.failures=0;}
  }
}
export const facilitatorGuard = new FacilitatorGuard();
export function clientKey(req:Request) {
  // Only use the hosting platform's forwarded address in production; otherwise share one bucket.
  const ip=process.env.VERCEL ? req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() : undefined;
  return ip && /^[\da-fA-F:.]{2,45}$/.test(ip) ? ip : 'unknown';
}
