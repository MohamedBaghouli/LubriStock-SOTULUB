/** Illustration technique du dépôt, sans ressource distante. */
export default function Depot() {
  return <svg viewBox="0 0 580 360" className="depot-art" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="acier">
        <stop stopColor="#1b4253"/><stop offset=".28" stopColor="#2d5c69"/><stop offset=".7" stopColor="#153849"/><stop offset="1" stopColor="#0d2639"/>
      </linearGradient>
      <linearGradient id="ambre">
        <stop stopColor="#dc871c"/><stop offset=".22" stopColor="#ffcb55"/><stop offset=".44" stopColor="#ffb72e"/><stop offset=".85" stopColor="#de8314"/><stop offset="1" stopColor="#b75a12"/>
      </linearGradient>
      <g id="fut" stroke="currentColor" strokeWidth="1.6">
        <path d="M-79 0v188a79 23 0 0 0 158 0V0Z" fill="url(#acier)"/>
        <path d="M-79 54v72a79 23 0 0 0 158 0V54a79 23 0 0 1-158 0Z" fill="var(--bande)" stroke="none"/>
        <ellipse rx="80" ry="24" fill="#254b5c"/><ellipse rx="73" ry="19" strokeOpacity=".7"/>
        <ellipse rx="12" ry="4" cx="-32" cy="-5" fill="#102736"/><ellipse rx="6" ry="2.5" cx="44" cy="1"/>
        {[3,56,128,190].map(y => <g key={y} transform={`translate(0 ${y})`}>
          <path d="M-81 -4a81 24 0 0 0 162 0v7a81 24 0 0 1-162 0Z" fill="url(#acier)"/>
        </g>)}
        <path d="M-65 22v39m0 18v56m0 17v46M57 26v38m0 17v56m0 17v48" opacity=".4"/>
        <path d="M0 93c-6 10-15 17-15 26a15 15 0 0 0 30 0c0-9-9-16-15-26Z" fill="var(--goutte)" stroke="none"/>
        <path d="M-9 118q0 8 8 9" stroke="var(--bande)" strokeWidth="3" strokeLinecap="round"/>
      </g>
      <g id="cuve" stroke="#75a4ab" strokeWidth="1.5">
        <path d="M0 162V0c0-28 96-28 96 0v162a48 14 0 0 1-96 0Z" fill="#153747"/>
        <ellipse cx="48" rx="48" ry="13"/><path d="M0 9a48 13 0 0 0 96 0M0 137a48 13 0 0 0 96 0M0 50a48 13 0 0 0 96 0M0 94a48 13 0 0 0 96 0M17 10v160M30 13v160"/>
        {Array.from({length:16},(_,i)=><path key={i} d={`M17 ${16+i*10}l13 2`}/>)}
        <path d="M40-21v-12h16v12m-20-13h24M2 2v-20q44-26 92 0V2M23-9v-17M75-9v-17"/>
      </g>
    </defs>
    <g opacity=".55">
      <path stroke="#5d929b" d="M0 220h580M0 240h580M0 265h580M0 300h580M0 345h580M15 360l200-140M140 360l120-140m30 140V220m140 140L330 220m240 140L380 220"/>
      <use href="#cuve" transform="translate(460 76) scale(.86)"/><use href="#cuve" transform="translate(374 57) scale(1.03)"/>
      <use href="#cuve" transform="translate(30 103) scale(.68)"/>
      <path d="M-10 88h31v80h124V98h36m-191-4h25v80h136v-70h30M455 130h65v50h78m-143-43h58v50h85M96 100v-36h204v-22h130M102 100V70h204V48h124" stroke="#99b7b7" strokeWidth="2"/>
    </g>
    <ellipse cx="281" cy="295" rx="205" ry="23" fill="#071b29" opacity=".6"/>
    <use href="#fut" className="acier" transform="translate(165 116) scale(.82)"/>
    <use href="#fut" className="acier" transform="translate(414 153) scale(.68)"/>
    <use href="#fut" className="ambre" transform="translate(295 94) scale(1.12)"/>
  </svg>;
}
