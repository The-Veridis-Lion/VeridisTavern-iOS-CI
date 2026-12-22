// Standalone iOS WebKit measurement. Single bundled synthetic page, no app data.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

@interface Probe : UIResponder <UIApplicationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) UIWindow *window;
@end

@implementation Probe
- (BOOL)application:(UIApplication *)app didFinishLaunchingWithOptions:(NSDictionary *)opts {
    self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
    WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
    [cfg.userContentController addScriptMessageHandler:self name:@"done"];
    WKWebView *web = [[WKWebView alloc] initWithFrame:self.window.bounds configuration:cfg];
    if (@available(iOS 16.4, *)) web.inspectable = YES;
    UIViewController *vc = [UIViewController new];
    vc.view = web;
    self.window.rootViewController = vc;
    [self.window makeKeyAndVisible];
    NSURL *root = NSBundle.mainBundle.bundleURL;
    [web loadFileURL:[root URLByAppendingPathComponent:@"index.html"] allowingReadAccessToURL:root];
    return YES;
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    NSString *name = [message.body isEqualToString:@"warm"] ? @"Documents/warm" : @"Documents/x-webkit.json";
    if ([@[@"start0",@"start1",@"start2",@"start3"] containsObject:message.body]) {
        name = [@"Documents" stringByAppendingPathComponent:message.body];
    }
    NSString *file = [NSHomeDirectory() stringByAppendingPathComponent:name];
    [message.body writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:nil];
}
@end
int main(int argc, char **argv) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(Probe.class)); }
}
