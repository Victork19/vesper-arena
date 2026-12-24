/* Vesper V13 background: "Depth Field".
   Victor rejected V12: no depth, string of lines. V13 is gradient first.
   Original vanilla WebGL, no library code copied. Visual family researched:
   Paper Shaders MeshGradient and GrainGradient (Apache 2.0), React Bits
   Aurora, Silk, SoftAurora, Grainient (MIT + Commons Clause, no ported
   redistribution), Aceternity Aurora Background, Background Gradient
   Animation, Spotlight (free end products, no source redistribution),
   21st.dev shader heroes (per-component terms). Principle borrowed only:
   large soft colour masses, atmospheric light, grain. Rebuilt from the
   subject: warm paper, ink, one green gate light, evening slate at night.
   No blue, no purple, no orange, no aurora ribbons, no starfield.
   Layers back to front: base gradient, far fog, warped gradient masses,
   gate light source, near fog, faint ledger contour texture, shadow
   vignette, dither grain. Each layer parallaxes at its own depth.
   Performance: DPR capped, 30fps cap, pauses hidden, static authored
   frame for prefers-reduced-motion, CSS mesh-gradient fallback. */
(function () {
  "use strict";
  var canvas = document.getElementById("bg-canvas");
  if (!canvas) return;
  var gl = null;
  try {
    gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" });
  } catch (e) { gl = null; }
  if (!gl) { document.body.classList.add("bg-fallback"); return; }

  var VERT = "attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}";
  var FRAG = [
    "precision highp float;",
    "uniform vec2 uRes;uniform float uTime;uniform vec2 uMouse;uniform float uMode;uniform float uPointer;uniform float uScroll;",
    "float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
    "float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);",
    " return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}",
    "float fbm(vec2 p){float v=0.0;float a=0.55;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.3,9.1);a*=0.5;}return v;}",
    "float blob(vec2 p,vec2 c,float r){vec2 d=(p-c)/r;return exp(-dot(d,d)*1.55);}",
    "void main(){",
    " vec2 uv=gl_FragCoord.xy/uRes;",
    " float aspect=uRes.x/uRes.y;",
    " float wide=step(1.0,aspect);",
    " vec2 p=vec2(uv.x*aspect,uv.y);",
    " float t=uTime;",
    " vec2 par=(uMouse-vec2(0.5))*uPointer;",
    " float sc=uScroll;",
    " /* palette: paper and ink by day, slate and green by night, one green */",
    " vec3 cTop=mix(vec3(0.973,0.953,0.898),vec3(0.055,0.078,0.094),uMode);",
    " vec3 cBot=mix(vec3(0.780,0.710,0.537),vec3(0.024,0.051,0.043),uMode);",
    " vec3 cWarm=mix(vec3(0.918,0.827,0.624),vec3(0.086,0.118,0.098),uMode);",
    " vec3 cSage=mix(vec3(0.518,0.698,0.525),vec3(0.071,0.231,0.161),uMode);",
    " vec3 cGreen=mix(vec3(0.235,0.525,0.361),vec3(0.078,0.361,0.251),uMode);",
    " vec3 cDeep=mix(vec3(0.165,0.353,0.259),vec3(0.016,0.043,0.035),uMode);",
    " vec3 cLight=mix(vec3(0.890,0.961,0.847),vec3(0.271,0.725,0.510),uMode);",
    " vec3 cFog=mix(vec3(0.961,0.937,0.851),vec3(0.157,0.243,0.204),uMode);",
    " vec3 cCalm=mix(vec3(0.961,0.937,0.867),vec3(0.043,0.063,0.067),uMode);",
    " /* layer 1: base gradient, light falls from top */",
    " vec3 col=mix(cBot,cTop,pow(clamp(uv.y+0.12*sin(uv.x*2.2),0.0,1.0),0.85));",
    " /* organic warp so masses are mesh, never circles */",
    " vec2 warp=vec2(fbm(p*1.25+vec2(t*0.014,t*0.009)),fbm(p*1.25+vec2(4.7-t*0.011,2.3+t*0.008)))-0.5;",
    " vec2 pw=p+warp*0.34;",
    " /* layer 2: far fog, slowest parallax, drifts against scroll */",
    " vec2 pf=p+par*0.012+vec2(0.0,sc*0.020);",
    " float fogFar=fbm(pf*1.15+vec2(t*0.010,-t*0.006));",
    " col=mix(col,cFog,smoothstep(0.42,0.85,fogFar)*mix(0.34,0.30,uMode));",
    " /* layer 3: large soft gradient masses, each at its own depth */",
    " vec2 drift=vec2(sin(t*0.045),cos(t*0.037))*0.035;",
    " vec2 gateC=mix(vec2(0.50*aspect,0.30),vec2(0.76*aspect,0.58),wide);",
    " float mSage=blob(pw+par*0.030+vec2(0.0,sc*0.045),gateC+drift,mix(0.62,0.78,wide));",
    " col=mix(col,cSage,mSage*mix(0.72,0.68,uMode));",
    " float mGreen=blob(pw+par*0.042+vec2(0.0,sc*0.060),gateC+vec2(0.10*aspect,0.06)+drift*1.4,mix(0.40,0.46,wide));",
    " col=mix(col,cGreen,mGreen*mix(0.58,0.60,uMode));",
    " float mWarm=blob(pw+par*0.020,vec2(mix(0.55,0.08,wide)*aspect,1.06),0.72);",
    " col=mix(col,cWarm,mWarm*mix(0.55,0.45,uMode));",
    " float mDeep=blob(pw+par*0.055+vec2(0.0,sc*0.085),vec2(-0.10*aspect,-0.22),0.88);",
    " col=mix(col,cDeep,mDeep*mix(0.55,0.62,uMode));",
    " float mDeep2=blob(pw+par*0.048,vec2(1.08*aspect,-0.30),0.80);",
    " col=mix(col,cDeep,mDeep2*mix(0.34,0.55,uMode));",
    " float mLight=blob(pw+par*0.016,vec2(mix(0.30,0.44,wide)*aspect,1.12),0.66);",
    " col=mix(col,cLight,mLight*mix(0.38,0.20,uMode));",
    " /* layer 4: gate light source behind the receipt, wide soft beam */",
    " float gd=distance(p+par*0.024,gateC);",
    " col+=cLight*exp(-gd*gd*2.6)*mix(0.22,0.17,uMode);",
    " float beam=exp(-abs(p.x-gateC.x)*2.6)*smoothstep(-0.05,0.42,uv.y)*smoothstep(1.08,0.66,uv.y);",
    " col+=cLight*beam*mix(0.11,0.09,uMode);",
    " /* layer 5: near fog, faster parallax, pools low like atmosphere */",
    " vec2 pn=p+par*0.070+vec2(0.0,sc*0.11);",
    " float fogNear=fbm(pn*1.9+vec2(-t*0.016,t*0.010));",
    " float pool=smoothstep(0.55,0.0,uv.y)*0.7+smoothstep(0.75,1.0,uv.y)*0.3;",
    " col=mix(col,cFog,smoothstep(0.48,0.92,fogNear)*pool*mix(0.26,0.24,uMode));",
    " /* calm zone: reading column keeps contrast, depth stays around it */",
    " vec2 calmC=mix(mix(vec2(0.50,0.74),vec2(0.27,0.53),wide),vec2(0.50,0.50),uMode);",
    " vec2 calmR=mix(mix(vec2(0.62,0.34),vec2(0.34,0.46),wide),vec2(0.62,0.58),uMode);",
    " float calm=exp(-dot((uv-calmC)/calmR,(uv-calmC)/calmR)*1.35);",
    " col=mix(col,cCalm,calm*mix(0.40,0.46,uMode));",
    " /* layer 6: ledger contour, faint texture only, never the subject */",
    " float field=p.y*6.0+fbm(p*1.5+vec2(t*0.008,0.0))*1.6;",
    " float fr=abs(fract(field+0.5)-0.5);",
    " float line=1.0-smoothstep(0.0,0.030+4.0/uRes.y,fr);",
    " float edge=smoothstep(0.10,0.95,length((uv-vec2(0.5,0.5))*vec2(1.2,1.4)));",
    " col=mix(col,cDeep,line*mix(0.055,0.09,uMode)*edge);",
    " /* layer 7: shadow vignette and floor, grounds the depth */",
    " float vig=smoothstep(1.30,0.42,length((uv-vec2(0.5,0.46))*vec2(1.05,1.25)));",
    " col*=mix(mix(0.78,1.0,vig),mix(0.62,1.0,vig),uMode);",
    " col*=1.0-smoothstep(0.30,0.0,uv.y)*mix(0.13,0.22,uMode);",
    " /* dither grain, kills gradient banding */",
    " col+=(hash(gl_FragCoord.xy+fract(t)*13.0)-0.5)*mix(0.030,0.038,uMode);",
    " gl_FragColor=vec4(col,1.0);",
    "}"
  ].join("\n");

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("bg shader", gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  var vs = shader(gl.VERTEX_SHADER, VERT);
  var fs = shader(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) { document.body.classList.add("bg-fallback"); return; }
  var prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { document.body.classList.add("bg-fallback"); return; }
  gl.useProgram(prog);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  var uRes = gl.getUniformLocation(prog, "uRes");
  var uTime = gl.getUniformLocation(prog, "uTime");
  var uMouse = gl.getUniformLocation(prog, "uMouse");
  var uMode = gl.getUniformLocation(prog, "uMode");
  var uPointer = gl.getUniformLocation(prog, "uPointer");
  var uScroll = gl.getUniformLocation(prog, "uScroll");

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var modeTarget = document.body.getAttribute("data-mode") === "app" ? 1 : 0;
  var mode = modeTarget;
  var mouse = { x: 0.72, y: 0.55 }, mouseT = { x: 0.72, y: 0.55 };
  var pointer = 0, pointerT = 0;
  var scroll = 0, scrollT = 0;
  var running = true, raf = 0, last = 0;
  var start = performance.now();

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.25 : 1.5);
    var w = Math.max(1, Math.round(window.innerWidth * dpr));
    var h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    if (reduced) draw(14.0);
  }
  function draw(t) {
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, t);
    gl.uniform2f(uMouse, mouse.x, mouse.y);
    gl.uniform1f(uMode, mode);
    gl.uniform1f(uPointer, pointer);
    gl.uniform1f(uScroll, scroll);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return; /* 30fps cap, background not the show */
    var dt = Math.min(100, now - last); last = now;
    var kMode = 1 - Math.exp(-dt / 220), kMouse = 1 - Math.exp(-dt / 240);
    mode += (modeTarget - mode) * kMode;
    if (Math.abs(modeTarget - mode) < 0.001) mode = modeTarget;
    mouse.x += (mouseT.x - mouse.x) * kMouse;
    mouse.y += (mouseT.y - mouse.y) * kMouse;
    pointer += (pointerT - pointer) * kMouse;
    scroll += (scrollT - scroll) * kMouse;
    draw((now - start) / 1000);
  }
  function play() {
    if (reduced) { resize(); draw(14.0); return; }
    if (!running) { running = true; last = 0; raf = requestAnimationFrame(frame); }
  }
  function pause() { running = false; cancelAnimationFrame(raf); }

  window.addEventListener("resize", resize, { passive: true });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) pause(); else play();
  });
  window.addEventListener("pointermove", function (e) {
    mouseT.x = e.clientX / window.innerWidth;
    mouseT.y = 1 - e.clientY / window.innerHeight;
    pointerT = 1;
  }, { passive: true });
  window.addEventListener("pointerleave", function () { pointerT = 0; }, { passive: true });
  window.addEventListener("scroll", function () {
    scrollT = Math.min(1.6, (window.scrollY || 0) / Math.max(1, window.innerHeight));
  }, { passive: true });
  new MutationObserver(function () {
    modeTarget = document.body.getAttribute("data-mode") === "app" ? 1 : 0;
    if (reduced) { mode = modeTarget; draw(14.0); }
  }).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });

  resize();
  if (reduced) { mode = modeTarget; draw(14.0); }
  else { running = false; play(); }
})();
