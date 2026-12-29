// Radius and height of each latitudinal ring, from rim to foot.
const rings = [
  [76, 52], [75, 61], [74, 71], [72, 81], [69, 92], [65, 103],
  [60, 113], [54, 123], [47, 132], [38, 140], [27, 147], [15, 152],
  [13, 158], [10, 168], [10, 178], [13, 186], [22, 193], [38, 198],
  [46, 203], [46, 210], [52, 214], [52, 224],
];

const step = Math.PI / 18;
const meridian = (angle: number) => rings.map(([r,y]) => [r*Math.cos(angle),y+r*.21*Math.sin(angle)].map(n => n.toFixed(2)).join(",")).join(" ");
const orbit = "M2 140A178 51 0 1 1 358 140A178 51 0 1 1 2 140";

/** `live` turns the bowl one meridian at a time, so the loop has no visible seam. */
export function CupArt({ live = false }: { live?: boolean }) {
  return <svg viewBox="0 0 360 280" fill="none" stroke="#d5fa62" aria-hidden="true">
    <g transform="rotate(-18 180 140)" strokeWidth=".8">
      <ellipse cx="180" cy="140" rx="178" ry="51" opacity=".45"/>
      <ellipse cx="180" cy="140" rx="168" ry="45" strokeDasharray="2 6" opacity=".7"/>
      {live ? [0,-9].map((begin,i) => <circle key={begin} r={i ? 3 : 4} fill="#d5fa62">
        <animateMotion path={orbit} dur="16s" begin={begin+"s"} repeatCount="indefinite"/>
      </circle>) : <>
        <circle cx="2" cy="140" r="3" fill="#d5fa62"/>
        <circle cx="318" cy="108" r="4" fill="#d5fa62"/>
      </>}
    </g>
    <g transform="translate(180 0) rotate(9 0 140)">
      {[1,-1].map(side => <g key={side} transform={`scale(${side} 1)`} strokeWidth="1.5">
        <path d="M75 68 Q146 43 90 107 Q75 124 48 129 L58 117 Q90 106 97 77 L74 82 Z" fill="#35451c"/>
        <path d="M75 74 Q132 53 89 101 Q75 117 54 123"/>
      </g>)}
      <polygon fill="#273512" stroke="none" points={[...rings.map(([r,y])=>[r,y]),...rings.map(([r,y])=>[-r,y]).reverse()].join(" ")}/>
      {rings.map(([r,y],i) => <ellipse key={y} rx={r} ry={r*.21} cy={y} strokeWidth={i===0?2:1} opacity={i===0?1:.7}/>)}
      {Array.from({ length: 19 }, (_,i) => <polyline key={i} strokeWidth=".9" points={meridian(step*i)}>
        {live && i > 0 && i < 18 && <animate attributeName="points" from={meridian(step*i)} to={meridian(step*(i+1))} dur="1.8s" repeatCount="indefinite"/>}
      </polyline>)}
      {live && <polyline strokeWidth=".9" points={meridian(0)}>
        <animate attributeName="points" from={meridian(0)} to={meridian(step)} dur="1.8s" repeatCount="indefinite"/>
      </polyline>}
      <ellipse rx="75" ry="15" cy="52" fill="#142009" strokeWidth="2"/>
      <ellipse rx="71" ry="12" cy="55" opacity=".65"/>
    </g>
    <path d="M27 180 Q98 219 292 130" opacity=".9"/>
    <g fill="#eaffad" stroke="none">
      {[[62,53],[295,181],[75,220],[265,28],[309,123],[108,103]].map(([x,y],i)=>
        <path key={x} transform={`translate(${x} ${y}) scale(${i%2?.6:1})`} d="M0 -12L2 -2L10 0L2 2L0 12L-2 2L-10 0L-2 -2Z">
          {live && <animate attributeName="opacity" values="1;.2;1" dur={3+i*.6+"s"} repeatCount="indefinite"/>}
        </path>)}
      <path d="M55 112h4v4h-4zM310 65h4v4h-4zM239 188h5v5h-5zM94 181h5v5h-5z"/>
    </g>
  </svg>;
}
