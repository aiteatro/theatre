// The audience sees only public, still present lines. No timers, scripts, simulated arrivals or counters.
const furniture = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">
<defs>
 <radialGradient id="pool"><stop stop-color="#f6c982" stop-opacity=".88"/><stop offset=".46" stop-color="#ba8d53" stop-opacity=".44"/><stop offset="1" stop-color="#845424" stop-opacity="0"/></radialGradient>
 <linearGradient id="beam" x2="0" y2="1"><stop stop-color="#f4d89b" stop-opacity="0"/><stop offset=".82" stop-color="#e7b76f" stop-opacity=".137"/><stop offset="1" stop-color="#f4cb92" stop-opacity="0"/></linearGradient>
 <linearGradient id="leg"><stop stop-color="#dbb47e"/><stop offset=".2" stop-color="#91683d"/><stop offset=".6" stop-color="#482912"/><stop offset="1" stop-color="#17120d"/></linearGradient>
 <linearGradient id="back" x2=".3" y2="1"><stop stop-color="#9d6837"/><stop offset=".29" stop-color="#644226"/><stop offset=".66" stop-color="#342115"/><stop offset="1" stop-color="#17110e"/></linearGradient>
 <linearGradient id="pan" x2=".12" y2="1"><stop stop-color="#42301c"/><stop offset=".65" stop-color="#946139"/><stop offset="1" stop-color="#d6ac74"/></linearGradient>
 <filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>
 <g id="shadows">
  <path d="M75 143L62 172H67L80 143M126 142L143 174H148L130 142M67 154L51 184H58L71 154M134 154L155 183H161L138 154" fill="#100c08" opacity=".8"/>
  <path d="M71 160L128 160L143 178L58 178Z" fill="#100c08" opacity=".46" filter="url(#soft)"/>
 </g>
 <g id="chair">
  <path d="M74 47H79L81 98L78 143H74L76 99Z M122 47H127L125 99L128 143H124L121 98Z" fill="url(#leg)"/>
  <path d="M75 47Q99 41 126 47V60Q99 55 75 60Z" fill="url(#back)" stroke="#bb8f55" stroke-width=".58"/>
  <path d="M74.5 47.1Q99 40.4 126.2 47.1" stroke="#ffe0a2" stroke-width="1.25" fill="none"/>
  <path d="M79 51Q96 47 121 51M80 53Q105 52 117 54" stroke="#cd995a" opacity=".48" stroke-width=".5" fill="none"/>
  <path d="M78 62Q97 58 123 62M78 96Q100 92 123 96" stroke="#8c643a" stroke-width="1.6" fill="none"/>
  <path d="M92 59L94 97H107L109 59Q100 58 92 59" fill="url(#back)" stroke="#6c4929" stroke-width=".7"/>
  <path d="M97 60Q99 81 97 91M103 61Q101 76 103 86" stroke="#a67743" opacity=".5" stroke-width=".55" fill="none"/>
  <path d="M75 46L77 98L75 142M122 47L122 98L125 142" stroke="#ffda99" stroke-width=".83" fill="none"/>
  <path d="M70 128L77 119H124L132 128V132L123 123H78L70 133Z" fill="#50331e" stroke="#966b3b" stroke-width=".56"/>
  <path d="M68 110H74L70 155H65ZM127 110H133L137 155H132Z" fill="url(#leg)"/>
  <path d="M69 111L66 154M128 111L133 154" stroke="#dbb278" stroke-width="1"/>
  <path d="M66 107Q101 111 135 107V114Q100 117 66 114Z" fill="url(#back)" stroke="#755134" stroke-width=".6"/>
  <path d="M76 96Q99 94 124 96L135 107Q99 111 66 107Z" fill="url(#pan)" stroke="#e8bd7d" stroke-width=".65"/>
  <path d="M66 107Q100 111 135 107" stroke="#ffe0ac" stroke-width="1.1" fill="none"/>
  <circle cx="80" cy="51" r=".95" fill="#d0a268"/><circle cx="121" cy="51" r=".95" fill="#d0a268"/>
 </g>
 <g id="light"><path d="M75 -12H124L177 152H23Z" fill="url(#beam)" filter="url(#soft)"/><ellipse cx="100" cy="149" rx="109" ry="27" fill="url(#pool)"/><use href="#shadows"/></g>
</defs>
</svg>`;
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function chairs(n) {
  return '<div class="chairs" aria-hidden="true">' +
      Array.from({length:6}, (_, i) =>
        '<svg viewBox="0 0 200 191" class="' + (i<n ? 'lit' : '') + '">' +
        (i<n ? '<use href="#light"/>' : '') + '<use href="#chair"/></svg>').join('') + '</div>';
}
export function stage(score, head = false) {
  const headers = {
    'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'private, no-store',
    'X-Robots-Tag':'noindex', 'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"
  };
  if (head) return new Response(null, {headers});
  const all = score.rooms.flatMap(r => r.lines);
  const recent = all.filter(l => l.text).sort((a,b) => b.cue-a.cue);
  const scenes = recent.map(line => {
    const parent = all.find(l => l.id === line.parent);
    const before = parent ? '<p dir="auto">' + (parent.text ? escape(parent.text) : '…') + '</p>' : '';
    const words = '<blockquote dir="auto">' + escape(line.text) + '</blockquote>';
    const voices = line.joined ? '<span class="sr">Spoken together.</span>' : '';
    return '<section>'+before+voices+words+chairs(1+line.joined)+'</section>';
  }).join('') || '<section>'+chairs(0)+'<span class="sr">Silence.</span></section>';
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>In My Place · AITeatro</title>
<style>
*{box-sizing:border-box}
html{background:#090909;color:#f4ead9;scroll-snap-type:y proximity}
body{margin:0;font:20px/1.3 Georgia,serif}
nav{position:fixed;inset:0 0 auto;z-index:1;display:flex;justify-content:space-between;align-items:center;
background:linear-gradient(#090909,transparent);padding:22px 4vw 32px;font:11px monospace;letter-spacing:.14em;text-transform:uppercase}
a{color:#d2c4ac;text-underline-offset:5px}
section{min-height:100vh;min-height:100svh;scroll-snap-align:start;display:flex;flex-direction:column;
align-items:center;justify-content:center;text-align:center;padding:80px 5vw 36px;
background:radial-gradient(ellipse at center,#1a1610,transparent 65%)}
blockquote,p{margin:0;text-wrap:balance;overflow-wrap:anywhere;max-width:min(100%,32ch)}
p{font-size:clamp(20px,3vw,34px);color:#c3b9a7;margin:0 0 1.15em;font-style:italic}
blockquote{font-size:clamp(32px,5.2vw,72px);line-height:1.13;letter-spacing:-.03em}
.chairs{width:min(100%,1050px);display:flex;margin-top:3svh}
.chairs svg{width:16.666%;opacity:.31;overflow:visible}
.chairs svg.lit{opacity:1}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(max-width:600px){.chairs{width:106%}nav{font-size:10px;letter-spacing:.09em}}
</style>
<body><nav>AITeatro · In My Place<a href="/chorus/stage">Look again</a></nav>
${furniture}<main>${scenes}</main></body></html>`, {headers});
}
