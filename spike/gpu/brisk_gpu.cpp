// Brisk's binding to Rive's GPU renderer. One entry point: submit a stream of 32-bit words that
// creates resources and draws passes. src/gpu-stream.js writes the stream. No .riv file is involved.
#include "rive/renderer/rive_renderer.hpp"
#include "rive/renderer/rive_render_image.hpp"
#include "rive/renderer/render_canvas.hpp"
#include "rive_render_path.hpp"
#include "rive/renderer/render_context.hpp"
#include "rive/renderer/gl/render_context_gl_impl.hpp"
#include "rive/renderer/gl/render_target_gl.hpp"
#include "rive/math/raw_path.hpp"
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <unordered_map>
#ifdef RIVE_WEBGL
#include <emscripten/html5.h>
#endif
using namespace rive;
using namespace rive::gpu;

namespace {
struct Mesh { rcp<RenderBuffer> xy, uv, idx; uint32_t nv, ni; };
std::unique_ptr<RenderContext> ctx;
std::unordered_map<uint32_t, rcp<RenderPath>> paths;
std::unordered_map<uint32_t, rcp<RenderImage>> images;
std::unordered_map<uint32_t, rcp<RenderCanvas>> canvases;
std::unordered_map<uint32_t, Mesh> meshes;
rcp<RenderTargetGL> screen;
uint64_t frameNo = 0;
int msaa = 0;
GLuint matteProg = 0, matteVao = 0, matteFbo = 0;

RenderContextGLImpl* gl() { return ctx->static_impl_cast<RenderContextGLImpl>(); }

rcp<RenderBuffer> buffer(RenderBufferType t, const void* p, size_t n) {
  auto b = ctx->makeRenderBuffer(t, RenderBufferFlags::mappedOnceAtInitialization, n);
  memcpy(b->map(), p, n);
  b->unmap();
  return b;
}
GLuint canvasTexture(RenderCanvas* c) {
  return static_cast<TextureRenderTargetGL*>(c->renderTarget())->externalTextureID();
}
// dst = content * matte alpha (or its inverse). Rive has no alpha-matte operation, so this is ours.
void matte(uint32_t dst, uint32_t content, uint32_t mask, bool invert) {
  if (!matteProg) {
#ifdef RIVE_DESKTOP_GL
    const char* head = "#version 410 core\n";
#else
    const char* head = "#version 300 es\nprecision highp float;precision highp sampler2D;\n";
#endif
    const char* vs = "void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}";
    const char* fs = "uniform sampler2D a;uniform sampler2D b;uniform float inv;out vec4 o;"
                     "void main(){ivec2 p=ivec2(gl_FragCoord.xy);float m=texelFetch(b,p,0).a;o=texelFetch(a,p,0)*mix(m,1.-m,inv);}";
    matteProg = glCreateProgram();
    for (auto [type, src] : {std::pair<GLenum, const char*>{GL_VERTEX_SHADER, vs}, {GL_FRAGMENT_SHADER, fs}}) {
      const char* s[] = {head, src};
      GLuint sh = glCreateShader(type);
      glShaderSource(sh, 2, s, nullptr);
      glCompileShader(sh);
      GLint ok; glGetShaderiv(sh, GL_COMPILE_STATUS, &ok);
      if (!ok) { char log[500]; glGetShaderInfoLog(sh, 500, nullptr, log); fprintf(stderr, "matte shader: %s\n", log); }
      glAttachShader(matteProg, sh);
    }
    glLinkProgram(matteProg);
    glGenVertexArrays(1, &matteVao);
    glGenFramebuffers(1, &matteFbo);
  }
  auto* d = canvases.at(dst).get();
  gl()->unbindGLInternalResources();
  glBindFramebuffer(GL_FRAMEBUFFER, matteFbo);
  glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, canvasTexture(d), 0);
  glViewport(0, 0, d->width(), d->height());
  glDisable(GL_BLEND); glDisable(GL_DEPTH_TEST); glDisable(GL_STENCIL_TEST); glDisable(GL_SCISSOR_TEST); glDisable(GL_CULL_FACE);
  glColorMask(1, 1, 1, 1);
  glUseProgram(matteProg);
  uint32_t src[] = {content, mask};
  for (int i = 0; i < 2; i++) {
    glActiveTexture(GL_TEXTURE0 + i);
    glBindSampler(i, 0);
    glBindTexture(GL_TEXTURE_2D, canvasTexture(canvases.at(src[i]).get()));
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  }
  glUniform1i(glGetUniformLocation(matteProg, "a"), 0);
  glUniform1i(glGetUniformLocation(matteProg, "b"), 1);
  glUniform1f(glGetUniformLocation(matteProg, "inv"), invert);
  glBindVertexArray(matteVao);
  glDrawArrays(GL_TRIANGLES, 0, 3);
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  gl()->invalidateGLState();
}
} // namespace

extern "C" {
#ifdef RIVE_WEBGL
// Creates the WebGL2 context on a canvas, by CSS selector. Call before pb_init.
int pb_context(const char* selector) {
  EmscriptenWebGLContextAttributes a;
  emscripten_webgl_init_context_attributes(&a);
  a.majorVersion = 2; a.antialias = false; a.depth = false; a.stencil = false; a.premultipliedAlpha = true; a.preserveDrawingBuffer = true;
  auto h = emscripten_webgl_create_context(selector, &a);
  return h > 0 && emscripten_webgl_make_context_current(h) == EMSCRIPTEN_RESULT_SUCCESS;
}
#endif
// samples: 0 lets Rive choose its antialiasing, >1 forces MSAA (what most browsers get).
int pb_init(int samples) {
  msaa = samples;
  ctx = RenderContextGLImpl::MakeContext({.disablePixelLocalStorage = samples > 1});
  return ctx != nullptr;
}
void pb_screen(int w, int h, uint32_t fbo, int samples) { screen = make_rcp<FramebufferRenderTargetGL>(w, h, fbo, samples); }

// Returns 0, or the word offset of the first operation it did not understand.
uint32_t pb_submit(const uint32_t* w, uint32_t n) {
  const uint32_t* start = w; const uint32_t* end = w + n;
  std::unique_ptr<RiveRenderer> r;
  RenderTarget* target = nullptr;
  auto f = [](const uint32_t* p) { return reinterpret_cast<const float*>(p); };
  auto image = [](uint32_t kind, uint32_t id) -> RenderImage* {
    return kind ? static_cast<RenderImage*>(canvases.at(id)->renderImage()) : images.at(id).get(); };
  while (w < end) {
    const uint32_t* op = w++;
    switch (*op) {
      case 1: {                                 // PATH id rule verbs points | verb... | x y...   rule: 0 nonzero, 2 clockwise
        uint32_t id = w[0], rule = w[1], nv = w[2], np = w[3];
        const uint32_t* v = w + 4; const float* p = f(v + nv);
        RawPath raw;
        for (uint32_t i = 0; i < nv; i++) switch (v[i]) {
          case 0: raw.moveTo(p[0], p[1]); p += 2; break;
          case 1: raw.lineTo(p[0], p[1]); p += 2; break;
          case 2: raw.cubicTo(p[0], p[1], p[2], p[3], p[4], p[5]); p += 6; break;
          default: raw.close();
        }
        paths[id] = ctx->makeRenderPath(raw, FillRule(rule));    // Rive draws feathered fills only with the clockwise rule
        w += 4 + nv + np * 2; break; }
      case 2: {                                 // IMAGE id width height | premultiplied RGBA...
        uint32_t id = w[0], W = w[1], H = w[2], big = W > H ? W : H, mips = 1;
        while (big >>= 1) mips++;
        images[id] = make_rcp<RiveRenderImage>(gl()->makeImageTexture(W, H, mips, GPUTextureFormat::rgba32,
          reinterpret_cast<const uint8_t*>(w + 3), 1, 1, false, true));
        w += 3 + W * H; break; }
      case 3: {                                 // MESH id vertices indices | xy... | uv... | index...
        uint32_t id = w[0], nv = w[1], ni = w[2];
        const uint32_t *xy = w + 3, *uv = xy + nv * 2, *ix = uv + nv * 2;
        std::vector<uint16_t> idx(ix, ix + ni);
        meshes[id] = {buffer(RenderBufferType::vertex, xy, nv * 8), buffer(RenderBufferType::vertex, uv, nv * 8),
          buffer(RenderBufferType::index, idx.data(), ni * 2), nv, ni};
        w += 3 + nv * 4 + ni; break; }
      case 4: canvases[w[0]] = ctx->makeRenderCanvas(w[1], w[2]); w += 3; break;    // CANVAS id width height
      case 5: (w[0] == 0 ? (void)paths.erase(w[1]) : w[0] == 1 ? (void)images.erase(w[1]) : w[0] == 2 ? (void)meshes.erase(w[1]) : (void)canvases.erase(w[1])); w += 2; break; // FREE kind id
      case 10: {                                // PASS canvas(0 = screen) clearColor
        target = w[0] ? canvases.at(w[0])->renderTarget() : screen.get();
        gl()->invalidateGLState();
        RenderContext::FrameDescriptor d;
        d.renderTargetWidth = target->width(); d.renderTargetHeight = target->height();
        d.clearColor = w[1]; d.msaaSampleCount = msaa > 1 ? msaa : 0; d.ditherMode = DitherMode::none;
        ctx->beginFrame(d);
        r = std::make_unique<RiveRenderer>(ctx.get());
        w += 2; break; }
      case 11: r->save(); break;
      case 12: r->restore(); break;
      case 13: { auto m = f(w); r->transform(Mat2D(m[0], m[1], m[2], m[3], m[4], m[5])); w += 6; break; }
      case 14: r->clipPath(paths.at(*w++).get()); break;
      case 15: {                                // DRAW path stroke width color blend feather texture | 6 floats
        auto q = ctx->makeRenderPaint();
        q->style(w[1] ? RenderPaintStyle::stroke : RenderPaintStyle::fill);
        if (w[1]) { q->thickness(f(w)[2]); q->cap(StrokeCap::round); q->join(StrokeJoin::round); }
        q->color(w[3]); q->blendMode(BlendMode(w[4]));
        if (f(w)[5] > 0) q->feather(f(w)[5]);
        auto m = f(w + 7);
        if (w[6]) q->modulatedImage(images.at(w[6]).get(), ImageSampler::LinearWrap(), Mat2D(m[0], m[1], m[2], m[3], m[4], m[5]));
        auto* shape = paths.at(w[0]).get();
        if (w[6] && !w[1] && ctx->frameInterlockMode() == InterlockMode::atomics) {
          // Rive bug (bf865e6): in atomic mode a textured fill is drawn as its bounding box, and the box's edge
          // softening grows with its aspect ratio, smearing thin shapes. Clip to the shape and fill a padded square.
          AABB b = static_cast<RiveRenderPath*>(shape)->getBounds();
          float h = std::max(b.width(), b.height()) / 2 + 16, x = b.center().x, y = b.center().y;
          RawPath box; box.addRect(AABB(x - h, y - h, x + h, y + h));
          auto square = ctx->makeRenderPath(box, FillRule::nonZero);
          r->save(); r->clipPath(shape); r->drawPath(square.get(), q.get()); r->restore();
        } else r->drawPath(shape, q.get());
        w += 13; break; }
      case 16: r->drawImage(image(w[0], w[1]), ImageSampler(), BlendMode(w[3]), f(w)[2]); w += 4; break; // DRAWIMAGE isCanvas id opacity blend
      case 17: {                                // DRAWMESH mesh image color blend
        auto& m = meshes.at(w[0]);
        r->save(); r->modulateColor(w[2]);
        r->drawImageMesh(images.at(w[1]).get(), ImageSampler::LinearWrap(), m.xy, m.uv, m.idx, m.nv, m.ni, BlendMode(w[3]), 1);
        r->restore(); w += 4; break; }
      case 18:                                  // END
        r.reset(); frameNo++;
        ctx->flush({.renderTarget = target, .currentFrameNumber = frameNo, .safeFrameNumber = frameNo > 2 ? frameNo - 2 : 0});
        break;
      case 20: matte(w[0], w[1], w[2], w[3]); w += 4; break;                          // MATTE dst content matte invert
      default: return uint32_t(op - start) + 1;
    }
  }
  gl()->unbindGLInternalResources();
  return 0;
}
}
