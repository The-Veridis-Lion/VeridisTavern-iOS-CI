// Standalone iOS WebKit measurement. Single bundled synthetic page, no app data.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <QuartzCore/QuartzCore.h>
#import <math.h>

@interface Probe : UIResponder <UIApplicationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) NSArray<UIView *> *bits;
@property(nonatomic,strong) CADisplayLink *link;
@end

@implementation Probe
// Native clock marks allow the recording and WebKit to be compared without
// treating a callback as a paint, or assuming that the movie began at launch.
- (void)sampleDisplay:(CADisplayLink *)link {
    long long word = llround(NSDate.date.timeIntervalSince1970 * 1000);
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    for (unsigned i = 0; i < 20; i++) {
        self.bits[i].backgroundColor = (word >> i) & 1 ? UIColor.whiteColor : UIColor.blackColor;
    }
    [CATransaction commit];
}

- (BOOL)application:(UIApplication *)app didFinishLaunchingWithOptions:(NSDictionary *)opts {
    self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
    WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
    [cfg.userContentController addScriptMessageHandler:self name:@"done"];
    WKWebView *web = [[WKWebView alloc] initWithFrame:self.window.bounds configuration:cfg];
    if (@available(iOS 16.4, *)) web.inspectable = YES;
    UIViewController *vc = [UIViewController new];
    web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    vc.view = web;
    self.window.rootViewController = vc;
    [self.window makeKeyAndVisible];
    UIView *bar = [[UIView alloc] initWithFrame:CGRectMake(0, 87, 375, 16)];
    bar.userInteractionEnabled = NO;
    bar.backgroundColor = UIColor.blackColor;
    [self.window addSubview:bar];
    NSMutableArray *bits = [NSMutableArray array];
    for (int i = -1; i < 20; i++) {
        UIView *cell = [[UIView alloc] initWithFrame:CGRectMake(20 + 16*i, 0, 16, 16)];
        cell.backgroundColor = UIColor.whiteColor;
        [bar addSubview:cell];
        if (i >= 0) [bits addObject:cell];
    }
    self.bits = bits;
    NSURL *root = NSBundle.mainBundle.bundleURL;
    [web loadFileURL:[root URLByAppendingPathComponent:@"index.html"] allowingReadAccessToURL:root];
    return YES;
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    BOOL warm = [message.body isEqualToString:@"warm"];
    if (warm) {
        self.link = [CADisplayLink displayLinkWithTarget:self selector:@selector(sampleDisplay:)];
        [self.link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    } else {
        [self.link invalidate];
        self.link = nil;
    }
    NSString *name = warm ? @"Documents/warm" : @"Documents/x-webkit.json";
    NSString *file = [NSHomeDirectory() stringByAppendingPathComponent:name];
    [message.body writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:nil];
}
@end
int main(int argc, char **argv) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(Probe.class)); }
}
