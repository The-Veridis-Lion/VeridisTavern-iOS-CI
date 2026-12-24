#import <AVFoundation/AVFoundation.h>
#import <CoreVideo/CoreVideo.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static int fail(const char *message) {
    fprintf(stderr, "%s\n", message);
    return 1;
}

static unsigned luma(const uint8_t *bgra) {
    return (29u * bgra[0] + 150u * bgra[1] + 77u * bgra[2]) >> 8;
}

// Simulator points, in the same coordinate space as the native clock bar.
// A 4 x 4 point tile stores only the accumulated high-contrast edge strength.
// Both light and dark text work. These transient counts stay in the local pipe.
enum { tile = 4 };
static int left = 20, top = 610, cols = 85, rows = 45;

static unsigned signalAt(const uint8_t *base, size_t stride, size_t width, size_t height,
                         CGAffineTransform transform, int x0, int y0) {
    uint8_t samples[8][8];
    unsigned energy = 0;
    for (int j = 0; j < 8; ++j) {
        CGPoint p = CGPointApplyAffineTransform(CGPointMake(x0 + .25, y0 + .25 + .5*j), transform);
        for (int i = 0; i < 8; ++i) {
            if (p.x < 0 || p.y < 0 || p.x >= width || p.y >= height) return 0;
            int v = samples[j][i] = luma(base + (size_t)p.y * stride + 4 * (size_t)p.x);
            int dx = i >= 2 ? abs(v - samples[j][i-2]) : 0;
            int dy = j >= 2 ? abs(v - samples[j-2][i]) : 0;
            int peak = dx > dy ? dx : dy;
            if (peak > 24) energy += peak - 24;
            p.x += .5 * transform.a;
            p.y += .5 * transform.b;
        }
    }
    return energy >= 8160 ? 255 : energy / 32;
}

static unsigned clockLuma(const uint8_t *base, size_t stride, size_t width, size_t height,
                          CGAffineTransform toPixels, CGFloat x) {
    CGPoint p = CGPointApplyAffineTransform(CGPointMake(x, 95), toPixels);
    size_t column = (size_t)fmin(width - 1, fmax(0, floor(p.x)));
    size_t row = (size_t)fmin(height - 1, fmax(0, floor(p.y)));
    return luma(base + row * stride + 4 * column);
}

static BOOL writeFrame(CMSampleBufferRef sample, CGAffineTransform toDisplay) {
    CVPixelBufferRef pixels = CMSampleBufferGetImageBuffer(sample);
    double pts = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample)) * 1000;
    if (!pixels || !isfinite(pts) || CVPixelBufferGetPixelFormatType(pixels) != kCVPixelFormatType_32BGRA ||
        CVPixelBufferLockBaseAddress(pixels, kCVPixelBufferLock_ReadOnly) != kCVReturnSuccess) return NO;

    size_t w = CVPixelBufferGetWidth(pixels), h = CVPixelBufferGetHeight(pixels);
    size_t stride = CVPixelBufferGetBytesPerRow(pixels);
    const uint8_t *base = CVPixelBufferGetBaseAddress(pixels);
    if (!base || !w || !h) {
        CVPixelBufferUnlockBaseAddress(pixels, kCVPixelBufferLock_ReadOnly);
        return NO;
    }
    CGRect display = CGRectApplyAffineTransform(CGRectMake(0, 0, w, h), toDisplay);
    CGAffineTransform toPixels = CGAffineTransformConcat(
        CGAffineTransformMake(display.size.width / 375, 0, 0, display.size.height / 812,
                              display.origin.x, display.origin.y), CGAffineTransformInvert(toDisplay));

    int word = -1;
    if (clockLuma(base, stride, w, h, toPixels, 12) >= 192 &&
        clockLuma(base, stride, w, h, toPixels, 364) <= 64) {
        word = 0;
        for (int bit = 0; bit < 20; ++bit) {
            if (clockLuma(base, stride, w, h, toPixels, 28 + 16 * bit) >= 128) word |= 1 << bit;
        }
    }
    printf("[%.3f,%d,%d,%d,%d,%d,[", pts, word, left, top, cols, rows);
    if (word >= 0) {
        for (int y = 0; y < rows; ++y) {
            for (int x = 0; x < cols; ++x) {
                unsigned v = signalAt(base, stride, w, h, toPixels, left+x*tile, top+y*tile);
                if (x || y) putchar(',');
                printf("%u", v);
            }
        }
    }
    CVPixelBufferUnlockBaseAddress(pixels, kCVPixelBufferLock_ReadOnly);
    return puts("]]") >= 0;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 2 && argc != 6) return fail("usage: g3-ink-reader VIDEO.mov [x y width height]");
        if (argc == 6) {
            left = atoi(argv[2]); top = atoi(argv[3]);
            int w = atoi(argv[4]), h = atoi(argv[5]);
            if (left < 0 || top < 0 || w <= 0 || h <= 0 || left+w > 375 || top+h > 812 ||
                w % tile || h % tile) return fail("invalid tile rectangle");
            cols = w / tile; rows = h / tile;
        }
        NSURL *url = [NSURL fileURLWithFileSystemRepresentation:argv[1] isDirectory:NO relativeToURL:nil];
        AVURLAsset *asset = [AVURLAsset URLAssetWithURL:url options:nil];
        AVAssetTrack *track = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
        if (!track) return fail("no video track");
        CGAffineTransform transform = track.preferredTransform;
        if (!((transform.a && transform.d && !transform.b && !transform.c) ||
              (transform.b && transform.c && !transform.a && !transform.d))) return fail("unsupported video transform");

        AVAssetReader *reader = [[AVAssetReader alloc] initWithAsset:asset error:NULL];
        AVAssetReaderTrackOutput *output = [[AVAssetReaderTrackOutput alloc] initWithTrack:track
            outputSettings:@{(__bridge id)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)}];
        output.alwaysCopiesSampleData = NO;
        if (![reader canAddOutput:output]) return fail("cannot configure video decoding");
        [reader addOutput:output];
        if (![reader startReading]) return fail("cannot start video decoding");
        for (;;) {
            @autoreleasepool {
                CMSampleBufferRef sample = [output copyNextSampleBuffer];
                if (!sample) break;
                BOOL ok = writeFrame(sample, transform);
                CFRelease(sample);
                if (!ok) return fail("cannot read or write frame");
            }
        }
        if (reader.status != AVAssetReaderStatusCompleted) return fail("video decoding did not complete");
        return fflush(stdout) == 0 ? 0 : fail("cannot flush frame output");
    }
}
