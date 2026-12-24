#import <AVFoundation/AVFoundation.h>
#import <CoreVideo/CoreVideo.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>

static int fail(const char *message) {
    fprintf(stderr, "%s\n", message);
    return 1;
}

static unsigned luma(const uint8_t *bgra) {
    return (29u * bgra[0] + 150u * bgra[1] + 77u * bgra[2]) >> 8;
}

static size_t edge(CGFloat value, size_t limit, BOOL reversed) {
    // A reflected half-open rectangle includes its upper edge instead.
    double boundary = reversed ? floor(value + 0.5) : ceil(value - 0.5);
    return (size_t)fmin(limit, fmax(0, boundary));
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
    size_t counts[10] = {0};
    BOOL reverseX = toPixels.a + toPixels.c < 0, reverseY = toPixels.b + toPixels.d < 0;
    for (int i = 0; i < 10; ++i) {
        CGRect box = CGRectApplyAffineTransform(CGRectMake(26 + 24 * i, 686, 24, 36), toPixels);
        size_t left = edge(CGRectGetMinX(box), w, reverseX), right = edge(CGRectGetMaxX(box), w, reverseX);
        size_t bottom = edge(CGRectGetMaxY(box), h, reverseY);
        for (size_t y = edge(CGRectGetMinY(box), h, reverseY); y < bottom; ++y) {
            const uint8_t *row = base + y * stride;
            for (size_t x = left; x < right; ++x) counts[i] += luma(row + 4 * x) < 128;
        }
    }
    CVPixelBufferUnlockBaseAddress(pixels, kCVPixelBufferLock_ReadOnly);

    printf("[%.6f,%zu,%zu,%d,[", pts, (size_t)lround(display.size.width), (size_t)lround(display.size.height), word);
    for (int i = 0; i < 10; ++i) printf("%s%zu", i ? "," : "", counts[i]);
    return puts("]]") >= 0;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 2) return fail("usage: read-video VIDEO.mov");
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
