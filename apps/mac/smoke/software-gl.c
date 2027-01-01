// CI only: GitHub's Macs have no graphics card that OpenGL accepts, and VLC insists on one. Loaded into the app
// by tour.sh, this lets VLC draw with Apple's software renderer instead, so the pictures show the film.
#include <OpenGL/OpenGL.h>

static CGLError choose(const CGLPixelFormatAttribute *wanted, CGLPixelFormatObj *format, GLint *count) {
    CGLPixelFormatAttribute kept[64];
    int to = 0;
    for (int from = 0; wanted[from] != 0 && to < 62; from += 1) {
        switch (wanted[from]) {
        case kCGLPFAAccelerated: case kCGLPFANoRecovery: break;
        case kCGLPFAColorSize: case kCGLPFAAlphaSize: case kCGLPFADepthSize: case kCGLPFAStencilSize: case kCGLPFAAccumSize:
        case kCGLPFASampleBuffers: case kCGLPFASamples: case kCGLPFARendererID: case kCGLPFADisplayMask: case kCGLPFAOpenGLProfile:
        case kCGLPFAVirtualScreenCount:
            kept[to++] = wanted[from++];
            kept[to++] = wanted[from];
            break;
        default: kept[to++] = wanted[from];
        }
    }
    kept[to] = 0;
    return CGLChoosePixelFormat(kept, format, count);
}

__attribute__((used)) static struct { const void *with; const void *instead; } swap[]
    __attribute__((section("__DATA,__interpose"))) = {{(const void *)choose, (const void *)CGLChoosePixelFormat}};
