// Positions are in camera coordinates. The projected width of each cover
// sets the spacing, so changing the desk zoom cannot push books off screen.
export const FAN_SIZE=7;

export function fanLayout(count:number,aspect:number,paged:boolean) {
  const halfWidth=paged?.79:.91;
  const width=Math.min(.61/aspect,.47,2*halfWidth/(1.52+.9*(count-1)));
  const step=count>1 ? Math.min(width*.94,(2*halfWidth-1.52*width)/(count-1)) : 0;
  const arc=Math.min(.48,(count-1)*.13);
  return Array.from({length:count},(_,i)=>{
    const u=count===1 ? 0 : 2*i/(count-1)-1;
    return {
      x:(i-(count-1)/2)*step,
      y:.02+arc*(.17-.65*u*u),
      width,angle:-arc*u
    };
  });
}
