#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

static void report(NSString *json) {
    NSURL *dir = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory
                                                     inDomains:NSUserDomainMask].firstObject;
    NSError *failure = nil;
    if (![json writeToURL:[dir URLByAppendingPathComponent:@"metrics.json"]
               atomically:YES encoding:NSUTF8StringEncoding error:&failure]) {
        NSLog(@"Metrics write failed: %@", failure);
    }
}

@interface BenchScene : UIResponder <UIWindowSceneDelegate, WKScriptMessageHandler, WKNavigationDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation BenchScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session
      options:(UISceneConnectionOptions *)options {
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    UIViewController *vc = [UIViewController new];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandler:self name:@"result"];
    WKWebView *web = [[WKWebView alloc] initWithFrame:self.window.bounds configuration:config];
    web.navigationDelegate = self;
    vc.view = web;
    self.window.rootViewController = vc;
    [self.window makeKeyAndVisible];
    NSURL *url = [NSBundle.mainBundle URLForResource:@"bench" withExtension:@"html"];
    [web loadFileURL:url allowingReadAccessToURL:url];
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    if (message.frameInfo.isMainFrame && [message.body isKindOfClass:NSString.class]) report(message.body);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    report(@"{\"error\":\"WKWebView process terminated\"}");
}
- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation
      withError:(NSError *)error {
    report(@"{\"error\":\"Could not load local HTML\"}");
}
@end

@interface BenchApp : UIResponder <UIApplicationDelegate>
@end

@implementation BenchApp
- (UISceneConfiguration *)application:(UIApplication *)app configurationForConnectingSceneSession:(UISceneSession *)session
                              options:(UISceneConnectionOptions *)options {
    UISceneConfiguration *configuration = [[UISceneConfiguration alloc] initWithName:nil sessionRole:session.role];
    configuration.delegateClass = BenchScene.class;
    return configuration;
}
@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass(BenchApp.class));
    }
}
