/* Vesper V12 background: "The Ledger Gate".
   Original vanilla WebGL, written for Vesper. No library code copied.
   Idea adapted from the family of shader backgrounds in React Bits
   (Threads, LineWaves, Topography), Aceternity (Background Beams, Lamp),
   Magic UI (Flickering Grid, Dot Pattern) and 21st.dev shader heroes,
   then rebuilt from the subject: a payments ledger whose ruled lines
   flow like contours and bend around one green gate. Site mode is the
   paper ledger in daylight. App mode is the same ledger at night.
   Performance: DPR capped, 30fps cap, pauses when hidden, static frame
   for prefers-reduced-motion, CSS ruled-paper fallback if WebGL fails. */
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
    "uniform vec2 uRes;uniform float uTime;uniform vec2 uMouse;uniform float uMode;uniform float uPointer;",
    "float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
    "float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);",
    " return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}",
    "float fbm(vec2 p){float v=0.0;float a=0.55;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(17.3,9.1);a*=0.5;}return v;}",
    "float contour(float v,float w){float f=abs(fract(v+0.5)-0.5);float aa=w+5.0/uRes.y;",
    " return 1.0-smoothstep(0.0,aa,f);}",
    "void main(){",
    " vec2 uv=gl_FragCoord.xy/uRes;",
    " float aspect=uRes.x/uRes.y;",
    " vec2 p=vec2(uv.x*aspect,uv.y);",
    " float t=uTime;",
    " vec2 m=vec2(uMouse.x*aspect,uMouse.y);",
    " float md=distance(p,m);",
    " /* ledger field: ruled lines warped by slow ink flow, pointer ripple */",
    " float warp=fbm(p*1.35+vec2(t*0.016,-t*0.011));",
    " float warp2=fbm(p*3.1-vec2(t*0.01,t*0.014));",
    " float ripple=exp(-md*2.6)*sin(md*16.0-t*2.4)*0.10*uPointer;",
    " float field=p.y*5.4+warp*2.0+warp2*0.35+sin(p.x*1.7+t*0.07)*0.10+ripple;",
    " float lines=contour(field,0.010);",
    " float major=contour(field/4.0,0.005);",
    " /* calm zone behind reading column, authored strength at edges */",
    " float edge=smoothstep(0.15,0.95,length((uv-vec2(0.42,0.52))*vec2(1.15,1.35)));",
    " float strength=mix(0.52,1.0,edge);",
    " /* the gate: one green pillar of light plus a huge stamp ring */",
    " float gateX=aspect>1.0?0.735*aspect:0.5*aspect;",
    " float gateY=aspect>1.0?0.47:0.34;",
    " vec2 gc=vec2(gateX,gateY);",
    " float gd=distance(p,gc);",
    " float ringR=aspect>1.0?0.52:0.46;",
    " float ring=(1.0-smoothstep(0.0,0.0045,abs(gd-ringR)));",
    " float ring2=(1.0-smoothstep(0.0,0.0035,abs(gd-ringR*0.80)));",
    " float pillar=exp(-abs(p.x-gateX)*7.5)*smoothstep(0.0,0.35,uv.y)*smoothstep(1.05,0.62,uv.y);",
    " float halo=exp(-gd*2.1);",
    " float sweep=exp(-abs((uv.x*0.8+uv.y*0.45)-fract(t*0.018)*1.9+0.35)*7.0);",
    " /* receipt perforation dots */",
    " vec2 dg=fract(p*26.0)-0.5;",
    " float dots=1.0-smoothstep(0.05,0.10,length(dg));",
    " dots*=smoothstep(0.35,1.0,edge);",
    " /* palettes: paper ledger by day, same ledger at night */",
    " vec3 baseDay=mix(vec3(0.925,0.885,0.795),vec3(0.965,0.945,0.885),uv.y+warp*0.35);",
    " vec3 baseNight=mix(vec3(0.030,0.045,0.055),vec3(0.075,0.095,0.105),uv.y+warp*0.4);",
    " vec3 base=mix(baseDay,baseNight,uMode);",
    " vec3 lineDay=vec3(0.13,0.28,0.21);",
    " vec3 lineNight=vec3(0.42,0.78,0.60);",
    " vec3 lineCol=mix(lineDay,lineNight,uMode);",
    " vec3 green=mix(vec3(0.10,0.55,0.34),vec3(0.27,0.85,0.55),uMode);",
    " vec3 col=base;",
    " col=mix(col,lineCol,lines*mix(0.34,0.34,uMode)*strength);",
    " col=mix(col,lineCol,major*mix(0.40,0.48,uMode)*strength);",
    " col=mix(col,lineCol,dots*mix(0.16,0.20,uMode));",
    " col+=green*halo*mix(0.08,0.26,uMode);",
    " col+=green*pillar*mix(0.13,0.34,uMode);",
    " col=mix(col,green,ring*mix(0.50,0.80,uMode)*(aspect>1.0?1.0:0.55));",
    " col=mix(col,green,ring2*mix(0.20,0.40,uMode)*(aspect>1.0?1.0:0.45));",
    " col+=vec3(1.0,0.98,0.92)*sweep*mix(0.05,0.035,uMode);",
    " /* grain and vignette */",
    " col+=(hash(gl_FragCoord.xy+fract(t)*7.0)-0.5)*mix(0.028,0.04,uMode);",
    " float vig=smoothstep(1.25,0.45,length(uv-vec2(0.5,0.48)));",
    " col*=mix(0.90,1.0,vig);",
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

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var modeTarget = document.body.getAttribute("data-mode") === "app" ? 1 : 0;
  var mode = modeTarget;
  var mouse = { x: 0.72, y: 0.55 }, mouseT = { x: 0.72, y: 0.55 };
  var pointer = 0, pointerT = 0;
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return; /* 30fps cap, background not the show */
    var dt = Math.min(100, now - last); last = now;
    var kMode = 1 - Math.exp(-dt / 220), kMouse = 1 - Math.exp(-dt / 160);
    mode += (modeTarget - mode) * kMode;
    if (Math.abs(modeTarget - mode) < 0.001) mode = modeTarget;
    mouse.x += (mouseT.x - mouse.x) * kMouse;
    mouse.y += (mouseT.y - mouse.y) * kMouse;
    pointer += (pointerT - pointer) * kMouse;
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
  new MutationObserver(function () {
    modeTarget = document.body.getAttribute("data-mode") === "app" ? 1 : 0;
    if (reduced) { mode = modeTarget; draw(14.0); }
  }).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });

  resize();
  if (reduced) { mode = modeTarget; draw(14.0); }
  else { running = false; play(); }
})();
