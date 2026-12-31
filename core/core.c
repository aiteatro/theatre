/* AITeatro · core.c · One layer of a mind (Qwen3-0.6B) where there is nothing but WebAssembly.
   The weights are the original ones, rounded to 8 bits: every 64 numbers have a scale of their own.
   To compile it: ./build.sh, which makes core.wasm

   How one layer is written down (everything in a row): f32 n1[1024] qn[128] kn[128] n2[1024], then the
   matrices q k v o gate up down, each of them as f32 scales[rows·columns/64] and int8 weights[rows·columns].
 */
#include <wasm_simd128.h>
#define D     1024
#define HEADS 16
#define KV    8
#define HD    128
#define FF    3072
#define G     64
/* how many words go through the wide part of a layer at once, so that little memory is enough */
#define BLOCK     16
#define EXPORT(m) __attribute__((export_name(m)))
typedef unsigned char u8;
typedef signed char i8;
typedef short i16;
typedef int i32;
extern u8 __heap_base;
EXPORT("base") u8 *base(void) { return &__heap_base; }
EXPORT("size") i32 size(void) {
  const i32 w = 2 * HEADS * HD * D + 2 * KV * HD * D + 3 * FF * D;
  return 4 * (2 * D + 2 * HD) + w + w / G * 4;
}

static inline float sum(v128_t s) {
  s = wasm_f32x4_add(s, wasm_i32x4_shuffle(s, s, 2, 3, 0, 1));
  s = wasm_f32x4_add(s, wasm_i32x4_shuffle(s, s, 1, 0, 3, 2));
  return wasm_f32x4_extract_lane(s, 0);
}
static inline float dot(const float *a, const float *b, i32 n) {
  v128_t s = wasm_f32x4_const_splat(0), r = s;
  for (i32 i = 0; i < n; i += 8) {
    s = wasm_f32x4_add(s, wasm_f32x4_mul(wasm_v128_load(a + i), wasm_v128_load(b + i)));
    r = wasm_f32x4_add(r, wasm_f32x4_mul(wasm_v128_load(a + i + 4), wasm_v128_load(b + i + 4)));
  }
  return sum(wasm_f32x4_add(s, r));
}
/* e^x, four at a time */
static inline v128_t e4(v128_t x) {
  x = wasm_f32x4_min(wasm_f32x4_max(x, wasm_f32x4_const_splat(-87.f)), wasm_f32x4_const_splat(87.f));
  const v128_t n = wasm_f32x4_nearest(wasm_f32x4_mul(x, wasm_f32x4_const_splat(1.44269504f)));
  const v128_t r = wasm_f32x4_sub(wasm_f32x4_sub(x, wasm_f32x4_mul(n, wasm_f32x4_const_splat(.693359375f))),
                                  wasm_f32x4_mul(n, wasm_f32x4_const_splat(-2.12194440e-4f)));
  v128_t p = wasm_f32x4_const_splat(1.9875691500e-4f);
#define P(c) p = wasm_f32x4_add(wasm_f32x4_mul(p, r), wasm_f32x4_const_splat(c))
  P(1.3981999507e-3f);
  P(8.3334519073e-3f);
  P(4.1665795894e-2f);
  P(1.6666665459e-1f);
  P(5.0000001201e-1f);
  P(1.f);
  P(1.f);
#undef P
  return wasm_f32x4_mul(
      p, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(n), wasm_i32x4_const_splat(127)), 23));
}
static inline float e1(float x) { return wasm_f32x4_extract_lane(e4(wasm_f32x4_splat(x)), 0); }
static void norm(const float *w, const float *x, float *y, i32 n, i32 count) {
  for (i32 k = 0; k < count; k++, x += n, y += n) {
    const v128_t s = wasm_f32x4_splat(1.f / __builtin_sqrtf(dot(x, x, n) / n + 1e-6f));
    for (i32 i = 0; i < n; i += 4)
      wasm_v128_store(y + i, wasm_f32x4_mul(wasm_f32x4_mul(wasm_v128_load(x + i), s), wasm_v128_load(w + i)));
  }
}
/* the input is rounded to 16 bits, every word has a scale of its own */
static void quantize(const float *x, i16 *q, float *m, i32 n, i32 T) {
  for (i32 t = 0; t < T; t++, x += n, q += n) {
    v128_t v = wasm_f32x4_const_splat(1e-20f);
    for (i32 i = 0; i < n; i += 4) v = wasm_f32x4_max(v, wasm_f32x4_abs(wasm_v128_load(x + i)));
    float a = wasm_f32x4_extract_lane(v, 0);
    if (wasm_f32x4_extract_lane(v, 1) > a) a = wasm_f32x4_extract_lane(v, 1);
    if (wasm_f32x4_extract_lane(v, 2) > a) a = wasm_f32x4_extract_lane(v, 2);
    if (wasm_f32x4_extract_lane(v, 3) > a) a = wasm_f32x4_extract_lane(v, 3);
    m[t] = a / 32767.f;
    const v128_t s = wasm_f32x4_splat(32767.f / a);
    for (i32 i = 0; i < n; i += 8)
      wasm_v128_store(
          q + i,
          wasm_i16x8_narrow_i32x4(
              wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(wasm_f32x4_mul(wasm_v128_load(x + i), s))),
              wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(wasm_f32x4_mul(wasm_v128_load(x + i + 4), s)))));
  }
}
static i16 row[FF] __attribute__((aligned(16)));
static inline void widen(const i8 *w, i32 n) {
  for (i32 i = 0; i < n; i += 16) {
    const v128_t a = wasm_v128_load(w + i);
    wasm_v128_store(row + i, wasm_i16x8_extend_low_i8x16(a));
    wasm_v128_store(row + i + 8, wasm_i16x8_extend_high_i8x16(a));
  }
}
static inline float row_dot(const float *scale, const i16 *x, i32 n) {
  v128_t s = wasm_f32x4_const_splat(0);
  const i16 *r = row;
  for (i32 g = 0; g < n / G; g++, r += G, x += G) {
    v128_t q = wasm_i32x4_dot_i16x8(wasm_v128_load(r), wasm_v128_load(x));
#define K(i) q = wasm_i32x4_add(q, wasm_i32x4_dot_i16x8(wasm_v128_load(r + i), wasm_v128_load(x + i)))
    K(8);
    K(16);
    K(24);
    K(32);
    K(40);
    K(48);
    K(56);
#undef K
    s = wasm_f32x4_add(s, wasm_f32x4_mul(wasm_f32x4_convert_i32x4(q), wasm_f32x4_splat(scale[g])));
  }
  return sum(s);
}
/* y[t][out] = W[out][in] · x[t][in]; returns the place where the next matrix begins */
static const u8 *multiply(const u8 *m, i32 out, i32 in, const i16 *x, const float *sx, float *y, i32 T) {
  const float *scale = (const float *)m;
  const i8 *w = (const i8 *)(m + out * (in / G) * 4);
  for (i32 o = 0; o < out; o++, w += in, scale += in / G) {
    widen(w, in);
    for (i32 t = 0; t < T; t++) y[t * out + o] = sx[t] * row_dot(scale, x + t * in, in);
  }
  return (const u8 *)w;
}
static void rotate(float *v, const float *c, const float *s) {
  const i32 P = HD / 2;
  for (i32 i = 0; i < P; i += 4) {
    const v128_t a = wasm_v128_load(v + i), b = wasm_v128_load(v + i + P), cc = wasm_v128_load(c + i),
                 ss = wasm_v128_load(s + i);
    wasm_v128_store(v + i, wasm_f32x4_sub(wasm_f32x4_mul(a, cc), wasm_f32x4_mul(b, ss)));
    wasm_v128_store(v + i + P, wasm_f32x4_add(wasm_f32x4_mul(b, cc), wasm_f32x4_mul(a, ss)));
  }
}

/* how much working memory T words need */
EXPORT("workspace") i32 workspace(i32 T) {
  return 4 * T * (D + 2 * HEADS * HD + 2 * KV * HD) + 2 * T * HEADS * HD + 4 * T + 4 * BLOCK * 2 * FF +
         2 * BLOCK * FF + 1024;
}
/* one layer; x is overwritten. co, si: the rotation by the place of a word in the line [T][64] */
EXPORT("layer") void layer(const u8 *m, float *x, i32 T, u8 *st, const float *co, const float *si) {
  const float *n1 = (const float *)m, *qn = n1 + D, *kn = qn + HD, *n2 = kn + HD;
  m += 4 * (2 * D + 2 * HD);
  float *y = (float *)st, *q = y + T * D, *k = q + T * HEADS * HD, *v = k + T * KV * HD, *a = v + T * KV * HD,
        *sx = a + T * HEADS * HD;
  i16 *z = (i16 *)(((unsigned long)(sx + T) + 15) & ~15ul);
  float *g = (float *)(((unsigned long)(z + T * HEADS * HD) + 15) & ~15ul), *u = g + BLOCK * FF;
  i16 *zz = (i16 *)(u + BLOCK * FF);
  norm(n1, x, y, D, T);
  quantize(y, z, sx, D, T);
  m = multiply(m, HEADS * HD, D, z, sx, q, T);
  m = multiply(m, KV * HD, D, z, sx, k, T);
  m = multiply(m, KV * HD, D, z, sx, v, T);
  norm(qn, q, q, HD, T * HEADS);
  norm(kn, k, k, HD, T * KV);
  for (i32 t = 0; t < T; t++) {
    for (i32 h = 0; h < HEADS; h++) rotate(q + (t * HEADS + h) * HD, co + t * HD / 2, si + t * HD / 2);
    for (i32 h = 0; h < KV; h++) rotate(k + (t * KV + h) * HD, co + t * HD / 2, si + t * HD / 2);
  }
  const float root = 1.f / __builtin_sqrtf(HD);
  float *w = sx; /* the scales are no longer needed, their place serves the attention */
  for (i32 t = 0; t < T; t++)
    for (i32 h = 0; h < HEADS; h++) {
      const i32 hk = h / (HEADS / KV);
      const float *qq = q + (t * HEADS + h) * HD;
      float *out = a + (t * HEADS + h) * HD, max = -1e30f, su = 0;
      for (i32 s = 0; s <= t; s++) {
        w[s] = root * dot(qq, k + (s * KV + hk) * HD, HD);
        if (w[s] > max) max = w[s];
      }
      for (i32 s = 0; s <= t; s++) su += w[s] = e1(w[s] - max);
      for (i32 i = 0; i < HD; i += 4) wasm_v128_store(out + i, wasm_f32x4_const_splat(0));
      for (i32 s = 0; s <= t; s++) {
        const v128_t p = wasm_f32x4_splat(w[s] / su);
        const float *vv = v + (s * KV + hk) * HD;
        for (i32 i = 0; i < HD; i += 4)
          wasm_v128_store(out + i,
                          wasm_f32x4_add(wasm_v128_load(out + i), wasm_f32x4_mul(p, wasm_v128_load(vv + i))));
      }
    }
  quantize(a, z, sx, HEADS * HD, T);
  m = multiply(m, D, HEADS * HD, z, sx, y, T);
  for (i32 i = 0; i < T * D; i += 4)
    wasm_v128_store(x + i, wasm_f32x4_add(wasm_v128_load(x + i), wasm_v128_load(y + i)));
  norm(n2, x, y, D, T);
  quantize(y, z, sx, D, T);
  float sg[BLOCK];
  const u8 *m0 = m;
  for (i32 t0 = 0; t0 < T; t0 += BLOCK) {
    const i32 n = T - t0 < BLOCK ? T - t0 : BLOCK;
    m = multiply(m0, FF, D, z + t0 * D, sx + t0, g, n);
    m = multiply(m, FF, D, z + t0 * D, sx + t0, u, n);
    for (i32 i = 0; i < n * FF; i += 4) {
      const v128_t gg = wasm_v128_load(g + i);
      wasm_v128_store(g + i, wasm_f32x4_mul(wasm_f32x4_div(gg, wasm_f32x4_add(wasm_f32x4_const_splat(1.f),
                                                                              e4(wasm_f32x4_neg(gg)))),
                                            wasm_v128_load(u + i)));
    }
    quantize(g, zz, sg, FF, n);
    float *yy = y + t0 * D;
    multiply(m, D, FF, zz, sg, yy, n);
    for (i32 i = 0; i < n * D; i += 4)
      wasm_v128_store(x + t0 * D + i, wasm_f32x4_add(wasm_v128_load(x + t0 * D + i), wasm_v128_load(yy + i)));
  }
}
/* a part of the vocabulary: f32 scales[words·16], int8 weights[words·1024] */
EXPORT("word") void word(const u8 *m, i32 words, i32 r, float *y) {
  const float *scale = (const float *)m + r * (D / G);
  const i8 *w = (const i8 *)(m + words * (D / G) * 4) + r * D;
  for (i32 i = 0; i < D; i++) y[i] = w[i] * scale[i / G];
}
/* for each of the T places: the greatest number, and the sum of e^(number - greatest) over all words of this
 * part; it goes on from what is already in max and su */
EXPORT("surprise")
void surprise(const u8 *m, i32 words, const float *nw, const float *x, i32 T, float *max, float *su, u8 *st) {
  float *y = (float *)st, *sx = y + T * D;
  i16 *z = (i16 *)(((unsigned long)(sx + T) + 15) & ~15ul);
  norm(nw, x, y, D, T);
  quantize(y, z, sx, D, T);
  const float *scale = (const float *)m;
  const i8 *w = (const i8 *)(m + words * (D / G) * 4);
  for (i32 o = 0; o < words; o++, w += D, scale += D / G) {
    widen(w, D);
    for (i32 t = 0; t < T; t++) {
      const float l = sx[t] * row_dot(scale, z + t * D, D), d = l - max[t];
      if (d > 0) {
        su[t] = su[t] * e1(-d) + 1.f;
        max[t] = l;
      } else if (d > -18.f) su[t] += e1(d);
    }
  }
}
/* the number that the mind gave to one word r of this part at the place x */
EXPORT("one") float one(const u8 *m, i32 words, i32 r, const float *nw, const float *x, u8 *st) {
  float *y = (float *)st, *e = y + D;
  norm(nw, x, y, D, 1);
  word(m, words, r, e);
  return dot(y, e, D);
}
