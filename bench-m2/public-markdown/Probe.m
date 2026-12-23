// Standalone iOS WebKit measurement. Single bundled synthetic page, no app data.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <QuartzCore/QuartzCore.h>
#import <math.h>

@interface ProbeWindow : UIWindow
@property(nonatomic,strong) NSMutableArray *finger;
@end
@implementation ProbeWindow
- (void)sendEvent:(UIEvent *)event {
    if (event.type == UIEventTypeTouches && self.finger) {
        for (UITouch *t in event.allTouches) {
            if (t.phase == UITouchPhaseStationary) continue;
            [self.finger addObject:@[@(llround(1000*NSDate.date.timeIntervalSince1970)),
                @(llround(1000*CACurrentMediaTime())), @(t.phase),
                @(llround([t locationInView:self].y)), @(llround(1000*t.timestamp))]];
        }
    }
    [super sendEvent:event];
}
@end

@interface Probe : UIResponder <UIApplicationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,weak) WKWebView *web;
@property(nonatomic,weak) UIScrollView *surface;
@property(nonatomic,strong) NSMutableArray *ticks;
@property(nonatomic,assign) NSUInteger surfaceID;
@property(nonatomic,strong) CADisplayLink *link;
@property(nonatomic,strong) UILabel *marker;
@end

// Only observe the large nested scroll surface of this generated page.
static UIScrollView *findChat(UIView *root, UIScrollView *outer) {
    if ([root isKindOfClass:UIScrollView.class] && root != outer) {
        UIScrollView *v = (UIScrollView *)root;
        if (v.bounds.size.height > 300 && v.contentSize.height > 2 * v.bounds.size.height) return v;
    }
    for (UIView *view in root.subviews) {
        UIScrollView *found = findChat(view, outer);
        if (found) return found;
    }
    return nil;
}

@implementation Probe
- (void)sampleDisplay:(CADisplayLink *)link {
    NSTimeInterval wall = NSDate.date.timeIntervalSince1970 * 1000;
    CFTimeInterval t = CACurrentMediaTime();
    UIScrollView *view = self.surface;
    if (!view.window || view.contentSize.height <= view.bounds.size.height) {
        view = findChat(self.web, self.web.scrollView);
        if (view && view != self.surface) self.surfaceID++;
        self.surface = view;
    }
    CALayer *layer = view.layer.presentationLayer;
    double y = view ? view.contentOffset.y : -999;
    double shown = layer ? layer.bounds.origin.y : -999;
    [self.ticks addObject:@[@(llround(wall)), @(llround(1000*t)),
        @(llround(1000*link.timestamp)), @(llround(1000*link.targetTimestamp)),
        @(llround(y)), @(llround(shown)), @(llround(view.bounds.size.height)), @(llround(view.contentSize.height)), @(self.surfaceID), @(view.isDragging), @(view.isTracking), @(view.isDecelerating)]];
}

- (BOOL)application:(UIApplication *)app didFinishLaunchingWithOptions:(NSDictionary *)opts {
    self.window = [[ProbeWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
    WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
    [cfg.userContentController addScriptMessageHandler:self name:@"done"];
    WKWebView *web = [[WKWebView alloc] initWithFrame:self.window.bounds configuration:cfg];
    if (@available(iOS 16.4, *)) web.inspectable = YES;
    UIViewController *vc = [UIViewController new];
    self.web = web;
    vc.view = web;
    self.window.rootViewController = vc;
    [self.window makeKeyAndVisible];
    NSURL *root = NSBundle.mainBundle.bundleURL;
    [web loadFileURL:[root URLByAppendingPathComponent:@"index.html"] allowingReadAccessToURL:root];
    return YES;
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if ([message.body hasPrefix:@"arm"]) {
        if (!self.marker) {
            self.marker = [[UILabel alloc] initWithFrame:CGRectMake(12, 58, 72, 18)];
            self.marker.isAccessibilityElement = YES;
            self.marker.userInteractionEnabled = NO;
            [self.window addSubview:self.marker];
        }
        self.marker.text = message.body;
        self.marker.accessibilityIdentifier = message.body;
        return;
    }
    NSString *name = [message.body isEqualToString:@"warm"] ? @"Documents/warm" : @"Documents/x-webkit.json";
    if ([@[@"start0",@"start1",@"start2",@"start3"] containsObject:message.body]) {
        name = [@"Documents" stringByAppendingPathComponent:message.body];
    }
    if ([message.body isEqualToString:@"warm"]) {
        ((ProbeWindow *)self.window).finger = [NSMutableArray array];
        self.ticks = [NSMutableArray array];
        self.link = [CADisplayLink displayLinkWithTarget:self selector:@selector(sampleDisplay:)];
        [self.link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    } else if ([name isEqualToString:@"Documents/x-webkit.json"] && self.link) {
        NSString *fingerFile = [NSHomeDirectory() stringByAppendingPathComponent:@"Documents/finger.json"];
        [[NSJSONSerialization dataWithJSONObject:((ProbeWindow *)self.window).finger options:0 error:nil] writeToFile:fingerFile atomically:YES];
        [self.link invalidate];
        self.link = nil;
        NSString *path = [NSHomeDirectory() stringByAppendingPathComponent:@"Documents/ticks.json"];
        [[NSJSONSerialization dataWithJSONObject:self.ticks options:0 error:nil] writeToFile:path atomically:YES];
    }
    NSString *file = [NSHomeDirectory() stringByAppendingPathComponent:name];
    [message.body writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:nil];
    if ([name isEqualToString:@"Documents/x-webkit.json"]) {
        self.marker.text = @"finished";
        self.marker.accessibilityIdentifier = @"finished";
    }
}
@end
int main(int argc, char **argv) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(Probe.class)); }
}
