#pragma once
// iPhone X Simulator only. Include in main.mm before starting the Tauri host.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <QuartzCore/QuartzCore.h>
#include <dispatch/dispatch.h>
#include <fcntl.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>

// First double = completed row count. Nine doubles per callback (ms, then pt).
static double *vtFrames;
static const size_t vtCapacity = 210000;
static const size_t vtColumns = 9;
// A main-run-loop timer is independent of the display callback. Record
// slow sampling work separately so it cannot masquerade as a display gap.
static double *vtPulse;
static void vtMark(double kind, double value) {
    if (!vtPulse) return;
    size_t n = (size_t)vtPulse[0];
    if (n >= vtCapacity) return;
    double *row = vtPulse + 1 + n * 4;
    row[0] = clock_gettime_nsec_np(CLOCK_REALTIME) / 1e6;
    row[1] = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) / 1e6;
    row[2] = kind;
    row[3] = value;
    vtPulse[0] = n + 1;
}

static void startVTPulse(void) {
    NSString *path = [NSTemporaryDirectory() stringByAppendingPathComponent:@"vt-main.bin"];
    int fd = open(path.fileSystemRepresentation, O_RDWR|O_CREAT|O_TRUNC, 0600);
    if (fd < 0) return;
    const size_t bytes = (1 + vtCapacity * 4) * sizeof(double);
    if (ftruncate(fd, bytes)) { close(fd); return; }
    void *mapping = mmap(NULL, bytes, PROT_READ|PROT_WRITE, MAP_SHARED, fd, 0);
    close(fd);
    if (mapping == MAP_FAILED) return;
    vtPulse = (double *)mapping;
    NSTimer *timer = [NSTimer timerWithTimeInterval:0.050 repeats:YES block:^(NSTimer *unused) {
        vtMark(1, (double)UIApplication.sharedApplication.applicationState);
    }];
    [NSRunLoop.mainRunLoop addTimer:timer forMode:NSRunLoopCommonModes];
}

static WKWebView *vtFindWebView(UIView *root) {
    if (root.hidden || root.alpha == 0) return nil;
    if ([root isKindOfClass:WKWebView.class] && root.bounds.size.height > 300)
        return (WKWebView *)root;
    for (UIView *child in root.subviews) {
        WKWebView *web = vtFindWebView(child);
        if (web) return web;
    }
    return nil;
}

static WKWebView *vtAppWebView(void) {
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
        if (![scene isKindOfClass:UIWindowScene.class]) continue;
        UIWindowScene *windows = (UIWindowScene *)scene;
        WKWebView *web = vtFindWebView(windows.keyWindow);
        if (web) return web;
    }
    return nil;
}

static BOOL vtLargeSurface(UIScrollView *view) {
    return view.window && !view.hidden && view.bounds.size.height > 300 &&
        view.contentSize.height > 2 * view.bounds.size.height;
}

// The synthetic chat is the large nested scroller. Never sample the page itself.
static UIScrollView *vtFindChat(UIView *root, UIScrollView *outer) {
    if (root.hidden || root.alpha == 0) return nil;
    if (root != outer && [root isKindOfClass:UIScrollView.class] &&
        vtLargeSurface((UIScrollView *)root)) return (UIScrollView *)root;
    for (UIView *child in root.subviews) {
        UIScrollView *found = vtFindChat(child, outer);
        if (found) return found;
    }
    return nil;
}

@interface VTClockObserver : NSObject
@property(nonatomic, weak) WKWebView *web;
@property(nonatomic, weak) UIScrollView *surface;
@property(nonatomic) NSUInteger surfaceID;
@property(nonatomic) BOOL showBar;
@property(nonatomic, strong) UIView *bar;
@property(nonatomic) unsigned lastWord;
- (void)tick:(CADisplayLink *)link;
@end

@implementation VTClockObserver
- (void)stamp:(double)wall inWindow:(UIWindow *)window {
    // read-video.m samples the white reference x=12, LSB x=28 (stride 16)
    // and black reference x=364, all at y=95 in a 375 x 812 point portrait.
    if (!self.bar) {
        UIView *bar = [[UIView alloc] initWithFrame:CGRectMake(0, 87, 375, 16)];
        bar.backgroundColor = UIColor.blackColor;
        bar.userInteractionEnabled = NO;
        for (int bit = -1; bit < 20; ++bit) {
            UIView *cell = [[UIView alloc] initWithFrame:CGRectMake(20 + 16 * bit, 0, 16, 16)];
            cell.backgroundColor = bit < 0 ? UIColor.whiteColor : UIColor.blackColor;
            [bar addSubview:cell];
        }
        self.bar = bar;
    }
    if (self.bar.window != window) [window addSubview:self.bar];
    unsigned word = (unsigned)(llround(wall) & 0xfffff);
    unsigned changed = word ^ self.lastWord;
    NSArray<UIView *> *cells = self.bar.subviews;
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    for (unsigned bit = 0; bit < 20; ++bit) {
        unsigned mask = 1u << bit;
        if (changed & mask)
            cells[bit + 1].backgroundColor = (word & mask) ? UIColor.whiteColor : UIColor.blackColor;
    }
    [CATransaction commit];
    self.lastWord = word;
}

- (void)tick:(CADisplayLink *)link {
    size_t n = (size_t)vtFrames[0];
    if (n >= vtCapacity) return;
    double *row = vtFrames + 1 + n * vtColumns;
    row[0] = clock_gettime_nsec_np(CLOCK_REALTIME) / 1e6;
    row[1] = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) / 1e6;
    row[2] = link.timestamp * 1000.0;
    row[3] = link.targetTimestamp * 1000.0;

    WKWebView *web = self.web;
    if (!web.window) {
        web = vtAppWebView();
        self.web = web;
        self.surface = nil;
    }
    UIScrollView *view = self.surface;
    if (!vtLargeSurface(view)) {
        view = vtFindChat(web, web.scrollView);
        if (view && view != self.surface) self.surfaceID++;
        self.surface = view;
    }
    CALayer *shown = view.layer.presentationLayer;
    row[4] = view ? view.contentOffset.y : -999;
    row[5] = shown ? shown.bounds.origin.y : -999;
    row[6] = view ? view.bounds.size.height : 0;
    row[7] = view ? view.contentSize.height : 0;
    row[8] = view ? self.surfaceID : 0;
    if (self.showBar && web.window) [self stamp:row[0] inWindow:web.window];
    vtFrames[0] = n + 1;
    double cost = clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) / 1e6 - row[1];
    if (cost >= 8.0) vtMark(2, cost);
}
@end

static void startVTDisplayClock(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString *path = [NSTemporaryDirectory() stringByAppendingPathComponent:@"vt-frames.bin"];
        int fd = open(path.fileSystemRepresentation, O_RDWR|O_CREAT|O_TRUNC, 0600);
        if (fd < 0) return;
        const size_t bytes = (1 + vtCapacity * vtColumns) * sizeof(double);
        if (ftruncate(fd, bytes)) { close(fd); return; }
        void *mapping = mmap(NULL, bytes, PROT_READ|PROT_WRITE, MAP_SHARED, fd, 0);
        close(fd);
        if (mapping == MAP_FAILED) return;
        vtFrames = (double *)mapping;
        startVTPulse();
        VTClockObserver *observer = [VTClockObserver new];
        const char *flag = getenv("VT_DISPLAY_BAR");
        observer.showBar = flag && strcmp(flag, "1") == 0;
        CADisplayLink *link = [CADisplayLink displayLinkWithTarget:observer selector:@selector(tick:)];
        [link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    });
}
