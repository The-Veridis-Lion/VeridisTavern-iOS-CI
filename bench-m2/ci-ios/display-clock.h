// Simulator measurements only. No UI changes or web view calls.
#import <Foundation/Foundation.h>
#import <QuartzCore/CADisplayLink.h>
#include <dispatch/dispatch.h>
#include <fcntl.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

// Count then triples of wall, monotonic and display time in milliseconds.
static double *vtFrames;
static const size_t vtCapacity = 210000;
@interface VTClockObserver : NSObject
- (void)tick:(CADisplayLink *)link;
@end
@implementation VTClockObserver
- (void)tick:(CADisplayLink *)link {
    size_t n = (size_t)vtFrames[0];
    if (n >= vtCapacity) return;
    double *row = vtFrames + 1 + n * 3;
    row[0] = clock_gettime_nsec_np(CLOCK_REALTIME) / 1e6;
    row[1] = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) / 1e6;
    row[2] = link.timestamp * 1000.0;
    vtFrames[0] = n + 1;
}
@end

static void startVTDisplayClock(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString *path = [NSTemporaryDirectory() stringByAppendingPathComponent:@"vt-frames.bin"];
        int fd = open(path.fileSystemRepresentation, O_RDWR|O_CREAT|O_TRUNC, 0600);
        if (fd < 0) return;
        const size_t bytes = (1 + vtCapacity * 3) * sizeof(double);
        if (ftruncate(fd, bytes)) { close(fd); return; }
        void *mapping = mmap(NULL, bytes, PROT_READ|PROT_WRITE, MAP_SHARED, fd, 0);
        close(fd);
        if (mapping == MAP_FAILED) return;
        vtFrames = (double *)mapping;
        VTClockObserver *observer = [VTClockObserver new];
        CADisplayLink *link = [NSClassFromString(@"CADisplayLink") displayLinkWithTarget:observer selector:@selector(tick:)];
        [link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    });
}
