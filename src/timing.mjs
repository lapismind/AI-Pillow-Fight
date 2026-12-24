// Pure presentation timing. Never called inside simulation or shared policy eval.
// Separate PRNG mixing of already-public replay coordinates; no effect on engine RNG.
export function attackDelayMs(seed,actionIndex,actor){
 let x=(Number(seed)>>>0)^Math.imul((Number(actionIndex)>>>0)+1,0x9e3779b1)^Math.imul((Number(actor)>>>0)+1,0x85ebca6b);
 x^=x>>>16;x=Math.imul(x,0x7feb352d);x^=x>>>15;x=Math.imul(x,0x846ca68b);x^=x>>>16;
 return 500+((x>>>0)%1001);
}
export function isAttack(a){return ['melee','throw','airstrike'].includes(a?.kind)}
// A real 60Hz balloon path carries actual travel time to spectator playback.
// Intro/outro consume 16% of the normalized animation, preserving pace.
export function balloonDisplayMs(move,dropOnly=false){
 if(dropOnly)return 740;
 const frames=Math.max(1,(move?.path?.length??2)-1);
 return Math.max(950,Math.ceil((frames*(1000/60))/.84));
}
