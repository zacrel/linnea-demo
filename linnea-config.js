// Set to false to show the desktop-only notice on screens up to 768 px.
window.LINNEA_CONFIG = {
  mobileEnabled: true,
  // false restores SVG/Canvas. Independent of STEP geometry and finish.
  webglEnabled: true,
  pbrRoughness: 0.72,
  pbrShadowsEnabled: true,
  stepRenderingEnabled: true,
  // Indicative powder-coat grain; false restores flat shaded colours.
  indicativeFinishEnabled: true,
  indicativeFinishStrength: 0.07,
  // Display approximations, not measured RAL samples.
  finishColors: {
    'Bianco Conchiglia': '#e7e2d6',
    'Nero Grafite': '#373b3b',
    'Verde Fossile': '#76806b'
  }
};
document.documentElement.classList.toggle('linnea-mobile-enabled', window.LINNEA_CONFIG.mobileEnabled);


{const mode=new URLSearchParams(location.search).get('mode')||'base';LINNEA_CONFIG.stepRenderingEnabled=mode==='step'||mode==='pbr';LINNEA_CONFIG.webglEnabled=mode==='pbr';}
