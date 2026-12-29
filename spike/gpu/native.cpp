// Test host. native <stream> <width> <height> <samples> <out.rgba> [repeats]
// The stream file is: [words][words...] repeated, one chunk per submit. Each chunk is read back and appended to out.
#include "rive/renderer/gl/gles3.hpp"
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <vector>
extern "C" { int pb_init(int); void pb_screen(int, int, uint32_t, int); uint32_t pb_submit(const uint32_t*, uint32_t); }
int main(int c, char** v) {
  auto get = (PFNEGLGETPLATFORMDISPLAYEXTPROC)eglGetProcAddress("eglGetPlatformDisplayEXT");
  EGLDisplay d = get(EGL_PLATFORM_SURFACELESS_MESA, EGL_DEFAULT_DISPLAY, nullptr);
  eglInitialize(d, nullptr, nullptr); eglBindAPI(EGL_OPENGL_API);
  EGLint ca[] = {EGL_RENDERABLE_TYPE, EGL_OPENGL_BIT, EGL_SURFACE_TYPE, 0, EGL_NONE}, n; EGLConfig cfg = nullptr;
  eglChooseConfig(d, ca, &cfg, 1, &n);
  EGLint xa[] = {EGL_CONTEXT_MAJOR_VERSION, 4, EGL_CONTEXT_MINOR_VERSION, 5, EGL_CONTEXT_OPENGL_PROFILE_MASK, EGL_CONTEXT_OPENGL_CORE_PROFILE_BIT, EGL_NONE};
  EGLContext x = eglCreateContext(d, cfg, EGL_NO_CONTEXT, xa);
  if (!x || !eglMakeCurrent(d, EGL_NO_SURFACE, EGL_NO_SURFACE, x)) { fprintf(stderr, "no GL context %x\n", eglGetError()); return 1; }
  if (!gladLoadCustomLoader((GLADloadfunc)eglGetProcAddress)) return 2;
  int W = atoi(v[2]), H = atoi(v[3]), S = atoi(v[4]);
  fprintf(stderr, "%s, %s\n", glGetString(GL_RENDERER), glGetString(GL_VERSION));
  if (!pb_init(S)) { fprintf(stderr, "pb_init failed\n"); return 3; }
  GLuint tex, fbo; glGenTextures(1, &tex); glBindTexture(GL_TEXTURE_2D, tex); glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA8, W, H);
  glGenFramebuffers(1, &fbo); glBindFramebuffer(GL_FRAMEBUFFER, fbo); glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
  pb_screen(W, H, fbo, 0);
  FILE* in = fopen(v[1], "rb"); FILE* out = fopen(v[5], "wb"); uint32_t len; std::vector<uint8_t> px(W * H * 4);
  while (fread(&len, 4, 1, in) == 1) {
    std::vector<uint32_t> w(len); if (fread(w.data(), 4, len, in) != len) return 4;
    auto t = std::chrono::steady_clock::now(); uint32_t bad = pb_submit(w.data(), len);
    double cpu = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count();
    glFinish(); double all = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t).count();
    if (bad) { fprintf(stderr, "bad op at %u\n", bad - 1); return 5; }
    glBindFramebuffer(GL_READ_FRAMEBUFFER, fbo); glReadPixels(0, 0, W, H, GL_RGBA, GL_UNSIGNED_BYTE, px.data());
    for (int y = H - 1; y >= 0; y--) fwrite(&px[y * W * 4], 4, W, out);
    if (GLenum e = glGetError()) fprintf(stderr, "GL error %x\n", e);
    printf("%.2f %.2f\n", cpu, all);
  }
}
