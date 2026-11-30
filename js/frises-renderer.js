// Moteur SVG de la bibliothèque de frises (v1.0, CC0) — copie fidèle de renderer.mjs, sans modification des tracés.
/** Pure SVG renderer, no DOM, no dependencies, no network. */
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const num = (x,def,min,max) => Number.isFinite(Number(x)) ? Math.max(min,Math.min(max,Number(x))) : def;
export function renderFrise(motif, options={}) {
  const mode=['couleur','trace','amorce','contour'].includes(options.mode)?options.mode:'couleur';
  const repeats=Math.round(num(options.repeats??4,4,1,16));
  const shown=mode==='amorce'?Math.min(repeats,Math.round(num(options.amorceCount??1,1,1,16))):repeats;
  const palette=(options.palette??['#F5C4D7','#B9DBF1','#F8E39A','#C7E4BD']).filter(s=>/^#[0-9a-f]{6}$/i.test(s));
  if(!palette.length)palette.push('#B9DBF1');
  const W=motif.unitWidth*repeats+8, top=Math.floor((Math.min(-3,motif.top)-1)/4)*4, bottom=Math.ceil((Math.max(1,motif.bottom)+1)/4)*4, H=bottom-top;
  const unit=num(options.unitMm??2,2,1,8), width= W*unit, height=H*unit;
  let out=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 ${top} ${W} ${H}" role="img" aria-label="${esc(motif.title)}"><title>${esc(motif.title)}</title><rect x="0" y="${top}" width="${W}" height="${H}" fill="#fff"/>`;
  for(let y=top;y<=bottom;y++)out+=`<path d="M0 ${y}H${W}" stroke="${y===0?'#6689b1':y%4===0?'#91b0cd':'#cedeea'}" stroke-width="${y===0?.085:y%4===0?.055:.035}"/>`;
  for(let x=0;x<=W;x+=4)out+=`<path d="M${x} ${top}V${bottom}" stroke="#a8bfd3" stroke-width=".05"/>`;
  out+=`<path d="M2 ${top}V${bottom}" stroke="#df9da6" stroke-width=".075"/>`;
  const startX=4;
  for(let i=0;i<shown;i++){
    const offset=startX+i*motif.unitWidth;
    out+=`<g transform="translate(${offset} 0)">`;
    if(mode==='couleur')for(const fill of motif.fills)out+=`<path d="${fill.d}" fill="${palette[(fill.paletteSlot+i)%palette.length]}" fill-opacity=".86"/>`;
    for(const [j,s] of motif.strokes.entries()){
      const dashed=mode==='amorce'&&options.pointilles===true;
      out+=`<path d="${s.d}" fill="none" stroke="${dashed?'#8191a6':'#26374a'}" stroke-width="${motif.category==='calligraphie'?'.105':'.12'}" stroke-linecap="round" stroke-linejoin="round"${dashed?' stroke-dasharray=".18 .22"':''}/>`;
      if(mode==='trace'&&i===0){
        for(const a of s.arrows)out+=`<g transform="translate(${a.x} ${a.y}) rotate(${a.angle})"><path d="M-.25 -.16 L.13 0 L-.25 .16" fill="none" stroke="#bd3440" stroke-width=".095" stroke-linecap="round" stroke-linejoin="round"/></g>`;
        out+=`<circle cx="${s.start.x}" cy="${s.start.y}" r=".145" fill="#18834e" stroke="white" stroke-width=".04"/>`;
        if(motif.strokes.length>1)out+=`<text x="${s.start.x+.18}" y="${s.start.y-.22}" font-family="Arial,sans-serif" font-size=".45" font-weight="bold" fill="#18834e" stroke="white" stroke-width=".045" paint-order="stroke">${j+1}</text>`;
      }
    }
    out+='</g>';
  }
  return out+'</svg>';
}
export function filterMotifs(lib,{level,category,gesture}={}){return lib.motifs.filter(m=>(!level||m.level===level)&&(!category||m.category===category)&&(!gesture||m.gestureFamilies.includes(gesture)));}
export function chooseMotif(lib,{level,category,gesture,excludeIds=[],random=Math.random}={}){const available=filterMotifs(lib,{level,category,gesture}).filter(m=>!excludeIds.includes(m.id));return available.length?available[Math.min(available.length-1,Math.floor(random()*available.length))]:null;}
