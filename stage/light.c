/* AITeatro · light.c · Computes the light of two lamps on six empty chairs and on the floor, ray by ray.
   Output: 4 numbers for each point (direct light of the lamps A and B, indirect light of A and B).
   The guests are not here. Their shadows are computed live by the page.
   cc -O3 -march=native -ffast-math -o light light.c -lpthread
   ./light scene.txt output.f32          (light.mjs writes scene.txt from scene.js and runs it all) */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <pthread.h>
#include <stdatomic.h>
typedef struct {
  float x, y, z;
} v3;
#define I static inline
I v3 V(float x, float y, float z) {
  v3 r = {x, y, z};
  return r;
}
I v3 add(v3 a, v3 b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
I v3 sub(v3 a, v3 b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
I v3 mul(v3 a, float s) { return V(a.x * s, a.y * s, a.z * s); }
I float dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
I v3 cross(v3 a, v3 b) { return V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
I float len(v3 a) { return sqrtf(dot(a, a)); }
I v3 norm(v3 a) { return mul(a, 1.f / len(a)); }
I float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
I float mixf(float a, float b, float t) { return a + (b - a) * t; }
I float smooth(float a, float b, float x) {
  x = clampf((x - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}
I float fract(float x) { return x - floorf(x); }
I float max2(float a, float b) { return a > b ? a : b; }
I float min2(float a, float b) { return a < b ? a : b; }
static const float PI = 3.14159265f;
static struct {
  int W, H, spp, nt;
  float cy, cz, tz, fov, sy, lr, cax, caz, cbx, cbz, inner, outer, gloss, strength;
  v3 LA, LB;
  float ch[6][4];
} S;
static v3 cam, vR, vU, vF;
static float tanf2;
static float *out;
/* a chair: 13 round rods, a seat, 3 slats of the back */
#define NC 13
static const float CAP[NC][7] = {{-.196f, 0, -.188f, -.190f, .440f, -.182f, .0172f},
                                 {.196f, 0, -.188f, .190f, .440f, -.182f, .0172f},
                                 {-.186f, 0, .206f, -.180f, .455f, .186f, .0178f},
                                 {.186f, 0, .206f, .180f, .455f, .186f, .0178f},
                                 {-.180f, .455f, .186f, -.190f, 1.005f, .268f, .0165f},
                                 {.180f, .455f, .186f, .190f, 1.005f, .268f, .0165f},
                                 {-.193f, .205f, -.187f, .193f, .205f, -.187f, .0098f},
                                 {-.193f, .310f, -.187f, .193f, .310f, -.187f, .0098f},
                                 {-.194f, .165f, -.186f, -.185f, .165f, .199f, .0098f},
                                 {.194f, .165f, -.186f, .185f, .165f, .199f, .0098f},
                                 {-.192f, .275f, -.184f, -.183f, .275f, .194f, .0098f},
                                 {.192f, .275f, -.184f, .183f, .275f, .194f, .0098f},
                                 {-.184f, .235f, .196f, .184f, .235f, .196f, .0098f}};
static v3 cA[NC], cBA[NC];
static float cBB[NC], cIB[NC], cR2[NC];
static float nC, nS;
static const float SLY[3] = {.175f, .330f, .485f}, SLH[3] = {.028f, .028f, .036f};
I float cylinder(v3 o, v3 d, int i) {
  v3 oa = sub(o, cA[i]), ba = cBA[i];
  float baba = cBB[i], bard = dot(ba, d), baoa = dot(ba, oa), rdoa = dot(d, oa), oaoa = dot(oa, oa),
        r2 = cR2[i];
  float a = baba - bard * bard, b = baba * rdoa - baoa * bard, c = baba * oaoa - baoa * baoa - r2 * baba,
        h = b * b - a * c;
  if (h < 0) return -1e9f;
  float t = (-b - sqrtf(h)) / a, y = baoa + t * bard;
  if (y > 0 && y < baba) return t;
  v3 oc = y <= 0 ? oa : sub(oa, ba);
  b = dot(d, oc);
  c = dot(oc, oc) - r2;
  h = b * b - c;
  return h > 0 ? -b - sqrtf(h) : -1e9f;
}
I float box(v3 o, v3 d, v3 h, v3 *n) {
  float mxx = 1.f / (d.x + 1e-9f), my = 1.f / (d.y + 1e-9f), mz = 1.f / (d.z + 1e-9f);
  float qx = mxx * o.x, qy = my * o.y, qz = mz * o.z, kx = fabsf(mxx) * h.x, ky = fabsf(my) * h.y,
        kz = fabsf(mz) * h.z;
  float ax = -qx - kx, ay = -qy - ky, az = -qz - kz;
  float a = max2(max2(ax, ay), az), b = min2(min2(-qx + kx, -qy + ky), -qz + kz);
  if (a > b) return -1e9f;
  if (n) {
    *n = V(0, 0, 0);
    if (ax >= ay && ax >= az) n->x = d.x > 0 ? -1 : 1;
    else if (ay >= az) n->y = d.y > 0 ? -1 : 1;
    else n->z = d.z > 0 ? -1 : 1;
  }
  return a;
}
I void toChair(const float *c, v3 o, v3 d, v3 *p, v3 *q) {
  float zx = c[2], zz = c[3], xx = zz, xz = -zx, ox = o.x - c[0], oz = o.z - c[1];
  *p = V(ox * xx + oz * xz, o.y, ox * zx + oz * zz);
  *q = V(d.x * xx + d.z * xz, d.y, d.x * zx + d.z * zz);
}
I v3 fromChair(const float *c, v3 n) {
  float zx = c[2], zz = c[3], xx = zz, xz = -zx;
  return V(n.x * xx + n.z * zx, n.y, n.x * xz + n.z * zz);
}
I int bounds(v3 o, v3 d, float *ta, float *tb) {
  v3 c = sub(o, V(0, .51f, .035f));
  float mxx = 1.f / (d.x + 1e-9f), my = 1.f / (d.y + 1e-9f), mz = 1.f / (d.z + 1e-9f);
  float qx = mxx * c.x, qy = my * c.y, qz = mz * c.z, kx = fabsf(mxx) * .216f, ky = fabsf(my) * .516f,
        kz = fabsf(mz) * .256f;
  *ta = max2(max2(-qx - kx, -qy - ky), -qz - kz);
  *tb = min2(min2(-qx + kx, -qy + ky), -qz + kz);
  return *ta <= *tb;
}
static float hit(v3 ro, v3 rd, v3 *N, int *K) {
  float T = 1e9f;
  *K = -1;
  for (int k = 0; k < 6; k++) {
    v3 o, d;
    toChair(S.ch[k], ro, rd, &o, &d);
    float ta, tb;
    if (!bounds(o, d, &ta, &tb) || tb < 1e-3f || ta > T) continue;
    float t0 = max2(ta, 0);
    o = add(o, mul(d, t0));
    float b = T - t0;
    int kt = -1;
    v3 bn = V(0, 1, 0);
    for (int i = 0; i < NC; i++) {
      float t = cylinder(o, d, i);
      if (t > -1e8f && t + t0 > 1e-3f && t < b) {
        b = t;
        kt = i;
      }
    }
    if (kt >= 0) {
      v3 p = sub(add(o, mul(d, b)), cA[kt]);
      float h = clampf(dot(p, cBA[kt]) * cIB[kt], 0, 1);
      bn = norm(sub(p, mul(cBA[kt], h)));
    }
    v3 n;
    v3 os = sub(o, V(0, .452f, -.002f));
    float t = box(os, d, V(.216f, .0145f, .208f), &n);
    if (t > -1e8f && t + t0 > 1e-3f && t < b) {
      b = t;
      kt = 20;
      v3 p = add(os, mul(d, t));
      v3 r = V(smooth(.204f, .216f, fabsf(p.x)) * (p.x > 0 ? 1 : -1),
               smooth(.004f, .0145f, fabsf(p.y)) * (p.y > 0 ? 1 : -1),
               smooth(.196f, .208f, fabsf(p.z)) * (p.z > 0 ? 1 : -1));
      bn = norm(add(n, mul(r, .8f)));
    }
    v3 w = sub(o, V(0, .455f, .186f));
    v3 p2 = V(w.x, nC * w.y + nS * w.z, -nS * w.y + nC * w.z),
       q2 = V(d.x, nC * d.y + nS * d.z, -nS * d.y + nC * d.z);
    for (int j = 0; j < 3; j++) {
      v3 oj = sub(p2, V(0, SLY[j], 0));
      t = box(oj, q2, V(.186f, SLH[j], .0068f), &n);
      if (t > -1e8f && t + t0 > 1e-3f && t < b) {
        b = t;
        kt = 21 + j;
        v3 p = add(oj, mul(q2, t));
        n = norm(add(n, V(p.x * .9f * fabsf(n.z),
                          smooth(SLH[j] - .012f, SLH[j], fabsf(p.y)) * (p.y > 0 ? .9f : -.9f), 0)));
        bn = V(n.x, nC * n.y - nS * n.z, nS * n.y + nC * n.z);
      }
    }
    if (kt >= 0 && b + t0 < T) {
      T = b + t0;
      *K = k;
      *N = fromChair(S.ch[k], bn);
    }
  }
  return T;
}
static int shaded(v3 ro, v3 rd, float tm) {
  for (int k = 0; k < 6; k++) {
    v3 o, d;
    toChair(S.ch[k], ro, rd, &o, &d);
    float ta, tb;
    if (!bounds(o, d, &ta, &tb) || tb < 2e-3f || ta > tm) continue;
    float t0 = max2(ta, 0);
    o = add(o, mul(d, t0));
    float lo = 2e-3f - t0, hi = tm - t0;
    v3 w = sub(o, V(0, .455f, .186f));
    v3 p2 = V(w.x, nC * w.y + nS * w.z, -nS * w.y + nC * w.z),
       q2 = V(d.x, nC * d.y + nS * d.z, -nS * d.y + nC * d.z);
    float t = box(sub(o, V(0, .452f, -.002f)), d, V(.216f, .0145f, .208f), 0);
    if (t > lo && t < hi) return 1;
    for (int j = 0; j < 3; j++) {
      t = box(sub(p2, V(0, SLY[j], 0)), q2, V(.186f, SLH[j], .0068f), 0);
      if (t > lo && t < hi) return 1;
    }
    for (int i = 0; i < NC; i++) {
      t = cylinder(o, d, i);
      if (t > lo && t < hi) return 1;
    }
  }
  return 0;
}
/* the floor of the stage: painted boards, worn */
I uint32_t hash(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352dU;
  x ^= x >> 15;
  x *= 0x846ca68bU;
  x ^= x >> 16;
  return x;
}
I float cell(int a, int b, int s) {
  return (hash((uint32_t)a * 73856093u ^ (uint32_t)b * 19349663u ^ (uint32_t)s * 83492791u) >> 8) *
         (1.f / 16777216.f);
}
I float noise(float x, float y, int s) {
  float fx = floorf(x), fy = floorf(y);
  int ix = (int)fx, iy = (int)fy;
  x -= fx;
  y -= fy;
  x = x * x * (3 - 2 * x);
  y = y * y * (3 - 2 * y);
  return mixf(mixf(cell(ix, iy, s), cell(ix + 1, iy, s), x),
              mixf(cell(ix, iy + 1, s), cell(ix + 1, iy + 1, s), x), y);
}
I float fbm(float x, float y, int s, int o) {
  float a = .5f, r = 0;
  for (int i = 0; i < o; i++) {
    r += a * noise(x, y, s + i);
    x = x * 2.03f + 17.1f;
    y = y * 2.03f + 9.2f;
    a *= .5f;
  }
  r /= (1.f - a * 2.f);
  return clampf((r - .5f) * 1.7f + .5f, 0, 1);
}
I void boards(float x, float z, float *alb, float *rg, v3 *n) {
  const float W = .118f, L = 4.6f;
  float bx = floorf(x / W), fx = x / W - bx;
  int bi = (int)bx;
  float h1 = cell(bi, 7, 1);
  float zz = z / L + h1 * 9;
  float bz = floorf(zz), fz = zz - bz;
  int bj = (int)bz;
  float h2 = cell(bi, bj, 2), h3 = cell(bi, bj, 3);
  float dx = min2(fx, 1 - fx) * W, dz = min2(fz, 1 - fz) * L;
  float sk = smooth(.0002f, .0024f, dx) * smooth(.0002f, .0024f, dz);
  float g1 = fbm(x * 30 + h2 * 60, z * 1.35f + h3 * 40, 10, 4),
        g2 = fbm(x * 165 + h3 * 90, z * 4.4f + h2 * 20, 20, 3),
        rub = fbm(x * .62f + 4 + (h2 - .5f) * .10f, z * .34f + 4 + (h3 - .5f) * .16f, 30, 4),
        s2 = fbm(x * 3.2f + 11 + h2 * .5f, z * .95f + 11 + h3 * .7f, 40, 4),
        s3 = fbm(x * 7.5f + 31, z * 5.0f + 3, 60, 3);
  float grain = smooth(.55f, .8f, fract(g1 * 2.2f + x * 9 + h2));
  float worn =
      smooth(.46f, .80f,
             rub * .55f + s2 * .45f + .10f * (g2 - .5f)); /* where people walked, the paint is worn off */
  float scratch = smooth(.70f, .86f, fbm(x * 1.7f + z * 2.9f, x * 31.f - z * 17.f, 70, 3)) *
                  .6f; /* scratches from the feet of furniture */
  *alb = .112f * (.90f + .20f * h2) * (.80f + .36f * g1) * (.82f + .40f * worn) * (1 - .14f * grain) *
         (1 + .30f * scratch * worn) * mixf(.16f, 1.f, sk);
  *rg = clampf(.430f + .12f * (g2 - .5f) + .20f * (s2 - .5f) + .06f * (h3 - .5f) + .10f * (s3 - .5f) +
                   .05f * grain - .05f * worn,
               .24f, .80f);
  *n = norm(V((fx - .5f) * .045f + (h2 - .5f) * .016f + (g2 - .5f) * .060f + (g1 - .5f) * .040f, 1,
              (h3 - .5f) * .008f + (g2 - .5f) * .014f + (s3 - .5f) * .012f));
}
I float sheen(v3 n, v3 v, v3 l, float a) {
  v3 h = norm(add(v, l));
  float nh = max2(dot(n, h), 0), nl = max2(dot(n, l), 1e-3f), nv = max2(dot(n, v), 1e-3f),
        vh = max2(dot(v, h), 0), a2 = a * a, d = nh * nh * (a2 - 1) + 1, D = a2 / (PI * d * d), k = a * .5f,
        G = 1.f / ((nl * (1 - k) + k) * (nv * (1 - k) + k)), q = 1 - vh, F = .04f + .96f * q * q * q * q * q;
  return D * G * F * .25f;
}
I float spot(v3 L, v3 P) {
  v3 a = norm(sub(L.x < 0 ? V(S.cax, 0, S.caz) : V(S.cbx, 0, S.cbz), L));
  float c = dot(norm(sub(P, L)), a);
  return smooth(cosf(S.outer), cosf(S.inner), c);
}
I float fromLamp(v3 L, v3 P, v3 N, v3 Vv, float alb, float rg, float r1, float r2) {
  float b = spot(L, P);
  if (b <= 0) return 0;
  v3 w = norm(sub(L, P)), u = norm(cross(w, V(0, 1, .01f))), vv = cross(u, w);
  float a = 6.2831853f * r1, q = S.lr * sqrtf(r2);
  v3 T = add(L, add(mul(u, cosf(a) * q), mul(vv, sinf(a) * q))), l = sub(T, P);
  float d = len(l);
  l = mul(l, 1 / d);
  float nl = dot(N, l);
  if (nl <= 0) return 0;
  if (shaded(add(P, mul(N, 1.5e-3f)), l, d)) return 0;
  return (alb / PI + S.gloss * sheen(N, Vv, l, rg * rg)) * nl * b * S.strength / (d * d);
}
typedef struct {
  uint64_t s;
} rng;
I float rnd(rng *r) {
  uint64_t z = (r->s += 0x9e3779b97f4a7c15ull);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ull;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebull;
  z ^= z >> 31;
  return (float)(z >> 40) * (1.f / 16777216.f);
}
I float haze(v3 rd, float tm, v3 L) {
  v3 q = sub(cam, L);
  float b = dot(q, rd), s = 1.f / sqrtf(max2(dot(q, q) - b * b, 2e-3f));
  return s * (atanf((tm + b) * s) - atanf(b * s));
}
static void wood(v3 P, v3 N, float *alb, float *rg) {
  float g = fbm(P.x * 31 + P.z * 23, P.y * 8 + P.x * 5, 50, 3);
  *alb = .020f + .022f * g;
  *rg = .34f + .16f * g;
}
static void pixel(int x, int y, float *o) {
  rng r = {((uint64_t)hash((uint32_t)(x + y * S.W)) << 20) ^ 0x5bd1e995u};
  float cp[6];
  for (int i = 0; i < 6; i++) cp[i] = rnd(&r);
  static const float al[6] = {.8566748838545029f, .7338918566271259f, .6287067210378087f,
                              .5385972572236101f, .4614019378533240f, .3952734438893446f};
  double s[4] = {0, 0, 0, 0};
  for (int i = 0; i < S.spp; i++) {
    float u[6];
    for (int k = 0; k < 6; k++) u[k] = fract(cp[k] + (float)fmod((double)i * al[k], 1.0));
    float px = x + .5f + (u[0] - .5f) * 1.25f, py = y + .5f + (u[1] - .5f) * 1.25f;
    float qx = (2 * px - S.W) / S.H * tanf2, qy = (S.H - 2 * py) / S.H * tanf2 + S.sy;
    v3 rd = norm(add(vF, add(mul(vR, qx), mul(vU, qy))));
    v3 N;
    int K;
    float T = hit(cam, rd, &N, &K);
    float tf = rd.y < -1e-4f ? -cam.y / rd.y : 1e9f;
    float A = 0, B = 0, a2 = 0, b2 = 0;
    v3 v = mul(rd, -1);
    if (tf < T && tf < 80) {
      v3 P = add(cam, mul(rd, tf));
      float alb, rg;
      v3 n;
      boards(P.x, P.z, &alb, &rg, &n);
      A = fromLamp(S.LA, P, n, v, alb, rg, u[2], u[3]);
      B = fromLamp(S.LB, P, n, v, alb, rg, u[4], u[5]);
      /* the chairs reflected in the sheen of the boards */
      float a = rg * rg, r1 = rnd(&r), r2 = rnd(&r);
      float ct = sqrtf((1 - r1) / (1 + (a * a - 1) * r1)), st = sqrtf(max2(0, 1 - ct * ct));
      v3 t = norm(cross(n, V(0, 0, 1))), b = cross(n, t);
      v3 h = add(mul(n, ct), add(mul(t, st * cosf(6.2831853f * r2)), mul(b, st * sinf(6.2831853f * r2))));
      v3 l = sub(mul(h, 2 * dot(v, h)), v);
      if (l.y > 0) {
        v3 M;
        int k2;
        v3 oo = V(P.x, 2e-3f, P.z);
        float t2 = hit(oo, l, &M, &k2);
        if (k2 >= 0) {
          v3 Q = add(oo, mul(l, t2));
          float al2, rg2;
          wood(Q, M, &al2, &rg2);
          float q = 1 - max2(dot(v, h), 0), F = .04f + .96f * q * q * q * q * q;
          F *= S.gloss;
          v3 vv = mul(l, -1);
          a2 += F * fromLamp(S.LA, Q, M, vv, al2, rg2, u[2], u[3]);
          b2 += F * fromLamp(S.LB, Q, M, vv, al2, rg2, u[4], u[5]);
        }
      }
      /* the half-dark */
      float c1 = rnd(&r), c2 = rnd(&r), cs = sqrtf(c1);
      v3 d = V(cs * cosf(6.2831853f * c2), sqrtf(1 - c1), cs * sinf(6.2831853f * c2));
      float am = shaded(V(P.x, 2e-3f, P.z), d, 1.8f) ? 0 : 1;
      am *= alb * .055f * expf(-(P.x * P.x + P.z * P.z) * .032f);
      a2 += am;
      b2 += am;
    } else if (K >= 0) {
      v3 P = add(cam, mul(rd, T));
      float alb, rg;
      wood(P, N, &alb, &rg);
      A = fromLamp(S.LA, P, N, v, alb, rg, u[2], u[3]);
      B = fromLamp(S.LB, P, N, v, alb, rg, u[4], u[5]);
      for (int q = 0; q < 2; q++) {
        float c1 = rnd(&r), c2 = rnd(&r), z = 1 - 2 * c1, s1 = sqrtf(max2(0, 1 - z * z));
        v3 d = norm(add(N, mul(V(s1 * cosf(6.2831853f * c2), z, s1 * sinf(6.2831853f * c2)), .999f)));
        if (d.y < -1e-3f) {
          v3 M;
          int k2;
          v3 oo = add(P, mul(N, 2e-3f));
          float t2 = hit(oo, d, &M, &k2), t3 = -oo.y / d.y;
          if (t3 < t2 && t3 < 30) {
            v3 Q = add(oo, mul(d, t3));
            float a3, r3;
            v3 n2;
            boards(Q.x, Q.z, &a3, &r3, &n2);
            v3 vv = mul(d, -1);
            a2 += .5f * alb * PI * fromLamp(S.LA, Q, n2, vv, a3, r3, rnd(&r), rnd(&r));
            b2 += .5f * alb * PI * fromLamp(S.LB, Q, n2, vv, a3, r3, rnd(&r), rnd(&r));
          }
        }
      }
      float am = alb * .05f * (.6f + .4f * N.y);
      a2 += am;
      b2 += am;
    }
    s[0] += min2(A, 30);
    s[1] += min2(B, 30);
    s[2] += min2(a2, 30);
    s[3] += min2(b2, 30);
  }
  for (int k = 0; k < 4; k++) o[k] = (float)(s[k] / S.spp);
  float qx = (2 * (x + .5f) - S.W) / S.H * tanf2, qy = (S.H - 2 * (y + .5f)) / S.H * tanf2 + S.sy;
  v3 rd = norm(add(vF, add(mul(vR, qx), mul(vU, qy))));
  float tf = rd.y < -1e-4f ? min2(-cam.y / rd.y, 60) : 60;
  o[2] += .00045f * S.strength * .01f * haze(rd, tf, S.LA);
  o[3] += .00045f * S.strength * .01f * haze(rd, tf, S.LB);
}
static atomic_int nextRow;
static void *thread(void *_) {
  for (;;) {
    int y = atomic_fetch_add(&nextRow, 1);
    if (y >= S.H) return 0;
    for (int x = 0; x < S.W; x++) pixel(x, y, out + 4 * (y * S.W + x));
  }
}
/* the names in scene.txt */
static const struct {
  const char *n;
  int *i;
  float *f;
} NAMES[] = {{"W", &S.W, 0},         {"H", &S.H, 0},         {"spp", &S.spp, 0},
             {"threads", &S.nt, 0},  {"cy", 0, &S.cy},       {"cz", 0, &S.cz},
             {"tz", 0, &S.tz},       {"fov", 0, &S.fov},     {"sy", 0, &S.sy},
             {"lr", 0, &S.lr},       {"cax", 0, &S.cax},     {"caz", 0, &S.caz},
             {"cbx", 0, &S.cbx},     {"cbz", 0, &S.cbz},     {"inner", 0, &S.inner},
             {"outer", 0, &S.outer}, {"gloss", 0, &S.gloss}, {"strength", 0, &S.strength},
             {"ax", 0, &S.LA.x},     {"ay", 0, &S.LA.y},     {"az", 0, &S.LA.z},
             {"bx", 0, &S.LB.x},     {"by", 0, &S.LB.y},     {"bz", 0, &S.LB.z}};
#define NN (int)(sizeof(NAMES) / sizeof(NAMES[0]))
int main(int c, char **v) {
  if (c < 3) return 1;
  FILE *f = fopen(v[1], "r");
  char k[64];
  double q;
  S.nt = 4;
  S.gloss = 1;
  S.strength = 120;
  while (fscanf(f, "%63s %lf", k, &q) == 2) {
    for (int i = 0; i < NN; i++)
      if (!strcmp(k, NAMES[i].n)) {
        if (NAMES[i].i) *NAMES[i].i = (int)q;
        else *NAMES[i].f = (float)q;
      }
    if (k[0] == 'c' && k[1] == 'h' && k[2] >= '0' && k[2] < '6') S.ch[k[2] - '0'][k[3] - '0'] = (float)q;
  }
  fclose(f);
  for (int i = 0; i < NC; i++) {
    cA[i] = V(CAP[i][0], CAP[i][1], CAP[i][2]);
    cBA[i] = sub(V(CAP[i][3], CAP[i][4], CAP[i][5]), cA[i]);
    cBB[i] = dot(cBA[i], cBA[i]);
    cIB[i] = 1 / cBB[i];
    cR2[i] = CAP[i][6] * CAP[i][6];
  }
  nC = cosf(.148f);
  nS = sinf(.148f);
  cam = V(0, S.cy, S.cz);
  vF = norm(sub(V(0, 0, S.tz), cam));
  vR = V(1, 0, 0);
  vU = cross(vR, vF);
  vU = mul(vU, 1);
  tanf2 = tanf(S.fov * PI / 360);
  out = malloc(sizeof(float) * 4 * S.W * S.H);
  pthread_t t[16];
  for (int i = 0; i < S.nt; i++) pthread_create(t + i, 0, thread, 0);
  for (int i = 0; i < S.nt; i++) pthread_join(t[i], 0);
  f = fopen(v[2], "wb");
  fwrite(out, sizeof(float), 4 * S.W * S.H, f);
  fclose(f);
  return 0;
}
