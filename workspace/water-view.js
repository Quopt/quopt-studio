// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
// The picture of the water block (ADR-0047): land, water, streams and houses in 3D, drawn with WebGL2
// and nothing else. A scene is one landscape: {nx, ny, cell, ground, photo, view, streams, start_depth,
// houses}. What stands on the page around it: water-ui.js.

// The land and the water over it: a point per square, lifted to its height; the water is drawn over the land.
const LAND_POINTS = `#version 300 es
precision highp float;precision highp int;precision highp usampler2D;uniform sampler2D Z;uniform usampler2D A,B,C;uniform float k,ex,dx;uniform ivec2 sz;uniform mat4 M;uniform int water,mode,wide;uniform sampler2D Q;uniform float rs;out vec2 uv;out float dep,spd,arr;out vec3 wp;
float hR(ivec2 p){return mode==0?mix(float(texelFetch(A,p,0).r),float(texelFetch(B,p,0).r),k)*.01:float(texelFetch(C,p,0).r)*.01;}
// streams stay a line (drawn apart) until the water has left the banks; a film of rain on the slopes is not drawn
float hA(ivec2 p){float h=hR(p);if(wide==0)return h;float b=texelFetch(Q,p,0).r*rs;return b>0.?h*smoothstep(max(1.7*b,.4),max(2.1*b,.6),h):h*smoothstep(.08,.16,h);}
void main(){ivec2 p=ivec2(gl_VertexID%sz.x,gl_VertexID/sz.x);float z=texelFetch(Z,p,0).r;uv=(vec2(p)+.5)/vec2(sz);dep=0.;spd=0.;arr=0.;float y=z;
if(water==1){float h=hA(p);y=z+h;if(h<.02){float s=0.,n=0.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ivec2 q=clamp(p+ivec2(i,j),ivec2(0),sz-1);float hh=hA(q);if(hh>.02){s+=texelFetch(Z,q,0).r+hh;n+=1.;}}y=n>0.?min(s/n,z+.0):z-1.;dep=min(y-z,0.);}else dep=h;
spd=mix(float(texelFetch(A,p,0).g),float(texelFetch(B,p,0).g),k)*.01;arr=float(texelFetch(C,p,0).g);}
wp=vec3((float(p.x)-.5*float(sz.x))*dx,y*ex,(float(p.y)-.5*float(sz.y))*dx);gl_Position=M*vec4(wp,1.);}`;
const LAND_COLOURS = `#version 300 es
precision highp float;precision highp int;uniform sampler2D Z,I;uniform float ex,dx,tm,dmax,T0,T1;uniform ivec2 sz;uniform int water,mode,img,pal,viv,wide;uniform vec3 eye;in vec2 uv;in float dep,spd,arr;in vec3 wp;out vec4 o;
float zz(vec2 u){vec2 g=u*vec2(sz)-.5;ivec2 a=ivec2(floor(g));vec2 f=fract(g);ivec2 m=sz-1;
return mix(mix(texelFetch(Z,clamp(a,ivec2(0),m),0).r,texelFetch(Z,clamp(a+ivec2(1,0),ivec2(0),m),0).r,f.x),mix(texelFetch(Z,clamp(a+ivec2(0,1),ivec2(0),m),0).r,texelFetch(Z,clamp(a+1,ivec2(0),m),0).r,f.x),f.y);}
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
vec3 ramp(float x){x=clamp(x,0.,1.);vec3 a=vec3(.80,.89,.99),b=vec3(.32,.61,.93),c=vec3(.055,.24,.49);return x<.5?mix(a,b,x*2.):mix(b,c,x*2.-1.);}
vec3 vivid(float x){x=clamp(x,0.,1.);vec3 a=vec3(.45,.80,1.),b=vec3(.05,.50,1.),c=vec3(0.,.17,.62);return x<.5?mix(a,b,x*2.):mix(b,c,x*2.-1.);}
vec3 warm(float x){x=clamp(x,0.,1.);return mix(vec3(.72,.24,.03),vec3(1.,.88,.74),x);}
void main(){vec2 d=1./vec2(sz);vec3 L=normalize(vec3(-.55,.62,-.55));
if(water==0){vec3 n=normalize(vec3((zz(uv-vec2(d.x,0))-zz(uv+vec2(d.x,0)))*ex,2.*dx,(zz(uv-vec2(0,d.y))-zz(uv+vec2(0,d.y)))*ex));float s=.38+.75*max(dot(n,L),0.);float x=clamp((zz(uv)-T0)/(T1-T0),0.,1.);
vec3 c=pal==1?(x<.35?mix(vec3(.62,.60,.50),vec3(.80,.74,.58),x/.35):mix(vec3(.52,.58,.36),vec3(.36,.47,.27),(x-.35)/.65)):(x<.5?mix(vec3(.30,.40,.27),vec3(.52,.55,.36),x*2.):mix(vec3(.52,.55,.36),vec3(.66,.60,.48),x*2.-1.));
if(img==1){c=texture(I,uv).rgb;s=.55+.6*max(dot(n,L),0.);}
if(viv==1){c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,.38);s*=.86;} // calmer map, so the blue stands out
o=vec4(c*s,1.);return;}
if(dep<.015)discard;float w=ns(wp.xz/dx*.55+vec2(tm*.5,tm*.3))+.5*ns(wp.xz/dx*1.3-vec2(tm*.7,-tm*.4));float w2=ns(wp.xz/dx*.55+vec2(.3+tm*.5,tm*.3))+.5*ns(wp.xz/dx*1.3-vec2(-.3+tm*.7,-tm*.4));vec3 V=normalize(eye-wp);float far=clamp(1.-length(eye-wp)/(dx*float(sz.x)*1.1),.12,1.);vec3 n=normalize(vec3((w-w2)*.5*far,1.,(w-.75)*.25*far));
vec3 c=mode==2?warm(arr/65535.):viv==1?vivid(dep/dmax):ramp(dep/dmax);float a=mode==0?clamp(.55+dep/dmax*.8,.0,.94):.9;a*=smoothstep(.015,.12,dep)*.85+.15;if(viv==1)a=mode==0?clamp(.80+dep/dmax*.4,0.,.97)*smoothstep(.03,.12,dep):.92;
if(mode==0){float sp=pow(max(dot(reflect(-L,n),V),0.),60.);c=c*(.82+.3*n.x+.15*max(dot(n,L),0.))+sp*.25;float fo=smoothstep(1.,3.2,spd)*smoothstep(.35,.8,ns(wp.xz/dx*2.2+tm*1.7));c=mix(c,vec3(1.),fo*.8);a=max(a,fo*.9);}
if(viv==1&&wide==0&&mode<2){float e=1.-smoothstep(0.,2.2*fwidth(dep)+.001,dep-.05);c=mix(c,vec3(.88,.96,1.),e*.85);a=max(a,e*.9*step(.05,dep));}
o=vec4(c,a);}`;
// Streams: ribbons on their real width, but never thinner than a line you can just see.
const STREAM_POINTS = `#version 300 es
precision highp float;precision highp int;precision highp usampler2D;uniform sampler2D Z,Q;uniform usampler2D A,B,C;uniform float k,ex,dx,rs,ppm,px;uniform ivec2 sz;uniform mat4 M;uniform int mode;
in vec4 a0,b0;in vec4 a1;out float dep;
float zz(vec2 g){ivec2 a=ivec2(floor(g));vec2 f=fract(g);ivec2 m=sz-1;return mix(mix(texelFetch(Z,clamp(a,ivec2(0),m),0).r,texelFetch(Z,clamp(a+ivec2(1,0),ivec2(0),m),0).r,f.x),mix(texelFetch(Z,clamp(a+ivec2(0,1),ivec2(0),m),0).r,texelFetch(Z,clamp(a+1,ivec2(0),m),0).r,f.x),f.y);}
void main(){bool e=gl_VertexID>1;vec4 n=e?b0:a0;int c=int(e?a1.y:a1.x);float ar=e?a1.w:a1.z;ivec2 p=ivec2(c%sz.x,c/sz.x);
float h=(mode==0?mix(float(texelFetch(A,p,0).r),float(texelFetch(B,p,0).r),k):float(texelFetch(C,p,0).r))*.01,b=max(.01,texelFetch(Q,p,0).r*rs);
float w0=10.*sqrt(ar/250.),w=mix(w0,min(dx,10.*w0),smoothstep(b,2.*b,h));dep=h;
vec3 q=vec3((n.x+.5-.5*float(sz.x))*dx,(max(zz(n.xy),texelFetch(Z,p,0).r+h)+1.)*ex,(n.y+.5-.5*float(sz.y))*dx);vec4 o=M*vec4(q,1.);
float thin=px*mix(.9,1.7,clamp(sqrt(ar/250.),0.,1.));float hw=.5*max(w,thin*o.w/ppm);q.xz+=vec2(-n.w,n.z)*hw*((gl_VertexID&1)==1?1.:-1.);o=M*vec4(q,1.);vec4 t=M*vec4(q.x,q.y+90.*ex,q.z,1.);o.z=min(o.z,t.z/t.w*o.w);gl_Position=o;}`;
const STREAM_COLOURS = `#version 300 es
precision highp float;uniform float dmax;in float dep;out vec4 o;void main(){float x=clamp(.18+dep/dmax,0.,1.);vec3 a=vec3(.45,.80,1.),b=vec3(.05,.50,1.),c=vec3(0.,.17,.62);o=vec4(x<.5?mix(a,b,x*2.):mix(b,c,x*2.-1.),.95);}`;
// Houses: outlines pulled up to their height; the roofs carry the aerial photo.
const HOUSE_POINTS = `#version 300 es
precision highp float;uniform mat4 M;uniform vec2 S;uniform float ex;in vec4 p;out vec2 uv;out vec3 wp;out float rf;void main(){uv=p.xz/S;rf=p.w;wp=vec3(p.x-.5*S.x,p.y*ex,p.z-.5*S.y);gl_Position=M*vec4(wp,1.);}`;
const HOUSE_COLOURS = `#version 300 es
precision highp float;uniform sampler2D I;uniform vec3 eye;in vec2 uv;in vec3 wp;in float rf;out vec4 o;void main(){vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));if(dot(n,eye-wp)<0.)n=-n;float s=.62+.45*max(dot(n,normalize(vec3(-.55,.62,-.55))),0.);vec3 c=rf>.5?mix(texture(I,uv).rgb*1.25,vec3(.80,.52,.40),.35):vec3(.86,.80,.71);o=vec4(c*s,1.);}`;

const FOV = Math.tan(0.35);
const multiply = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += a[k * 4 + j] * b[i * 4 + k]; return o; };
// The triangles of a roof: cuts one corner after the other from its outline.
export function triangles(q) {
  const n = q.length, left = [...q.keys()], out = [], turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let area = 0;
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) left.reverse();
  for (let guard = 0; left.length > 3 && guard < 4 * n; guard++) {
    const at = left.findIndex((b, i) => {
      const a = left[(i + left.length - 1) % left.length], c = left[(i + 1) % left.length];
      return turn(q[a], q[b], q[c]) > 0 && !left.some((p) => p !== a && p !== b && p !== c && turn(q[a], q[b], q[p]) >= 0 && turn(q[b], q[c], q[p]) >= 0 && turn(q[c], q[a], q[p]) >= 0);
    });
    if (at < 0) break;
    out.push(left[(at + left.length - 1) % left.length], left[at], left[(at + 1) % left.length]);
    left.splice(at, 1);
  }
  for (let i = 1; i < left.length - 1; i++) out.push(left[0], left[i], left[i + 1]);
  return out;
}
// The layer of houses: per house the number of corners, foot and height (cm), then x and y of the corners (dm).
export function houseShape(list) {
  const out = [];
  for (let i = 0; i + 2 < list.length;) {
    const n = list[i], foot = list[i + 1] / 100 - 1, top = (list[i + 1] + list[i + 2]) / 100, q = [];
    i += 3;
    for (let j = 0; j < n; j++, i += 2) q.push([list[i] / 10, list[i + 1] / 10]);
    q.forEach((a, j) => { const c = q[(j + 1) % n]; out.push(a[0], foot, a[1], 0, c[0], foot, c[1], 0, c[0], top, c[1], 0, a[0], foot, a[1], 0, c[0], top, c[1], 0, a[0], top, a[1], 0); });
    for (const k of triangles(q)) out.push(q[k][0], top, q[k][1], 1);
  }
  return new Float32Array(out);
}

export function createView(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true });
  if (!gl) return null;
  const camera = { turn: 0, tilt: 0.8, distance: 1, x: 0, z: 0 };
  let scene = null, matrix = null, eye = null, corners = 0, ribbons = 0, walls = 0, loaded = {};

  function program(points, colours) {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, points], [gl.FRAGMENT_SHADER, colours]]) { const x = gl.createShader(type); gl.shaderSource(x, text); gl.compileShader(x); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`the 3D picture could not be made: ${gl.getProgramInfoLog(p) || "unknown reason"}`);
    const at = new Map();
    return { p, at: (name) => { if (!at.has(name)) at.set(name, gl.getUniformLocation(p, name)); return at.get(name); } };
  }
  const land = program(LAND_POINTS, LAND_COLOURS), stream = program(STREAM_POINTS, STREAM_COLOURS), house = program(HOUSE_POINTS, HOUSE_COLOURS);
  const UNITS = { Z: 0, A: 1, B: 2, C: 3, I: 4, Q: 5 }; // ground, the pictures before and after now, deepest and arrival, photo, bank-full depth
  for (const x of [land, stream, house]) { gl.useProgram(x.p); for (const [name, unit] of Object.entries(UNITS)) gl.uniform1i(x.at(name), unit); }
  const textures = Object.fromEntries(Object.keys(UNITS).map((k) => [k, gl.createTexture()]));
  const landShape = gl.createVertexArray(), order = gl.createBuffer(), streamShape = gl.createVertexArray(), streamList = gl.createBuffer(), houseShapeOf = gl.createVertexArray(), houseList = gl.createBuffer();
  gl.bindVertexArray(landShape); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  gl.bindVertexArray(streamShape); gl.bindBuffer(gl.ARRAY_BUFFER, streamList);
  ["a0", "b0", "a1"].forEach((name, i) => { const at = gl.getAttribLocation(stream.p, name); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(at, 1); });
  gl.bindVertexArray(houseShapeOf); gl.bindBuffer(gl.ARRAY_BUFFER, houseList);
  { const at = gl.getAttribLocation(house.p, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0); }
  gl.bindVertexArray(null);

  function use(name, smooth = false) {
    gl.activeTexture(gl.TEXTURE0 + UNITS[name]); gl.bindTexture(gl.TEXTURE_2D, textures[name]);
    const f = smooth ? gl.LINEAR : gl.NEAREST;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  const heights = (name, list) => { use(name); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, scene.nx, scene.ny, 0, gl.RED, gl.FLOAT, list); };
  // A picture of the water, only when it is another one than the one that is there. key: which one it is.
  function water(name, picture, key) {
    if (loaded[name] === key) return;
    loaded[name] = key;
    use(name); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16UI, scene.nx, scene.ny, 0, gl.RG_INTEGER, gl.UNSIGNED_SHORT, picture);
  }
  // Puts one landscape on the graphics card: the whole model, or the close-up.
  function show(next) {
    scene = next; loaded = {};
    const { nx, ny, view = {} } = scene, c = view.camera ?? {};
    Object.assign(camera, { turn: c.turn ?? 0, tilt: c.tilt ?? 0.8, distance: c.distance ?? 1, x: c.x ?? 0, z: c.z ?? 0 });
    heights("Z", scene.ground);
    if (scene.photo) { use("I", true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, scene.photo); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    const list = new Uint32Array((nx - 1) * (ny - 1) * 6);
    for (let y = 0, j = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) { const a = y * nx + x; list[j++] = a; list[j++] = a + nx; list[j++] = a + 1; list[j++] = a + 1; list[j++] = a + nx; list[j++] = a + nx + 1; }
    corners = list.length;
    gl.bindVertexArray(landShape); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW); gl.bindVertexArray(null);
    ribbons = walls = 0;
    if (scene.streams) {
      const N = scene.streams, o = []; // per point: square, point downstream, x, y, sideways x and y, km² above it
      for (let i = 0; i < N.length; i += 7) { const j = N[i + 1] * 7; if (j >= 0) o.push(N[i + 2], N[i + 3], N[i + 4], N[i + 5], N[j + 2], N[j + 3], N[j + 4], N[j + 5], N[i], N[j], N[i + 6], N[j + 6]); }
      ribbons = o.length / 12;
      gl.bindBuffer(gl.ARRAY_BUFFER, streamList); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(o), gl.STATIC_DRAW);
      heights("Q", Float32Array.from(scene.start_depth, (v) => (v / 1000) * 12 ** 0.6)); // bank-full: the depth at twelve times the normal flow
    }
    if (scene.houses) { scene.shape ??= houseShape(scene.houses); walls = scene.shape.length / 4; gl.bindBuffer(gl.ARRAY_BUFFER, houseList); gl.bufferData(gl.ARRAY_BUFFER, scene.shape, gl.STATIC_DRAW); }
  }
  function look(w, h) {
    const size = scene.nx * scene.cell, r = camera.distance * size, ce = Math.cos(camera.tilt), se = Math.sin(camera.tilt), y = (scene.view?.look_m ?? 0) * (scene.view?.height_x ?? 1);
    eye = [camera.x + r * ce * Math.sin(camera.turn), y + r * se, camera.z + r * ce * Math.cos(camera.turn)];
    const f = [camera.x - eye[0], y - eye[1], camera.z - eye[2]], fl = Math.hypot(...f); f.forEach((_, i) => { f[i] /= fl; });
    const s = [-f[2], 0, f[0]], sl = Math.hypot(...s); s[0] /= sl; s[2] /= sl;
    const u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]], d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), near = size * 0.01, far = size * 8, t = 1 / FOV;
    matrix = multiply([(t * h) / w, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0], [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, d(s), d(u), -d(f), 1]);
  }
  // Draws one moment. a, b: the pictures around it, each {picture, key}; part: how far between them; mode 0 depth, 1 deepest, 2 arrival (from c).
  function draw({ a, b, c, part, mode, seconds, bank = 1 }) {
    const px = devicePixelRatio, w = Math.max(1, Math.floor(canvas.clientWidth * px)), h = Math.max(1, Math.floor(canvas.clientHeight * px)), v = scene.view ?? {};
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    water("A", a.picture, a.key); water("B", b.picture, b.key); water("C", c.picture, c.key);
    look(w, h);
    gl.viewport(0, 0, w, h); gl.clearColor(0.05, 0.07, 0.095, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    const set = (x, floats, ints) => { gl.useProgram(x.p); for (const [k, n] of Object.entries(floats)) gl.uniform1f(x.at(k), n); for (const [k, n] of Object.entries(ints)) gl.uniform1i(x.at(k), n); gl.uniformMatrix4fv(x.at("M"), false, matrix); };
    const high = v.height_x ?? 1, deep = v.deep_m ?? 3;
    set(land, { k: part, ex: high, dx: scene.cell, tm: seconds, dmax: deep, T0: v.low_m ?? 0, T1: v.high_m ?? 10, rs: bank }, { mode, img: scene.photo ? 1 : 0, pal: v.colours === "island" ? 1 : 0, viv: v.vivid ? 1 : 0, wide: scene.streams ? 1 : 0, water: 0 });
    gl.uniform2i(land.at("sz"), scene.nx, scene.ny); gl.uniform3fv(land.at("eye"), eye);
    gl.bindVertexArray(landShape);
    gl.disable(gl.BLEND); gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1i(land.at("water"), 1); gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0);
    if (ribbons) { set(stream, { k: part, ex: high, dx: scene.cell, rs: bank, ppm: h / 2 / FOV, px, dmax: deep }, { mode }); gl.uniform2i(stream.at("sz"), scene.nx, scene.ny); gl.bindVertexArray(streamShape); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ribbons); }
    if (walls) { set(house, { ex: high }, {}); gl.uniform2f(house.at("S"), scene.nx * scene.cell, scene.ny * scene.cell); gl.uniform3fv(house.at("eye"), eye); gl.disable(gl.BLEND); gl.bindVertexArray(houseShapeOf); gl.drawArrays(gl.TRIANGLES, 0, walls); }
    gl.bindVertexArray(null);
  }
  // Where square (x, y) at a height stands on the page, or null behind the eye.
  function project(x, y, height) {
    const p = [(x + 0.5 - scene.nx / 2) * scene.cell, height * (scene.view?.height_x ?? 1), (y + 0.5 - scene.ny / 2) * scene.cell], row = (i) => matrix[i] * p[0] + matrix[4 + i] * p[1] + matrix[8 + i] * p[2] + matrix[12 + i], w = row(3);
    return w <= 0 ? null : [((row(0) / w) * 0.5 + 0.5) * canvas.clientWidth, (0.5 - (row(1) / w) * 0.5) * canvas.clientHeight];
  }
  // The square under a point of the page, or -1: follows the line of sight until it meets the land or the water. top(i): its height in m.
  function pick(px, py, top) {
    if (!matrix) return -1;
    const W = canvas.clientWidth, H = canvas.clientHeight, { turn, tilt } = camera, f = [-Math.sin(turn) * Math.cos(tilt), -Math.sin(tilt), -Math.cos(turn) * Math.cos(tilt)], s = [Math.cos(turn), 0, -Math.sin(turn)];
    const u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]], x = (((px / W) * 2 - 1) * FOV * W) / H, y = (1 - (py / H) * 2) * FOV, d = f.map((q, i) => q + x * s[i] + y * u[i]), size = scene.nx * scene.cell, high = scene.view?.height_x ?? 1;
    for (let r = camera.distance * size * 0.2; r < camera.distance * size * 3; r += size * 0.0015) {
      const i = Math.floor((eye[0] + d[0] * r) / scene.cell + scene.nx / 2), j = Math.floor((eye[2] + d[2] * r) / scene.cell + scene.ny / 2);
      if (i < 0 || j < 0 || i >= scene.nx || j >= scene.ny) continue;
      const n = j * scene.nx + i;
      if (eye[1] + d[1] * r <= top(n) * high) return n;
    }
    return -1;
  }
  const between = (v, a, b) => Math.max(a, Math.min(b, v));
  const zoom = (f) => { camera.distance = between(camera.distance * f, 0.06, 2.5); };
  const turnBy = (x, y) => { camera.turn -= x * 0.006; camera.tilt = between(camera.tilt + y * 0.005, 0.12, 1.5); };
  // Looks at a place in metres from the middle, and never past the edge of the land: the map cannot get lost.
  const moveTo = (x, z) => { const a = (scene.nx * scene.cell) / 2, b = (scene.ny * scene.cell) / 2; camera.x = between(x, -a, a); camera.z = between(z, -b, b); };
  const pan = (x, y) => { const s = camera.distance * scene.nx * scene.cell * 0.0009; moveTo(camera.x - (x * Math.cos(camera.turn) + y * Math.sin(camera.turn)) * s, camera.z - (-x * Math.sin(camera.turn) + y * Math.cos(camera.turn)) * s); };
  const lookAt = (x, y) => moveTo((x + 0.5 - scene.nx / 2) * scene.cell, (y + 0.5 - scene.ny / 2) * scene.cell);
  const close = () => gl.getExtension("WEBGL_lose_context")?.loseContext();
  return { show, draw, project, pick, zoom, turnBy, pan, lookAt, camera, close, forget: (name) => { delete loaded[name]; } };
}
